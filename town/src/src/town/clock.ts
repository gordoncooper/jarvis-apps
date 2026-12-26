// Town time: whole minutes since midnight on day 0. A year is four seasons of two weeks.

export const DAY = 1440;
export const WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
export const SEASONS = ["Spring", "Summer", "Autumn", "Winter"] as const;
export const SEASON_DAYS = 14;
export const YEAR_DAYS = SEASON_DAYS * 4;

export const dayOf = (t: number): number => Math.floor(t / DAY);
export const minuteOf = (t: number): number => t - dayOf(t) * DAY;
export const weekday = (day: number): number => day % 7;
export const seasonOf = (day: number): number => Math.floor(day / SEASON_DAYS) % 4;
export const ofYear = (day: number): number => day % YEAR_DAYS;

const ORDINAL = ["th", "st", "nd", "rd"];
const nth = (n: number): string => `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : ORDINAL[n % 10] ?? "th"}`;

/** "Thursday, the 4th of Spring" */
export const dateOf = (day: number): string => `${WEEK[weekday(day)]}, the ${nth((day % SEASON_DAYS) + 1)} of ${SEASONS[seasonOf(day)]}`;

export const clockOf = (t: number): string => {
  const m = Math.floor(minuteOf(t));
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

/** "in the morning", as a neighbour would put it. */
export const partOfDay = (t: number): string => {
  const m = minuteOf(t);
  return m < 300 ? "in the night" : m < 720 ? "in the morning" : m < 1020 ? "in the afternoon" : m < 1290 ? "in the evening" : "late at night";
};

/** Whether minute m lies in a stretch that may run past midnight. */
export const within = (m: number, from: number, until: number): boolean => (from <= until ? m >= from && m < until : m >= from || m < until);
