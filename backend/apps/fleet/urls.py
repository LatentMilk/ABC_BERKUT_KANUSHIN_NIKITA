from django.urls import path

from apps.fleet.api.views import (
    EventListView,
    IngestEventView,
    IngestGpsView,
    VehicleDetailView,
    VehicleListView,
    dashboard_view,
    snapshot_view,
    simulate_tick_view,
)

urlpatterns = [
    path("ingest/gps", IngestGpsView.as_view()),
    path("ingest/event", IngestEventView.as_view()),
    path("events", EventListView.as_view()),
    path("vehicles", VehicleListView.as_view()),
    path("vehicles/<str:device_id>", VehicleDetailView.as_view()),
    path("snapshot", snapshot_view),
    path("dashboard", dashboard_view),
    path("simulate/tick", simulate_tick_view),
]
