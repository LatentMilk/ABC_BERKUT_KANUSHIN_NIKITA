from datetime import timedelta

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.db import transaction
from django.utils import timezone

from apps.fleet.models import FleetEvent, GpsPoint, Vehicle
from apps.fleet.services.dedup import build_group_key, resolve_incident_for_event

GPS_BROADCAST_INTERVAL_SECONDS = 1.2
_last_gps_broadcast_by_device: dict[str, float] = {}


def publish_realtime_message(message: dict[str, object]) -> None:
    channel_layer = get_channel_layer()
    async_to_sync(channel_layer.group_send)(
        "fleet.live",
        {"type": "fleet.message", "payload": message},
    )


def should_publish_gps_update(*, device_id: str, timestamp) -> bool:
    """Ограничиваем частоту ws gps сообщений на одну машину.

    Все точки все равно пишем в БД, просто realtime канал разгружаем.
    """
    current_timestamp = timestamp.timestamp()
    last_timestamp = _last_gps_broadcast_by_device.get(device_id)
    if last_timestamp is None:
        _last_gps_broadcast_by_device[device_id] = current_timestamp
        return True
    if (current_timestamp - last_timestamp) < GPS_BROADCAST_INTERVAL_SECONDS:
        return False
    _last_gps_broadcast_by_device[device_id] = current_timestamp
    return True


@transaction.atomic
def ingest_gps(
    *,
    device_id: str,
    lat: float,
    lon: float,
    speed_kph: float,
    heading: float,
    timestamp,
    publish_realtime: bool = True,
) -> GpsPoint:
    vehicle = Vehicle.objects.select_for_update().get(device_id=device_id)
    gps_point = GpsPoint.objects.create(
        vehicle=vehicle,
        lat=lat,
        lon=lon,
        speed_kph=speed_kph,
        heading=heading,
        timestamp=timestamp,
    )
    vehicle.last_seen_at = timestamp
    vehicle.is_online = True
    vehicle.save(update_fields=["last_seen_at", "is_online"])
    if publish_realtime and should_publish_gps_update(device_id=vehicle.device_id, timestamp=timestamp):
        publish_realtime_message(
            {
                "type": "gps_update",
                "device_id": vehicle.device_id,
                "lat": lat,
                "lon": lon,
                "speed_kph": speed_kph,
                "heading": heading,
                "timestamp": timestamp.isoformat(),
            }
        )
    return gps_point


@transaction.atomic
def ingest_event(
    *,
    device_id: str,
    event_type: str,
    severity: str,
    lat: float,
    lon: float,
    timestamp,
    raw_payload: dict[str, object] | None = None,
) -> FleetEvent:
    vehicle = Vehicle.objects.select_for_update().get(device_id=device_id)
    dedup_group_key = build_group_key(
        vehicle_id=vehicle.id,
        event_type=event_type,
        lat=lat,
        lon=lon,
    )
    incident = resolve_incident_for_event(
        vehicle=vehicle,
        event_type=event_type,
        severity=severity,
        event_timestamp=timestamp,
        dedup_group_key=dedup_group_key,
    )
    event = FleetEvent.objects.create(
        vehicle=vehicle,
        event_type=event_type,
        severity=severity,
        timestamp=timestamp,
        lat=lat,
        lon=lon,
        dedup_group_key=dedup_group_key,
        incident=incident,
        raw_payload=raw_payload or {},
    )
    publish_realtime_message(
        {
            "type": "event_created",
            "event_id": event.id,
            "device_id": vehicle.device_id,
            "event_type": event_type,
            "severity": severity,
            "lat": lat,
            "lon": lon,
            "timestamp": timestamp.isoformat(),
            "incident_count": incident.count,
        }
    )
    if severity == "CRITICAL":
        from apps.fleet.tasks import post_critical_webhook

        post_critical_webhook.delay(event.id)
    return event


def mark_offline_vehicles(*, offline_after_seconds: int = 15) -> int:
    offline_threshold = timezone.now() - timedelta(seconds=offline_after_seconds)
    queryset = Vehicle.objects.filter(last_seen_at__lt=offline_threshold, is_online=True)
    updated_count = queryset.update(is_online=False)
    return updated_count
