from django.db import models
from django.utils import timezone


class EventType(models.TextChoices):
    DROWSINESS = "DROWSINESS", "Drowsiness"
    SPEEDING = "SPEEDING", "Speeding"
    HARSH_BRAKING = "HARSH_BRAKING", "Harsh braking"
    COLLISION_WARNING = "COLLISION_WARNING", "Collision warning"


class Severity(models.TextChoices):
    LOW = "LOW", "Low"
    MEDIUM = "MEDIUM", "Medium"
    CRITICAL = "CRITICAL", "Critical"


class Vehicle(models.Model):
    device_id = models.CharField(max_length=64, unique=True)
    license_plate = models.CharField(max_length=20, unique=True)
    driver_name = models.CharField(max_length=128)
    last_seen_at = models.DateTimeField(default=timezone.now)
    is_online = models.BooleanField(default=True)

    def __str__(self) -> str:
        return f"{self.license_plate} ({self.device_id})"


class GpsPoint(models.Model):
    vehicle = models.ForeignKey(Vehicle, on_delete=models.CASCADE, related_name="gps_points")
    timestamp = models.DateTimeField()
    lat = models.FloatField()
    lon = models.FloatField()
    speed_kph = models.FloatField()
    heading = models.FloatField()

    class Meta:
        indexes = [
            models.Index(fields=["vehicle", "-timestamp"]),
        ]


class EventIncident(models.Model):
    vehicle = models.ForeignKey(Vehicle, on_delete=models.CASCADE, related_name="incidents")
    event_type = models.CharField(max_length=32, choices=EventType.choices)
    dedup_group_key = models.CharField(max_length=128, db_index=True)
    opened_at = models.DateTimeField()
    closed_at = models.DateTimeField(null=True, blank=True)
    count = models.PositiveIntegerField(default=1)
    max_severity = models.CharField(max_length=16, choices=Severity.choices)
    last_event_at = models.DateTimeField()

    class Meta:
        indexes = [
            models.Index(fields=["vehicle", "event_type", "-last_event_at"]),
            models.Index(fields=["dedup_group_key", "-last_event_at"]),
        ]


class FleetEvent(models.Model):
    vehicle = models.ForeignKey(Vehicle, on_delete=models.CASCADE, related_name="events")
    event_type = models.CharField(max_length=32, choices=EventType.choices)
    severity = models.CharField(max_length=16, choices=Severity.choices)
    timestamp = models.DateTimeField()
    lat = models.FloatField()
    lon = models.FloatField()
    dedup_group_key = models.CharField(max_length=128, db_index=True)
    incident = models.ForeignKey(
        EventIncident,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="events",
    )
    raw_payload = models.JSONField(default=dict)

    class Meta:
        indexes = [
            models.Index(fields=["-timestamp"]),
            models.Index(fields=["vehicle", "event_type", "-timestamp"]),
            models.Index(fields=["severity", "-timestamp"]),
        ]
