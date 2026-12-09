const ISO_DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

interface UtcCalendarDate {
  readonly year: number;
  readonly month: number; // 0-indexed (0..11)
  readonly day: number; // 1..31
  readonly utcMs: number;
}

function daysInUtcMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

function parseUtcCalendarDate(isoDate: string): UtcCalendarDate {
  const trimmed = isoDate.trim();
  const dateOnlyMatch = ISO_DATE_ONLY_REGEX.exec(trimmed);

  if (dateOnlyMatch !== null) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]) - 1;
    const day = Number(dateOnlyMatch[3]);
    const utcMs = Date.UTC(year, month, day);
    const check = new Date(utcMs);

    if (
      check.getUTCFullYear() !== year ||
      check.getUTCMonth() !== month ||
      check.getUTCDate() !== day
    ) {
      throw new RangeError(`Invalid calendar date: "${isoDate}"`);
    }

    return { year, month, day, utcMs };
  }

  const parsed = new Date(trimmed);
  const time = parsed.getTime();
  if (Number.isNaN(time)) {
    throw new RangeError(`Invalid ISO date string: "${isoDate}"`);
  }

  const year = parsed.getUTCFullYear();
  const month = parsed.getUTCMonth();
  const day = parsed.getUTCDate();
  const utcMs = Date.UTC(year, month, day);

  return { year, month, day, utcMs };
}

/**
 * Formats the human-readable elapsed calendar span between two ISO 8601 dates
 * or timestamps for Common Thread's Compare view mini-line.
 *
 * Examples:
 * - `"3 yrs, 7 mos"`
 * - `"1 yr, 2 mos"`
 * - `"2 yrs"`
 * - `"4 mos"`
 * - `"12 days"`
 * - `"1 day"`
 * - `"Same day"`
 *
 * Order-independent: if `olderIsoDate` is later than `newerIsoDate`, the
 * absolute elapsed span between them is returned.
 */
export function formatElapsedTime(olderIsoDate: string, newerIsoDate: string): string {
  const first = parseUtcCalendarDate(olderIsoDate);
  const second = parseUtcCalendarDate(newerIsoDate);

  const earlier = first.utcMs <= second.utcMs ? first : second;
  const later = first.utcMs <= second.utcMs ? second : first;

  if (earlier.utcMs === later.utcMs) {
    return 'Same day';
  }

  let totalMonths = (later.year - earlier.year) * 12 + (later.month - earlier.month);
  if (later.day < earlier.day) {
    totalMonths -= 1;
  }

  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;

  if (years >= 1) {
    const yearLabel = years === 1 ? '1 yr' : `${years} yrs`;
    if (months >= 1) {
      const monthLabel = months === 1 ? '1 mo' : `${months} mos`;
      return `${yearLabel}, ${monthLabel}`;
    }
    return yearLabel;
  }

  if (months >= 1) {
    return months === 1 ? '1 mo' : `${months} mos`;
  }

  const anchorMonthTotal = earlier.year * 12 + earlier.month + totalMonths;
  const anchorYear = Math.floor(anchorMonthTotal / 12);
  const anchorMonth = anchorMonthTotal % 12;
  const anchorDay = Math.min(earlier.day, daysInUtcMonth(anchorYear, anchorMonth));
  const anchorMs = Date.UTC(anchorYear, anchorMonth, anchorDay);
  const days = Math.round((later.utcMs - anchorMs) / MS_PER_DAY);

  if (days <= 0) {
    return 'Same day';
  }
  return days === 1 ? '1 day' : `${days} days`;
}
