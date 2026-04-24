from datetime import timedelta

from django.db.models import Q
from django.utils import timezone

from apps.fleet.models import EventIncident, FleetEvent, Severity, Vehicle

SEVERITY_ORDER: dict[str, int] = {
    Severity.LOW: 1,
    Severity.MEDIUM: 2,
    Severity.CRITICAL: 3,
}


def should_replace_severity(current: str, new: str) -> bool:
    return SEVERITY_ORDER[new] > SEVERITY_ORDER[current]


def build_group_key(*, vehicle_id: int, event_type: str, lat: float, lon: float) -> str:
    rounded_lat = round(lat, 3)
    rounded_lon = round(lon, 3)
    return f"{vehicle_id}:{event_type}:{rounded_lat}:{rounded_lon}"


def resolve_incident_for_event(
    *,
    vehicle: Vehicle,
    event_type: str,
    severity: str,
    event_timestamp,
    dedup_group_key: str,
    dedup_window_seconds: int = 60,
) -> EventIncident:
    window_start = event_timestamp - timedelta(seconds=dedup_window_seconds)
    incident = (
        EventIncident.objects.filter(
            Q(closed_at__isnull=True), vehicle=vehicle, event_type=event_type
        )
        .filter(last_event_at__gte=window_start)
        .order_by("-last_event_at")
        .first()
    )
    if incident is None:
        return EventIncident.objects.create(
            vehicle=vehicle,
            event_type=event_type,
            dedup_group_key=dedup_group_key,
            opened_at=event_timestamp,
            max_severity=severity,
            last_event_at=event_timestamp,
            count=1,
        )

    incident.count += 1
    incident.last_event_at = event_timestamp
    if should_replace_severity(incident.max_severity, severity):
        incident.max_severity = severity
    incident.save(update_fields=["count", "last_event_at", "max_severity"])
    return incident


def close_stale_incidents(*, quiet_period_minutes: int = 3) -> int:
    threshold = timezone.now() - timedelta(minutes=quiet_period_minutes)
    stale_incidents = EventIncident.objects.filter(
        closed_at__isnull=True, last_event_at__lt=threshold
    )
    return stale_incidents.update(closed_at=timezone.now())
