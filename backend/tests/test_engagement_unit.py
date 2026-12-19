"""routes/engagement.py: quick questions waiting in Needs you, COD seen this
week, and the Weekly Review usage counts."""
import asyncio
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from bson import ObjectId
from fastapi import HTTPException
from mongomock_motor import AsyncMongoMockClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import routes.engagement as eng  # noqa: E402
from core.app_time import APP_TZ  # noqa: E402


def _setup(monkeypatch, user):
    database = AsyncMongoMockClient()["t"]
    monkeypatch.setattr(eng, "db", database)

    async def fake_user(_req):
        return user
    monkeypatch.setattr(eng, "get_current_user", fake_user)
    return database


def test_me_lists_focus_and_opened_impacts_until_passed(monkeypatch):
    uid = ObjectId()
    user = {"id": str(uid), "name": "Example Person", "role": "trainee", "office_id": "o1"}
    database = _setup(monkeypatch, user)
    mon, sun = eng._week(None)
    now = datetime.now(timezone.utc).isoformat()

    async def run():
        await database.coaching_impacts.insert_many([{"id": "i1", "title": "Tonality"}, {"id": "i2", "title": "Posture"}])
        await database.cod_focus.insert_one({"user_id": str(uid), "week_ending": sun, "module_id": "m1", "topic": "The close"})
        await database.cod_observations.insert_one({"user_id": str(uid), "date": mon, "by_name": "Coach", "module_id": "m1"})
        await eng.impact_opened("i1", None)
        await eng.impact_opened("i2", None)
        await database.coaching_impact_quiz_passes.insert_one({"user_id": str(uid), "impact_id": "i2", "passed": True, "passed_at": now})
        out = await eng.my_engagement(None)
        assert out["cod_seen_week"] == 1
        kinds = [(q["kind"], q["id"]) for q in out["quizzes"]]
        assert kinds == [("focus", "m1"), ("impact", "i1")]
        await database.module_progress.insert_one({"user_id": str(uid), "module_id": "m1", "quiz_passed": True})
        out = await eng.my_engagement(None)
        assert [q["id"] for q in out["quizzes"]] == ["i1"]
    asyncio.run(run())


def test_usage_counts_and_guard(monkeypatch):
    admin = {"id": "a", "role": "admin", "office_id": "o1"}
    database = _setup(monkeypatch, admin)
    mon, sun = eng._week(None)
    ba, coach = ObjectId(), ObjectId()
    now = datetime.now(timezone.utc).isoformat()

    async def run():
        await database.users.insert_many([
            {"_id": ba, "name": "Example BA", "role": "trainee", "office_id": "o1"},
            {"_id": coach, "name": "Example Coach", "role": "leader", "office_id": "o1"},
            {"_id": ObjectId(), "name": "Quiet Person", "role": "trainee", "office_id": "o1"},
        ])
        await database.sector_days.insert_one({"user_id": str(ba), "date": mon, "setup": {"cod_module_id": "m1"}})
        await database.cod_observations.insert_one({"user_id": str(ba), "date": mon, "by_id": str(coach)})
        await database.module_progress.insert_one({"target_user_id": str(ba), "module_id": "m1",
                                                   "quiz_passed_at": now, "ladder_dates": {"know": mon}})
        await database.coaching_impact_reads.insert_one({"user_id": str(coach), "impact_id": "i1", "opened_at": now})
        out = await eng.office_usage(None)
        rows = {r["name"]: r for r in out["people"]}
        assert rows["Example BA"]["cod_picked"] == 1 and rows["Example BA"]["cod_seen"] == 1
        assert rows["Example BA"]["quizzes"] == 1 and rows["Example BA"]["rungs"] == 1
        assert rows["Example Coach"]["cod_marked"] == 1 and rows["Example Coach"]["impacts_read"] == 1
        assert out["nobody"] == ["Quiet Person"]
    asyncio.run(run())

    monkeypatch.setattr(eng, "get_current_user", lambda _r: _coro({"id": "b", "role": "trainee", "office_id": "o1"}))
    with pytest.raises(HTTPException):
        asyncio.run(eng.office_usage(None))


async def _coro(v):
    return v
