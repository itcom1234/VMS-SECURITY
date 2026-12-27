"""
VMS AI worker — stub anomaly scores plus local recording indexer.
Visual search uses clothing color, hats, and markings. It does not claim identity.
"""

from __future__ import annotations

import asyncio
import os
import random
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI

from app.indexer import poll_and_index

API_URL = os.environ.get("API_INTERNAL_URL", "http://localhost:3001")
WORKER_KEY = os.environ.get("WORKER_API_KEY", "dev-worker-key-change-me")
INTERVAL = float(os.environ.get("SAMPLE_INTERVAL_SEC", "20"))
INDEX_INTERVAL = float(os.environ.get("INDEX_INTERVAL_SEC", "8"))


async def poll_and_score(client: httpx.AsyncClient) -> None:
    headers = {"X-Worker-Key": WORKER_KEY}
    try:
        res = await client.get(f"{API_URL}/worker/cameras", headers=headers, timeout=10)
        res.raise_for_status()
        cameras = res.json()
    except Exception as exc:
        print(f"[worker] camera fetch failed: {exc}")
        return

    for cam in cameras:
        if not cam.get("aiEnabled"):
            continue
        score = round(random.uniform(0.35, 0.95), 3)
        labels = ["stub_motion", "stub_object"] if score > 0.6 else ["normal"]
        payload = {
            "cameraId": cam["id"],
            "score": score,
            "labels": labels,
            "message": "Stub inference — replace with ONNX frame scorer",
            "snapshotRef": f"stub://{cam.get('mtxPath', cam['id'])}",
        }
        try:
            r = await client.post(
                f"{API_URL}/worker/alerts",
                headers=headers,
                json=payload,
                timeout=10,
            )
            r.raise_for_status()
            body = r.json()
            if body.get("suppressed"):
                print(f"[worker] {cam['name']}: score {score} below threshold")
            else:
                print(f"[worker] alert for {cam['name']} score={score}")
        except Exception as exc:
            print(f"[worker] alert post failed for {cam.get('name')}: {exc}")


async def scheduler() -> None:
    await asyncio.sleep(5)
    async with httpx.AsyncClient() as client:
        last_index = 0.0
        loop = asyncio.get_event_loop()
        while True:
            await poll_and_score(client)
            now = loop.time()
            if now - last_index >= INDEX_INTERVAL:
                await poll_and_index(client)
                last_index = now
            await asyncio.sleep(INTERVAL)


async def index_loop() -> None:
    await asyncio.sleep(3)
    async with httpx.AsyncClient() as client:
        while True:
            await poll_and_index(client)
            await asyncio.sleep(INDEX_INTERVAL)


@asynccontextmanager
async def lifespan(_: FastAPI):
    score_task = asyncio.create_task(scheduler())
    index_task = asyncio.create_task(index_loop())
    yield
    score_task.cancel()
    index_task.cancel()


app = FastAPI(title="VMS AI Worker", version="0.2.0", lifespan=lifespan)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "mode": "stub+indexer",
        "onnx": "not_loaded",
        "identity": False,
    }
