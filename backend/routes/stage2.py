"""The Stage 2 days (core/stage2_manual.py) and COD in the car (core/car_cod.py).

- GET  /stage2/day?day=9..19&user_id=   a Stage 2 day page: the teach, what good
                                         looks like, the drill, the quiz, the car
                                         part, Coach notes, the grading
- POST /stage2/quiz                     the BA's own quiz: all right = Know on
                                         the day's COD 2 items
- PUT  /stage2/grade                    whoever leads their hop (or their Coach,
                                         or an Admin) grades the day
- GET  /car-cod/today                   my learners on my bunny hops today, with
                                         what to teach in the car
- POST /car-cod/taught                  taught in the car: Know on today's items

Who sees a day: the BA, anyone who can see their COD (their Coach, Admins), or
whoever is on their bunny hop today or yesterday. Who grades: anyone of those
but the BA themselves (the Owner, 14 Dec 2026: "the grade is with whoever does
the hop").
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Optional

from bson import ObjectId
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

from auth import get_current_user
from core import car_cod
from core import cod_calendar as cal
from core import stage2_manual as s2
from core.app_time import APP_TZ
from database import db
from routes.cod_focus import can_see, can_set

logger = logging.getLogger(__name__)
router = APIRouter()

GRADES = ("Not Learnt", "Know", "Do", "Deliver")
RUNG = {"Not Learnt": 0, "Know": 1, "Do": 2, "Deliver": 3}
DELIVER_DAYS = 3  # one good day is never Deliver (the Owner, 28 Oct 2026)


def _today() -> str:
    return datetime.now(APP_TZ).date().isoformat()


async def _target(user_id: str) -> dict:
    u = await db.users.find_one({"_id": ObjectId(user_id)}, {"name": 1, "role": 1, "office_id": 1, "deleted": 1,
                                                          "is_active": 1, "reports_to": 1}) \
        if ObjectId.is_valid(user_id or "") else None
    if not u:
        raise HTTPException(status_code=404, detail="Person not found")
    return u


async def _access(me: dict, uid: str, target: dict) -> tuple[bool, bool]:
    """(can see, can grade)."""
    if str(me["id"]) == uid:
        return True, False
    hop = await car_cod.leads_hop(str(me["id"]), uid, target.get("office_id"))
    coach = await can_set(me, target)
    see = hop or coach or await can_see(me, target)
    return see, hop or coach


async def _grades_of(uid: str) -> dict:
    """day → its record."""
    return {r["day"]: r async for r in db.stage2_days.find({"user_id": uid}, {"_id": 0})}


def _behind(st: dict, cal_day: int, records: dict) -> list[dict]:
    """Earlier days' items that didn't land: not at Know yet, or graded below Do."""
    out, seen = [], set()
    for d in st["days"]:
        if d["day"] >= cal_day:
            break
        rec = records.get(s2.day_number(d["day"])) or {}
        for it in d["items"]:
            g = (rec.get("grades") or {}).get(it["module_id"])
            low = int(it.get("ladder") or 0) < 1 or (g in ("Not Learnt", "Know") and int(it.get("ladder") or 0) < 2)
            if low and it["module_id"] not in seen:
                seen.add(it["module_id"])
                out.append({**it, "from_day": s2.day_number(d["day"]), "grade": g})
    return out


@router.get("/stage2/day")
async def stage2_day(request: Request, day: Optional[int] = None, user_id: Optional[str] = None):
    me = await get_current_user(request)
    uid = user_id or str(me["id"])
    target = await _target(uid)
    see, grade = await _access(me, uid, target)
    if not see:
        raise HTTPException(status_code=403, detail="You can't see this person's Stage 2")
    doc = await db.cod_calendars.find_one({"user_id": uid}, {"_id": 0})
    if not doc:
        return {"day": None, "reason": "no_calendar", "name": target.get("name") or ""}
    lad = await cal.ladders(uid, cal.module_ids_of(doc))
    today = _today()
    st = cal.status(doc, lad, today)
    if not st["total"]:
        return {"day": None, "reason": "no_calendar", "name": target.get("name") or ""}
    if day is None:
        cur = next((d for d in st["days"] if d["is_today"]), None) or \
            next((d for d in st["days"] if d["date"] >= today), None) or st["days"][-1]
        cal_day = cur["day"]
    else:
        cal_day = s2.calendar_day(day)
    d = next((x for x in st["days"] if x["day"] == cal_day), None)
    if not d:
        raise HTTPException(status_code=404, detail="That day isn't on their Stage 2")
    content = s2.content_for(d["items"])
    records = await _grades_of(uid)
    number = s2.day_number(cal_day)
    rec = records.get(number) or {}
    is_me = uid == str(me["id"])
    out_content = None
    if content:
        out_content = s2.public(content)
        if not is_me:
            out_content["quiz_answers"] = [{"answer": q["answer"], "why": q["why"]} for q in content["quiz"]]
    return {
        "day": number, "calendar_day": cal_day, "total": st["total"], "first_day": s2.FIRST_DAY,
        "last_day": s2.day_number(st["total"]), "date": d["date"], "is_today": d["is_today"],
        "user_id": uid, "name": target.get("name") or "", "is_me": is_me,
        "can_grade": grade and d["date"] <= today,
        "content": out_content,
        "items": [{"module_id": it["module_id"], "topic": it["topic"], "part": it.get("part"),
                   "ladder": int(it.get("ladder") or 0)} for it in d["items"]],
        "behind": _behind(st, cal_day, records),
        "record": {k: rec.get(k) for k in ("grades", "win", "focus", "graded_by_name", "graded_at",
                                           "quiz_passed", "car_taught_by_name", "car_taught_at")},
        "days": [{"day": s2.day_number(x["day"]), "date": x["date"], "taught": x["taught"], "behind": x["behind"],
                  "is_today": x["is_today"], "graded": bool((records.get(s2.day_number(x["day"])) or {}).get("graded_at"))}
                 for x in st["days"]],
    }


class QuizBody(BaseModel):
    day: int
    answers: list[Optional[int]]


async def _know(uid: str, module_ids: list[str], by: str, source: str) -> int:
    from core.cod_ticks import raise_rung
    n = 0
    async for m in db.training_modules.find({"id": {"$in": module_ids}}, {"_id": 0, "id": 1, "stage": 1}):
        n += int(await raise_rung(uid, m, 1, by, _today(), source))
    return n


@router.post("/stage2/quiz")
async def stage2_quiz(body: QuizBody, request: Request):
    """Your own quiz for a Stage 2 day. All three right ticks Know on its COD 2
    items. You can take it again until it's right."""
    me = await get_current_user(request)
    uid = str(me["id"])
    doc = await db.cod_calendars.find_one({"user_id": uid}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="You're not on Stage 2")
    cal_day = s2.calendar_day(body.day)
    d = next((x for i, x in enumerate(doc.get("days") or []) if i + 1 == cal_day), None)
    if not d:
        raise HTTPException(status_code=404, detail="That day isn't on your Stage 2")
    content = s2.content_for(d["items"])
    if not content:
        raise HTTPException(status_code=404, detail="No quiz for that day")
    res = s2.mark(content, body.answers)
    if res["passed"]:
        await _know(uid, [it["module_id"] for it in d["items"]], uid, "stage2_quiz")
        await db.stage2_days.update_one(
            {"user_id": uid, "day": body.day},
            {"$set": {"quiz_passed": True, "quiz_at": datetime.now(timezone.utc).isoformat(), "date": d["date"]},
             "$setOnInsert": {"user_id": uid, "day": body.day}}, upsert=True)
    return res


class GradeBody(BaseModel):
    user_id: str
    day: int
    grades: dict[str, str]
    win: Optional[str] = None
    focus: Optional[str] = None


@router.put("/stage2/grade")
async def stage2_grade(body: GradeBody, request: Request):
    """Grade a Stage 2 day: each item (today's and any still behind) Not Learnt /
    Know / Do / Deliver, Today's win and Focus for tomorrow. Moves their COD up
    to the rung shown (never down); Deliver only once it's been Deliver on
    DELIVER_DAYS separate days, until then Do."""
    me = await get_current_user(request)
    target = await _target(body.user_id)
    _, grade = await _access(me, body.user_id, target)
    if not grade:
        raise HTTPException(status_code=403, detail="Only whoever leads their hop, their Coach or an Admin can grade this")
    page = await stage2_day(request, day=body.day, user_id=body.user_id)
    if not page.get("day"):
        raise HTTPException(status_code=404, detail="They're not on Stage 2")
    if page["date"] > _today():
        raise HTTPException(status_code=400, detail="That day hasn't happened yet")
    allowed = {it["module_id"] for it in page["items"]} | {it["module_id"] for it in page["behind"]}
    grades = {k: v for k, v in (body.grades or {}).items() if k in allowed and v in GRADES}
    if not grades:
        raise HTTPException(status_code=400, detail="Pick a grade for at least one item")
    now = datetime.now(timezone.utc).isoformat()
    await db.stage2_days.update_one(
        {"user_id": body.user_id, "day": body.day},
        {"$set": {"grades": grades, "win": (body.win or "").strip(), "focus": (body.focus or "").strip(),
                  "graded_by_id": str(me["id"]), "graded_by_name": me.get("name") or "", "graded_at": now,
                  "date": page["date"], "office_id": target.get("office_id")},
         "$setOnInsert": {"user_id": body.user_id, "day": body.day}}, upsert=True)
    from core.cod_ticks import raise_rung
    moved = 0
    async for m in db.training_modules.find({"id": {"$in": list(grades)}}, {"_id": 0, "id": 1, "stage": 1}):
        rung = RUNG[grades[m["id"]]]
        if rung >= 3:
            days = await db.stage2_days.count_documents({"user_id": body.user_id, f"grades.{m['id']}": "Deliver"})
            if days < DELIVER_DAYS:
                rung = 2
        if rung:
            moved += int(await raise_rung(body.user_id, m, rung, str(me["id"]), _today(), "stage2_day"))
    try:
        from core.push import send_push_to_user
        msg = (body.win or "").strip() or "Tap to see your grades."
        await send_push_to_user(body.user_id, f"Day {body.day} graded", msg[:140],
                                {"type": "stage2_graded", "url": f"/stage2/{body.day}"})
    except Exception:
        logger.warning("stage2: graded push failed", exc_info=True)
    return {"saved": True, "cod_moved": moved}


# ── COD in the car ─────────────────────────────────────────────────────────

async def _assessment_id(hire_id: str, day: int) -> Optional[str]:
    a = await db.daily_assessments.find_one({"new_hire_id": hire_id, "day_number": day}, {"_id": 0, "id": 1})
    return (a or {}).get("id")


@router.get("/car-cod/today")
async def car_today(request: Request):
    """The people I lead on a bunny hop today who are on Stage 1 or 2, with
    what to teach them in the car."""
    me = await get_current_user(request)
    on = _today()
    rows = (await car_cod.todays_learners(me.get("office_id"), on)).get(str(me["id"]), [])
    out = []
    for r in rows:
        rec = await db.stage2_days.find_one({"user_id": r["user_id"], "day": r["day"]}, {"_id": 0}) \
            if r["stage"] == 2 else await db.car_cod_taught.find_one({"user_id": r["user_id"], "date": on}, {"_id": 0})
        row = {"user_id": r["user_id"], "name": r["name"], "stage": r["stage"], "day": r["day"],
               "items": r["items"], "taught": bool((rec or {}).get("car_taught_at")),
               "graded": bool((rec or {}).get("graded_at")) if r["stage"] == 2 else None}
        if r["stage"] == 2 and r.get("content"):
            c = r["content"]
            row["car"] = c.get("car")
            row["quiz"] = c.get("quiz")       # asked out loud, with the answers
            row["title"] = c.get("title")
        else:
            row["title"] = " + ".join(it["topic"] for it in r["items"])
            row["assessment_id"] = await _assessment_id(r.get("hire_id"), r["day"])
            done = await db.daily_assessments.find_one({"id": row["assessment_id"]}, {"_id": 0, "completed": 1}) \
                if row["assessment_id"] else None
            row["graded"] = bool((done or {}).get("completed"))
        out.append(row)
    return {"date": on, "people": out}


class TaughtBody(BaseModel):
    user_id: str


@router.post("/car-cod/taught")
async def car_taught(body: TaughtBody, request: Request):
    """Taught in the car: today's COD items go to Know."""
    me = await get_current_user(request)
    target = await _target(body.user_id)
    if str(me["id"]) == body.user_id:
        raise HTTPException(status_code=400, detail="Someone else teaches you this one")
    if not (await car_cod.leads_hop(str(me["id"]), body.user_id, target.get("office_id")) or await can_set(me, target)):
        raise HTTPException(status_code=403, detail="Only whoever leads their hop, their Coach or an Admin")
    on = _today()
    lr = await car_cod.learner(body.user_id, on)
    if not lr:
        raise HTTPException(status_code=404, detail="Nothing to teach them today")
    n = await _know(body.user_id, [it["module_id"] for it in lr["items"]], str(me["id"]), "car_cod")
    stamp = {"car_taught_by_id": str(me["id"]), "car_taught_by_name": me.get("name") or "",
             "car_taught_at": datetime.now(timezone.utc).isoformat()}
    if lr["stage"] == 2:
        await db.stage2_days.update_one({"user_id": body.user_id, "day": lr["day"]},
                                        {"$set": stamp, "$setOnInsert": {"user_id": body.user_id, "day": lr["day"]}},
                                        upsert=True)
    else:
        await db.car_cod_taught.update_one({"user_id": body.user_id, "date": on},
                                           {"$set": {**stamp, "day": lr["day"], "user_id": body.user_id, "date": on}},
                                           upsert=True)
    return {"know_ticked": n}
