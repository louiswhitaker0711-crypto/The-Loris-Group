"""The new start's Academy Home and Quiz time (the Owner, 30 Nov 2026).

Two things for the BA Academy (Days 1-2), both per office:

1. What the new start's Home says that only the Owner can write: a note
   from the Owner, what time to be in tomorrow and what to bring (for Day 2
   and for Wednesday's shadow day), and first-week stories from the team.
   Plus the figures for "What you could earn", worked out from the office's
   Rates (a Gold fee up front, The Round and week 4 each on 3 in 4).

    GET /api/academy/home            anyone signed in, their own office
    PUT /api/academy/home            Admin: {owner_note, day2_time, day2_bring,
                                     wed_time, wed_bring, stories: [...]}

2. Quiz time: a live quiz the Owner runs in the room, Kahoot style. The
   Owner starts one of the Academy quizzes; it opens on every new start's
   phone; each question has a countdown; faster right answers score more;
   the Owner's screen shows how many picked each answer and a leaderboard.
   When it ends, each person's answers go into their own workbook, so the
   quiz counts as done there too.

   The quiz content lives in the app (frontend/src/academy/), so the Owner's
   screen tells the server each question's right answer as it opens it.

    POST /api/academy/live                {day, quiz_id, n}      Admin: start (ends any open one);
                                          day 3 = a morning meeting quiz for the whole office
    GET  /api/academy/live                the office's quiz today, as you see it
    POST /api/academy/live/{id}/join      join (new starts, or anyone)
    POST /api/academy/live/{id}/question  {q, correct, seconds}  Admin: open question q
    POST /api/academy/live/{id}/reveal    Admin: show the answer
    POST /api/academy/live/{id}/answer    {q, a}                 answer the open question
    POST /api/academy/live/{id}/end       Admin: finish, answers saved to workbooks
"""
from __future__ import annotations

import re
import uuid
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import APIRouter, HTTPException, Request

from auth import get_current_user
from core.app_time import APP_TZ
from core.vertex_pay import normalize_fees
from database import db

router = APIRouter()

SHARE = 0.75            # The Round and week 4: 3 in 4 sign-ups (the Owner, 30 Nov 2026)
MAX_NOTE = 1200
MAX_SHORT = 200
MAX_STORIES = 12
MAX_STORY = 600
DEFAULT_SECONDS = 15
# Morning meeting quizzes (the Owner, 21 Dec 2026) run through Quiz time as
# "day 3": the whole office plays, nothing goes into the Academy workbooks.
MEETING_DAY = 3
MAX_SECONDS = 60
_KEY = re.compile(r"^[A-Za-z0-9_-]{1,40}$")
_TIME = re.compile(r"^\d{1,2}[:.]\d{2}$")


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _today() -> str:
    return datetime.now(APP_TZ).date().isoformat()


def _is_admin(user: dict) -> bool:
    return (user.get("role") or "").lower() == "admin"


def _first(name: str) -> str:
    return (name or "").strip().split(" ")[0] or "Someone"


# ── 1. The Academy Home ─────────────────────────────────────────────────────

def earnings(fees: Optional[dict]) -> dict:
    """One Gold sign-up: the fee up front, plus The Round and the week-4
    payment each on 3 in 4 (£20 + £6 + £6 = £32 by default)."""
    f = normalize_fees(fees)
    gold, rnd, wk4 = float(f["fee_target"]), float(f["fee_membership"]), float(f["retention_target"])
    per = round(gold + SHARE * rnd + SHARE * wk4, 2)
    return {"gold": gold, "round": rnd, "week4": wk4, "share": SHARE, "per_sign_up": per,
            "weeks": [{"a_day": n, "days": 6, "week": round(per * n * 6)} for n in (3, 4, 5, 6)]}


def _text(v: Any, n: int) -> str:
    return str(v or "").strip()[:n] if isinstance(v, (str, int, float)) else ""


def _url(v: Any) -> str:
    u = _text(v, 500)
    return u if u.startswith("https://") else ""


def clean_settings(body: Any) -> dict:
    if not isinstance(body, dict):
        raise HTTPException(status_code=400, detail="Send the settings as an object")
    out = {
        "owner_note": _text(body.get("owner_note"), MAX_NOTE),
        "day2_bring": _text(body.get("day2_bring"), MAX_SHORT),
        "wed_bring": _text(body.get("wed_bring"), MAX_SHORT),
    }
    for k in ("day2_time", "wed_time"):
        t = _text(body.get(k), 5).replace(".", ":")
        if t and not _TIME.match(t):
            raise HTTPException(status_code=400, detail="Times look like 10:30")
        out[k] = t
    stories = []
    for s in (body.get("stories") if isinstance(body.get("stories"), list) else [])[:MAX_STORIES]:
        if not isinstance(s, dict):
            continue
        story = {
            "id": _text(s.get("id"), 40) if _KEY.match(_text(s.get("id"), 40) or "-") else "",
            "name": _text(s.get("name"), 60),
            "role": _text(s.get("role"), 80),
            "text": _text(s.get("text"), MAX_STORY),
            "video_url": _url(s.get("video_url")),
        }
        if not (story["name"] and (story["text"] or story["video_url"])):
            continue
        story["id"] = story["id"] or uuid.uuid4().hex[:12]
        stories.append(story)
    out["stories"] = stories
    return out


@router.get("/academy/home")
async def academy_home(request: Request):
    user = await get_current_user(request)
    office = user.get("office_id")
    doc = await db.academy_home.find_one({"office_id": office}, {"_id": 0}) or {}
    fees = (await db.commission_fees.find_one({"office_id": office}, {"_id": 0})
            or await db.commission_fees.find_one({}, {"_id": 0}))
    return {
        "owner_note": doc.get("owner_note") or "",
        "owner_name": doc.get("owner_name") or "",
        "day2_time": doc.get("day2_time") or "", "day2_bring": doc.get("day2_bring") or "",
        "wed_time": doc.get("wed_time") or "", "wed_bring": doc.get("wed_bring") or "",
        "stories": doc.get("stories") or [],
        "earnings": earnings(fees),
        "can_edit": _is_admin(user) and not user.get("is_viewer"),
    }


@router.put("/academy/home")
async def save_academy_home(request: Request):
    user = await get_current_user(request)
    if not _is_admin(user) or user.get("is_viewer"):
        raise HTTPException(status_code=403, detail="Only an Admin can change this")
    data = clean_settings(await request.json())
    now = _now().isoformat()
    await db.academy_home.update_one(
        {"office_id": user.get("office_id")},
        {"$set": {**data, "owner_name": _first(user.get("name") or ""), "updated_at": now,
                  "updated_by": str(user["id"])},
         "$setOnInsert": {"office_id": user.get("office_id"), "created_at": now}},
        upsert=True)
    return {"ok": True}


# ── 2. Quiz time ────────────────────────────────────────────────────────────

def points_for(correct: bool, elapsed: float, seconds: int) -> int:
    """A right answer: 500 for being right, up to 500 more for speed.
    A wrong answer, or one after the time's up: 0."""
    if not correct or elapsed < 0 or elapsed > seconds + 1:
        return 0
    left = max(0.0, 1 - elapsed / max(1, seconds))
    return 500 + round(500 * left)


def standings(session: dict) -> list[dict]:
    """Everyone who's joined, best first: points, then right answers."""
    rows = []
    for uid, p in (session.get("players") or {}).items():
        answers = p.get("answers") or {}
        rows.append({"user_id": uid, "name": p.get("name") or "",
                     "points": sum(int(a.get("points") or 0) for a in answers.values()),
                     "right": sum(1 for a in answers.values() if a.get("right"))})
    rows.sort(key=lambda r: (-r["points"], -r["right"], r["name"].lower()))
    for i, r in enumerate(rows):
        r["rank"] = i + 1
    return rows


def view(session: dict, user: dict) -> dict:
    """The quiz as this person sees it. Everyone sees the leaderboard;
    the answer counts and the right answer only once revealed (the host
    always sees the counts)."""
    me = str(user["id"])
    host = _is_admin(user)
    q = session.get("q")
    status = session.get("status")
    players = session.get("players") or {}
    board = standings(session)
    mine = players.get(me)
    my_answer = ((mine or {}).get("answers") or {}).get(str(q)) if q is not None else None
    counts = [0, 0, 0, 0]
    answered = 0
    for p in players.values():
        a = (p.get("answers") or {}).get(str(q)) if q is not None else None
        if a is not None:
            answered += 1
            if 0 <= int(a.get("a", -1)) < 4:
                counts[int(a["a"])] += 1
    show = host or status in ("reveal", "done")
    started = session.get("q_started_at")
    remaining = None
    if status == "question" and started:
        try:
            elapsed = (_now() - datetime.fromisoformat(started)).total_seconds()
            remaining = max(0, round(int(session.get("seconds") or DEFAULT_SECONDS) - elapsed, 1))
        except ValueError:
            remaining = None
    my_row = next((r for r in board if r["user_id"] == me), None)
    return {
        "id": session["id"], "day": session.get("day"), "quiz_id": session.get("quiz_id"),
        "n": session.get("n"), "status": status, "q": q, "seconds": session.get("seconds") or DEFAULT_SECONDS,
        "remaining": remaining, "host": host, "host_name": session.get("host_name") or "",
        "joined": bool(mine), "players": len(players), "answered": answered,
        "counts": counts if show else None,
        "correct": session.get("correct") if status in ("reveal", "done") else None,
        "my_answer": my_answer, "me": my_row,
        "board": board if (host or status in ("reveal", "done", "lobby")) else board[:5],
    }


async def _session(sid: str, user: dict) -> dict:
    s = await db.quiz_sessions.find_one({"id": sid, "office_id": user.get("office_id")}, {"_id": 0})
    if not s:
        raise HTTPException(status_code=404, detail="That quiz has finished")
    return s


def _host(user: dict) -> None:
    if not _is_admin(user) or user.get("is_viewer"):
        raise HTTPException(status_code=403, detail="Only the Owner or an Admin can run Quiz time")


@router.post("/academy/live")
async def start_live(request: Request):
    user = await get_current_user(request)
    _host(user)
    body = await request.json()
    day = body.get("day")
    quiz_id = _text(body.get("quiz_id"), 40)
    try:
        n = int(body.get("n"))
    except (TypeError, ValueError):
        n = 0
    if day not in (1, 2, MEETING_DAY) or not _KEY.match(quiz_id or "-") or not 1 <= n <= 40:
        raise HTTPException(status_code=400, detail="Pick a quiz")
    office = user.get("office_id")
    now = _now().isoformat()
    await db.quiz_sessions.update_many({"office_id": office, "status": {"$ne": "done"}},
                                       {"$set": {"status": "done", "ended_at": now}})
    s = {"id": uuid.uuid4().hex, "office_id": office, "date": _today(), "day": day, "quiz_id": quiz_id,
         "n": n, "status": "lobby", "q": None, "correct": None, "seconds": DEFAULT_SECONDS,
         "host_id": str(user["id"]), "host_name": _first(user.get("name") or ""),
         "players": {}, "created_at": now}
    await db.quiz_sessions.insert_one(dict(s))
    # A nudge to open it: everyone in the office for a morning meeting quiz,
    # otherwise everyone on an Academy day.
    try:
        from core.push import send_push_to_user
        if day == MEETING_DAY:
            ids = [str(u["_id"]) async for u in db.users.find(
                {"office_id": office, "is_active": {"$ne": False}, "deleted": {"$ne": True},
                 "is_viewer": {"$ne": True}}, {"_id": 1})
                   if str(u["_id"]) != str(user["id"])]
        else:
            hires = await db.new_hires.find(
                {"active": True, "office_id": office, "current_day": {"$lte": 2},
                 "trainee_user_id": {"$nin": [None, ""]}}, {"_id": 0, "trainee_user_id": 1}).to_list(60)
            ids = [str(h["trainee_user_id"]) for h in hires]
        for uid in ids:
            await send_push_to_user(uid, "Quiz time!",
                                    "Open the app to join the quiz.", {"type": "quiz_live", "url": "/quiz-live"})
    except Exception:
        pass
    return view(s, user)


@router.get("/academy/live")
async def get_live(request: Request):
    user = await get_current_user(request)
    s = await db.quiz_sessions.find_one(
        {"office_id": user.get("office_id"), "date": _today()}, {"_id": 0}, sort=[("created_at", -1)])
    if not s:
        return {"session": None}
    return {"session": view(s, user)}


@router.post("/academy/live/{sid}/join")
async def join_live(sid: str, request: Request):
    user = await get_current_user(request)
    s = await _session(sid, user)
    me = str(user["id"])
    if s.get("status") == "done":
        raise HTTPException(status_code=400, detail="That quiz has finished")
    if me not in (s.get("players") or {}):
        await db.quiz_sessions.update_one(
            {"id": sid, f"players.{me}": {"$exists": False}},
            {"$set": {f"players.{me}": {"name": _first(user.get("name") or ""), "answers": {},
                                        "joined_at": _now().isoformat()}}})
    return view(await _session(sid, user), user)


@router.post("/academy/live/{sid}/question")
async def open_question(sid: str, request: Request):
    user = await get_current_user(request)
    _host(user)
    s = await _session(sid, user)
    body = await request.json()
    try:
        q, correct = int(body.get("q")), int(body.get("correct"))
        seconds = int(body.get("seconds") or DEFAULT_SECONDS)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Which question?")
    if not (0 <= q < int(s.get("n") or 0) and 0 <= correct < 4 and 5 <= seconds <= MAX_SECONDS):
        raise HTTPException(status_code=400, detail="Which question?")
    await db.quiz_sessions.update_one({"id": sid}, {"$set": {
        "status": "question", "q": q, "correct": correct, "seconds": seconds,
        "q_started_at": _now().isoformat()}})
    return view(await _session(sid, user), user)


@router.post("/academy/live/{sid}/reveal")
async def reveal(sid: str, request: Request):
    user = await get_current_user(request)
    _host(user)
    await _session(sid, user)
    await db.quiz_sessions.update_one({"id": sid, "status": "question"}, {"$set": {"status": "reveal"}})
    return view(await _session(sid, user), user)


@router.post("/academy/live/{sid}/answer")
async def answer(sid: str, request: Request):
    user = await get_current_user(request)
    s = await _session(sid, user)
    body = await request.json()
    try:
        q, a = int(body.get("q")), int(body.get("a"))
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Pick an answer")
    me = str(user["id"])
    if s.get("status") != "question" or q != s.get("q") or not 0 <= a < 4:
        raise HTTPException(status_code=400, detail="Too late for that one")
    if me not in (s.get("players") or {}):
        await db.quiz_sessions.update_one(
            {"id": sid, f"players.{me}": {"$exists": False}},
            {"$set": {f"players.{me}": {"name": _first(user.get("name") or ""), "answers": {},
                                        "joined_at": _now().isoformat()}}})
    try:
        elapsed = (_now() - datetime.fromisoformat(s.get("q_started_at"))).total_seconds()
    except (TypeError, ValueError):
        elapsed = 0.0
    seconds = int(s.get("seconds") or DEFAULT_SECONDS)
    if elapsed > seconds + 1:
        raise HTTPException(status_code=400, detail="Time's up for that one")
    right = a == s.get("correct")
    # First answer counts: no changing it once locked in.
    await db.quiz_sessions.update_one(
        {"id": sid, f"players.{me}.answers.{q}": {"$exists": False}},
        {"$set": {f"players.{me}.answers.{q}": {"a": a, "right": right, "secs": round(elapsed, 2),
                                                 "points": points_for(right, elapsed, seconds)}}})
    return view(await _session(sid, user), user)


@router.post("/academy/live/{sid}/end")
async def end_live(sid: str, request: Request):
    user = await get_current_user(request)
    _host(user)
    s = await _session(sid, user)
    now = _now().isoformat()
    await db.quiz_sessions.update_one({"id": sid}, {"$set": {"status": "done", "ended_at": now}})
    # Each person's answers go into their own workbook for that quiz, so it
    # counts as done there (answers they'd already given are kept). A morning
    # meeting quiz has no workbook.
    for uid, p in ((s.get("players") or {}).items() if s.get("day") != MEETING_DAY else []):
        answers = {str(k): int(v.get("a")) for k, v in (p.get("answers") or {}).items()
                   if isinstance(v, dict) and isinstance(v.get("a"), int)}
        if not answers:
            continue
        doc = await db.academy_workbooks.find_one({"user_id": uid, "day": s["day"]}, {"_id": 0, "quiz": 1}) or {}
        merged = {**answers, **((doc.get("quiz") or {}).get(s["quiz_id"]) or {})}
        await db.academy_workbooks.update_one(
            {"user_id": uid, "day": s["day"]},
            {"$set": {f"quiz.{s['quiz_id']}": merged, "office_id": s.get("office_id"), "updated_at": now},
             "$setOnInsert": {"user_id": uid, "day": s["day"], "created_at": now}},
            upsert=True)
    s["status"] = "done"
    return view(s, user)
