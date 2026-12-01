// Indian Standard Time helpers. All timestamps are stored as UTC instants; the
// hospital's wall clock is IST, so slot maths converts explicitly instead of
// relying on the server timezone.

export const IST_OFFSET_MIN = 330;
export const SLOT_MINUTES = 30;

export function istParts(date: Date) {
  const shifted = new Date(date.getTime() + IST_OFFSET_MIN * 60_000);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    weekday: shifted.getUTCDay(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    minutesOfDay: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
  };
}

/** Builds a UTC instant from an IST calendar date (YYYY-MM-DD) plus minutes-of-day. */
export function istInstant(dateStr: string, minutesOfDay: number) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 0, minutesOfDay - IST_OFFSET_MIN, 0, 0));
}

export function istDateString(date: Date) {
  const p = istParts(date);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

export function addMinutes(date: Date, minutes: number) {
  return new Date(date.getTime() + minutes * 60_000);
}

export function formatIst(date: Date, opts: { dateOnly?: boolean } = {}) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...(opts.dateOnly ? {} : { hour: "numeric", minute: "2-digit", hour12: true }),
  }).format(date);
}

export function formatIstTime(date: Date) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

export function minutesToLabel(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const suffix = h >= 12 ? "PM" : "AM";
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function todayIst() {
  return istDateString(new Date());
}

export function startOfIstDay(dateStr: string) {
  return istInstant(dateStr, 0);
}
