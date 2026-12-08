import { fmt } from '../../../../lib/attention/format'

interface Props {
  values: readonly (readonly number[])[]
  label: string
}

/** A small matrix as a grid of numbers: teal for negative, red for positive, deeper for larger magnitude. */
export default function MatrixView({ values, label }: Props) {
  if (!values.length || !values[0]?.length) return <p className="arch-muted">{label} · Empty</p>
  const columns = values[0].length
  return (
    <div className="arch-lab-matrix-wrap">
      <span className="arch-lab-matrix-label">
        {label} <small>{values.length} × {columns}</small>
      </span>
      <div className="arch-lab-matrix" style={{ gridTemplateColumns: `repeat(${columns}, minmax(52px, 1fr))` }}>
        {values.flatMap((row, r) =>
          row.map((value, c) => (
            <span
              key={`${r}-${c}`}
              title={`[${r}, ${c}] = ${value}`}
              style={{ background: value < 0 ? `rgba(20,125,128,${Math.min(0.4, 0.06 + Math.abs(value) * 0.18)})` : `rgba(158,43,58,${Math.min(0.4, 0.04 + Math.abs(value) * 0.18)})` }}
            >
              {fmt(value)}
            </span>
          )),
        )}
      </div>
    </div>
  )
}
