from datetime import timedelta

from django.utils import timezone
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.fleet.api.serializers import (
    EventIngestSerializer,
    FleetEventSerializer,
    GpsPointSerializer,
    GpsPointIngestSerializer,
    VehicleSerializer,
)
from apps.fleet.models import FleetEvent, Vehicle
from apps.fleet.services.ingest import ingest_event, ingest_gps
from apps.fleet.tasks import simulate_fleet_tick

TRACK_POINTS_LIMIT = 30
RECENT_EVENTS_LIMIT = 30


class IngestGpsView(APIView):
    """Принимает GPS точку от симулятора или внешнего источника."""

    def post(self, request: Request) -> Response:
        serializer = GpsPointIngestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        ingest_gps(**serializer.validated_data)
        return Response(status=status.HTTP_202_ACCEPTED)


class IngestEventView(APIView):
    """Принимает событие по машине и кладет в общий поток."""

    def post(self, request: Request) -> Response:
        serializer = EventIngestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        ingest_event(**serializer.validated_data)
        return Response(status=status.HTTP_202_ACCEPTED)


class EventListView(APIView):
    """Возвращает историю событий с фильтрами.

    Поддерживаем фильтрацию по машине, типу, severity и датам.
    """

    def get(self, request: Request) -> Response:
        queryset = FleetEvent.objects.select_related("vehicle", "incident").order_by("-timestamp")
        if since := request.query_params.get("since"):
            queryset = queryset.filter(timestamp__gt=since)
        if device_id := request.query_params.get("device_id"):
            queryset = queryset.filter(vehicle__device_id=device_id)
        if event_type := request.query_params.get("event_type"):
            queryset = queryset.filter(event_type=event_type)
        if severity := request.query_params.get("severity"):
            queryset = queryset.filter(severity=severity)
        if date_from := request.query_params.get("date_from"):
            queryset = queryset.filter(timestamp__gte=date_from)
        if date_to := request.query_params.get("date_to"):
            queryset = queryset.filter(timestamp__lte=date_to)
        serializer = FleetEventSerializer(queryset[:200], many=True)
        return Response(serializer.data)


class VehicleListView(APIView):
    """Список машин для карты и фильтров."""

    def get(self, request: Request) -> Response:
        queryset = Vehicle.objects.order_by("id")
        serializer = VehicleSerializer(queryset, many=True)
        return Response(serializer.data)


class VehicleDetailView(APIView):
    """Карточка выбранной машины: водитель, скорость, последние события."""

    def get(self, request: Request, device_id: str) -> Response:
        vehicle = get_object_or_404(Vehicle, device_id=device_id)
        try:
            events_limit = int(request.query_params.get("events_limit", RECENT_EVENTS_LIMIT))
        except ValueError:
            events_limit = RECENT_EVENTS_LIMIT
        try:
            track_points_limit = int(
                request.query_params.get("track_points_limit", TRACK_POINTS_LIMIT)
            )
        except ValueError:
            track_points_limit = TRACK_POINTS_LIMIT
        events_limit = max(1, min(events_limit, 100))
        track_points_limit = max(1, min(track_points_limit, 100))
        latest_gps = vehicle.gps_points.order_by("-timestamp").first()
        recent_events = (
            FleetEvent.objects.select_related("vehicle", "incident")
            .filter(vehicle=vehicle)
            .order_by("-timestamp")[:events_limit]
        )
        recent_track_points_desc = vehicle.gps_points.order_by("-timestamp")[
            :track_points_limit
        ]
        recent_track_points = list(reversed(list(recent_track_points_desc)))
        return Response(
            {
                "vehicle": VehicleSerializer(vehicle).data,
                "last_speed_kph": latest_gps.speed_kph if latest_gps else 0.0,
                "recent_events": FleetEventSerializer(recent_events, many=True).data,
                "recent_track_points": GpsPointSerializer(recent_track_points, many=True).data,
            }
        )


@api_view(["GET"])
def snapshot_view(request: Request) -> Response:
    """Снимок текущего состояния парка для быстрого старта фронта."""
    last_event = FleetEvent.objects.order_by("-timestamp").first()
    vehicles = list(Vehicle.objects.order_by("id"))
    vehicle_positions: list[dict[str, object]] = []
    last_gps_timestamp: str | None = None
    for vehicle in vehicles:
        latest_gps = vehicle.gps_points.order_by("-timestamp").first()
        if latest_gps is None:
            continue
        if last_gps_timestamp is None or latest_gps.timestamp.isoformat() > last_gps_timestamp:
            last_gps_timestamp = latest_gps.timestamp.isoformat()
        vehicle_positions.append(
            {
                "device_id": vehicle.device_id,
                "lat": latest_gps.lat,
                "lon": latest_gps.lon,
                "speed_kph": latest_gps.speed_kph,
                "heading": latest_gps.heading,
                "timestamp": latest_gps.timestamp.isoformat(),
            }
        )
    return Response(
        {
            "last_event_timestamp": last_event.timestamp.isoformat() if last_event else None,
            "last_gps_timestamp": last_gps_timestamp,
            "vehicles": VehicleSerializer(vehicles, many=True).data,
            "vehicle_positions": vehicle_positions,
            "events": FleetEventSerializer(
                FleetEvent.objects.select_related("vehicle", "incident")
                .order_by("-timestamp")[:100],
                many=True,
            ).data,
        }
    )


@api_view(["GET"])
def dashboard_view(request: Request) -> Response:
    """Агрегаты для плиток на дашборде."""
    now = timezone.now()
    hour_ago = now - timedelta(hours=1)
    day_ago = now - timedelta(days=1)
    online_count = Vehicle.objects.filter(is_online=True).count()
    offline_count = Vehicle.objects.filter(is_online=False).count()
    events_last_hour = FleetEvent.objects.filter(timestamp__gte=hour_ago).count()
    events_last_day = FleetEvent.objects.filter(timestamp__gte=day_ago).count()
    return Response(
        {
            "online_count": online_count,
            "offline_count": offline_count,
            "events_last_hour": events_last_hour,
            "events_last_day": events_last_day,
        }
    )


@api_view(["POST"])
def simulate_tick_view(request: Request) -> Response:
    """Ручной тик симулятора, иногда удобно для отладки."""
    simulate_fleet_tick.delay()
    return Response({"status": "scheduled"}, status=status.HTTP_202_ACCEPTED)
