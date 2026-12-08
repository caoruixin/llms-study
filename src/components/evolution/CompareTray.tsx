import { getArchitectureModel } from '../../data/architectureModels'
import { MAX_COMPARE } from '../../lib/architectureUrl'

interface Props {
  compareIds: string[]
  onRemove: (id: string) => void
  onClear: () => void
  onOpen: () => void
}

/** Sticky tray with the models picked for comparison. Visible wherever the reader is on the tab. */
export default function CompareTray({ compareIds, onRemove, onClear, onOpen }: Props) {
  if (compareIds.length === 0) return null
  const ready = compareIds.length >= 2
  return (
    <div className="arch-evo-tray" role="region" aria-label="Compare" data-testid="evo-compare-tray" data-count={compareIds.length}>
      <strong>
        Compare {compareIds.length}/{MAX_COMPARE}
      </strong>
      <span className="arch-evo-tray-models">
        {compareIds.map(id => (
          <button key={id} type="button" className="arch-evo-pill" data-testid="evo-tray-model" data-model-id={id} title="移出对比" aria-label={`Remove ${getArchitectureModel(id)!.name} from compare`} onClick={() => onRemove(id)}>
            {getArchitectureModel(id)!.mapLabel ?? getArchitectureModel(id)!.name} ×
          </button>
        ))}
      </span>
      <span className="arch-evo-tray-hint" data-testid="evo-tray-hint" aria-live="polite">
        {ready ? (compareIds.length < MAX_COMPARE ? '可以再加一个，或直接打开对比' : '已选满 3 个') : 'Pick one more · 再选一个模型就能对比'}
      </span>
      <button type="button" className="arch-evo-button is-primary" data-testid="evo-open-compare" disabled={!ready} onClick={onOpen}>
        Open comparison
      </button>
      <button type="button" className="arch-evo-link" data-testid="evo-clear-compare" onClick={onClear}>
        Clear
      </button>
    </div>
  )
}
