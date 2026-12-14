"""The Stage 2 days (the Owner, 11 and 14 Dec 2026): Day 9 to Day 19.

Stage 2 is laid out like the first week's six field days: 11 field days that
follow the COD 2 calendar (core/cod_calendar.PLAN), one or two COD 2 items a
day, carrying on from the first week's numbering (calendar day 1 = Day 9).

Each day has:
  • the teach (the BA reads it before Primetime),
  • what good looks like (what the day is graded against),
  • a doors drill and the number that proves it,
  • a three-question quiz (all right = Know on the day's COD 2 items),
  • the car part: what whoever leads the hop talks through on the drive to the
    field (the Owner, 14 Dec 2026), with a roleplay,
  • Coach notes for whoever leads the hop, who grades the day
    (Not Learnt / Know / Do / Deliver, Today's win, Focus for tomorrow).

Decisions (the Owner, 11 Dec 2026): breakeven is the app's own sum (weekly
needs ÷ (a Gold up-front fee + 75% of The Round fee)); the A in GRASP is
Accountability; 11 days; Stage 2 profitable = above breakeven every week, no
"8 Gold in 3 days"; Consolidation (after the yes) and the Rehash (the second
lap) stay separate; the four closes are Assumptive, This-or-this, Hookline and
Neighbours; whoever leads the hop grades.

The content is the Owner's own and was reviewed by him before it went in. Edit
it here: the Hub reads it straight from this file.
"""
from __future__ import annotations

from typing import Optional

from core.cod_ticks import norm

FIRST_DAY = 9  # calendar day 1 = Day 9, after the first week's Days 1-8

LOA = "120 doors · 70 spoken to · 25 pitched · 15 closed · 4+ sign-ups"


def _q(question: str, options: list[str], answer: int, why: str) -> dict:
    return {"q": question, "options": options, "answer": answer, "why": why}


# One entry per COD 2 calendar day, in the calendar's order. `items` are the
# COD 2 item names exactly as in core/cod_calendar.PLAN (a day is matched to
# its content by them, so a day the office skips doesn't shift the rest).
DAYS: list[dict] = [
    {
        "items": ["Close Variations", "Improved Question Handling"],
        "title": "Close Variations + Improved Question Handling",
        "teach": [
            "One close is a ceiling. Different people say yes for different reasons, so the close has to fit the person in front of you. Four closes to know by name:",
        ],
        "points": [
            "Assumptive: talk as if they're already doing it. \"If you could get it fresher and delivered, you'd rather do that.\" Then the phone comes out.",
            "This-or-this: two easy choices, never an open one. \"Two days or three?\" \"Start Friday or Monday?\"",
            "Hookline: tie the close to the hotspot they gave you. \"Knowing that, I'm guessing you'd be happy to…\"",
            "Neighbours: \"Most of the neighbours have their first order starting Friday. That okay for you?\"",
        ],
        "after": [
            "When a question comes, the pitch doesn't stop. Listen for the real worry under it, answer it with the system (Perfect, neighbours, solve it, hookline), check the worry has gone, then re-close calmly. No freezing, no making it up, never \"why?\".",
        ],
        "wgll": [
            "Uses different closes with confidence and switches when the first one doesn't land",
            "Finds the real worry under the question and checks it's gone before re-closing",
            "Close rate holds on a hard day (rain, noise, doubtful people)",
        ],
        "drill": "On every pitch, name to yourself which close you're using before you use it. When the first close misses, switch to a different one once, then move on.",
        "number": "Closed out of pitched. Aim 15 from 25.",
        "quiz": [
            _q("Someone says \"Got a leaflet?\" at the end. What is it?",
               ["A block before the pitch", "A close objection: they're not sold yet", "A call back to book in"], 1,
               "It comes at the end, so they're not sold yet. Find what they're still wondering, answer it, re-close."),
            _q("You've answered a question. What do you do before re-closing?",
               ["Check the worry has gone", "Go straight back to the close", "Offer to come back later"], 0,
               "Check the worry's gone first, then re-close calmly."),
            _q("Your first close misses. What now?",
               ["Say the same close again, louder", "Switch to a different close, once, calmly", "Leave a leaflet"], 1,
               "Switch angle once. Different people say yes for different reasons."),
        ],
        "car": {
            "talk": "Name the four closes together: Assumptive, This-or-this, Hookline, Neighbours. Ask which one they use most and which they never use. Then go through how to handle a question: listen for the worry, answer it with the system, check it's gone, re-close.",
            "roleplay": "You're the customer. Throw them \"Got a leaflet?\", \"I'll ask my partner\" and \"Is it expensive?\" and make them switch close each time.",
        },
        "coach": [
            "After every pitch for the first hour: \"Which close was that, and why that one?\"",
            "Throw the ugliest questions at them at sector break. The structure should survive.",
            "Most BAs answer the wrong question. Coach listening before answering.",
            "Do: you've seen them switch closes on their own. Deliver: every pitch, and the close rate holds.",
        ],
    },
    {
        "items": ["Rehash & Consolidation", "Territory Awareness & Adaptability"],
        "title": "Rehash & Consolidation + Territory Awareness",
        "teach": [
            "The sign-up isn't done at the yes. Consolidation is the minute after it. Remind them of the difference they're making and the value. Make sure they understand what they agreed to: the app, the welcome leaflet and the Pop Quiz (first delivery, delivery days, the latest they can make changes, payment day). Then the closing statements, and leave them feeling good about it. A confident customer stays; a confused one cancels.",
            "The Rehash is the second lap of the sector. Leave at least 60 doors for it. A full rehash shows up as lots of spoken-to from your doors. Call backs only get done on the rehash as you walk past; never go out of your way for one.",
            "Every sector is different: how busy it is, who lives there, how old they are, what they care about. Use your first 15 to 30 doors to read it, then change how you talk without being told. The same pitch doesn't land on every street.",
        ],
        "wgll": [
            "Every sign-up gets the full consolidation: value, order, delivery days, cut-off, payment day",
            "A full second lap, with spoken-to that shows it",
            "Can say how today's sector changes how they pitch, and gets results in hard sectors as well as easy ones",
        ],
        "drill": "Before the first door, say out loud who lives here and what will work. After 30 doors, check it and change one thing. On every sign-up, run the Pop Quiz before you leave.",
        "number": "Spoken to. Aim 70, with the rehash lap done.",
        "quiz": [
            _q("What does the Pop Quiz confirm?",
               ["Their name, address and email", "First delivery, delivery days, the latest they can make changes, payment day",
                "Which close you used"], 1, "Those four, so nothing surprises them and they stay."),
            _q("When do call backs get done?", ["Straight away, before anything else", "Only on the rehash, as you walk past",
                                                "At the end of the night"], 1, "Only on the rehash as you walk past. Never go out of your way."),
            _q("How many doors should you leave for the rehash?", ["About 20", "At least 60", "None, it's optional"], 1,
               "At least 60, so the second lap is a full one."),
        ],
        "car": {
            "talk": "On the drive in, read today's sector together: who lives here, how old, what they'll care about, and what that changes in the pitch. Then go through consolidation after the yes: value, the app, the welcome leaflet, the Pop Quiz, the closing statements.",
            "roleplay": "You've just said yes. They run the full consolidation on you, Pop Quiz included, start to finish.",
        },
        "coach": [
            "Watch the 60 seconds after the yes. That's the item.",
            "Before the first door, quiz them on the sector: who lives here, what works?",
            "Tie their fails to their consolidation. Deliver only when every sign-up gets it.",
        ],
    },
    {
        "items": ["Daily Inputs & Weekly Outputs", "Using Numbers to Self-Coach"],
        "title": "Daily Inputs & Weekly Outputs + Using Numbers to Self-Coach",
        "teach": [
            f"Outputs follow inputs, every week. You control doors, spoken to and pitched; sign-ups are the result. Know the inputs your goal needs and count them as the day runs, not at the end. The law of averages is your day: {LOA}.",
            "Your numbers also tell you where the day leaks. Read them and fix it yourself before anyone has to tell you:",
        ],
        "points": [
            "Doors low: pace, sense of urgency, time off the doors",
            "Spoken to low: work ethic, no full rehash lap",
            "Pitched low: the Introduction (first impression, SEE, tone)",
            "Closed low: the Short story (no hotspots, no interest built)",
            "Sign-ups low: the Close (not assumptive, sounding like a choice, no indifference)",
        ],
        "wgll": [
            "Can tell you today's inputs at any point in the day",
            "Explains a day in numbers first, then feelings",
            "Spots their own leak and changes something the same day, without being told",
        ],
        "drill": "At sector break, count doors, spoken, pitched, closed and sign-ups. Find your biggest leak and pick one change for the rest of the day. Do the 6pm reset with a new goal.",
        "number": "The leak you picked, before and after sector break.",
        "quiz": [
            _q("25 pitched and 5 closed. Where's the leak?", ["The Introduction", "The Short story: interest isn't being built",
                                                             "The rehash"], 1, "Pitched is fine, closed is low: the Short story isn't building interest."),
            _q("40 spoken to by sector break. What's the problem?", ["Activity: pace and time on the doors", "The Close",
                                                                     "The sector"], 0, "It's activity. Pace and time on the doors."),
            _q("Your goal is 20 this week and you average 4 a day. How many days in do you need?", ["4", "5", "6"], 1,
               "20 ÷ 4 = 5 days."),
        ],
        "car": {
            "talk": "Open yesterday's breakdown together. Ask them to tell you the story of the day in numbers, then name the leak and the one change for today.",
            "roleplay": "Give them a made-up day (e.g. 110 / 45 / 22 / 6 / 1) and ask where it leaked and what they'd change.",
        },
        "coach": [
            "Ask for their numbers at 2pm and at sector break, not at 8pm.",
            "Hand them their own week in the Hub and ask for the story in it.",
            "Spotting the leak without changing anything isn't Do. Do is when they act on their own read.",
        ],
    },
    {
        "items": ["Clean Data You Can Trust", "Personal Planning"],
        "title": "Clean Data You Can Trust + Personal Planning",
        "teach": [
            "At Stage 2 your numbers are never the question. Log them in Field IQ as the day runs and fill in your breakdown in the Hub the same night: no missing fields, no shortcuts, nothing from memory. Lying about your numbers in a breakdown only hurts you, because your Coach plans your coaching from them.",
            "You also write your own weekly plan before Monday and check it yourself mid-week, without a reminder. Build it from your numbers, not from how you feel. It says what you'll hit, which days you're in, the skill you're working on and what it pays, with one education goal and one financial goal.",
        ],
        "wgll": [
            "Breakdown in every day, complete and matching what really happened",
            "Nobody has to chase them for numbers",
            "A weekly plan in the Hub before Monday, with an education goal and a financial goal, checked mid-week without being told",
        ],
        "drill": "Log every door in Field IQ as you go today, and do your breakdown before you leave the sector meeting. Tonight, write next week's plan in the Hub.",
        "number": "Breakdowns filled in on the day this week, out of days worked. Aim 100%.",
        "quiz": [
            _q("When do you fill in your breakdown?", ["The same day, from what you logged", "At the end of the week",
                                                      "When your Coach asks"], 0, "The same day, from what you logged, never from memory."),
            _q("What two goals does a weekly plan need?", ["A sign-up goal and a doors goal", "One education goal and one financial goal",
                                                          "A morning goal and an evening goal"], 1, "One education goal and one financial goal."),
            _q("Where should your weekly targets come from?", ["How you feel on Monday", "Your numbers: your averages and breakeven",
                                                              "What everyone else is going for"], 1, "Your numbers, not a feeling."),
        ],
        "car": {
            "talk": "Ask them to talk you through next week's plan: what they'll hit, which days, the skill, what it pays, the education goal and the financial goal. Ask what number sits behind each target.",
            "roleplay": "Ask \"What did you do yesterday?\" and make them answer only from their logged numbers.",
        },
        "coach": [
            "Spot-check their numbers against what you saw on the hop, and tell them you do.",
            "Review their plan every Monday for a month, then spot-check. Ask what data sits behind each target.",
            "A plan nobody rechecks is a wish. Deliver when the mid-week check happens on its own.",
        ],
    },
    {
        "items": ["Profitability"],
        "title": "Profitability",
        "teach": [
            "A professional knows exactly what a day has to produce and plans backwards from that number. Know three numbers cold:",
        ],
        "points": [
            "Your breakeven: sign-ups a week to cover your needs. The Hub works it out from your monthly goal planner: your weekly needs ÷ (a Gold up-front fee + 75% of The Round fee).",
            "What it means a day: your breakeven ÷ the days you're in.",
            "The quality standard that makes a sign-up count: 90%+ Gold, 75%+ taking The Round, 2.5+ drop days, fails under 10%, still ordering in week 4.",
        ],
        "after": [
            "A sign-up that doesn't last 4 weeks isn't a real sale. Profit is volume and quality together, for you, the office and the client. Hit breakeven early in the week so you can keep pushing without the pressure.",
        ],
        "wgll": [
            "Says their breakeven and today's number without being asked",
            "Today's choices (pace, laps, how long they rehash) point back to the number",
            "Weeks tracked against breakeven, and quality at standard",
        ],
        "drill": "Write today's number on your hand or lock screen. At sector break and at 6pm, check where you are against it and set what the rest of the day needs.",
        "number": "Sign-ups against today's number, and Gold out of sign-ups.",
        "quiz": [
            _q("What's a sign-up that doesn't last 4 weeks?", ["Still a sale", "Not a real sale: a fail in your head",
                                                              "Half a sale"], 1, "If it doesn't last 4 weeks, it isn't a real sale."),
            _q("Your breakeven is 15 and you're in 5 days. What's a day?", ["2", "3", "5"], 1, "15 ÷ 5 = 3 a day."),
            _q("Which of these is the quality standard?", ["90%+ Gold, 75%+ The Round, 2.5+ drop days, fails under 10%",
                                                          "50% Gold and 1 drop day", "As many as possible, whatever the order"], 0,
               "90%+ Gold, 75%+ The Round, 2.5+ drop days, fails under 10%."),
        ],
        "car": {
            "talk": "Ask for their breakeven and today's number. If they don't know it, open their monthly goal planner in the Hub together. Then ask how today's plan covers the number.",
            "roleplay": "\"It's 6pm and you're on 1 against a number of 3. What does the rest of the day look like?\"",
        },
        "coach": [
            "Ask \"What's your breakeven? What's today's number?\" at the set-up. If they hesitate, it's Not Learnt.",
            "Ask how today's plan covers the number. Tie every choice back to it.",
            "Breakeven is income and outgoings only. Nobody in the office gives investment advice.",
        ],
    },
    {
        "items": ["Student Mentality", "Problem-Solving Mindset"],
        "title": "Student Mentality + Problem-Solving Mindset",
        "teach": [
            "The people who advance fastest are the best students. Don't wait for feedback: go and ask for it, listen, and change it the same day. Never need the same coaching twice. If you catch yourself defending instead of listening, that's the first thing to fix.",
            "When something goes wrong, bring a fix, not an excuse. The sector, the weather and the campaign are given; your response is the one thing you own. Break the problem down: what part can I control? Act on that. Don't wait for someone else to fix what you can fix.",
        ],
        "wgll": [
            "Asks for coaching without being prompted, and it lands first time",
            "What was coached shows on the very next pitch",
            "Brings problems with a fix attached; no excuse language in the breakdown",
        ],
        "drill": "Ask your hop leader for one thing to fix after your first 10 doors. Change it on the next pitch. If you hit a problem today, write it in your breakdown with the part you controlled and what you did.",
        "number": "Times you asked for feedback today. Aim 2+.",
        "quiz": [
            _q("It's raining and the sector's quiet. What do you control?", ["The weather", "Your pace, energy, pitch and how many people you speak to",
                                                                           "Nothing today"], 1, "Your response is the one thing you own."),
            _q("You've been coached on something. When should it show?", ["Next week", "The very next pitch", "When you feel ready"], 1,
               "The very next pitch."),
            _q("You bring your Coach a problem. What comes with it?", ["Your own fix", "An excuse", "Nothing, it's their job"], 0,
               "Bring your own fix with it."),
        ],
        "car": {
            "talk": "Ask: \"What's one thing you've been coached on this week that you haven't changed yet?\" Then: \"What's the biggest problem in your day right now, and what's the part you control?\"",
            "roleplay": "Bring them a made-up problem (\"the sector's been done to death\") and make them answer with a fix, not an excuse.",
        },
        "coach": [
            "When they bring a problem, ask \"What do you think? And what else?\" before you give your fix.",
            "Coach one thing, then watch the very next pitch. That's how fast it sticks.",
            "Praise the asking, not just the applying. Debrief a bad day as \"What could you control, and did you?\"",
        ],
    },
    {
        "items": ["The 8 Steps"],
        "part": 1,
        "title": "The 8 Steps, part 1 (steps 1 to 4)",
        "teach": [
            "The 5 steps get you selling; the 8 steps keep you selling. At Stage 1 your Coach is your 8 steps. At Stage 2 they run on their own, with nobody watching. Know what each one is for, not just its name. Today, the first four:",
        ],
        "points": [
            "1 · Positive attitude: your energy decides the door before you speak. A bad attitude costs more than a bad sector; take a minute to reset rather than carry it.",
            "2 · Time management: first to the field, on 120 doors by sector, no time lost in the car or between doors.",
            "3 · Preparation and application: the right kit, the sector read before you arrive, your number set. Then actually use the plan.",
            "4 · 100% effort: leave nothing on the table. Never leave the field on 0; every door to the last one.",
        ],
        "wgll": [
            "Says what each of steps 1 to 4 is for, in their own words",
            "Shows them in the field without being told",
            "Rates themselves honestly out of 10 on each and picks the weakest",
        ],
        "drill": "Score yourself out of 10 on steps 1 to 4 before the field and again at the breakdown. Work on the lowest one all day.",
        "number": "Doors by sector break. Aim 120.",
        "quiz": [
            _q("What's the difference between the 5 steps and the 8 steps?", ["The 5 steps get you selling; the 8 steps keep you selling",
                                                                             "They're the same thing", "The 8 steps are only for Coaches"], 0,
               "The 5 steps get you selling; the 8 steps keep you selling."),
            _q("What is preparation for?", ["Looking busy", "Arriving knowing your sector, your number and your plan, so you can just execute",
                                            "Getting out of the field early"], 1, "So you can just execute."),
            _q("You're on 0 at 7pm. What does 100% effort say?", ["Call it a day", "Every door to the last one; never leave on 0",
                                                                 "Start tomorrow fresh"], 1, "Never leave the field on 0."),
        ],
        "car": {
            "talk": "Go through steps 1 to 4 and ask them what each is for in their own words. Then ask for their score out of 10 on each, and which one is today's.",
            "roleplay": "Ask them to teach you step 3 as if you were a new start.",
        },
        "coach": [
            "Quiz what each step is for, not the order. Reciting isn't knowing.",
            "Ask them to teach one step back to you between doors.",
            "Compare their self-scores with what you saw. The gap is the coaching.",
        ],
    },
    {
        "items": ["The 8 Steps"],
        "part": 2,
        "title": "The 8 Steps, part 2 (steps 5 to 8)",
        "teach": ["The last four:"],
        "points": [
            "5 · Working territory: plan the route, one side, no doubling back or dead walking. Log the first 10 reactions and adapt. Leave 60 doors for the rehash.",
            "6 · Safeguard your attitude: bounce back from a bad door straight away. You can't control your first thought, only your second. Vent to your Coach, never the group chat.",
            "7 · Goals: small goals through the day (by sector break, by 6pm) feeding the week and your why.",
            "8 · Take control: of the conversation (whoever asks the questions is in control), of your day and of your results. Nobody's coming to save the day for you.",
        ],
        "after": ["After a rough day, use the 8 steps to find out which one slipped."],
        "wgll": [
            "Says what each of steps 5 to 8 is for",
            "After a bad day, names the step that slipped and the fix",
            "Breakdown comments name specific steps",
        ],
        "drill": "Set three small goals for today (sector break, 6pm, finish). After every no, reset with your second thought before the next door.",
        "number": "Small goals hit, out of 3.",
        "quiz": [
            _q("A bad day: how do you use the 8 steps?", ["Find the step that slipped and fix that one", "Ignore them till tomorrow",
                                                         "Blame the sector"], 0, "Find the step that slipped and fix that one."),
            _q("Where do you vent?", ["The group chat", "To your Coach, privately", "To the customers"], 1,
               "To your Coach, privately. Never the group chat."),
            _q("What does working territory rule out?", ["Planning the route", "Doubling back, dead walking and chasing call backs",
                                                        "Talking to neighbours"], 1, "No doubling back, no dead walking, call backs only on the rehash."),
        ],
        "car": {
            "talk": "Go through steps 5 to 8 and what each is for. Ask which of all eight slipped on their last rough day, and set today's three small goals together.",
            "roleplay": "You're the door that's just been rude to them. Watch how they reset with their second thought before the next one.",
        },
        "coach": [
            "After a rough day, ask \"Which step slipped?\" before anything else.",
            "Coach one step a week until all eight are habits.",
            "Deliver on the 8 Steps only once both days are at Do and their breakdowns name the steps.",
        ],
    },
    {
        "items": ["GRASP"],
        "title": "GRASP",
        "teach": [
            "The 5 steps are how to sell, the 8 steps keep you profitable, and GRASP is how you advance. It's about being the best example, getting ready for real leadership:",
        ],
        "points": [
            "G · Get with the right people: work and network with the people doing what you want to do.",
            "R · Responsibility: own your own performance.",
            "A · Accountability: things go wrong; then what? Your answer is the part you own.",
            "S · Systems: follow the system (5 steps, the law of averages, the 8 steps) and don't get distracted from it.",
            "P · Profit: it follows the first four.",
        ],
        "after": ["At Stage 2 it isn't something you recite. People should see it in how you show up."],
        "wgll": [
            "Explains what GRASP is for, not just the letters",
            "Shows it in the office and in the field",
            "Teammates can see it without being told",
        ],
        "drill": "Spend sector break with the highest performer in your sector and ask them one question about their day (G). In your breakdown, name one moment you owned (R and A).",
        "number": "Your piece average against your last 3 days.",
        "quiz": [
            _q("What is GRASP for?", ["How you advance: being the example and getting ready to lead", "A way to close",
                                     "Remembering the 8 steps"], 0, "It's how you advance."),
            _q("Something went wrong today. What does Accountability ask?", ["Whose fault was it?",
                                                                            "What's the part I own, and what am I doing about it?",
                                                                            "Can I go home early?"], 1, "The part you own, and what you're doing about it."),
            _q("Where does profit come from in GRASP?", ["Luck", "It follows the first four", "The sector"], 1, "It follows the first four."),
        ],
        "car": {
            "talk": "Go through the five letters and ask what each looks like in their own day. Ask: \"Who are the right people for you to get with, and when did you last ask them something?\"",
            "roleplay": "Describe a bad day (\"the sector was dead, I got 1\") and ask them to retell it with Accountability.",
        },
        "coach": [
            "Quiz the purpose, then point at real moments: \"Where was GRASP just now?\"",
            "Catch them living it and name it out loud in front of the team.",
            "Coach the gap between knowing it and living it.",
        ],
    },
    {
        "items": ["Leading by Example", "Assuming the Role"],
        "title": "Leading by Example + Assuming the Role",
        "teach": [
            "People copy what they see long before they follow what they're told. Before anyone gives you a team, set the standard: on time, prepared, positive, putting up numbers. Newer BAs are watching how you act and how you talk about your day.",
            "Start acting like a leader before you get the title. A criterion is just a measurement, so become the person it measures. Ask \"What would a Stage 3 do here?\" Advancement doesn't make you a leader; it recognises one who already exists.",
        ],
        "wgll": [
            "At standard in behaviour and in numbers, on bad days as well as good ones",
            "Steps up without being asked when the moment needs it",
            "Newer BAs are better for being around them",
        ],
        "drill": "Take one small leadership moment today: help a newer BA at sector break, lead the hop's route or run the huddle. In your breakdown, write who you lifted and how.",
        "number": "Sign-ups against today's number, as an example to the sector.",
        "quiz": [
            _q("What do newer BAs copy first?", ["What you say", "What you do", "What's in the Manual"], 1, "What you do."),
            _q("When do you start acting like a leader?", ["When you hit Stage 3", "Before you get the title", "When someone tells you to"], 1,
               "Before you get the title."),
            _q("One off-standard day. What happens?", ["Nothing", "It's coaching. A pattern is a sit-down", "You go back to Stage 1"], 1,
               "One day is coaching; a pattern is a sit-down."),
        ],
        "car": {
            "talk": "Ask: \"Who in the office is watching you, and what are they learning?\" Then pick today's leadership moment together.",
            "roleplay": "You're a newer BA on 0 at sector break. They lift you, the way a Stage 3 would.",
        },
        "coach": [
            "Give them a small moment: a huddle, part of a new start's first hour, leading the route.",
            "Debrief their influence: \"Who did you lift today?\"",
            "Praise the example with specifics, not \"good job\".",
        ],
    },
    {
        "items": ["Stage 2 — The Self Management Standard"],
        "title": "The Self Management Standard (sign-off)",
        "teach": [
            "Stage 2 is where you stop needing a Coach to walk you through every day: your plan, your numbers, your standards, owned by you. You move up on evidence, never on time served, and every Stage 1 standard still counts. Stage 2 means hitting it every week, not once.",
            "The evidence, agreed with your Coach before today:",
        ],
        "points": [
            "A weekly plan for next week with one education goal and one financial goal",
            "Profitable: above breakeven every week (e.g. 10 a week), and can explain the number",
            "Talks openly about your personal goals and vision",
            "At least one key number trending up over the last 1 to 2 weeks",
            "Every COD 1 standard still being hit",
        ],
        "wgll": [
            "Every piece of evidence has proof, not a promise",
            "Above breakeven every week",
            "Every COD 1 standard still at standard",
        ],
        "drill": "A normal day at your standard with nobody coaching you. Your hop leader watches and doesn't step in.",
        "number": f"The full law of averages: {LOA}.",
        "quiz": [
            _q("How do you move up a stage?", ["On evidence, never time served", "After a set number of weeks", "When you ask"], 0,
               "On evidence, never time served."),
            _q("What does a weekly plan need?", ["One education goal and one financial goal", "Just a sign-up number", "Nothing written down"], 0,
               "One education goal and one financial goal."),
            _q("You miss a target for a full week. What happens?", ["Nothing", "A written coaching plan within 24 hours", "You start Stage 2 again"], 1,
               "A written coaching plan within 24 hours."),
        ],
        "car": {
            "talk": "Go through the evidence list one item at a time and ask for the proof of each: the plan, the breakeven, the goals and vision, the number that's trending up.",
            "roleplay": "Ask them to sell you on why they're ready for Stage 3, in numbers.",
        },
        "coach": [
            "Go through the evidence together. Each item needs proof, not a promise.",
            "If a COD 1 standard has slipped, fix that before signing anything here.",
            "Outcome: signed off (Stage 2 complete), or Needs more time with the item and a date. Don't say how long advancement takes.",
        ],
    },
]


def _key(names: list[str], part: Optional[int]) -> tuple:
    return tuple(norm(n) for n in names) + ((part or 0),)


_BY_KEY = {_key(d["items"], d.get("part")): d for d in DAYS}


def content_for(day_items: list[dict]) -> Optional[dict]:
    """The content for one COD 2 calendar day, from its items (topic + part)."""
    if not day_items:
        return None
    names = [it.get("topic") or "" for it in day_items]
    part = next((it.get("part") for it in day_items if it.get("part")), None)
    hit = _BY_KEY.get(_key(names, part))
    if hit:
        return hit
    # The office skipped one item of a pair: match on the one it kept.
    first = norm(names[0])
    return next((d for d in DAYS if first in {norm(n) for n in d["items"]} and (d.get("part") or 0) == (part or 0)), None)


def day_number(calendar_day: int) -> int:
    """COD 2 calendar day 1..11 → Day 9..19."""
    return FIRST_DAY + int(calendar_day) - 1


def calendar_day(day: int) -> int:
    return int(day) - FIRST_DAY + 1


def public(content: dict) -> dict:
    """The content without the quiz answers (they're checked on the server)."""
    out = {k: v for k, v in content.items() if k != "quiz"}
    out["quiz"] = [{"q": q["q"], "options": q["options"]} for q in content.get("quiz") or []]
    return out


def mark(content: dict, answers: list) -> dict:
    """Mark a quiz: right/wrong per question with the why, and whether all were right."""
    quiz = content.get("quiz") or []
    res = []
    for i, q in enumerate(quiz):
        a = answers[i] if i < len(answers) else None
        ok = isinstance(a, int) and a == q["answer"]
        res.append({"right": ok, "answer": q["answer"], "why": q["why"]})
    return {"results": res, "passed": bool(quiz) and all(r["right"] for r in res)}
