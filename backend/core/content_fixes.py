"""Startup content fixes — matched-text healing of live per-office training
content, plus a small data backfill. Wired into server.py's startup event;
safe to run on every boot:

  • Training-module + training-manual text fixes only touch a live doc whose
    stored text still EXACTLY equals the old seed/enrichment text. Docs an
    admin has edited are counted as skipped and logged — never clobbered.
    (Fixing the seed files alone does nothing for live offices: content is
    seeded per office and admins can edit it, so we heal in place.)
  • Live modules seeded under the orphan enrichment key
    "Example Setting How/Why" (which matched no real seed topic) are deleted
    when their content is still the orphan text.
  • delivery_checklist rows created before office stamping get office_id
    backfilled via the assessment → new_hire join.

Returns {"fixed": n, "skipped_edited": n} plus per-step counters.
"""
import logging

from core.module_content import STAGE_2_CONTENT
from seed_data import TRAINING_MANUAL

logger = logging.getLogger(__name__)


# ── Old text, verbatim as previously seeded ────────────────────────────────
# These strings no longer exist anywhere else in the codebase (they were the
# pre-2026-08-audit enrichment entries in core/module_content.py). They are
# kept here ONLY so live docs can be matched exactly before being replaced.

_OLD_GRASP = {
    "trainee_content": "GRASP is the framework that keeps your sales conversations on rails. By identifying the customer's Goals, Reality, Options, Solution, and Process you uncover what they actually need and tailor your offer to it. It's the difference between pitching at people and selling with them. Used well, GRASP makes closes feel inevitable rather than forced.",
    "what_good_looks_like": [
        "Names each letter of GRASP and what it stands for",
        "Asks GRASP questions naturally during a real conversation",
        "Tailors solutions to the customer's actual reality",
        "Avoids jumping straight to the pitch before listening",
        "Reviews own calls against the GRASP structure",
    ],
    "leader_coaching_notes": [
        "Walk through GRASP letter-by-letter with concrete examples",
        "Roleplay customer interactions and stop at each phase to coach",
        "Listen to call recordings and grade against the GRASP framework",
        "Push them to ask better questions, not pitch faster",
    ],
}

# The orphan enrichment key removed from module_content.py — never matched a
# real seed topic, but a module row may exist with it from an older seed.
ORPHAN_MODULE_TOPIC = "Example Setting How/Why"
_ORPHAN_TRAINEE_CONTENT = "People don't follow what you say — they follow what you do. You'll learn why modeling the right behavior, work ethic, and attitude is the most powerful coaching tool you have. When trainees see you knock when it's raining, stay late on a tough day, or stay positive after a flat sit, they internalize standards faster than any speech could teach."

_MODULE_CONTENT_FIELDS = ("trainee_content", "what_good_looks_like", "leader_coaching_notes")


def module_text_fixes() -> list:
    """(stage, topic, old_fields, new_fields) specs for live training_modules.

    GRASP: an older enrichment taught a mangled GROW ("Goals, Reality,
    Options, Solution, Process"); unedited live docs still carrying that text
    are healed to the current GRASP content from core/module_content.py.
    """
    return [{"stage": 2, "topic": "GRASP", "old": _OLD_GRASP,
             "new": {k: STAGE_2_CONTENT["GRASP"][k] for k in _MODULE_CONTENT_FIELDS}}]


# ── Training-manual text fixes (matched by day + topic, not sequence, so a
#    reordered day still heals) ─────────────────────────────────────────────

def manual_text_fixes() -> list:
    """(day_number, topic, old_fields, new_fields) specs for training_manual.

    Old numbers contradicted DAY_TARGETS (targets are canonical):
      D3 'Daily Funnel Targets' / 'Field Activity Minimum' said 7(-8)
      presentations vs target_presentations=8; D7 'Daily KPI Standard' and
      D8 'Replicate the Day' said 40+ pitches / 3+ deals vs 45 intros /
      14 presentations / 4 sales.
    New text is pulled from the (already-corrected) seed so there is exactly
    one source of truth for the corrected wording.
    """
    olds = [
        (3, "Daily Funnel Targets", {
            "what_good_looks_like": "Show the full-trained-day funnel — 90 doors × 3 laps, 45 spoken to, 15 pitches, 12 closes, 10 on phone, 4-8 signups — then scale it to today: 25 spoken to and 7-8 presentations of their own. Check the count at lunch, not just end of day.",
            "expected_outcome": "You know what a full day looks like — and your Day-3 slice of it: 25 conversations, 7-8 presentations, tracked by lunch.",
        }),
        (3, "Field Activity Minimum", {
            "what_good_looks_like": "Hold the line on today's minimum: 25 spoken-to and 7 presentations out of their own mouth. If they're short at 3pm, tighten the laps and tell them why — the standard is the standard from day one.",
            "expected_outcome": "You hit 25 conversations and 7 presentations today — or you know exactly how short you were and what changes tomorrow.",
        }),
        (7, "Daily KPI Standard", {
            "what_good_looks_like": "Hold the solo-rep bar: 40+ pitches, 3+ deals, 1+ membership, 80%+ valid-sale rate. Have them check the count at lunch and at 3pm — a gap you catch at noon is coachable; a gap you find at 7pm is just a miss.",
            "expected_outcome": "You hit the solo bar — 40+ pitches, 3+ deals, 1+ membership, 80% valid — and you track it yourself through the day.",
        }),
        (8, "Replicate the Day", {
            "what_good_looks_like": "The proof of repeatability: hit the benchmark again — 40+ pitches, 3+ deals, 1+ membership — back to back. One good day is luck. Two in a row is a rep.",
            "expected_outcome": "You hit the benchmark two days running — 40+ pitches, 3+ deals, 1+ membership — proving yesterday wasn't luck.",
        }),
    ]
    fixes = []
    for day, topic, old in olds:
        seed = next((m for m in TRAINING_MANUAL
                     if m["day_number"] == day and m["topic"] == topic), None)
        if not seed:
            logger.warning(f"content_fixes: seed manual item D{day} '{topic}' not found — skipping fix")
            continue
        fixes.append({"day_number": day, "topic": topic, "old": old,
                      "new": {k: seed[k] for k in old}})
    return fixes


# ── Step runners ───────────────────────────────────────────────────────────


async def _fix_training_modules(db) -> tuple:
    """Matched-text replace across ALL offices (office_id None = global
    template included). A doc is fixed only when all three content fields
    still equal the old text exactly; anything else counts as admin-edited
    and is skipped. All-or-nothing per doc keeps the guarantee simple."""
    fixed = skipped = 0
    for fix in module_text_fixes():
        async for doc in db.training_modules.find({"stage": fix["stage"], "topic": fix["topic"]}):
            if all(doc.get(k) == fix["old"][k] for k in _MODULE_CONTENT_FIELDS):
                await db.training_modules.update_one(
                    {"id": doc["id"]}, {"$set": dict(fix["new"])}
                )
                fixed += 1
            else:
                skipped += 1
                logger.info(
                    f"content_fixes: module '{fix['topic']}' (office {doc.get('office_id')}) "
                    "differs from old seed text — admin-edited, skipped"
                )
    return fixed, skipped


async def _delete_orphan_modules(db) -> int:
    deleted = 0
    async for doc in db.training_modules.find({"topic": ORPHAN_MODULE_TOPIC}):
        if doc.get("trainee_content") == _ORPHAN_TRAINEE_CONTENT:
            await db.training_modules.delete_one({"id": doc["id"]})
            deleted += 1
        else:
            logger.info(
                f"content_fixes: orphan-topic module (office {doc.get('office_id')}) "
                "has edited content — left in place"
            )
    return deleted


async def _fix_training_manual(db) -> tuple:
    fixed = skipped = 0
    for fix in manual_text_fixes():
        async for doc in db.training_manual.find({"day_number": fix["day_number"], "topic": fix["topic"]}):
            if all(doc.get(k) == fix["old"][k] for k in fix["old"]):
                await db.training_manual.update_one(
                    {"_id": doc["_id"]}, {"$set": dict(fix["new"])}
                )
                fixed += 1
            else:
                skipped += 1
                logger.info(
                    f"content_fixes: manual item D{fix['day_number']} '{fix['topic']}' "
                    f"(office {doc.get('office_id')}) differs from old seed text — admin-edited, skipped"
                )
    return fixed, skipped


async def _backfill_checklist_office_ids(db) -> int:
    """Stamp office_id on legacy delivery_checklist rows via the
    assessment_id → daily_assessments.new_hire_id → new_hires.office_id join.
    Rows whose chain is broken (deleted hire/assessment) stay unstamped —
    they belong to no office and single-office updates matching
    office_id ∈ {office, None} treat them as harmless legacy rows."""
    aids = await db.delivery_checklist.distinct("assessment_id", {"office_id": None})
    aids = [a for a in aids if a]
    if not aids:
        return 0
    aid_to_hire = {}
    async for a in db.daily_assessments.find({"id": {"$in": aids}}, {"id": 1, "new_hire_id": 1}):
        aid_to_hire[a["id"]] = a.get("new_hire_id")
    hire_ids = sorted({h for h in aid_to_hire.values() if h})
    hire_to_office = {}
    async for h in db.new_hires.find({"id": {"$in": hire_ids}}, {"id": 1, "office_id": 1}):
        hire_to_office[h["id"]] = h.get("office_id")
    stamped = 0
    for aid in aids:
        office_id = hire_to_office.get(aid_to_hire.get(aid) or "")
        if not office_id:
            continue
        res = await db.delivery_checklist.update_many(
            {"assessment_id": aid, "office_id": None},
            {"$set": {"office_id": office_id}},
        )
        stamped += getattr(res, "modified_count", 0) or 0
    if stamped:
        logger.info(f"content_fixes: backfilled office_id on {stamped} delivery_checklist rows")
    return stamped


# ── G.I.F.T.S: the charity version → the Modern Milkman booklet's (24 Oct 2026)
#    The CoD "Impulses" item and the Day 5 checklist still taught the
#    fundraising G.I.F.T.S. The booklet's (Campaign Knowledge → G.I.F.T.S):
#    Greed, Indifference, Fear of loss, The Jones theory, Sense of urgency.

OLD_GIFTS = "Generosity, Indifference, Feel Good Factor, Tone of Voice / Body Language, Support"
NEW_GIFTS = "Greed, Indifference, Fear of loss, The Jones theory, Sense of urgency"
GIFTS_MANUAL_TOPICS = ("Impulse Factors", "Identify the G.I.F.T.S Impulse")


def _swap_gifts(v):
    """The old letters wherever they appear in a field (a string or list of strings)."""
    if isinstance(v, str):
        return v.replace(OLD_GIFTS, NEW_GIFTS)
    if isinstance(v, list):
        return [_swap_gifts(x) for x in v]
    return v


def _charity_gifts(text) -> bool:
    t = text if isinstance(text, str) else " ".join(x for x in (text or []) if isinstance(x, str))
    return "Generosity" in t or "Feel Good Factor" in t or "supporter" in t


async def _fix_gifts(db) -> int:
    fixed = 0
    async for doc in db.training_modules.find({"topic": "Impulses"}):
        upd = {}
        for k, v in doc.items():
            if k in ("_id", "id"):
                continue
            nv = _swap_gifts(v)
            if nv != v:
                upd[k] = nv
        if upd:
            await db.training_modules.update_one({"_id": doc["_id"]}, {"$set": upd})
            fixed += 1
    good = {m["topic"]: m for m in TRAINING_MANUAL if m["day_number"] == 5 and m["topic"] in GIFTS_MANUAL_TOPICS}
    async for doc in db.training_manual.find({"day_number": 5, "topic": {"$in": list(GIFTS_MANUAL_TOPICS)}}):
        if not any(_charity_gifts(doc.get(k)) for k in ("what_good_looks_like", "expected_outcome")):
            continue
        g = good.get(doc["topic"])
        if g:
            await db.training_manual.update_one({"_id": doc["_id"]}, {"$set": {
                "what_good_looks_like": g["what_good_looks_like"], "expected_outcome": g["expected_outcome"]}})
            fixed += 1
    if fixed:
        logger.info(f"content_fixes: G.I.F.T.S updated to the booklet's on {fixed} live docs")
    return fixed


async def _fix_quality_percents(db) -> int:
    """Quality weeks saved before the percent fix can hold The Round, 4th week
    or Fails as fractions (0.3 for 30%), and Power BI's filter note as a BA.
    Once per saved week, drop the note, scale the fractions up the same way a
    new upload is read, and mark the week done."""
    from core.quality import is_filter_note, percent_fix
    fixed = 0
    async for doc in db.quality_weeks.find({"pct_ok": {"$ne": True}}, {"bas": 1, "total": 1}):
        # Power BI's "Applied filters: …" note, once saved as if it were a BA.
        bas = [b for b in (doc.get("bas") or []) if not is_filter_note(b.get("label"))]
        total = dict(doc.get("total") or {})
        percent_fix({"rows": bas, "total": total})
        await db.quality_weeks.update_one({"_id": doc["_id"]},
                                          {"$set": {"bas": bas, "total": total, "pct_ok": True}})
        fixed += 1
    if fixed:
        logger.info(f"content_fixes: quality percentages checked on {fixed} saved weeks")
    return fixed


# WE 25 Oct 2026 got the 4th Delivery page's customer counts read as 4th
# week percentages (8 customers → 8%); the Owner asked for them cleared
# (3 Nov 2026). Only 4th week goes; everything else on that week stays.
_BAD_FOURTH_WEEK = "2026-10-25"


async def _clear_bad_fourth_week(db) -> int:
    from core.quality import FOURTH_WEEK_KEYS
    fixed = 0
    async for doc in db.quality_weeks.find({"week_ending": _BAD_FOURTH_WEEK, "fourth_week_from": {"$exists": False},
                                            "fw_cleared": {"$ne": True}}, {"bas": 1, "total": 1}):
        bas = doc.get("bas") or []
        for b in bas:
            b["metrics"] = {k: v for k, v in (b.get("metrics") or {}).items() if k not in FOURTH_WEEK_KEYS}
        total = {k: v for k, v in (doc.get("total") or {}).items() if k not in FOURTH_WEEK_KEYS}
        await db.quality_weeks.update_one({"_id": doc["_id"]}, {"$set": {"bas": bas, "total": total, "fw_cleared": True}})
        fixed += 1
    if fixed:
        logger.info(f"content_fixes: misread 4th week cleared on {fixed} saved week(s)")
    return fixed


_OLD_SL = ("Sector/Site Leader", "Sector-Site Leader", "Sector / Site Leader")


def _swap_sl(v):
    """The Owner calls it Stage SL / Sector Leader (29 Oct 2026)."""
    if isinstance(v, str):
        for old in _OLD_SL:
            v = v.replace(old, "Sector Leader")
        return v
    if isinstance(v, list):
        return [_swap_sl(x) for x in v]
    if isinstance(v, dict):
        return {k: _swap_sl(x) for k, x in v.items()}
    return v


async def _fix_sl_name(db) -> int:
    """Rename Sector/Site Leader to Sector Leader in the live COD and Manual text."""
    fixed = 0
    rx = {"$regex": "Sector ?[/-] ?Site Leader"}
    for coll in (db.training_modules, db.training_manual):
        async for doc in coll.find({"$or": [{k: rx} for k in ("topic", "category", "trainee_content", "leader_content",
                                                              "what_good_looks_like", "expected_outcome", "stage_name")]}):
            upd = {k: _swap_sl(v) for k, v in doc.items() if k not in ("_id", "id") and _swap_sl(v) != v}
            if upd:
                await coll.update_one({"_id": doc["_id"]}, {"$set": upd})
                fixed += 1
    if fixed:
        logger.info(f"content_fixes: Sector Leader name updated on {fixed} live docs")
    return fixed


async def _fix_visitor_kpi_rows(db) -> int:
    """Visitors' KPI rows saved with the office pin (a breakdown written for
    them before 19 Nov 2026 missed the visitor flag): mark them visitor and
    take the pin off, so they leave the office's Field KPIs (idempotent)."""
    ids = [str(u["_id"]) async for u in db.users.find({"is_visitor": True}, {"_id": 1})]
    if not ids:
        return 0
    r = await db.owneriq_kpis.update_many(
        {"cg1_user_id": {"$in": ids}, "$or": [{"visitor": {"$ne": True}}, {"mc_pin": {"$nin": [None, ""]}}]},
        {"$set": {"visitor": True, "mc_pin": None}})
    if r.modified_count:
        logger.info(f"content_fixes: {r.modified_count} visitor KPI row(s) taken out of the office figures")
    return r.modified_count


async def run_content_fixes(db) -> dict:
    """Run every fix. Each step is individually guarded so one failure never
    blocks the rest (or the app boot — server.py wraps the call as well)."""
    result = {"fixed": 0, "skipped_edited": 0, "orphan_modules_deleted": 0,
              "checklist_office_backfilled": 0, "gifts_fixed": 0}
    try:
        result["visitor_kpi_rows"] = await _fix_visitor_kpi_rows(db)
    except Exception as e:
        logger.warning(f"content_fixes: visitor KPI rows fix failed: {e}")
    try:
        result["quality_weeks_checked"] = await _fix_quality_percents(db)
    except Exception as e:
        logger.warning(f"content_fixes: quality percent fix failed: {e}")
    try:
        result["bad_fourth_week_cleared"] = await _clear_bad_fourth_week(db)
    except Exception as e:
        logger.warning(f"content_fixes: clearing the misread 4th week failed: {e}")
    try:
        result["sl_renamed"] = await _fix_sl_name(db)
    except Exception as e:
        logger.warning(f"content_fixes: Sector Leader rename failed: {e}")
    try:
        from core.stage2_fixes import run as _stage2_fixes
        result["stage2_decisions"] = await _stage2_fixes(db)
    except Exception as e:
        logger.warning(f"content_fixes: GRASP / breakeven text fix failed: {e}")
    try:
        result["gifts_fixed"] = await _fix_gifts(db)
    except Exception as e:
        logger.warning(f"content_fixes: G.I.F.T.S fix failed: {e}")
    try:
        f, s = await _fix_training_modules(db)
        result["fixed"] += f
        result["skipped_edited"] += s
    except Exception as e:
        logger.warning(f"content_fixes: module text fixes failed: {e}")
    try:
        result["orphan_modules_deleted"] = await _delete_orphan_modules(db)
    except Exception as e:
        logger.warning(f"content_fixes: orphan module cleanup failed: {e}")
    try:
        f, s = await _fix_training_manual(db)
        result["fixed"] += f
        result["skipped_edited"] += s
    except Exception as e:
        logger.warning(f"content_fixes: manual text fixes failed: {e}")
    try:
        from core.academy_manual import migrate as _academy_day1
        result["academy_day1"] = await _academy_day1(db)
    except Exception as e:
        logger.warning(f"content_fixes: Academy Day 1 checklist update failed: {e}")
    try:
        from core.academy_manual import migrate_day2 as _academy_day2
        result["academy_day2"] = await _academy_day2(db)
    except Exception as e:
        logger.warning(f"content_fixes: Academy Day 2 checklist update failed: {e}")
    try:
        from core.academy_manual import migrate_day2_v2 as _academy_day2_v2
        result["academy_day2_v2"] = await _academy_day2_v2(db)
    except Exception as e:
        logger.warning(f"content_fixes: Academy Day 2 (v2) checklist update failed: {e}")
    try:
        # "Coaches Meeting" renamed "Leaders Meeting" (the Owner, 11 Nov 2026):
        # notes already filed take the new name too (idempotent).
        r1 = await db.folder_notes.update_many({"source_label": "Coaches Meeting"}, {"$set": {"source_label": "Leaders Meeting"}})
        r2 = await db.folder_notes.update_many({"title": "Coaches Meeting"}, {"$set": {"title": "Leaders Meeting"}})
        result["leaders_meeting_renamed"] = r1.modified_count + r2.modified_count
    except Exception as e:
        logger.warning(f"content_fixes: Leaders Meeting rename failed: {e}")
    try:
        from core.field_ladder import migrate as _field_ladder
        result["field_ladder"] = await _field_ladder(db)
    except Exception as e:
        logger.warning(f"content_fixes: field-day COD ladder update failed: {e}")
    try:
        from core.field_cod_rows import migrate as _field_cod_rows
        result["field_cod_rows"] = await _field_cod_rows(db)
    except Exception as e:
        logger.warning(f"content_fixes: field-day COD rows failed: {e}")
    try:
        result["checklist_office_backfilled"] = await _backfill_checklist_office_ids(db)
    except Exception as e:
        logger.warning(f"content_fixes: checklist office_id backfill failed: {e}")
    try:
        from core.schedule_template import upgrade_office_schedules
        result["schedule_offices_upgraded"] = (await upgrade_office_schedules(db))["upgraded"]
    except Exception as e:
        logger.warning(f"content_fixes: schedule template upgrade failed: {e}")
    logger.info(f"content_fixes: {result}")
    return result
