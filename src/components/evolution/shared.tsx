// Small pieces shared by the evolution views.
import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CATALOG_VERIFIED_ON, getArchitectureModel } from '../../data/architectureModels'
import { TERMS } from '../../data/architectureTerms'
import type { ArchitectureModel } from '../../data/architectureTypes'
import { attentionLabLink, evolutionReturn } from '../../lib/architectureUrl'
import { familyHref } from '../../lib/attention/families'
import { badgeText, defaultBaselineKind, diffModel, hasArchitectureChange, headlineBadges, summarizeDiff, type AxisStatus, type BaselineKind, type HeadlineBadge } from '../../lib/evolution/axisDiff'
import { daysBetween } from '../../lib/evolution/releaseDate'

export const CLASSIC_NAME = 'Classic Transformer'

/** Glyph AND text for every axis status: colour is never the only signal. */
export const STATUS_META: Record<AxisStatus, { glyph: string; label: string; chinese: string }> = {
  new: { glyph: '＋', label: 'New', chinese: '新增' },
  changed: { glyph: '~', label: 'Changed', chinese: '有变化' },
  same: { glyph: '=', label: 'Same', chinese: '沿用' },
  undisclosed: { glyph: '?', label: 'Not disclosed', chinese: '未披露' },
  'no-baseline': { glyph: '◦', label: 'No baseline', chinese: '基线没有可比项' },
}

export const EDGE_KIND_LABEL = {
  successor: 'successor · 直接后继',
  variant: 'variant · 同架构的另一规格',
  'new-base': 'new base · 新基座',
  refresh: 'refresh · 同架构更新',
} as const

/** Releases this recent (relative to the catalog's verification date) carry a "New" marker. */
export const NEW_WITHIN_DAYS = 90
export function isRecent(model: ArchitectureModel): boolean {
  return daysBetween(model.released, CATALOG_VERIFIED_ON) <= NEW_WITHIN_DAYS
}

export function baselineName(model: ArchitectureModel, kind: BaselineKind = defaultBaselineKind(model)): string {
  return kind === 'predecessor' ? getArchitectureModel(model.predecessorId ?? null)?.name ?? CLASSIC_NAME : CLASSIC_NAME
}

/** The neutral note for a model whose architecture matches its baseline. */
export function unchangedNote(model: ArchitectureModel): string {
  return model.predecessorKind === 'variant' ? '同架构' : '仅更新'
}

/** Badges for a node or a row: what the model introduced, or the neutral "no architecture change" note. */
export function nodeChips(model: ArchitectureModel): { badges: HeadlineBadge[]; neutral: string | null } {
  const badges = headlineBadges(model)
  return { badges, neutral: badges.length === 0 && !hasArchitectureChange(model) ? unchangedNote(model) : null }
}

/** "vs DeepSeek-V3: +DSA −GQA" as plain text, plus a spoken form for accessible names. */
export function diffOneLiner(model: ArchitectureModel): { text: string; spoken: string; baseline: string } {
  const baseline = baselineName(model)
  const summary = summarizeDiff(diffModel(model))
  const added = [...summary.introduced.map(t => badgeText(t)), ...summary.badges.filter(b => b.sign === '+').map(b => b.text)]
  const changed = summary.badges.filter(b => b.sign === '~').map(b => b.text)
  const dropped = summary.removed.map(t => badgeText(t))
  if (!hasArchitectureChange(model)) {
    return { baseline, text: `vs ${baseline}: no architecture change · ${unchangedNote(model)}`, spoken: `vs ${baseline}: no architecture change` }
  }
  const parts = [...added.map(t => `+${t}`), ...changed.map(t => `~${t}`), ...dropped.map(t => `−${t}`)]
  const spoken = [added.length ? `adds ${added.join(', ')}` : '', changed.length ? `changes ${changed.join(', ')}` : '', dropped.length ? `no longer lists ${dropped.join(', ')}` : ''].filter(Boolean)
  return {
    baseline,
    text: `vs ${baseline}: ${parts.length ? parts.join(' ') : 'changed axes, see dossier'}`,
    spoken: `vs ${baseline}: ${spoken.length ? spoken.join('; ') : 'changed'}`,
  }
}

export function BadgeChips({ model }: { model: ArchitectureModel }) {
  const { badges, neutral } = nodeChips(model)
  return (
    <>
      {badges.map(b => (
        <span key={b.sign + b.text} className="arch-evo-chip" data-sign={b.sign}>
          {b.sign}
          {b.text}
        </span>
      ))}
      {neutral && (
        <span className="arch-evo-chip" data-sign="=" title="No architecture change">
          {neutral}
        </span>
      )}
    </>
  )
}

/**
 * Links from a model's attention mechanisms into the Attention tab. The primary link explains the mechanism: it
 * opens the Guide on that mechanism's family step (chapter 3). `lab` adds a secondary link straight into the Lab,
 * where there is room for it (the dossier). `from` records the source model and `back` the evolution tab's state at
 * this moment (view, selected model, compare selection, storyline beat), so the family step's "← Back to <model>"
 * returns to exactly this state — also after a reload there. No `model` param is carried over as such.
 */
export function MechanismChips({ model, lab = false }: { model: ArchitectureModel; lab?: boolean }) {
  const [params] = useSearchParams()
  if (!model.mechanisms.length) return null
  const back = evolutionReturn(params) || undefined
  const toTop = () => window.scrollTo({ top: 0, behavior: 'instant' })
  return (
    <span className="arch-evo-mechs">
      {model.mechanisms.map(id => (
        <span key={id} className="arch-evo-mech-pair">
          <Link className="arch-evo-mech" data-testid="evo-mechanism-link" data-mechanism={id} to={familyHref(id, { from: model.id, back })} title={`${TERMS[id].english} · ${TERMS[id].chinese}`} onClick={toTop}>
            {TERMS[id].short} <span>Explain · 讲解 →</span>
          </Link>
          {lab && (
            <Link className="arch-evo-mech is-lab" data-testid="evo-mechanism-lab" data-mechanism={id} to={attentionLabLink(id, { from: model.id })} aria-label={`${TERMS[id].short}: open in the Attention lab`} onClick={toTop}>
              Lab ↗
            </Link>
          )}
        </span>
      ))}
    </span>
  )
}

/** Width of an element, tracked with ResizeObserver. Starts from a viewport-based guess so the first paint is close. */
export function useElementWidth<T extends HTMLElement>(): [RefObject<T>, number] {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(() => (typeof window === 'undefined' ? 1200 : Math.min(window.innerWidth - 32, 1248)))
  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const measure = () => setWidth(previous => {
      const next = Math.round(element.getBoundingClientRect().width)
      return next > 0 && next !== previous ? next : previous
    })
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return [ref, width]
}
