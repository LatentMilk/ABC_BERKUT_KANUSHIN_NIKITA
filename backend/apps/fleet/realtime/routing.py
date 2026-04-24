from django.urls import path

from apps.fleet.realtime.consumers import FleetLiveConsumer

websocket_urlpatterns = [
    path("ws/fleet/live", FleetLiveConsumer.as_asgi()),
]
