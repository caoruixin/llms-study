import { useMemo, useState, type ReactNode } from 'react'
import { modelSearchText, parameterLabel } from '../../data/architectureModels'
import { TERMS } from '../../data/architectureTerms'
import type { ArchitectureModel, TermId } from '../../data/architectureTypes'
import { VENDORS, vendorsInUse } from '../../data/architectureVendors'
import { MAX_COMPARE } from '../../lib/architectureUrl'
import { formatReleased } from '../../lib/evolution/releaseDate'
import type { BeatRole } from '../../lib/evolution/storyline'
import { BadgeChips, MechanismChips, isRecent } from './shared'

export type ListGrouping = 'date' | 'vendor'

interface Props {
  models: ArchitectureModel[]
  /** `full` = the catalog view with filters; `companion` = the labelled list under the compact map (grouped, no filters). */
  variant: 'full' | 'companion'
  vendor: string | null
  feature: string | null
  onFilter: (patch: { vendor?: string | null; feature?: string | null }) => void
  defaultGrouping: ListGrouping
  selectedId: string | null
  onSelect: (id: string | null) => void
  compareIds: string[]
  onToggleCompare: (id: string) => void
  beatRoles: Map<string, BeatRole> | null
  /** The dossier of the selected model, rendered inline under its row. */
  renderDossier: (model: ArchitectureModel) => ReactNode
}

/** Terms that at least one model lists, with how many models list them — the feature filter offers nothing else. */
export function featuresInUse(models: readonly ArchitectureModel[]): { id: TermId; count: number }[] {
  const counts = new Map<TermId, number>()
  for (const m of models) for (const term of new Set(m.changes.flatMap(c => (c.disclosed ? c.terms : [])))) counts.set(term, (counts.get(term) ?? 0) + 1)
  return (Object.keys(TERMS) as TermId[]).filter(id => counts.has(id)).map(id => ({ id, count: counts.get(id)! }))
}

export const vendorGroupId = (vendorId: string) => `evo-vendor-${vendorId}`

export default function CatalogList({ models, variant, vendor, feature, onFilter, defaultGrouping, selectedId, onSelect, compareIds, onToggleCompare, beatRoles, renderDossier }: Props) {
  const [query, setQuery] = useState('')
  const [grouping, setGrouping] = useState<ListGrouping>(defaultGrouping)
  const full = variant === 'full'
  const grouped = !full || grouping === 'vendor'
  const features = useMemo(() => featuresInUse(models), [models])
  const needle = query.trim().toLowerCase()

  const visible = useMemo(
    () =>
      full
        ? models.filter(m => (!needle || modelSearchText(m).includes(needle)) && (!vendor || m.vendorId === vendor) && (!feature || m.changes.some(c => c.disclosed && c.terms.includes(feature as TermId))))
        : models,
    [full, models, needle, vendor, feature],
  )
  const clear = () => {
    setQuery('')
    onFilter({ vendor: null, feature: null })
  }

  const row = (m: ArchitectureModel) => {
    const open = selectedId === m.id
    const picked = compareIds.includes(m.id)
    const role = beatRoles?.get(m.id)
    return (
      <article key={m.id} className="arch-evo-row" data-testid="evo-row" data-model-id={m.id} data-selected={open || undefined} data-beat-role={role}>
        <div className="arch-evo-row-main">
          <button type="button" className="arch-evo-row-toggle" data-testid="evo-row-toggle" aria-expanded={open} aria-controls={`evo-row-detail-${m.id}`} onClick={() => onSelect(open ? null : m.id)}>
            <span className="arch-evo-row-date">
              {formatReleased(m.released)}
              <small>{m.vendor}</small>
            </span>
            <span className="arch-evo-row-title">
              <strong>
                {m.name}
                {isRecent(m) && <span className="arch-evo-node-flag">New</span>}
                {role === 'exemplar' && <span className="arch-evo-row-beat">In this step · 本步代表</span>}
              </strong>
              <span className="arch-evo-row-meta">
                <span>{parameterLabel(m)}</span>
                <span>Context {m.context}</span>
              </span>
              <span className="arch-evo-row-chips">
                <BadgeChips model={m} />
              </span>
            </span>
            <span className="arch-evo-row-expand" aria-hidden="true">
              {open ? '−' : '+'}
            </span>
          </button>
          <div className="arch-evo-row-side">
            <MechanismChips model={m} />
            <label className="arch-evo-check">
              <input type="checkbox" data-testid="evo-row-compare" aria-label={`Compare ${m.name}`} checked={picked} disabled={!picked && compareIds.length >= MAX_COMPARE} onChange={() => onToggleCompare(m.id)} />
              Compare
            </label>
          </div>
        </div>
        {open && (
          <div id={`evo-row-detail-${m.id}`} className="arch-evo-row-detail">
            {renderDossier(m)}
          </div>
        )}
      </article>
    )
  }

  return (
    <section className="arch-evo-list" aria-label="Model catalog" data-testid="evo-list" data-variant={variant} data-grouping={grouped ? 'vendor' : 'date'}>
      {full ? (
        <div className="arch-evo-filters arch-box">
          <label className="arch-evo-search">
            Search models
            <input type="search" placeholder="名称、架构、英文术语…" value={query} onChange={e => setQuery(e.target.value)} />
          </label>
          <label>
            Provider
            <select aria-label="Provider" value={vendor ?? 'all'} onChange={e => onFilter({ vendor: e.target.value === 'all' ? null : e.target.value })}>
              <option value="all">All providers</option>
              {vendorsInUse(models).map(v => (
                <option key={v.id} value={v.id} title={v.chinese}>
                  {v.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Architecture feature
            <select aria-label="Architecture feature" value={feature ?? 'all'} onChange={e => onFilter({ feature: e.target.value === 'all' ? null : e.target.value })}>
              <option value="all">All features</option>
              {features.map(f => (
                <option key={f.id} value={f.id}>
                  {TERMS[f.id].short} · {TERMS[f.id].chinese} ({f.count})
                </option>
              ))}
            </select>
          </label>
          <div className="arch-evo-grouping" role="group" aria-label="List order">
            <button type="button" data-testid="evo-group-date" aria-pressed={!grouped} onClick={() => setGrouping('date')}>
              Newest first
            </button>
            <button type="button" data-testid="evo-group-vendor" aria-pressed={grouped} onClick={() => setGrouping('vendor')}>
              By vendor
            </button>
          </div>
          <span className="arch-evo-count" data-testid="evo-list-count">
            {visible.length} models · {grouped ? '按厂商分组，旧 → 新' : '新 → 旧'} · 勾选 2–3 个可并排对比
          </span>
        </div>
      ) : (
        <h3 className="arch-evo-h3">
          Models by vendor <span>按厂商分组，旧 → 新；点一个模型就地展开档案</span>
        </h3>
      )}

      {visible.length === 0 && (
        <div className="arch-box arch-evo-empty" data-testid="evo-empty">
          没有匹配的模型。
          <button type="button" className="arch-evo-button" onClick={clear}>
            清除筛选
          </button>
        </div>
      )}

      {grouped
        ? VENDORS.map(v => {
            const own = visible.filter(m => m.vendorId === v.id).sort((a, b) => a.released.localeCompare(b.released) || a.name.localeCompare(b.name))
            if (!own.length) return null
            return (
              <section key={v.id} className="arch-evo-group" id={vendorGroupId(v.id)} data-testid="evo-vendor-group" data-vendor-id={v.id} aria-label={`${v.name} models`}>
                <h4 className="arch-evo-group-title">
                  {v.name} <span>{v.chinese} · {own.length} model{own.length === 1 ? '' : 's'}</span>
                </h4>
                {own.map(row)}
              </section>
            )
          })
        : visible.map(row)}
    </section>
  )
}
