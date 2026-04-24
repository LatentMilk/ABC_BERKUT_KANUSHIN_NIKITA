import json

from channels.generic.websocket import AsyncWebsocketConsumer


class FleetLiveConsumer(AsyncWebsocketConsumer):
    async def connect(self) -> None:
        await self.channel_layer.group_add("fleet.live", self.channel_name)
        await self.accept()

    async def disconnect(self, close_code: int) -> None:
        await self.channel_layer.group_discard("fleet.live", self.channel_name)

    async def receive(self, text_data: str | None = None, bytes_data: bytes | None = None) -> None:
        if text_data:
            payload = json.loads(text_data)
            if payload.get("type") == "ping":
                await self.send(json.dumps({"type": "pong"}))

    async def fleet_message(self, event: dict[str, object]) -> None:
        await self.send(text_data=json.dumps(event["payload"]))
