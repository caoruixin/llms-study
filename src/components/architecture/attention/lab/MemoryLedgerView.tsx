import type { MemoryLedger } from '../../../../lib/attention/engine'
import { formatBytes } from '../../../../lib/attention/format'

interface Props {
  ledger: MemoryLedger
  label: string
}

/**
 * What is stored, by storage type. A type is told apart by its fill PATTERN (the same pattern the diagram uses for
 * that type's cells), not by one of the head colours.
 */
export default function MemoryLedgerView({ ledger, label }: Props) {
  return (
    <div className="arch-lab-memory">
      <div className="arch-lab-memory-heading">
        <span>{label}</span>
        <strong>{formatBytes(ledger.bytes)}</strong>
      </div>
      <div className="arch-lab-memory-bar" role="img" aria-label={ledger.parts.map(part => `${part.label} ${formatBytes(part.bytes)}`).join(', ') || 'Nothing stored yet'}>
        {ledger.parts.map(part => (
          <span key={part.id} className={`arch-lab-pat arch-lab-pat-${part.id}`} title={`${part.label}: ${formatBytes(part.bytes)}`} style={{ width: `${ledger.bytes ? (part.bytes / ledger.bytes) * 100 : 0}%` }} />
        ))}
      </div>
      <dl>
        {ledger.parts.map(part => (
          <div key={part.id}>
            <dt title={part.note}>
              <i className={`arch-lab-pat arch-lab-pat-${part.id}`} aria-hidden="true" />
              {part.label}
            </dt>
            <dd>{part.elements.toLocaleString()} elements · {formatBytes(part.bytes)}</dd>
          </div>
        ))}
        {ledger.parts.length === 0 && <div><dt>Nothing stored yet · 还没有存任何东西</dt><dd>0 B</dd></div>}
      </dl>
    </div>
  )
}
