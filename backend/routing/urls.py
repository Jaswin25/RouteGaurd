"""URL routing for the RouteGuard API."""

from django.urls import path

from routing.views import (
    GeocodeView,
    HealthCheckView,
    RoutesEvaluationView,
    WeatherHeatmapView,
)

urlpatterns = [
    path("health/", HealthCheckView.as_view(), name="health-check"),
    path("geocode/", GeocodeView.as_view(), name="geocode"),
    path("routes/", RoutesEvaluationView.as_view(), name="routes-evaluate"),
    path("heatmap/", WeatherHeatmapView.as_view(), name="weather-heatmap"),
]
