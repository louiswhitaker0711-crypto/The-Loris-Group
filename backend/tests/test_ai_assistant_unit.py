"""The Hub's AI (routes/ai_assistant.py, core/ai_actions.py): daily caps, one
analysis a day, "Use this" writing as the person, and personal Claude links."""
import asyncio
import json
import os
import sys
from pathlib import Path

import pytest
from bson import ObjectId
from fastapi import HTTPException
from mongomock_motor import AsyncMongoMockClient

os.environ.setdefault("MONGO_URL", "mongodb://127.0.0.1:1/unused")
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from core import ai_actions  # noqa: E402
from routes import ai_assistant as ai  # noqa: E402
from routes import claude_connector as cc  # noqa: E402


def _run(coro):
    return asyncio.new_event_loop().run_until_complete(coro)


class _Req:
    def __init__(self, body=None):
        self._body = body if body is not None else {}
        self.headers = {"content-length": "1"}
        self.client = type("C", (), {"host": "203.0.113.9"})()

    async def json(self):
        return self._body


@pytest.fixture
def db(monkeypatch):
    d = AsyncMongoMockClient()["ai_test"]
    for mod in (ai, ai_actions, cc):
        monkeypatch.setattr(mod, "db", d)
    import routes.notes_folder as nf
    monkeypatch.setattr(nf, "db", d)
    return d


def _login(monkeypatch, user):
    async def me(_req):
        return user
    monkeypatch.setattr(ai, "get_current_user", me)


def _ba():
    return {"id": str(ObjectId()), "name": "Alpha Example", "role": "trainee", "office_id": "o1"}


def test_chat_is_capped_at_twenty_a_day(db):
    uid = "u1"
    for _ in range(ai.DAILY_LIMITS["chat"]):
        _run(ai._take(uid, "chat"))
    with pytest.raises(HTTPException) as e:
        _run(ai._take(uid, "chat"))
    assert e.value.status_code == 429 and "Tomorrow is a new day" in e.value.detail
    _run(ai._give_back(uid, "chat"))     # a failed call gives one back
    _run(ai._take(uid, "chat"))


def test_analyse_once_a_day_and_never_calls_the_model_twice(db, monkeypatch):
    user = _ba()
    _login(monkeypatch, user)
    monkeypatch.setattr(ai, "llm_configured", lambda: True)
    calls = []

    async def fake_ask(_u, _s, prompt):
        calls.append(prompt)
        return json.dumps({"headline": "Good week", "tomorrow": {"focus": "Speak to more people", "goal": 4},
                           "this_week": {"weekly_goal": 16}})

    async def fake_ctx(_u):
        return "{}"
    monkeypatch.setattr(ai, "_ask", fake_ask)
    monkeypatch.setattr(ai, "context_text", fake_ctx)
    monkeypatch.setattr(ai, "coaching_material", fake_ctx)

    async def no_notes(_u):
        return ""
    monkeypatch.setattr(ai, "private_guidance", no_notes)

    async def no_numbers(_u):
        return None
    monkeypatch.setattr(ai, "numbers_vs_good", no_numbers)

    async def no_trend(_u):
        return {}
    monkeypatch.setattr(ai, "trend_for", no_trend)
    first = _run(ai.analyse(_Req()))["analysis"]
    assert first["result"]["headline"] == "Good week"
    again = _run(ai.analyse(_Req()))["analysis"]
    assert again["id"] == first["id"] and len(calls) == 1
    # An analysis in the old shape is done again once, at no extra cost.
    _run(db.ai_analyses.update_one({"id": first["id"]}, {"$unset": {"v": ""}}))
    assert _run(ai.get_analysis(_Req()))["analysis"] is None
    redo = _run(ai.analyse(_Req()))["analysis"]
    assert redo["id"] != first["id"] and redo["v"] == ai.ANALYSE_VERSION and len(calls) == 2


def test_ai_is_off_without_the_key_and_for_viewers(db, monkeypatch):
    monkeypatch.setattr(ai, "llm_configured", lambda: False)
    with pytest.raises(HTTPException) as e:
        ai._require_ai(_ba())
    assert e.value.status_code == 503
    monkeypatch.setattr(ai, "llm_configured", lambda: True)
    with pytest.raises(HTTPException):
        ai._require_ai({**_ba(), "is_viewer": True})


def test_use_this_sets_my_weekly_goal_as_me(db, monkeypatch):
    user = _ba()
    _login(monkeypatch, user)
    out = _run(ai.apply(_Req({"kind": "weekly_goal", "data": {"goal": 16}})))
    row = _run(db.bells_entries.find_one({"user_id": user["id"]}))
    assert out["weekly_goal"] == 16 and row["weekly_goal"] == 16 and row["weekly_goal_source"] == "app"
    with pytest.raises(HTTPException):
        _run(ai.apply(_Req({"kind": "weekly_goal", "data": {"goal": "lots"}})))


def test_use_this_writes_my_planner_box_and_note(db, monkeypatch):
    user = _ba()
    _login(monkeypatch, user)
    out = _run(ai.apply(_Req({"kind": "planner", "data": {"date": "2026-11-03", "box": "sector",
                                                          "text": "Doors first, 120 by 17:00"}})))
    assert out["box"] == "Sectors" and out["day"] == "Tuesday"   # their own box name
    p = _run(db.weekly_planners.find_one({"user_id": user["id"], "week_ending": "2026-11-08"}))
    assert p["days"]["1"]["sector"] == "Doors first, 120 by 17:00"
    _run(ai.apply(_Req({"kind": "planner", "data": {"date": "2026-11-03", "box": "Sector", "text": "Bunny hop with B"}})))
    p = _run(db.weekly_planners.find_one({"user_id": user["id"]}))
    assert p["days"]["1"]["sector"].splitlines() == ["Doors first, 120 by 17:00", "Bunny hop with B"]
    with pytest.raises(HTTPException):
        _run(ai.apply(_Req({"kind": "planner", "data": {"date": "2026-11-03", "box": "made up", "text": "x"}})))
    _run(ai.apply(_Req({"kind": "note", "data": {"date": "2026-11-03", "title": "Close", "body": "Ask, then stop"}})))
    p = _run(db.weekly_planners.find_one({"user_id": user["id"]}))
    assert p["slot_notes"]["1:day"][0]["title"] == "Close"


def test_planner_box_by_their_own_name(db, monkeypatch):
    """A renamed box is found by its new name (the Owner, 15 Nov 2026: "Leaders
    Meeting" is their Stage 1 box, and their Leaders box is "One on Ones")."""
    user = _ba()
    _login(monkeypatch, user)
    _run(db.planner_sheet_layouts.insert_one({"user_id": user["id"], "rows": [
        {"key": "stage1", "label": "Leaders Meeting", "time": "10:30"},
        {"key": "leaders_meeting", "label": "One on Ones", "time": ""}]}))
    out = _run(ai_actions.set_planner_box(user, "2026-11-17", "Leaders Meeting", "Run-through"))
    assert out["box"] == "Leaders Meeting"
    p = _run(db.weekly_planners.find_one({"user_id": user["id"]}))
    assert p["days"]["1"]["stage1"] == "Run-through" and not p["days"]["1"].get("leaders_meeting")
    out = _run(ai_actions.set_planner_box(user, "2026-11-17", "10:30 · Leaders Meeting", "More", append=True))
    assert out["box"] == "Leaders Meeting"
    with pytest.raises(HTTPException) as e:
        _run(ai_actions.set_planner_box(user, "2026-11-17", "Nope", "x"))
    assert "One on Ones" in e.value.detail


def test_viewers_cannot_use_this(db, monkeypatch):
    _login(monkeypatch, {**_ba(), "is_viewer": True})
    with pytest.raises(HTTPException) as e:
        _run(ai.apply(_Req({"kind": "weekly_goal", "data": {"goal": 10}})))
    assert e.value.status_code == 403


def test_personal_links_admins_only_until_allowed(db, monkeypatch):
    ba = _ba()
    _login(monkeypatch, ba)
    with pytest.raises(HTTPException) as e:
        _run(ai.make_connector_link(_Req()))
    assert e.value.status_code == 403
    _login(monkeypatch, {**ba, "connector_allowed": True})
    path = _run(ai.make_connector_link(_Req()))["path"]
    token = path.rsplit("/", 1)[1]
    assert len(token) >= cc.MIN_TOKEN_LENGTH
    stored = _run(db.connector_links.find_one({"user_id": ba["id"]}))
    assert stored["token_hash"] == cc.hash_link(token) and token not in json.dumps(stored, default=str)
    # A new link replaces the old one.
    _run(ai.make_connector_link(_Req()))
    assert _run(db.connector_links.count_documents({"user_id": ba["id"], "revoked": {"$ne": True}})) == 1


# ── Private coaching notes (routes/coaching_notes.py) ────────────────────────

def _notes_db(monkeypatch, d):
    import auth
    import core.ai_context as ctx
    from routes import coaching_notes as cn
    for mod in (cn, auth, ctx):
        monkeypatch.setattr(mod, "db", d)
    return cn


def _people(d):
    owner, coach, ba, other = ObjectId(), ObjectId(), ObjectId(), ObjectId()
    _run(d.users.insert_many([
        {"_id": owner, "name": "Owner Example", "role": "admin", "office_id": "o1"},
        {"_id": coach, "name": "Coach Example", "role": "leader", "office_id": "o1", "reports_to": str(owner)},
        {"_id": ba, "name": "Alpha Example", "role": "trainee", "office_id": "o1", "reports_to": str(coach)},
        {"_id": other, "name": "Beta Example", "role": "trainee", "office_id": "o1"},
    ]))
    as_user = lambda oid, role: {"id": str(oid), "role": role, "office_id": "o1"}  # noqa: E731
    return as_user(owner, "admin"), as_user(coach, "leader"), as_user(ba, "trainee"), as_user(other, "trainee")


def test_coaching_notes_are_for_the_owner_and_their_coach_only(db, monkeypatch):
    cn = _notes_db(monkeypatch, db)
    owner, coach, ba, other = _people(db)
    _run(cn.may_note(owner, ba["id"]))
    _run(cn.may_note(coach, ba["id"]))
    for who, about in ((ba, ba["id"]), (other, ba["id"]), (coach, other["id"]), ({**owner, "is_viewer": True}, ba["id"])):
        with pytest.raises(HTTPException):
            _run(cn.may_note(who, about))       # themselves, a peer, not their team, read-only


def test_notes_live_until_sorted_and_reach_the_coach_ai_not_the_person(db, monkeypatch):
    cn = _notes_db(monkeypatch, db)
    import core.ai_context as ctx
    owner, coach, ba, _other = _people(db)

    async def me(_req):
        return coach
    monkeypatch.setattr(cn, "get_current_user", me)
    note = _run(cn.add_note(ba["id"], _Req({"text": "Rushes the close when nervous"})))
    assert _run(cn.live_notes([ba["id"]])) == {ba["id"]: ["Rushes the close when nervous"]}
    # The Coach's AI sees it, by name; the BA's own context never does.
    assert _run(cn.noteable_ids(coach, {ba["id"], coach["id"]})) == {ba["id"]}
    assert _run(cn.noteable_ids(ba, {ba["id"]})) == set()

    async def no_page(*_a, **_k):
        raise HTTPException(status_code=403)
    monkeypatch.setattr("routes.people.person_breakdown_for", no_page)

    async def no_live(_u):
        return {}
    monkeypatch.setattr(ctx, "today_in_field", no_live)

    async def no_dev(_u):
        return {}
    monkeypatch.setattr(ctx, "development_of", no_dev)
    mine = _run(ctx.build_context({**ba, "name": "Alpha Example"}))
    assert "Rushes" not in json.dumps(mine, default=str)
    theirs = _run(ctx.build_context({**coach, "name": "Coach Example"}))
    assert theirs["coaching_notes_on_my_people"] == [{"name": "Alpha Example", "notes": ["Rushes the close when nervous"]}]
    _run(cn.sort_note(ba["id"], note["id"], _Req()))
    assert _run(cn.live_notes([ba["id"]])) == {}


def test_own_ai_gets_notes_only_as_private_guidance(db, monkeypatch):
    _notes_db(monkeypatch, db)
    _run(db.coaching_notes.insert_one({"subject_id": "u9", "text": "Goes quiet after a no", "sorted_at": None,
                                       "created_at": "2026-11-05T10:00:00+00:00"}))
    g = _run(ai.private_guidance({"id": "u9"}))
    assert "Goes quiet after a no" in g and "never" in g.lower()
    assert _run(ai.private_guidance({"id": "u8"})) == ""


def test_numbers_vs_good_are_the_apps_own_figures(monkeypatch):
    async def page(_viewer, _uid):
        return {"loa": {"recent": {"active_days": 12, "avg_per_day": {
            "doors_knocked": 86.5, "spoken_to": 51.6, "pitches_commenced": 12.5, "pitches_closed": 7.9, "sales": 2.2},
            "steps": [{"from": "doors_knocked", "to": "spoken_to", "pct": 60},
                      {"from": "spoken_to", "to": "pitches_commenced", "pct": 24},
                      {"from": "pitches_commenced", "to": "pitches_closed", "pct": 64},
                      {"from": "pitches_closed", "to": "sales", "pct": 28}]}}}
    monkeypatch.setattr("routes.people.person_breakdown_for", page)
    n = _run(ai.numbers_vs_good({"id": "u1"}))
    assert n["days"] == 12
    assert n["per_day"][0] == {"label": "Doors", "you": 86.5, "good": 120}
    assert n["steps"][1] == {"label": "Spoken to → Pitched", "you": 24, "good": 36}


def test_coaching_playbook_reaches_both_ais_and_keeps_house_terms():
    from core.sales_coaching import PLAYBOOK, RESPONSE_STYLE
    import re
    assert PLAYBOOK in ai.ABOUT and RESPONSE_STYLE in ai.ABOUT
    assert RESPONSE_STYLE in cc.instructions() and PLAYBOOK in cc.instructions()
    # Self-employed language, and the Owner's word for the step is "pitched".
    for word in ("staff", "employee", "manager", "job", "donor", "presented"):
        assert not re.search(rf"\b{word}", PLAYBOOK + RESPONSE_STYLE, re.I), word
    names = {t["name"] for t in cc.tools_list()}
    assert "get_coaching" in names and "get_coaching" not in cc.WRITE_TOOLS


def test_analyse_me_stays_open_when_todays_analysis_is_in_the_old_shape(db, monkeypatch):
    user = _ba()
    _login(monkeypatch, user)
    monkeypatch.setattr(ai, "llm_configured", lambda: True)
    _run(ai._take(user["id"], "analyse"))
    _run(db.ai_analyses.insert_one({"user_id": user["id"], "date": ai.today_uk().isoformat(), "v": 2}))
    assert _run(ai.ai_status(_Req()))["left"]["analyse"] == 1
    _run(db.ai_analyses.update_one({"user_id": user["id"]}, {"$set": {"v": ai.ANALYSE_VERSION}}))
    assert _run(ai.ai_status(_Req()))["left"]["analyse"] == 0


def test_the_ai_never_pushes_call_backs_and_reads_rehash_as_the_second_lap():
    from core.sales_coaching import PLAYBOOK, RESPONSE_STYLE
    assert '"callbacks"' not in ai.ANALYSE_SHAPE and '"callbacks"' not in ai.SETUP_SHAPE
    assert "second lap" in RESPONSE_STYLE and "Always go for the sign-up there and then" in PLAYBOOK and "only done on the Rehash, as you walk past" in PLAYBOOK


def test_right_now_reads_todays_sector_but_never_todays_bells(db, monkeypatch):
    import core.ai_context as ctx
    import routes.sector as sector
    monkeypatch.setattr(ctx, "db", db)
    monkeypatch.setattr(sector, "db", db)
    lead, a, b = ObjectId(), ObjectId(), ObjectId()
    today = ctx.today_uk()
    _run(db.users.insert_many([{"_id": lead, "name": "Leader Example"}, {"_id": a, "name": "Alpha Example"},
                               {"_id": b, "name": "Beta Example"}]))
    _run(db.sectors.insert_one({"office_id": "o1", "date": today.isoformat(), "leader_id": str(lead),
                                "member_ids": [str(a), str(b)], "goal": 12, "postcode": "DN1 1",
                                "hops": [{"colour": "red", "member_ids": [str(lead), str(a)]}]}))
    _run(db.sector_days.insert_one({"user_id": str(a), "date": today.isoformat(),
                                    "setup": {"goal": 4, "focus": "Reset after every no"}}))
    # Bells is only filled in at the end of the day (the Owner, 5 Nov 2026): never read for today.
    days = [{} for _ in range(7)]
    days[today.weekday()] = {"over30": 2, "under30": 1, "status": "in"}
    _run(db.bells_entries.insert_one({"office_id": "o1", "week_ending": ctx.week_ending_of(today),
                                      "user_id": str(a), "days": days}))
    out = _run(ctx.today_in_field({"id": str(lead), "office_id": "o1"}))
    sec = out["sector"]
    assert sec["i_lead_it"] and sec["goal"] == 12 and sec["hops"] == [["Leader Example", "Alpha Example"]]
    assert "sign_ups_so_far" not in json.dumps(sec) and "Ask them" in sec["note"]
    alpha = next(p for p in sec["people"] if p["name"] == "Alpha Example")
    assert alpha["focus"] == "Reset after every no" and alpha["goal"] == 4


def test_no_ai_repeats_coaching_notes_back():
    from core.sales_coaching import BIG_COACH
    assert "Never quote, list or refer to coaching notes" in BIG_COACH
    assert "never quote, list or mention the notes" in ai.ABOUT


def test_both_ais_are_told_to_be_a_big_coach():
    from core.sales_coaching import BIG_COACH
    assert BIG_COACH in ai.ABOUT and BIG_COACH in cc.instructions()
    assert "right_now" in BIG_COACH and "except on the Rehash" in BIG_COACH


def test_the_big_coach_asks_follow_up_questions_when_it_needs_to():
    from core.sales_coaching import BIG_COACH
    assert "FOLLOW-UP QUESTIONS" in BIG_COACH and "in one go" in BIG_COACH and "One round of questions at most" in BIG_COACH


def test_context_is_slim_person_page_sends_no_duplicate_weeks():
    from core.ai_context import slim_page, MAX_CONTEXT_CHARS
    page = {"person": {"stage": "2", "coach": {"name": "Coach Example"}, "team": {"total": 3}, "profile_image": "x"},
            "weeks": [{"week_ending": "2026-11-08", "days": [1] * 7}] * 6, "badges": [1, 2, 3],
            "loa": {"recent": {"active_days": 12, "avg_per_day": {"sales": 2.2},
                               "steps": [{"from": "spoken_to", "to": "pitches_commenced", "pct": 24}],
                               "office_avg_per_day": {"sales": 1.5}}},
            "cod": {"stages": [{"stage": 2, "name": "Self Management", "current": True, "done": 4, "total": 10}]}}
    out = slim_page(page)
    text = json.dumps(out)
    assert "weeks" not in out and "badges" not in text and "office_avg" not in text and "profile_image" not in text
    assert out["coach"] == "Coach Example" and out["law_of_averages"]["recent"]["steps"] == {"spoken_to→pitches_commenced": 24}
    assert out["cod_now"]["name"] == "Self Management"
    assert MAX_CONTEXT_CHARS <= 36_000


def test_chat_caches_the_stable_part_of_the_prompt(monkeypatch):
    from emergentintegrations.llm import chat as chat_mod
    sent = {}

    class FakeMessages:
        async def create(self, **kw):
            sent.update(kw)
            return type("R", (), {"content": [type("B", (), {"type": "text", "text": "ok"})()]})()

    class FakeClient:
        def __init__(self, api_key=None):
            self.messages = FakeMessages()

    import anthropic
    monkeypatch.setattr(anthropic, "AsyncAnthropic", FakeClient)
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-test")
    c = chat_mod.LlmChat(system_message="SYSTEM").with_model("anthropic")
    _run(c.send_message(chat_mod.UserMessage(text="question", cache_prefix="their picture")))
    blocks = sent["messages"][0]["content"]
    assert blocks[0] == {"type": "text", "text": "their picture", "cache_control": {"type": "ephemeral"}}
    assert blocks[1]["text"] == "question"
    assert sent["system"][0]["cache_control"] == {"type": "ephemeral"}
    # Without a prefix (Analyse me, set-up focus) nothing is marked for the cache.
    _run(c.send_message(chat_mod.UserMessage(text="once")))
    assert sent["system"] == "SYSTEM" and "cache_control" not in json.dumps(sent["messages"])



def test_development_tells_the_ai_someone_is_signing_up_on_their_own(db, monkeypatch):
    import core.ai_context as ctx
    import routes.people as people
    monkeypatch.setattr(ctx, "db", db)
    monkeypatch.setattr(people, "db", db)
    ba = ObjectId()
    _run(db.users.insert_one({"_id": ba, "name": "Alpha Example", "role": "trainee", "new_hire_id": "h1"}))
    _run(db.new_hires.insert_one({"id": "h1", "trainee_user_id": str(ba), "start_date": "2026-10-26", "current_day": 8}))
    _run(db.daily_assessments.insert_many([
        {"new_hire_id": "h1", "day_number": 4, "completed": True, "kpi_sales": 2, "leader_assisted_sales": 2,
         "skill_intro": 4, "skill_close": 4},
        {"new_hire_id": "h1", "day_number": 6, "completed": True, "kpi_sales": 3, "leader_assisted_sales": 0,
         "skill_intro": 10, "skill_close": 7, "biggest_weakness": "Rushes the close"},
    ]))
    _run(db.sector_days.insert_many([{"user_id": str(ba), "date": f"2026-10-{d}", "breakdown": {"doors": 100}}
                                     for d in (29, 30, 31)]))
    dev = _run(ctx.development_of(str(ba)))
    assert "signing up on their own" in dev["stage_of_development"]
    assert dev["days_in_field_with_a_breakdown"] == 3 and dev["new_start"]["on_day"] == 8
    last = dev["new_start"]["recent_graded_days"][-1]
    assert last["skills"] == {"intro": "Excellent", "close": "Average"} and last["own_sign_ups"] == 3
    assert last["biggest_weakness"] == "Rushes the close"


def test_coaching_fits_the_persons_stage():
    from core.sales_coaching import BIG_COACH
    assert "COACH THEM FOR THEIR STAGE" in BIG_COACH and "never suggest demonstrating" in BIG_COACH
    assert "each on their own doors" in BIG_COACH
    assert "show them an example once or twice" in BIG_COACH and "a retrain" in BIG_COACH


def test_past_chats_are_your_own_and_can_be_carried_on(db, monkeypatch):
    """The Owner, 5 Nov 2026: each person sees only their own past chats."""
    me, other = _ba(), _ba()
    today = ai.today_uk().isoformat()
    _run(db.ai_conversations.insert_many([
        {"id": "c-old", "user_id": me["id"], "date": "2026-11-01", "closed": True, "created_at": "2026-11-01T10:00",
         "updated_at": "2026-11-01T10:05",
         "messages": [{"role": "user", "text": "How do I close more?"}, {"role": "assistant", "text": "…"}]},
        {"id": "c-now", "user_id": me["id"], "date": today, "created_at": f"{today}T09:00", "updated_at": f"{today}T09:01",
         "messages": [{"role": "user", "text": "Why are my pitches low?"}, {"role": "assistant", "text": "…"}]},
        {"id": "c-empty", "user_id": me["id"], "date": "2026-11-02", "closed": True, "messages": []},
        {"id": "c-theirs", "user_id": other["id"], "date": today, "messages": [{"role": "user", "text": "Mine"}]},
    ]))
    _login(monkeypatch, me)
    out = _run(ai.past_chats(_Req()))["chats"]
    assert [c["id"] for c in out] == ["c-now", "c-old"]
    assert out[0]["current"] is True and out[1]["title"] == "How do I close more?"
    with pytest.raises(HTTPException) as e:
        _run(ai.past_chat("c-theirs", _Req()))
    assert e.value.status_code == 404
    assert _run(ai.past_chat("c-old", _Req()))["conversation"]["id"] == "c-old"
    _run(ai.reopen_chat("c-old", _Req()))
    assert _run(ai._todays_chat(me["id"]))["id"] == "c-old"
    assert _run(db.ai_conversations.find_one({"id": "c-now"}))["closed"] is True
    with pytest.raises(HTTPException):
        _run(ai.reopen_chat("c-theirs", _Req()))


def test_coaching_library_is_in_both_ais():
    """The Owner's coaching library (24 Nov 2026): how we coach, picking people up
    and the situation playbook go to the app's AI and the connector."""
    from core.sales_coaching import COACHING_GUIDE, HOW_WE_COACH, PICK_UP, SITUATIONS
    from routes import ai_assistant, claude_connector
    assert "Diagnose before you motivate" in HOW_WE_COACH
    assert "It happens, it's okay" in HOW_WE_COACH and "Never call it normal" in HOW_WE_COACH
    assert "GP" in PICK_UP and "not a counsellor" in PICK_UP
    assert "giving it a proper go for the first few weeks" in SITUATIONS
    assert "24. Money and breakeven" in SITUATIONS
    assert "When a BA asks about themselves" in SITUATIONS
    for banned in ("Chimp", "Sinek", "Voss", "Radical Candor", "Multipliers", "Louis"):
        assert banned not in COACHING_GUIDE, banned
    for word in ("salary", "wages", "bonus", "boss", "promotion", "hire "):
        assert word not in COACHING_GUIDE.lower(), word
    assert COACHING_GUIDE in ai_assistant.ABOUT
    assert "HOW WE COACH" in claude_connector.instructions()


def test_days_so_far_reads_in_office_and_off_days():
    from datetime import date
    from core.ai_context import _days_so_far
    days = [{"status": "pc"}, {"status": "pc"}, {"status": "in", "over30": 1, "under30": 1},
            {"status": "in", "over30": 3}, {"status": "off"}, {"status": "off"}, {"status": "off"}]
    # Thursday: Mon–Wed are on Bells, today isn't yet.
    assert _days_so_far(days, date(2026, 12, 3), True) == [
        "Mon: in office", "Tue: in office", "Wed: in the field, 2 sign-ups"]
    assert _days_so_far(days, date(2026, 12, 3), False)[-1] == "Sat: not filled in"


def test_fit_slims_everyone_before_dropping_anyone():
    from core.ai_context import _fit, MAX_CONTEXT_CHARS
    team = [{"name": f"Person {i}", "sign_ups_by_week": [1] * 6, "this_week_days": ["Mon: in office"],
             "recent_breakdowns": [{"date": "2026-12-01", "why": "x" * 1500}] * 3} for i in range(12)]
    out = json.loads(_fit({"team": team, "my_recent_sector_days": []}))
    assert len(out["team"]) == 12 and len(json.dumps(out)) <= MAX_CONTEXT_CHARS
