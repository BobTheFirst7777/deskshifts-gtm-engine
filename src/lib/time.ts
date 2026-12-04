/**
 * Times are stored in UTC and always shown in Pacific time, the team's time zone,
 * whatever time zone the server or the agent is in.
 */
export const TEAM_TZ = "America/Los_Angeles";

/** Offset in minutes between UTC and `tz` at a given instant (Pacific: -480 or -420). */
function tzOffsetMinutes(at: Date, tz = TEAM_TZ) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return Math.round((asUtc - at.getTime()) / 60000);
}

/**
 * Read a time an agent or a form gave us. A full ISO time with an offset ("…Z" or
 * "…-08:00") is taken as is. A time with no offset ("2026-12-03 14:30", or the value of a
 * datetime-local field) is taken as Pacific time. Empty means now.
 */
export function parseWhen(input: string | Date | null | undefined): Date | null {
  if (input === null || input === undefined || input === "") return null;
  if (input instanceof Date) return input;
  const s = input.trim();
  if (!s) return null;
  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(s)) {
    const d = new Date(s);
    if (isNaN(d.getTime())) throw new Error(`Couldn't read the time "${input}"`);
    return d;
  }
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (!m) {
    const d = new Date(s);
    if (isNaN(d.getTime())) throw new Error(`Couldn't read the time "${input}". Use e.g. 2026-12-03 14:30 (Pacific).`);
    return d;
  }
  const [, y, mo, d, h = "12", mi = "00", se = "00"] = m;
  const naiveUtc = Date.UTC(+y, +mo - 1, +d, +h, +mi, +se);
  // Two passes handle the daylight-saving boundary.
  let guess = new Date(naiveUtc - tzOffsetMinutes(new Date(naiveUtc)) * 60000);
  guess = new Date(naiveUtc - tzOffsetMinutes(guess) * 60000);
  return guess;
}

/** "Dec 3, 2:30 PM" in Pacific time. */
export function formatPT(d: Date | null | undefined, withYear = false) {
  if (!d) return "";
  return d.toLocaleString("en-US", {
    timeZone: TEAM_TZ,
    month: "short",
    day: "numeric",
    ...(withYear ? { year: "numeric" } : {}),
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatDayPT(d: Date, opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }) {
  return d.toLocaleDateString("en-US", { timeZone: TEAM_TZ, ...opts });
}

/** Value for a datetime-local input, in Pacific time. */
export function toLocalInputPT(d: Date) {
  const off = tzOffsetMinutes(d);
  return new Date(d.getTime() + off * 60000).toISOString().slice(0, 16);
}
