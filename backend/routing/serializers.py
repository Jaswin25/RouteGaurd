"""DRF serializers for RouteGuard API validation."""

from __future__ import annotations

from datetime import timezone
from rest_framework import serializers


class CoordinateSerializer(serializers.Serializer):
    latitude = serializers.FloatField(min_value=-90.0, max_value=90.0)
    longitude = serializers.FloatField(min_value=-180.0, max_value=180.0)
    label = serializers.CharField(required=False, allow_blank=True, max_length=255)


class RouteRequestSerializer(serializers.Serializer):
    origin = CoordinateSerializer()
    destination = CoordinateSerializer()
    departure_time = serializers.DateTimeField()
    load_weight = serializers.FloatField(min_value=0.0, max_value=250000.0)
    sampling_interval = serializers.ChoiceField(choices=[10, 25, 50], default=25)

    def validate_departure_time(self, value):
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value

    def validate(self, attrs):
        origin = attrs["origin"]
        dest = attrs["destination"]
        if (
            abs(origin["latitude"] - dest["latitude"]) < 1e-4
            and abs(origin["longitude"] - dest["longitude"]) < 1e-4
        ):
            raise serializers.ValidationError(
                "Origin and destination must be at least slightly separated."
            )
        return attrs


class HeatmapRequestSerializer(serializers.Serializer):
    route_geometries = serializers.ListField(
        child=serializers.ListField(
            child=serializers.ListField(
                child=serializers.FloatField(),
                min_length=2,
                max_length=2,
            ),
            min_length=2,
        ),
        min_length=1,
        max_length=5,
    )
    reference_time = serializers.DateTimeField()
    load_weight = serializers.FloatField(min_value=0.0, max_value=250000.0)
    hours = serializers.IntegerField(min_value=1, max_value=48, default=48)

    def validate_reference_time(self, value):
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value
