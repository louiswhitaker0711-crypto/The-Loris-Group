"""A new week starts from the usual week (the Owner, 14 Dec 2026): a one-off
from last week (someone covering, a moved day) isn't repeated."""
import asyncio
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from mongomock_motor import AsyncMongoMockClient  # noqa: E402

from routes import agenda  # noqa: E402


def _week(we, morning_tue, coaching_day, topic="Topic"):
    cells = [{"day": d, "presenter": "Example Owner", "topic": topic} for d in range(5)]
    cells[1]["presenter"] = morning_tue
    return {"office_id": "o1", "week_ending": we, "rows": [
        {"label": "Morning Meeting", "cells": cells},
        {"label": "Product Coaching", "cells": [{"day": coaching_day, "presenter": "Example Owner"}]},
    ]}


def test_one_offs_from_last_week_drop_out(monkeypatch):
    db = AsyncMongoMockClient()["t"]
    monkeypatch.setattr(agenda, "db", db)

    async def go():
        await db.weekly_agendas.insert_many([
            _week("2026-12-13", "Example Cover", 2),   # last week: covered, coaching moved
            _week("2026-12-06", "Example Owner", 0),
            _week("2026-11-29", "Example Owner", 0),
            _week("2026-11-22", "Example Owner", 0),
        ])
        return await agenda.usual_week_frame("o1", "2026-12-20")

    rows = {r["label"]: r for r in asyncio.run(go())}
    morning = rows["Morning Meeting"]["cells"]
    assert morning[1]["presenter"] == "Example Owner"
    assert all(c["topic"] == "" and c["run"] == "" for c in morning)
    coaching = rows["Product Coaching"]["cells"]
    assert coaching[0]["presenter"] == "Example Owner"
    assert coaching[2]["presenter"] == ""


def test_a_tie_goes_to_the_most_recent():
    assert agenda._usual(["new", "old"]) == "new"
    assert agenda._usual(["", "A", "A"]) == "A"


def test_no_history_means_no_frame(monkeypatch):
    monkeypatch.setattr(agenda, "db", AsyncMongoMockClient()["t"])
    assert asyncio.run(agenda.usual_week_frame("o1", "2026-12-20")) is None
