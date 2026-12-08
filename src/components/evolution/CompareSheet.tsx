import { useEffect, useMemo, useRef, useState } from 'react'
import type { ArchitectureModel } from '../../data/architectureTypes'
import { compareRows } from '../../lib/evolution/compareRows'
import { Term } from '../architecture/Term'

interface Props {
  models: ArchitectureModel[]
  open: boolean
  onClose: () => void
}

/**
 * Side-by-side comparison in a native modal <dialog>: one row per axis, differing cells marked (with text, not only
 * colour), and a "differences only" toggle. Below the `md` breakpoint each row stacks its cells instead of a wide table.
 */
export default function CompareSheet({ models, open, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const [onlyDiff, setOnlyDiff] = useState(false)
  const rows = useMemo(() => compareRows(models), [models])
  const shown = onlyDiff ? rows.filter(r => r.differs) : rows
  const differing = rows.filter(r => r.differs).length

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal()
      else dialog.setAttribute('open', '')
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  return (
    <dialog
      ref={ref}
      className="arch-evo-sheet"
      data-testid="evo-compare-sheet"
      aria-labelledby="evo-compare-title"
      onClose={() => { if (open) onClose() }}
      onClick={event => { if (event.target === ref.current) onClose() }}
    >
      {open && (
        <div className="arch-evo-sheet-body">
          <header className="arch-evo-sheet-head">
            <div>
              <h3 id="evo-compare-title" className="arch-evo-h3">
                Architecture comparison <span>{models.length} models · 同一组维度并排读</span>
              </h3>
              <p className="arch-evo-helper" data-testid="evo-compare-summary">
                {differing} of {rows.length} rows differ · 有差异的格子标 <b className="arch-evo-diff-mark">≠</b>，其余各模型相同。
              </p>
            </div>
            <label className="arch-evo-check">
              <input type="checkbox" data-testid="evo-diff-only" checked={onlyDiff} onChange={e => setOnlyDiff(e.target.checked)} />
              Differences only · 只看差异
            </label>
            <button type="button" className="arch-evo-button" data-testid="evo-close-compare" onClick={onClose}>
              Close ✕
            </button>
          </header>
          <div className="arch-evo-cmp" role="table" aria-label="Model comparison" style={{ ['--arch-evo-cmp-cols' as string]: models.length }}>
            <div className="arch-evo-cmp-row is-head" role="row">
              <span role="columnheader">Dimension</span>
              {models.map(m => (
                <span key={m.id} role="columnheader">
                  {m.name}
                </span>
              ))}
            </div>
            {shown.map(row => (
              <div key={row.id} className="arch-evo-cmp-row" role="row" data-testid="evo-compare-row" data-row={row.id} data-differs={row.differs}>
                <span role="rowheader" className="arch-evo-cmp-axis">
                  {row.label}
                  <small>{row.sub}</small>
                  {!row.differs && <small className="arch-evo-cmp-same">= same · 相同</small>}
                </span>
                {row.cells.map((cell, i) => (
                  <span key={cell.modelId} role="cell" className="arch-evo-cmp-cell" data-differs={cell.differs} data-disclosed={cell.disclosed}>
                    <small className="arch-evo-cmp-model">{models[i].name}</small>
                    <strong>
                      {cell.differs && (
                        <b className="arch-evo-diff-mark" title="Differs · 与其他模型不同">
                          ≠{' '}
                        </b>
                      )}
                      {cell.text}
                    </strong>
                    {cell.detail && <p>{cell.detail}</p>}
                    {cell.terms.length > 0 && (
                      <span className="arch-evo-cmp-terms">
                        {cell.terms.map(term => (
                          <span key={term} className="arch-evo-tag">
                            <Term id={term} />
                            {cell.classified.includes(term) && <small> · classified</small>}
                          </span>
                        ))}
                      </span>
                    )}
                  </span>
                ))}
              </div>
            ))}
            {shown.length === 0 && <p className="arch-evo-note">这几个模型在所有维度上的记录都相同。</p>}
          </div>
        </div>
      )}
    </dialog>
  )
}
