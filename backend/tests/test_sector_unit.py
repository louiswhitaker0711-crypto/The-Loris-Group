"""Sector set-up and breakdown: the WhatsApp text matches the office's own
layout, inputs are checked, and the next day's KPI suggestion is the step
furthest behind the Law of Averages. Placeholder names only."""
import sys
from pathlib import Path

import pytest
from fastapi import HTTPException

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from routes import sector as sec  # noqa: E402


def test_breakdown_text_matches_the_office_layout():
    rows = [
        {"user_name": "Alex Example", "breakdown": {"doors": 82, "spoken": 57, "pitched": 20, "closed": 17,
         "note": "phone died", "goal": 3, "hit": 1, "proud": "shorten my pitch", "change": "SEE"}},
        {"user_name": "Sam Example", "breakdown": {"doors": 95, "spoken": 64, "pitched": 20, "closed": 13,
         "goal": 5, "hit": 5, "proud": "good intro", "change": "speak to 80"}},
        {"user_name": "Nobody Yet", "breakdown": None},
    ]
    assert sec.breakdown_text(rows, "2026-10-12") == (
        "*Breakdown* Mon 12 Oct\nSector goal: 8 hit: 6\nPA: 3.0 · Scoring: 100%\n\n*Alex*\n82/57/20/17 (phone died)\nGoal: 3 hit: 1\nProud of: shorten my pitch\nChange: SEE"
        "\n\n*Sam*\n95/64/20/13\nGoal: 5 hit: 5🔥\nProud of: good intro\nChange: speak to 80")


def test_setup_text_matches_the_office_layout():
    rows = [{"user_name": "Alex Example", "setup": {"goal": 4, "kpi_metric": "closes", "kpi_target": 20, "focus": "KISS"}},
            {"user_name": "Sam Example", "setup": {"goal": 4, "kpi_metric": "spoken", "kpi_target": 70, "focus": "handling objections"}}]
    assert sec.setup_text(rows, "2026-10-13") == (
        "*SetUp* Tue 13 Oct\n\n*Alex*\nGoal: 4\nKPI: 20 closes\n\nFocus: KISS"
        "\n\n*Sam*\nGoal: 4\nKPI: 70 spoken\n\nFocus: handling objections")


def test_setup_text_adds_learning_teacher_and_example():
    rows = [{"user_name": "Alex Example", "setup": {"goal": 4, "focus": "KISS"},
             "cod": {"pick": {"topic": "Impulses"}}, "teacher_name": "Sam Example"},
            {"user_name": "Jo Example", "setup": {"goal": 5}, "example": "The 8 Steps"}]
    out = sec.setup_text(rows, "2026-10-13")
    assert "Focus: KISS\nLearning: Impulses\nTaught by: Sam" in out
    assert out.endswith("*Jo*\nGoal: 5\nExample of: The 8 Steps")


def test_kpi_suggestion_is_the_step_furthest_behind():
    assert sec.suggest_kpi({"doors": 101, "spoken": 56, "pitched": 24, "closed": 18}) == {"kpi_metric": "spoken", "kpi_target": 70}
    assert sec.suggest_kpi({"doors": 101, "spoken": 56, "pitched": 14, "closed": 6}) == {"kpi_metric": "closes", "kpi_target": 15}
    assert sec.suggest_kpi({"doors": 130, "spoken": 80, "pitched": 30, "closed": 20}) is None
    assert sec.suggest_kpi(None) is None


def test_inputs_are_checked():
    assert sec.clean_setup({"goal": "4", "kpi_metric": "Closes", "kpi_target": "20", "focus": "  tov "}) == {
        "goal": 4, "kpi_metric": "closes", "kpi_target": 20, "kpi_ratio": None, "focus": "tov", "positive": "", "cod_module_id": None,
        "teacher_id": None, "example_module_id": None, "example_text": "", "watching": ""}
    with pytest.raises(HTTPException):
        sec.clean_setup({"kpi_metric": "vibes"})
    # Call backs are never a KPI (the Owner, 22 Nov 2026): an old one drops off.
    assert sec.clean_setup({"kpi_metric": "callbacks"})["kpi_metric"] is None
    assert sec.clean_breakdown({"know_metric": "callbacks"})["know_metric"] == ""
    assert "callbacks" not in sec.PICKABLE_KPIS and "Call backs" not in sec.CHANGE_OPTIONS
    with pytest.raises(HTTPException):
        sec.clean_breakdown({"doors": "lots"})


def test_ratio_aims_become_the_kpi():
    """A ratio gap's aim is "1 in X" and becomes tomorrow's KPI (the Owner, 17 Dec 2026)."""
    bd = sec.clean_breakdown({"gap": "closed_signup", "know_metric": "closed_signup", "know_ratio": "4"})
    assert bd["know_metric"] == "closed_signup" and bd["know_ratio"] == 4.0 and bd["know_target"] is None
    assert sec.clean_breakdown({"know_metric": "closed_signup", "know_ratio": "0.5"})["know_ratio"] is None
    st = sec.clean_setup({"kpi_metric": "closed_signup", "kpi_ratio": "3.75", "kpi_target": "9"})
    assert st["kpi_ratio"] == 3.8 and st["kpi_target"] is None
    assert sec.kpi_text(st) == "1 sign-up in every 3.8 closes (26%)"
    assert sec.kpi_text({"kpi_metric": "closed_signup", "kpi_ratio": 4.0}) == "1 sign-up in every 4 closes (25%)"


def test_field_nudges_use_the_set_up_and_live_numbers():
    setup = {"goal": 4, "kpi_metric": "spoken", "kpi_target": 70, "focus": "handling objections"}
    title, body = sec.nudge_text(setup, {"hit": 1, "spoken": 30}, "mid")
    assert title == "📊 Halfway check"
    assert body == "Goal 4, on 1 · KPI 70 spoken, on 30 · Focus: handling objections"
    title, _ = sec.nudge_text(setup, {"hit": 2, "spoken": 55}, "late")
    assert title == "⏱️ 2 more to hit your goal"
    title, body = sec.nudge_text(setup, {"hit": 4, "spoken": 60}, "late")
    assert title == "🔥 Goal hit" and body.startswith("On 4 of 4: go for one more.")


def _setup_db(monkeypatch, user):
    import asyncio
    from mongomock_motor import AsyncMongoMockClient
    db = AsyncMongoMockClient()["t"]

    async def _user(_r):
        return dict(user)

    monkeypatch.setattr(sec, "db", db)
    monkeypatch.setattr(sec, "get_current_user", _user)
    return db, asyncio.run


class _Req:
    def __init__(self, body):
        self._b = body

    async def json(self):
        return self._b


def test_sector_goal_heads_the_whatsapp_texts():
    rows = [{"user_name": "Alex Example", "setup": {"goal": 4}, "breakdown": {"goal": 4, "hit": 5}},
            {"user_name": "Sam Example", "setup": {"goal": 3}, "breakdown": {"goal": 3, "hit": 2}}]
    assert sec.setup_text(rows, "2026-10-12", 8, "LS6").startswith("*SetUp* Mon 12 Oct\nPostcode: LS6\nSector goal: 8\n\n*Alex*")
    assert sec.breakdown_text(rows, "2026-10-12", 7, "LS6").startswith(
        "*Breakdown* Mon 12 Oct\nPostcode: LS6\nSector goal: 7 hit: 7🔥\nPA: 3.5 · Scoring: 100%\n\n*Alex*")
    assert sec.setup_text(rows, "2026-10-12").startswith("*SetUp* Mon 12 Oct\n\n*Alex*")


def test_pa_and_scoring_count_the_people_in():
    rows = [{"breakdown": {"doors": 100, "goal": 4, "hit": 3}}, {"breakdown": {"doors": 90, "goal": 3, "hit": 0}},
            {"breakdown": {"doors": 110, "goal": 4, "hit": 2}}, {"breakdown": {"doors": 80, "goal": 3, "hit": 1}},
            {"breakdown": None}]
    assert sec.sector_stats(rows) == {"in": 4, "hit": 6, "goal": 14, "pa": 1.5, "scoring": 75}
    assert sec.clean_postcode(" ls6  1ab! ") == "LS6 1AB"


def test_check_ins_have_just_the_goal_kpi_and_focus():
    title, body = sec.nudge_text({"goal": 4, "focus": "KISS", "positive": "great tone of voice"}, {"hit": 1}, "early")
    assert body == "Goal 4, on 1 · Focus: KISS"
    assert sec.clean_setup({"positive": "  great   intro "})["positive"] == "great intro"


def test_sector_leader_nudge_tracks_the_sector_goal():
    rows = [{"user_name": "Alex Example", "goal": 4, "hit": 3}, {"user_name": "Sam Example", "goal": 3, "hit": 0},
            {"user_name": "Jo Example", "goal": 2, "hit": 2}]
    title, body = sec.sector_nudge_text(10, rows, "late")
    assert title == "⏱️ Sector: 5 more to hit 10"
    assert body == "5/10 sign-ups · 5 to go · Behind: Sam 0/3, Alex 3/4"
    # No sector goal set: falls back to adding up each person's goal.
    assert sec.sector_nudge_text(None, rows, "mid")[1].startswith("5/9 sign-ups")
    assert sec.sector_nudge_text(5, rows, "mid")[0] == "🔥 Sector goal hit"


def test_a_person_is_in_one_sector_a_day_and_the_board_shows_both(monkeypatch):
    from bson import ObjectId
    lead_a, lead_b, ba1, ba2 = (ObjectId() for _ in range(4))
    user_a = {"id": str(lead_a), "role": "leader", "office_id": "o1", "name": "Lead A"}
    db, run = _setup_db(monkeypatch, user_a)
    run(db.users.insert_many([
        {"_id": lead_a, "name": "Lead A", "role": "leader", "office_id": "o1"},
        {"_id": lead_b, "name": "Lead B", "role": "leader", "office_id": "o1"},
        {"_id": ba1, "name": "Example One", "role": "trainee", "office_id": "o1"},
        {"_id": ba2, "name": "Example Two", "role": "trainee", "office_id": "o1"},
    ]))
    run(db.sectors.insert_one({"leader_id": str(lead_b), "leader_name": "Lead B", "office_id": "o1",
                               "date": "2026-10-13", "member_ids": [str(lead_b), str(ba1)]}))
    run(sec.save_my_sector(_Req({"member_ids": [str(lead_a), str(ba1), str(ba2)]}), date="2026-10-13"))
    b = run(db.sectors.find_one({"leader_id": str(lead_b)}))
    assert str(ba1) not in b["member_ids"]  # moved to Lead A's sector
    # Lead A can now edit someone outside their own team, because they're in the sector.
    assert run(sec._can_edit(user_a, str(ba1), "2026-10-13"))
    board = run(sec.sector_board(None, date="2026-10-13"))
    names = {s_["leader_name"]: [p["user_name"] for p in s_["people"]] for s_ in board["sectors"]}
    assert names == {"Lead A": ["Lead A", "Example One", "Example Two"], "Lead B": ["Lead B"]}


def test_a_ba_can_lead_a_sector_and_manage_its_people(monkeypatch):
    from bson import ObjectId
    ba_lead, ba1, other = (ObjectId() for _ in range(3))
    me = {"id": str(ba_lead), "role": "trainee", "office_id": "o1", "name": "Lead Example"}
    db, run = _setup_db(monkeypatch, me)
    run(db.users.insert_many([
        {"_id": ba_lead, "name": "Lead Example", "role": "trainee", "office_id": "o1"},
        {"_id": ba1, "name": "Example One", "role": "trainee", "office_id": "o1"},
        {"_id": other, "name": "Example Two", "role": "trainee", "office_id": "o1"},
    ]))
    # Before leading a sector a BA only works with themselves.
    assert not run(sec._can_edit(me, str(ba1), "2026-10-13"))
    run(sec.save_my_sector(_Req({"member_ids": [str(ba_lead), str(ba1)]}), date="2026-10-13"))
    assert run(sec._can_edit(me, str(ba1), "2026-10-13"))
    assert not run(sec._can_edit(me, str(other), "2026-10-13"))      # not in the sector
    people = [p["user_name"] for p in run(sec._people(me, "2026-10-13"))]
    assert people == ["Lead Example", "Example One"]


def test_check_ins_follow_the_sync():
    from datetime import datetime
    from routes.sector import due_slot
    tue = lambda h, m: datetime(2026, 10, 13, h, m)   # noqa: E731
    sat = lambda h, m: datetime(2026, 10, 17, h, m)   # noqa: E731
    assert due_slot(tue(14, 40)) is None              # before the first check-in
    assert due_slot(tue(15, 42)) == "early"           # a sync at 15:42 sends the 15:00 one
    assert due_slot(tue(17, 42)) == "mid"
    assert due_slot(tue(19, 5)) == "late"
    assert due_slot(tue(20, 10)) is None              # the field's over
    assert due_slot(sat(14, 30)) == "mid" and due_slot(sat(17, 5)) is None
    assert due_slot(datetime(2026, 10, 18, 15, 0)) is None   # Sunday


def test_my_averages_and_what_one_sign_up_takes():
    from routes.sector import averages_from
    a = averages_from([{"doors": 100, "spoken": 60, "pitched": 20, "closed": 12, "sales": 3},
                       {"doors": 140, "spoken": 80, "pitched": 30, "closed": 18, "sales": 5},
                       {"doors": 0, "sales": 0}])                       # a day off: ignored
    assert a["days"] == 2 and a["per_day"]["doors"] == 120 and a["per_day"]["sales"] == 4
    assert a["per_sale"] == {"doors": 30.0, "spoken": 17.5, "pitched": 6.2, "closed": 3.8} and a["per_sale_source"] == "yours"
    none = averages_from([])
    assert none["per_day"] is None and none["per_sale"]["doors"] == 30 and none["per_sale_source"] == "law_of_averages"


def test_an_unfinished_sector_can_be_deleted(monkeypatch):
    import asyncio
    from mongomock_motor import AsyncMongoMockClient
    db = AsyncMongoMockClient()["t"]
    monkeypatch.setattr(sec, "db", db)
    run = asyncio.run
    day = sec.today_iso()
    run(db.sectors.insert_one({"office_id": "o1", "date": day, "leader_id": "lead1", "member_ids": ["lead1", "ba1"]}))
    run(db.sector_days.insert_many([{"date": day, "user_id": "lead1", "setup": {"goal": 4}},
                                    {"date": day, "user_id": "ba1", "setup": {"goal": 3}}]))
    run(db.coverage_marks.insert_one({"office_id": "o1", "date": day, "sector_leader_id": "lead1", "status": "plan"}))

    async def _user(_r):
        return {"id": "lead1", "name": "Sam Example", "role": "trainee", "office_id": "o1"}
    monkeypatch.setattr(sec, "get_current_user", _user)
    assert run(sec.delete_sector(None, date=day))["deleted"]
    assert run(db.sectors.count_documents({})) == 0 and run(db.sector_days.count_documents({})) == 0
    assert run(db.coverage_marks.count_documents({})) == 0
    # Once the map's saved, it stays.
    run(db.sectors.insert_one({"office_id": "o1", "date": day, "leader_id": "lead1", "member_ids": ["lead1"]}))
    run(db.coverage_marks.insert_one({"office_id": "o1", "date": day, "sector_leader_id": "lead1", "status": "confirmed"}))
    with pytest.raises(HTTPException):
        run(sec.delete_sector(None, date=day))


def test_evening_chase_window_and_text():
    from datetime import datetime
    assert sec.in_chase_window(datetime(2026, 10, 14, 20, 30)) and sec.in_chase_window(datetime(2026, 10, 14, 22, 0))
    assert not sec.in_chase_window(datetime(2026, 10, 14, 20, 15))
    assert sec.in_chase_window(datetime(2026, 10, 17, 17, 30)) and not sec.in_chase_window(datetime(2026, 10, 17, 20, 30))
    assert not sec.in_chase_window(datetime(2026, 10, 18, 21, 0))     # Sunday
    assert sec.chase_text(["map", "post", "breakdown"]) == (
        "🗺️ Mark your map", "Still to do: save your sector's map · post your sector's breakdown · your breakdown.")
    assert sec.chase_text(["breakdown"])[0] == "📝 Breakdown"
    assert sec.chase_text([]) == ("", "")


def test_a_planned_sector_can_be_changed_by_the_owner_but_not_its_leader(monkeypatch):
    """Once Plan sectors has set a sector, its leader can't change who's in it —
    but the Owner (or today's sector planner) can, e.g. to take out someone who
    didn't come in."""
    from bson import ObjectId
    import routes.sector_plan as sp
    owner, ba1, lead = (ObjectId() for _ in range(3))
    me = {"id": str(owner), "role": "admin", "office_id": "o1", "name": "Owner Example"}
    db, run = _setup_db(monkeypatch, me)
    monkeypatch.setattr(sp, "db", db)
    run(db.users.insert_many([
        {"_id": owner, "name": "Owner Example", "role": "admin", "office_id": "o1"},
        {"_id": ba1, "name": "Example One", "role": "trainee", "office_id": "o1"},
        {"_id": lead, "name": "Lead Example", "role": "trainee", "office_id": "o1"},
    ]))
    run(db.sectors.insert_many([
        {"id": "s1", "leader_id": str(owner), "leader_name": "Owner Example", "office_id": "o1", "date": "2026-10-13",
         "member_ids": [str(owner), str(ba1)], "planned_by": "Owner Example"},
        {"id": "s2", "leader_id": str(lead), "leader_name": "Lead Example", "office_id": "o1", "date": "2026-10-13",
         "member_ids": [str(lead)], "planned_by": "Owner Example"},
    ]))
    run(sec.save_my_sector(_Req({"member_ids": [str(owner)]}), date="2026-10-13"))
    assert run(db.sectors.find_one({"id": "s1"}))["member_ids"] == [str(owner)]

    # The planned sector's own (non-planner) leader is still told to ask.
    async def _lead(_r):
        return {"id": str(lead), "role": "trainee", "office_id": "o1", "name": "Lead Example"}
    monkeypatch.setattr(sec, "get_current_user", _lead)
    with pytest.raises(HTTPException) as e:
        run(sec.save_my_sector(_Req({"member_ids": [str(lead), str(ba1)]}), date="2026-10-13"))
    assert e.value.status_code == 403


def test_cod_pick_is_own_stage_or_below_for_stage_1_and_2():
    import asyncio
    run = asyncio.run
    assert run(sec.cod_pick_stages({"owneriq_stage": "stage_1"})) == [1]
    assert run(sec.cod_pick_stages({"owneriq_stage": "stage_2"})) == [1, 2]
    assert run(sec.cod_pick_stages({"owneriq_stage": "stage_3"})) == []
    assert run(sec.cod_pick_stages({"owneriq_stage": "stage_3_plus"})) == []


def test_set_up_cod_pick_and_breakdown_seen_in_the_field(monkeypatch):
    """A Stage 1 picks one COD item from their stage; a Stage 2 item is
    refused. At the breakdown a Coach marks it seen: a record on the day and
    on the item, never a COD tick."""
    from bson import ObjectId
    ba, coach = ObjectId(), ObjectId()
    me = {"id": str(coach), "role": "leader", "office_id": "o1", "name": "Coach Example"}
    db, run = _setup_db(monkeypatch, me)
    import routes.modules as mods
    monkeypatch.setattr(mods, "db", db)

    async def _can(*_a, **_k):
        return True
    monkeypatch.setattr(sec, "_can_edit", _can)
    run(db.users.insert_many([
        {"_id": ba, "name": "Example BA", "role": "trainee", "office_id": "o1", "owneriq_stage": "stage_1"},
        {"_id": coach, "name": "Coach Example", "role": "leader", "office_id": "o1"},
    ]))
    run(db.training_modules.insert_many([
        {"id": "s1", "office_id": "o1", "stage": 1, "topic": "Example stage 1 item", "sequence": 1},
        {"id": "s2", "office_id": "o1", "stage": 2, "topic": "Example stage 2 item", "sequence": 1},
    ]))
    with pytest.raises(HTTPException):
        run(sec.save_sector_day(str(ba), _Req({"setup": {"goal": 3, "cod_module_id": "s2"}}), date="2026-10-16"))
    run(sec.save_sector_day(str(ba), _Req({"setup": {"goal": 3, "cod_module_id": "s1"}}), date="2026-10-16"))

    out = run(sec.mark_cod_observed(str(ba), _Req({"done": True}), date="2026-10-16"))
    assert out["cod_observed"]["by_name"] == "Coach Example" and out["cod_observed"]["module_id"] == "s1"
    seen = run(db.cod_observations.find_one({"user_id": str(ba), "date": "2026-10-16"}))
    assert seen["module_id"] == "s1"
    assert run(db.module_progress.count_documents({})) == 0            # never a COD tick

    run(sec.mark_cod_observed(str(ba), _Req({"done": False}), date="2026-10-16"))
    assert run(db.cod_observations.count_documents({})) == 0


def test_someone_who_exited_stays_in_their_past_sectors(monkeypatch):
    from bson import ObjectId
    db, run = _setup_db(monkeypatch, {"id": "x", "role": "admin", "office_id": "o1"})
    here, gone = ObjectId(), ObjectId()
    run(db.users.insert_many([
        {"_id": here, "name": "Here Example", "office_id": "o1"},
        {"_id": gone, "name": "Gone Example", "office_id": "o1", "deleted": True, "left_on": "2026-10-20"},
    ]))
    rows = run(sec._users_by_ids([str(here), str(gone)]))
    assert [r["user_name"] for r in rows] == ["Here Example", "Gone Example"]


def test_bunny_hops_save_to_the_sector_on_screen(monkeypatch):
    """An Admin saving another leader's hops changes that sector, not their own."""
    db, run = _setup_db(monkeypatch, {"id": "admin1", "role": "admin", "office_id": "o1", "name": "Owner Example"})
    run(db.sectors.insert_many([
        {"office_id": "o1", "date": "2026-10-21", "leader_id": "admin1", "member_ids": ["admin1", "b1"],
         "hops": [{"colour": "blue", "member_ids": ["b1"]}]},
        {"office_id": "o1", "date": "2026-10-21", "leader_id": "lead2", "member_ids": ["lead2", "t1", "h1"]},
    ]))
    body = {"hops": [{"colour": "green", "member_ids": ["t1", "h1"], "shadow_ids": []}]}
    out = run(sec.save_hops(_Req(body), date="2026-10-21", leader="lead2"))
    assert out["hops"] == [{"colour": "green", "member_ids": ["t1", "h1"], "shadow_ids": []}]
    assert run(db.sectors.find_one({"leader_id": "lead2"}))["hops"] == out["hops"]
    assert run(db.sectors.find_one({"leader_id": "admin1"}))["hops"] == [{"colour": "blue", "member_ids": ["b1"]}]   # untouched


def test_two_joined_postcodes():
    # A sector can cover two joined maps: kept in order, joined with " + ".
    assert sec.clean_postcode("dn4 1 + dn4 2") == "DN4 1 + DN4 2"
    assert sec.clean_postcode("DN4 1, DN4 2") == "DN4 1 + DN4 2"
    assert sec.postcode_parts("DN4 1 + DN4 2 + DN4 3") == ["DN4 1", "DN4 2"]   # at most two
    assert sec.postcode_parts("DN4 1 + dn4 1") == ["DN4 1"]                    # no repeats
    assert sec.postcode_parts("") == []


def test_joined_shape_carries_both_outlines(monkeypatch):
    import asyncio
    import routes.territory as terr

    def poly(x):
        return {"type": "Polygon", "coordinates": [[[x, 53.5], [x + 0.01, 53.5], [x + 0.01, 53.51], [x, 53.5]]]}

    shapes = {
        "DN4 1": {"code": "DN4 1", "kind": "active", "households": 900, "weeks_since": 3,
                  "geometry": poly(-1.10), "bbox": {"s": 53.50, "n": 53.51, "w": -1.10, "e": -1.09}},
        "DN4 2": {"code": "DN4 2", "kind": "active", "households": 600, "weeks_since": 8,
                  "geometry": poly(-1.09), "bbox": {"s": 53.49, "n": 53.51, "w": -1.09, "e": -1.08}},
    }

    async def fake(office_id, pc, with_shape=False):
        return dict(shapes[pc]) if pc in shapes else None

    monkeypatch.setattr(terr, "sector_for_postcode", fake)
    one = asyncio.run(sec._joined_shape("off", "DN4 1"))
    assert one["code"] == "DN4 1" and one["geometry"]["type"] == "Polygon"
    both = asyncio.run(sec._joined_shape("off", "DN4 1 + DN4 2"))
    assert both["code"] == "DN4 1 + DN4 2"
    assert both["geometry"]["type"] == "GeometryCollection" and len(both["geometry"]["geometries"]) == 2
    assert both["bbox"] == {"s": 53.49, "n": 53.51, "w": -1.10, "e": -1.08}
    assert both["households"] == 1500 and both["weeks_since"] == 8
    assert asyncio.run(sec._joined_shape("off", "ZZ9 9")) is None


def test_cod_prompt_is_for_stage_2_and_3_only():
    assert sec.cod_prompt_for(sec.cod_stage_of({"owneriq_stage": "stage_2"}, [1, 2]))
    assert sec.cod_prompt_for(sec.cod_stage_of({"owneriq_stage": "stage_3"}, []))
    assert not sec.cod_prompt_for(sec.cod_stage_of({"owneriq_stage": "stage_3_plus"}, []))
    assert not sec.cod_prompt_for(sec.cod_stage_of({"role": "trainee"}, [1]))
    assert sec.cod_prompt_for(sec.cod_stage_of({"role": "trainee"}, [1, 2]))
    assert sec.cod_prompt_for(sec.cod_stage_of({"role": "leader"}, []))


def test_breakdown_keeps_the_cod_note_and_posts_it():
    b = sec.clean_breakdown({"cod_note": "  Used the assumptive close  "})
    assert b["cod_note"] == "Used the assumptive close"
    text = sec.breakdown_text([{"user_name": "Sam B", "breakdown": b, "week_focus": {"topic": "The Close"}}], "2026-10-27")
    assert "COD (The Close): Used the assumptive close" in text


def test_breakdown_gap_why_positives_primetime_and_how_ill_know():
    # The Owner, 30 Oct 2026: up to three positives, the biggest gap, why, what
    # will change, a Primetime topic and how they'll know it worked.
    b = sec.clean_breakdown({"doors": 110, "spoken": 62, "pitched": 18, "closed": 12, "hit": 3, "goal": 4,
                             "proud": "Good intro", "proud2": "Work ethic", "proud3": "",
                             "gap": "spoken_pitched", "why": "Losing them at the intro", "change": "Neighbour story",
                             "primetime": "Intros", "know_metric": "pitched", "know_target": 25})
    assert b["gap"] == "spoken_pitched" and b["know_metric"] == "pitched" and b["know_target"] == 25
    assert sec.clean_breakdown({"gap": "nonsense", "know_metric": "nonsense", "know_target": 5})["gap"] == ""
    assert sec.clean_breakdown({"know_metric": "nonsense", "know_target": 5})["know_target"] is None
    text = sec.breakdown_text([{"user_name": "Example Person", "breakdown": b}], "2026-10-12")
    assert "Proud of: Good intro, Work ethic\nBiggest gap: Spoken → pitched\nWhy: Losing them at the intro\n" \
           "Change: Neighbour story\nPrimetime: Intros\nHow I'll know: 25 pitched" in text
    assert sec.clean_breakdown({"gap": "volume"})["gap"] == "volume"


def test_shadow_day_watching_comes_back_at_the_breakdown():
    """Shadow day (the Owner, 22 Nov 2026): what they watched in the set-up,
    what they noticed and their tally in the breakdown, both on the WhatsApp."""
    assert sec.clean_setup({"watching": "  how my Coach handles the close "})["watching"] == "how my Coach handles the close"
    bd = sec.clean_breakdown({"noticed": "Pauses after the ask", "watch_tally": "6"})
    assert bd["noticed"] == "Pauses after the ask" and bd["watch_tally"] == 6
    row = {"user_name": "Example Person", "shadow": True, "setup": {"watching": "the close"}, "breakdown": bd}
    assert "Watching: the close" in sec.setup_text([row], "2026-11-23")
    assert "Noticed: Pauses after the ask (tally 6)" in sec.breakdown_text([row], "2026-11-23")
