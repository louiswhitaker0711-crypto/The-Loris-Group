/**
 * BA Academy Day 1 — the workbook's sections and quizzes, in the Owner's
 * running order (26 Oct 2026). The screen (app/academy/[day].tsx) lays the
 * content out; this file holds what both the screen and the Owner's class
 * card need: the section ids and titles, and the quiz questions.
 *
 * Field ids saved on the server (routes/academy.py): `b-<id>` for a gap,
 * `n<section>` for a notes box, `questions` for "My questions for my Coach",
 * `r<i>` for a receipts tick. Don't rename an id once people have used it:
 * their answers are saved under it.
 */

export type QuizQ = { p: string; o: string[]; a: number; w: string };
export type Quiz = { id: string; title: string; qs: QuizQ[] };

export const DAY1_SECTIONS: { id: string; title: string; short: string }[] = [
  { id: 's1', title: 'Your first week', short: 'First week' },
  { id: 's2', title: 'Indirect vs direct marketing', short: 'Marketing' },
  { id: 's3', title: 'Our model', short: 'Our model' },
  { id: 's4', title: 'What you can expect from us, and what we expect from you', short: 'Expectations' },
  { id: 's5', title: 'Opportunity & progression', short: 'Progression' },
  { id: 's6', title: 'Self-employed', short: 'Self-employed' },
  { id: 's7', title: 'Payments & incentives', short: 'Payments' },
  { id: 's8', title: 'Your worth to Modern Milkman', short: 'Your worth' },
  { id: 's9', title: 'Frequently asked questions', short: 'FAQs' },
];

export const DAY1_QUIZZES: Quiz[] = [
  {
    id: 'q1', title: 'Quiz 1 · Marketing and our model', qs: [
      { p: 'Which of these is direct marketing?', o: ['TV advert', 'Billboard', 'Face to face', 'Radio'], a: 2,
        w: 'Face to face is direct: we speak to the customer and set everything up for them.' },
      { p: 'Roughly how many adverts do we see a day?', o: ['250', '2,500', '25,000', '250,000'], a: 1,
        w: 'About 2,500, which is why indirect adverts get lost.' },
      { p: 'Which is the most important link in our model?', o: ['Client → marketing company', 'Marketing company → Brand Ambassador', 'Brand Ambassador → customer', 'Client → customer'], a: 2,
        w: 'Brand Ambassador → customer, because that’s where the revenue is made.' },
      { p: 'Which of these is a downside of indirect marketing?', o: ['It reaches a huge audience', 'The customer has to do the work', 'It builds brand awareness', 'The brand controls its image'], a: 1,
        w: 'With an advert the customer has to do the work. On the doorstep we set it all up for them.' },
      { p: 'Why do brands pay for direct marketing like us?', o: ['It’s cheaper than a TV advert', 'There’s more competition', 'The brand controls every word', 'It gives a guaranteed, measurable return'], a: 3,
        w: 'A guaranteed, measurable return, with a personal message that lasts longer.' },
      { p: 'When we sign someone up, what does the customer have to do?', o: ['Nothing: we set it all up for them', 'Ring Modern Milkman to confirm', 'Set it up themselves later', 'Pick their products online'], a: 0,
        w: 'The customer does nothing: we set it all up for them.' },
      { p: 'Someone at the door says no. How should they feel about Modern Milkman afterwards?', o: ['It doesn’t matter, they said no', 'Annoyed is fine if we move on quickly', 'Positive: everyone is left with a good impression, yes or no', 'Only the yeses matter to the brand'], a: 2,
        w: 'Every customer is left with a positive impression of the brand, whether they say yes or no.' },
      { p: 'On the doorstep, who controls the message?', o: ['Modern Milkman', 'You, so how we treat people matters', 'The office', 'The customer'], a: 1,
        w: 'The brand doesn’t control the message on the doorstep, so how we treat people matters.' },
    ],
  },
  {
    id: 'q2', title: 'Quiz 2 · Progression', qs: [
      { p: 'Most businesses move people up based on…', o: ['Performance', 'Seniority: age and experience', 'Qualifications', 'A yearly review'], a: 1,
        w: 'Seniority, which makes it slow and hard to move up.' },
      { p: 'We move people up based on…', o: ['How long you’ve been here', 'Performance and hitting the criteria', 'Who you know', 'Your age and experience'], a: 1,
        w: 'Performance. Hit the criteria and you move forward, like sport.' },
      { p: 'What’s the first step on the ladder?', o: ['6–9 day evaluation', 'Leader', 'Team Leader', 'Assistant Director'], a: 0,
        w: 'Your 6–9 day evaluation, which ends on field day 6.' },
      { p: 'What are the three things we look for in people?', o: ['Experience, qualifications and confidence', 'Speed, charm and persistence', 'Work ethic, willingness to learn and a good attitude', 'Reliability, respect and being fearless'], a: 2,
        w: 'Work ethic, willingness to learn and a good attitude.' },
      { p: 'Here, what you earn is…', o: ['Set by your role', 'Fixed for your first year', 'Set by how long you’ve been here', 'Set by what you produce, and uncapped'], a: 3,
        w: 'Set by what you produce, and uncapped.' },
      { p: 'How do the people above you move up?', o: ['By coaching you up', 'By waiting for someone to leave', 'By being here the longest', 'By moving to another company'], a: 0,
        w: 'They move up by coaching you up.' },
      { p: 'Why are there always new roles to step into?', o: ['People leave all the time', 'Roles are handed out once a year', 'We keep opening offices', 'Head office picks people'], a: 2,
        w: 'We keep opening offices, so there are always new roles.' },
      { p: 'Who looks after you for your first two months?', o: ['Nobody: you’re self-employed', 'A mentor', 'Modern Milkman', 'HMRC'], a: 1,
        w: 'Mentoring: someone looks after you for your first two months.' },
    ],
  },
  {
    id: 'q3', title: 'Quiz 3 · Money', qs: [
      { p: 'A Gold sign-up is a repeat order of…', o: ['£5–£9.99', '£10 or more', '£8 or more', '£13 or more'], a: 1,
        w: '£10 or more. It earns the Gold fee, plus the week-4 payment if they’re still ordering.' },
      { p: 'When do you get your first pay?', o: ['11 days after this Saturday', 'At the end of the month', 'The day after you sign someone up', 'Two weeks from today'], a: 0,
        w: '11 days after this Saturday, then weekly.' },
      { p: 'Who sorts out your tax?', o: ['The office', 'You', 'Modern Milkman', 'It’s taken off automatically'], a: 1,
        w: 'You do: register with HMRC, get your UTR and keep your receipts.' },
      { p: 'When are incentives paid?', o: ['Straight away', 'Once you’ve completed your 6–9 day evaluation', 'After your first month', 'Only if you hit 20 sign-ups in a week'], a: 1,
        w: 'Only once you’ve completed your 6–9 day evaluation.' },
      { p: 'What incentive do you get for 10 sign-ups in a week?', o: ['£50', '£75', '£100', '£150'], a: 2,
        w: '£100 for 10 in a week, once you’ve completed your evaluation.' },
      { p: 'Which Gold sale earns your first £75 incentive?', o: ['Your 1st', 'Your 3rd', 'Your 5th', 'Your 10th'], a: 1,
        w: 'Your 3rd Gold sale, then your 8th, 15th and 25th.' },
      { p: 'Roughly what is one customer worth to Modern Milkman after the marketing fee?', o: ['£49', '£11', '£171', '£220'], a: 2,
        w: '£11 a week × 20 weeks = £220, minus the £49 marketing fee = £171.' },
      { p: 'You’re ill tomorrow. What do you do?', o: ['Nothing: you’re self-employed', 'Text on the morning', 'Ask Modern Milkman', 'Tell your Coach as early as you can, before the day'], a: 3,
        w: 'Tell your Coach as early as you can. Sectors are planned around who’s in.' },
    ],
  },
];

export const RECEIPTS = ['Travel', 'Accommodation', 'Entertainment', 'Food away from home', 'Utilities', 'Electronics',
  'Furniture', 'Mobile phone bill', 'Stationery', 'Software', 'Accounting costs'];

export type WorkbookState = {
  fields: Record<string, string>;
  done: Record<string, boolean>;
  quiz: Record<string, Record<string, number>>;
};

export const emptyState = (): WorkbookState => ({ fields: {}, done: {}, quiz: {} });

/** Sections done + quizzes finished, out of the total, for one Day 1 workbook. */
export function day1Progress(s: Pick<WorkbookState, 'done' | 'quiz'> | null | undefined) {
  const done = s?.done || {};
  const quiz = s?.quiz || {};
  const sections = DAY1_SECTIONS.filter((x) => done[x.id]).length;
  const quizzes = DAY1_QUIZZES.filter((q) => Object.keys(quiz[q.id] || {}).length === q.qs.length).length;
  const total = DAY1_SECTIONS.length + DAY1_QUIZZES.length;
  return { done: sections + quizzes, total, sections, quizzes };
}

/** "2/3" for each quiz answered in full, else null. */
export function quizScores(quiz: Record<string, Record<string, number>> | null | undefined, quizzes: Quiz[] = DAY1_QUIZZES) {
  return quizzes.map((q) => {
    const a = (quiz || {})[q.id] || {};
    if (Object.keys(a).length < q.qs.length) return { id: q.id, score: null as number | null, of: q.qs.length };
    return { id: q.id, score: q.qs.filter((x, i) => a[String(i)] === x.a).length, of: q.qs.length };
  });
}
