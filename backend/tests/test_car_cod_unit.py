"""COD in the car (core/car_cod.py): who's learning today and who leads their hop."""
import asyncio
import sys
from datetime import datetime
from pathlib import Path

import pytest
from bson import ObjectId
from mongomock_motor import AsyncMongoMockClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import database  # noqa: E402
from core import car_cod  # noqa: E402
from core import cod_calendar as cal  # noqa: E402
from core.app_time import APP_TZ  # noqa: E402
from tests.test_cod_ticks_calendar_unit import MODS  # noqa: E402


def _run(coro):
    return asyncio.new_event_loop().run_until_complete(coro)


@pytest.fixture
def mdb(monkeypatch):
    db = AsyncMongoMockClient()["car_cod_test"]
    monkeypatch.setattr(database, "db", db)
    return db


def _ids():
    return [str(ObjectId()) for _ in range(4)]


async def _setup(db, shadow=False, leader_is_new_start=False):
    s2, lead, ns, other = _ids()
    today = datetime.now(APP_TZ).date()
    for uid, name in ((s2, "Example Stage Two"), (lead, "Example Leader"), (ns, "Example New Start"), (other, "Example Other")):
        await db.users.insert_one({"_id": ObjectId(uid), "name": name, "office_id": "o1", "role": "trainee"})
    await db.cod_calendars.insert_one({"user_id": s2, "office_id": "o1", "days": cal.build_days(today, MODS)})
    if leader_is_new_start:
        await db.new_hires.insert_one({"id": "h-lead", "trainee_user_id": lead, "active": True, "current_day": 5, "office_id": "o1"})
    await db.sectors.insert_one({"office_id": "o1", "date": today.isoformat(), "leader_id": other,
                                 "member_ids": [s2, lead, ns, other],
                                 "hops": [{"colour": "red", "member_ids": [s2, lead], "shadow_ids": [lead] if shadow else []},
                                          {"colour": "blue", "member_ids": [ns, other]}]})
    return s2, lead, today.isoformat()


def test_hop_leader_gets_the_stage2_learner(mdb):
    async def go():
        s2, lead, on = await _setup(mdb)
        lr = await car_cod.learner(s2, on)
        assert lr["stage"] == 2 and lr["day"] == 9 and lr["content"]["title"].startswith("Close Variations")
        by = await car_cod.todays_learners("o1", on)
        assert [r["user_id"] for r in by[lead]] == [s2]
        assert s2 not in by  # nobody on their hop is learning
        assert await car_cod.leads_hop(lead, s2, "o1")
    _run(go())


def test_shadows_and_new_starts_dont_lead(mdb):
    async def go():
        s2, lead, on = await _setup(mdb, shadow=True)
        assert lead not in await car_cod.todays_learners("o1", on)
    _run(go())

    async def go2():
        s2, lead, on = await _setup(mdb, leader_is_new_start=True)
        assert not await car_cod.leads_hop(lead, s2, "o1")
    _run(go2())


def test_push_once_a_day(mdb, monkeypatch):
    sent = []

    async def fake_push(uid, title, body, data=None):
        sent.append((uid, title, body, data))

    import core.push
    monkeypatch.setattr(core.push, "send_push_to_user", fake_push)

    async def go():
        s2, lead, on = await _setup(mdb)
        assert await car_cod.car_push_tick() == 1
        assert await car_cod.car_push_tick() == 0
        assert await car_cod.drive_home_tick() == 1
        return lead
    lead = _run(go())
    assert sent[0][0] == lead and "Teach Example Day 9" in sent[0][2] and sent[0][3]["url"] == "/car-cod"
    assert sent[1][3]["url"] == "/car-cod?home=1"
