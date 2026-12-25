// Dates are YYYY-MM-DD strings; "today" is Manila's, whatever the phone is set to.
const MANILA = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' });

export const today = (now = new Date()): string => MANILA.format(now);

export const daysBetween = (from: string, to: string): number => (Date.parse(to) - Date.parse(from)) / 86_400_000;

/** The Monday of the week holding this date. */
export function weekStart(date: string): string {
  const d = new Date(date); // midnight UTC, so only UTC methods below
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
