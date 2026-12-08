// Number and size formatting shared by the Lab's views. Pure.

/** Up to four decimals, trailing zeros removed: 0.5, 0.4719, −1.5095. */
export const fmt = (value: number): string => Number(value.toFixed(4)).toString()

const UNITS = ['B', 'KiB', 'MiB', 'GiB', 'TiB'] as const

/** 1536 → "1.5 KiB". Binary units, at most two decimals. */
export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B'
  const unit = Math.min(UNITS.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)))
  return `${Number((bytes / 1024 ** unit).toFixed(2))} ${UNITS[unit]}`
}

/** A weight for a narrow cell: ".12" when `compact`, otherwise "0.123". */
export function formatWeight(weight: number, compact = false): string {
  if (!compact) return weight.toFixed(3)
  const text = weight.toFixed(2)
  return text.startsWith('0.') ? text.slice(1) : text
}
