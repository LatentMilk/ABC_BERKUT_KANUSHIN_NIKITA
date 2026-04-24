import logging
import random
from datetime import timedelta
from math import atan2, cos, radians, sin

import requests
from celery import shared_task
from django.conf import settings
from django.utils import timezone

from apps.fleet.models import EventType, FleetEvent, Severity, Vehicle
from apps.fleet.services.dedup import close_stale_incidents

logger = logging.getLogger(__name__)

EVENT_TYPES: tuple[str, ...] = (
    EventType.DROWSINESS,
    EventType.SPEEDING,
    EventType.HARSH_BRAKING,
    EventType.COLLISION_WARNING,
)
SEVERITIES: tuple[str, ...] = (Severity.LOW, Severity.MEDIUM, Severity.CRITICAL)
ALMATY_ROUTES: tuple[tuple[tuple[float, float], ...], ...] = (
    ((43.2567, 76.9286), (43.2519, 76.9388), (43.2469, 76.9492), (43.2402, 76.9604)),
    ((43.2624, 76.9004), (43.2585, 76.9082), (43.2520, 76.9181), (43.2463, 76.9277)),
    ((43.2457, 76.8794), (43.2409, 76.8898), (43.2368, 76.9006), (43.2321, 76.9102)),
    ((43.2197, 76.8759), (43.2246, 76.8862), (43.2291, 76.8968), (43.2347, 76.9081)),
    ((43.2330, 76.9447), (43.2376, 76.9341), (43.2427, 76.9245), (43.2481, 76.9153)),
)
TRAFFIC_LIGHT_CYCLE_SECONDS = 60
U_TURN_CYCLE_SECONDS = 90


def _interpolate_route_point(
    route_points: tuple[tuple[float, float], ...],
    progress: float,
) -> tuple[float, float]:
    """Возвращает точку маршрута по прогрессу 0..1.

    Тут без сложной геометрии: линейная интерполяция между узлами.
    Для демо выглядит правдоподобно и дешево по CPU.
    """
    if progress <= 0:
        return route_points[0]
    if progress >= 1:
        return route_points[-1]
    scaled_index = progress * (len(route_points) - 1)
    left_index = int(scaled_index)
    right_index = min(left_index + 1, len(route_points) - 1)
    local_progress = scaled_index - left_index
    left_lat, left_lon = route_points[left_index]
    right_lat, right_lon = route_points[right_index]
    lat = left_lat + ((right_lat - left_lat) * local_progress)
    lon = left_lon + ((right_lon - left_lon) * local_progress)
    return lat, lon


def _calculate_heading(
    from_point: tuple[float, float],
    to_point: tuple[float, float],
) -> float:
    """Считает курс от точки к точке в градусах."""
    from_lat, from_lon = from_point
    to_lat, to_lon = to_point
    d_lon = radians(to_lon - from_lon)
    from_lat_radians = radians(from_lat)
    to_lat_radians = radians(to_lat)
    x_axis = sin(d_lon) * cos(to_lat_radians)
    y_axis = (cos(from_lat_radians) * sin(to_lat_radians)) - (
        sin(from_lat_radians) * cos(to_lat_radians) * cos(d_lon)
    )
    heading = atan2(x_axis, y_axis)
    return (heading * (180 / 3.141592653589793) + 360) % 360


def _build_vehicle_progress(vehicle_id: int, current_timestamp: float) -> float:
    """Дает уникальный прогресс для каждой машины.

    Берем time-based движение и добавляем индивидуальный фазовый сдвиг.
    Так машины не едут пачкой и стартуют из разных мест.
    """
    cycle_seconds = 220 + ((vehicle_id % 7) * 17)
    base_progress = (current_timestamp % cycle_seconds) / cycle_seconds
    phase_shift = ((vehicle_id * 37) % 100) / 100
    return (base_progress + phase_shift) % 1.0


def _clamp_position_step(
    previous_point: tuple[float, float] | None,
    target_point: tuple[float, float],
    max_step: float = 0.0012,
) -> tuple[float, float]:
    """Ограничивает рывок между соседними GPS точками.

    max_step в градусах ~ 130м по широте, для 3 секунд тика выглядит естественно.
    """
    if previous_point is None:
        return target_point
    previous_lat, previous_lon = previous_point
    target_lat, target_lon = target_point
    delta_lat = target_lat - previous_lat
    delta_lon = target_lon - previous_lon
    if abs(delta_lat) <= max_step and abs(delta_lon) <= max_step:
        return target_lat, target_lon
    ratio = min(max_step / max(abs(delta_lat), abs(delta_lon)), 1.0)
    return previous_lat + (delta_lat * ratio), previous_lon + (delta_lon * ratio)


def _should_wait_at_traffic_light(vehicle_id: int, current_timestamp: float) -> bool:
    """Иногда имитируем светофор на 1-2 тика.

    Выходит редкая короткая остановка, выглядит как обычный городской трафик.
    """
    traffic_phase = int((current_timestamp + (vehicle_id * 13)) / 3)
    return traffic_phase % (TRAFFIC_LIGHT_CYCLE_SECONDS // 3) in {0, 1}


def _get_right_angle_turn(vehicle_id: int, current_timestamp: float) -> int:
    """Редко добавляем поворот на 90 градусов.

    Возвращаем:
    0 — едем как есть
    1 — поворот вправо
    -1 — поворот влево
    """
    turn_phase = int((current_timestamp + (vehicle_id * 31)) / 3)
    cycle_position = turn_phase % (U_TURN_CYCLE_SECONDS // 3)
    if cycle_position in {0, 1}:
        return 1
    if cycle_position in {2, 3}:
        return -1
    return 0


def _next_speed(
    previous_speed: float,
    *,
    should_stop: bool,
    max_delta: float = 8.0,
) -> float:
    """Плавно меняем скорость без резких скачков."""
    if should_stop:
        target_speed = random.uniform(0.0, 4.0)
    else:
        target_speed = random.uniform(28.0, 64.0)
    speed_delta = target_speed - previous_speed
    if speed_delta > max_delta:
        return previous_speed + max_delta
    if speed_delta < -max_delta:
        return previous_speed - max_delta
    return max(0.0, target_speed)


@shared_task(bind=True, autoretry_for=(requests.RequestException,), retry_backoff=True, max_retries=5)
def post_critical_webhook(self, event_id: int) -> None:
    """Отправляет критичный инцидент во внешний webhook с retry."""
    webhook_url = str(getattr(settings, "WEBHOOK_URL", "")).strip()
    if not webhook_url or "replace-me" in webhook_url:
        logger.info("Skipping critical webhook: WEBHOOK_URL is not configured")
        return
    event = (
        FleetEvent.objects.select_related("vehicle", "incident")
        .filter(id=event_id)
        .first()
    )
    if event is None:
        return

    payload = {
        "event_id": event.id,
        "device_id": event.vehicle.device_id,
        "event_type": event.event_type,
        "severity": event.severity,
        "timestamp": event.timestamp.isoformat(),
        "lat": event.lat,
        "lon": event.lon,
        "incident_count": event.incident.count if event.incident else 1,
    }
    logger.info("Sending critical webhook for event_id=%s", event.id)
    response = requests.post(webhook_url, json=payload, timeout=10)
    response.raise_for_status()
    logger.info("Critical webhook delivered event_id=%s", event.id)


@shared_task(bind=True, autoretry_for=(Exception,), retry_backoff=True, max_retries=3)
def simulate_fleet_tick(self) -> None:
    """Генерирует один тик симулятора парка по маршрутам Алматы.

    Мы не тянем внешний роутинг движок, чтобы не усложнять MVP.
    Вместо этого есть набор реалистичных уличных треков и движение по ним.
    """
    from apps.fleet.services.ingest import (
        ingest_event,
        ingest_gps,
        mark_offline_vehicles,
        publish_realtime_message,
    )

    now = timezone.now()
    vehicles = list(Vehicle.objects.filter(is_online=True).order_by("id"))
    if not vehicles:
        return
    gps_batch_updates: list[dict[str, object]] = []
    latest_gps_by_device: dict[str, tuple[float, float]] = {}
    for vehicle in vehicles:
        route = ALMATY_ROUTES[vehicle.id % len(ALMATY_ROUTES)]
        cycle_progress = _build_vehicle_progress(vehicle.id, now.timestamp())
        if vehicle.id % 2 == 0:
            cycle_progress = 1.0 - cycle_progress
        target_lat, target_lon = _interpolate_route_point(route, cycle_progress)
        previous_gps = vehicle.gps_points.order_by("-timestamp").first()
        lat, lon = _clamp_position_step(
            (previous_gps.lat, previous_gps.lon) if previous_gps else None,
            (target_lat, target_lon),
        )
        jitter_lat = random.uniform(-0.00018, 0.00018)
        jitter_lon = random.uniform(-0.00018, 0.00018)
        next_progress = (cycle_progress + 0.010) % 1.0
        next_lat, next_lon = _interpolate_route_point(route, next_progress)
        heading = _calculate_heading((lat, lon), (next_lat, next_lon))
        if (turn_direction := _get_right_angle_turn(vehicle.id, now.timestamp())) != 0:
            heading = (heading + (90 * turn_direction)) % 360
        previous_speed = previous_gps.speed_kph if previous_gps else random.uniform(20.0, 45.0)
        speed_kph = _next_speed(
            previous_speed,
            should_stop=_should_wait_at_traffic_light(vehicle.id, now.timestamp()),
        )
        actual_lat = lat + jitter_lat
        actual_lon = lon + jitter_lon
        ingest_gps(
            device_id=vehicle.device_id,
            lat=actual_lat,
            lon=actual_lon,
            speed_kph=speed_kph,
            heading=heading,
            timestamp=now,
            publish_realtime=False,
        )
        latest_gps_by_device[vehicle.device_id] = (actual_lat, actual_lon)
        gps_batch_updates.append(
            {
                "device_id": vehicle.device_id,
                "lat": actual_lat,
                "lon": actual_lon,
                "speed_kph": speed_kph,
                "heading": heading,
                "timestamp": now.isoformat(),
            }
        )
    publish_realtime_message({"type": "gps_batch", "updates": gps_batch_updates})
    if random.randint(1, 15) <= 1:
        vehicle = random.choice(vehicles)
        latest_coordinates = latest_gps_by_device.get(vehicle.device_id)
        if latest_coordinates:
            event_lat, event_lon = latest_coordinates
        else:
            latest_gps_point = vehicle.gps_points.order_by("-timestamp").first()
            event_lat = latest_gps_point.lat if latest_gps_point else 43.238949
            event_lon = latest_gps_point.lon if latest_gps_point else 76.889709
        ingest_event(
            device_id=vehicle.device_id,
            event_type=random.choice(EVENT_TYPES),
            severity=random.choice(SEVERITIES),
            lat=event_lat,
            lon=event_lon,
            timestamp=now,
            raw_payload={"source": "simulator"},
        )
    close_stale_incidents()
    mark_offline_vehicles()
