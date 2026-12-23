/**
 * The Best Year (the Owner, 23 Dec 2026): the questions on the end-of-year
 * sheet, word for word. Keys and numbers match FIELDS in
 * backend/routes/best_year.py. Never rename a key people have answered.
 */
export const BEST_YEAR_OLD = 2026;
/** On Home for Coaches and Admins on the day of the leaders' meeting. */
export const BEST_YEAR_DAY = '2026-12-23';

export type BestYearQ = { key: string; n: number; title: string; icon: string };

export const OUT_WITH_THE_OLD: BestYearQ[] = [
  { key: 'memories', n: 2, title: 'Favourite memories', icon: 'heart' },
  { key: 'grateful', n: 3, title: 'Things I’m grateful for', icon: 'sunny' },
  { key: 'lesson', n: 1, title: 'Hard lesson I learned!', icon: 'bulb' },
  { key: 'proud', n: 1, title: 'Thing I did this year I’m proud of', icon: 'trophy' },
];

export const IN_WITH_THE_NEW: BestYearQ[] = [
  { key: 'places', n: 3, title: 'Places I want to go', icon: 'paper-plane' },
  { key: 'help', n: 2, title: 'Ways I can help others', icon: 'heart' },
  { key: 'better', n: 1, title: 'Thing I want to get better at', icon: 'trending-up' },
  { key: 'forward', n: 2, title: 'Things I am looking forward to', icon: 'star' },
  { key: 'try', n: 3, title: 'New things I want to try', icon: 'flash' },
];

export const BEST_YEAR_TOTAL = [...OUT_WITH_THE_OLD, ...IN_WITH_THE_NEW].reduce((a, q) => a + q.n, 0);
