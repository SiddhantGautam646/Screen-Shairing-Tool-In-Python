from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from typing import Dict, Set
import json

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

rooms: Dict[str, Set[WebSocket]] = {}


async def broadcast(room: str, sender: WebSocket, message: dict):
    targets = rooms.get(room, set())
    for ws in list(targets):
        if ws is sender:
            continue
        try:
            await ws.send_text(json.dumps(message))
        except Exception:
            try:
                await ws.close()
            except Exception:
                pass
            targets.discard(ws)


@app.get("/")
def root():
    return {"ok": True, "msg": "Signaling server running"}


@app.websocket("/")
async def ws_entry(ws: WebSocket):
    await ws.accept()
    joined_room = None
    try:
        while True:
            data = await ws.receive_text()
            msg = json.loads(data)
            typ = msg.get("type")
            room = msg.get("room")

            if typ == "join":
                joined_room = room
                rooms.setdefault(room, set()).add(ws)
            elif typ in {"request-share", "offer", "answer", "ice"}:
                await broadcast(room, ws, {"type": typ, "payload": msg.get("payload")})
    except WebSocketDisconnect:
        pass
    finally:
        if joined_room and ws in rooms.get(joined_room, set()):
            rooms[joined_room].discard(ws)
            if not rooms[joined_room]:
                rooms.pop(joined_room, None)
