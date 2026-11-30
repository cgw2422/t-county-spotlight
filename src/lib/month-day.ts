/** Month/day helpers in America/New_York (pure; shared by seasonal and festive themes). */

export const TIME_ZONE = "America/New_York";

export type MonthDay = { month: number; day: number };
/** Days per month in a leap year (Feb 29 allowed as a start; in other years it behaves like Mar 1). */
const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monthName = (m: number) => MONTHS[m - 1] ?? "";
export const formatMonthDay = (md: MonthDay) => `${monthName(md.month)} ${md.day}`;

const ndFmt = new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, month: "numeric", day: "numeric" });
/** Calendar month/day of `now` in America/New_York. */
export function nyMonthDay(now: Date): MonthDay {
  const parts = ndFmt.formatToParts(now);
  return { month: Number(parts.find((p) => p.type === "month")?.value), day: Number(parts.find((p) => p.type === "day")?.value) };
}

export function isValidMonthDay(md: MonthDay) {
  return Number.isInteger(md.month) && Number.isInteger(md.day) && md.month >= 1 && md.month <= 12 && md.day >= 1 && md.day <= DAYS_IN_MONTH[md.month - 1];
}

