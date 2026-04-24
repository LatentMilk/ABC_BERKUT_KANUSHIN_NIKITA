from rest_framework import serializers

from apps.fleet.models import EventIncident, FleetEvent, GpsPoint, Vehicle


class VehicleSerializer(serializers.ModelSerializer):
    class Meta:
        model = Vehicle
        fields = [
            "id",
            "device_id",
            "license_plate",
            "driver_name",
            "last_seen_at",
            "is_online",
        ]
        read_only_fields = fields


class GpsPointIngestSerializer(serializers.Serializer):
    device_id = serializers.CharField(max_length=64)
    timestamp = serializers.DateTimeField()
    lat = serializers.FloatField()
    lon = serializers.FloatField()
    speed_kph = serializers.FloatField()
    heading = serializers.FloatField()


class EventIngestSerializer(serializers.Serializer):
    device_id = serializers.CharField(max_length=64)
    event_type = serializers.ChoiceField(choices=FleetEvent._meta.get_field("event_type").choices)
    severity = serializers.ChoiceField(choices=FleetEvent._meta.get_field("severity").choices)
    timestamp = serializers.DateTimeField()
    lat = serializers.FloatField()
    lon = serializers.FloatField()
    raw_payload = serializers.JSONField(required=False)


class FleetEventSerializer(serializers.ModelSerializer):
    vehicle = VehicleSerializer()
    incident_count = serializers.IntegerField(source="incident.count", read_only=True)

    class Meta:
        model = FleetEvent
        fields = [
            "id",
            "vehicle",
            "event_type",
            "severity",
            "timestamp",
            "lat",
            "lon",
            "dedup_group_key",
            "incident_count",
        ]
        read_only_fields = fields


class EventIncidentSerializer(serializers.ModelSerializer):
    vehicle = VehicleSerializer()

    class Meta:
        model = EventIncident
        fields = "__all__"
        read_only_fields = (
            "id",
            "vehicle",
            "event_type",
            "dedup_group_key",
            "opened_at",
            "closed_at",
            "count",
            "max_severity",
            "last_event_at",
        )


class GpsPointSerializer(serializers.ModelSerializer):
    class Meta:
        model = GpsPoint
        fields = "__all__"
        read_only_fields = (
            "id",
            "vehicle",
            "timestamp",
            "lat",
            "lon",
            "speed_kph",
            "heading",
        )
