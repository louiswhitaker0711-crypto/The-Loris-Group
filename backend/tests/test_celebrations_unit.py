"""GET /celebrations/me (routes/celebrations.py): where someone stands for the
Hub's celebrations: today's sign-ups vs goal, the week's band and breakeven,
their best day and week before now."""
import asyncio
import sys
from datetime import datetime, timedelta
from pathlib import Path

from bson import ObjectId
from mongomock_motor import AsyncMongoMockClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import routes.celebrations as cel  # noqa: E402
from core.app_time import APP_TZ  # noqa: E402
from core.breakeven_alerts import week_ending  # noqa: E402


def _days(vals):
    return [{"over30": v, "under30": 0} for v in vals] + [{}] * (7 - len(vals))


def test_standing(monkeypatch):
    database = AsyncMongoMockClient()["t"]
    monkeypatch.setattr(cel, "db", database)
    uid = ObjectId()
    user = {"_id": uid, "name": "Example Person", "office_id": "o1"}

    async def fake_user(_req):
        return user
    monkeypatch.setattr(cel, "get_current_user", fake_user)

    today = datetime.now(APP_TZ).date()
    idx = today.weekday()
    week = week_ending(today)
    last = (datetime.fromisoformat(week) - timedelta(days=7)).date().isoformat()

    async def setup():
        await database.users.insert_one(user)
        this = [1] * idx + [5]
        await database.bells_entries.insert_one({"user_id": str(uid), "week_ending": week, "days": _days(this)})
        await database.bells_entries.insert_one({"user_id": str(uid), "week_ending": last, "days": _days([4, 3, 2, 1, 0, 2])})
        await database.sector_days.insert_one({"user_id": str(uid), "date": today.isoformat(), "setup": {"goal": 4}})
        return await cel.my_celebrations(None)

    out = asyncio.run(setup())
    assert out["today"] == {"signups": 5, "goal": 4}
    assert out["best"]["day"] == 4          # last week's Monday; today doesn't count
    assert out["best"]["week"] == 12
    assert out["week"]["signups"] == idx + 5
