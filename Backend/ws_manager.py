"""
Simple WebSocket connection manager with channel-based broadcasting.
"""
from typing import Dict, Set, Any
from starlette.websockets import WebSocket
import asyncio
import json


class WSManager:
    def __init__(self):
        self.channels: Dict[str, Set[WebSocket]] = {}
        self.lock = asyncio.Lock()

    async def connect(self, websocket: WebSocket, channel: str):
        await websocket.accept()
        async with self.lock:
            self.channels.setdefault(channel, set()).add(websocket)

    async def disconnect(self, websocket: WebSocket, channel: str):
        async with self.lock:
            if channel in self.channels:
                self.channels[channel].discard(websocket)
                if not self.channels[channel]:
                    del self.channels[channel]

    async def broadcast(self, channel: str, message: Any):
        data = message if isinstance(message, str) else json.dumps(message)
        async with self.lock:
            targets = list(self.channels.get(channel, set()))
        for ws in targets:
            try:
                await ws.send_text(data)
            except Exception:
                try:
                    await ws.close()
                except Exception:
                    pass
                await self.disconnect(ws, channel)


ws_manager = WSManager()


