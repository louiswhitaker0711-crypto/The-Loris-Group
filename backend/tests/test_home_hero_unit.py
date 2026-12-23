"""routes/home_hero.py: the sunrise hero's week, numbers and 200 LW split."""
import asyncio
import sys
from datetime import datetime, timedelta
from pathlib import Path

from bson import ObjectId
from mongomock_motor import AsyncMongoMockClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import routes.home_hero as hh  # noqa: E402
from core.app_time import APP_TZ  # noqa: E402


def test_hero_week_numbers_and_first_gen_teams(monkeypatch):
    database = AsyncMongoMockClient()["t"]
    monkeypatch.setattr(hh, "db", database)
    owner, lead, ba, own_ba, visitor = (ObjectId() for _ in range(5))
    user = {"id": str(ba), "name": "Example Person", "role": "trainee", "office_id": "o1"}

    async def fake_user(_r):
        return user
    monkeypatch.setattr(hh, "get_current_user", fake_user)
    now = datetime.now(APP_TZ)
    we = hh._week_ending(now)
    today = now.date().isoformat()
    day = lambda n: {"status": "in", "over30": n, "under30": 0}  # noqa: E731

    async def run():
        await database.users.insert_many([
            {"_id": owner, "name": "Owner Person", "role": "admin", "office_id": "o1"},
            {"_id": lead, "name": "Lead Person", "role": "leader", "office_id": "o1", "reports_to": str(owner),
             "team_name": "Example Team", "team_colors": {"primary": "#123456"}},
            {"_id": ba, "name": "Example Person", "role": "trainee", "office_id": "o1", "reports_to": str(lead)},
            {"_id": own_ba, "name": "Other Person", "role": "trainee", "office_id": "o1", "reports_to": str(owner)},
            {"_id": visitor, "name": "Visitor Person", "role": "leader", "office_id": "o1", "is_visitor": True},
        ])
        await database.bells_entries.insert_many([
            {"office_id": "o1", "week_ending": we, "user_id": str(ba), "weekly_goal": 20, "days": [day(3), day(2)]},
            {"office_id": "o1", "week_ending": we, "user_id": str(lead), "days": [day(4)]},
            {"office_id": "o1", "week_ending": we, "user_id": str(own_ba), "days": [day(1)]},
            {"office_id": "o1", "week_ending": we, "user_id": str(visitor), "days": [day(9)]},
        ])
        await database.sector_days.insert_one({"user_id": str(ba), "date": today,
                                               "breakdown": {"doors": 100, "spoken": 60, "pitched": 20, "closed": 10}})
        out = await hh.home_hero(None)
        assert out["first_name"] == "Example"
        assert out["week"] == {"sign_ups": 5, "goal": 20}
        assert out["numbers"] == {"doors": 100, "spoken": 60, "pitched": 20, "closed": 10}
        assert out["per_day"]["spoken"] == 60
        assert out["field_days"] == 1 and out["per_day"]["doors"] == 100 and out["per_day"]["sign_ups"] == 5
        assert out["office"]["sales"] == 10 and out["office"]["goal"] == 200
        teams = {t["name"]: t for t in out["office"]["teams"]}
        assert teams["Example Team"]["sales"] == 9 and teams["Example Team"]["colour"] == "#123456"
        assert teams[hh.ORG_NAME]["sales"] == 1
        assert out["win"]["name"] == "Lead" and out["win"]["text"].startswith("4 sign-ups")
    asyncio.run(run())
