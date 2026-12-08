// Release dates in the catalog are 'YYYY-MM-DD' or, when only the month is known, 'YYYY-MM'. Pure helpers.

export interface ReleasedDate {
  year: number
  month: number // 1–12
  day: number | null // null when only the month is known
  precision: 'day' | 'month'
  /** Days since the Unix epoch (UTC). A month-precision date sits mid-month, on the 15th. */
  t: number
  /** Index of the calendar quarter: year × 4 + (0–3). */
  quarter: number
}

const DAY_MS = 86_400_000
const dayNumber = (year: number, month: number, day: number) => Date.UTC(year, month - 1, day) / DAY_MS

export function parseReleased(released: string): ReleasedDate {
  const match = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(released)
  if (!match) throw new Error(`Unsupported release date "${released}"`)
  const year = Number(match[1])
  const month = Number(match[2])
  const day = match[3] === undefined ? null : Number(match[3])
  return {
    year,
    month,
    day,
    precision: day === null ? 'month' : 'day',
    t: dayNumber(year, month, day ?? 15),
    quarter: year * 4 + Math.floor((month - 1) / 3),
  }
}

/** First day (inclusive) and last day (exclusive) of a quarter index, in days since the epoch. */
export function quarterBounds(quarter: number): { start: number; end: number; year: number; q: number } {
  const year = Math.floor(quarter / 4)
  const q = quarter - year * 4
  const start = dayNumber(year, q * 3 + 1, 1)
  const end = q === 3 ? dayNumber(year + 1, 1, 1) : dayNumber(year, q * 3 + 4, 1)
  return { start, end, year, q: q + 1 }
}

/**
 * Orders two release dates. Returns 0 when the order is unknown: the same month where at least one side only
 * states the month. A month-precision date never implies an order inside its month.
 */
export function compareReleased(a: string, b: string): number {
  const x = parseReleased(a)
  const y = parseReleased(b)
  if (x.year !== y.year) return x.year - y.year
  if (x.month !== y.month) return x.month - y.month
  if (x.day === null || y.day === null) return 0
  return x.day - y.day
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Display form. A month-precision date shows the month only ("Aug 2026"), never a made-up day. */
export function formatReleased(released: string): string {
  const d = parseReleased(released)
  return d.day === null ? `${MONTHS[d.month - 1]} ${d.year}` : released
}

/** Whole days from `released` to `today` (month precision counts from mid-month). */
export function daysBetween(released: string, today: string): number {
  return parseReleased(today).t - parseReleased(released).t
}
