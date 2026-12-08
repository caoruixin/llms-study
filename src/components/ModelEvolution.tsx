import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ARCHITECTURE_MODELS, CATALOG_VERIFIED_ON, CATALOG_VERSION, UNPROFILED_RELEASES, getArchitectureModel } from '../data/architectureModels'
import { ARCHITECTURE_AXES, type ArchitectureModel } from '../data/architectureTypes'
import { vendorOfFamily } from '../data/architectureVendors'
import { STORY_BEATS } from '../data/evolutionStoryline'
import { MAX_COMPARE, evolutionParams, readEvolutionState, type EvolutionState, type EvolutionView } from '../lib/architectureUrl'
import { EVOLUTION_KNOWN } from '../lib/evolution/catalogKnown'
import { beatRoles, getBeat, resolveBeat } from '../lib/evolution/storyline'
import { COMPACT_BELOW, OTHER_LANE } from '../lib/evolution/timelineLayout'
import { Glossary } from './architecture/Term'
import './architecture/architecture.css'
import CatalogList, { vendorGroupId } from './evolution/CatalogList'
import CompareSheet from './evolution/CompareSheet'
import CompareTray from './evolution/CompareTray'
import EvolutionMap from './evolution/EvolutionMap'
import ModelDossier from './evolution/ModelDossier'
import StorylineRail from './evolution/StorylineRail'
import { diffOneLiner, useElementWidth } from './evolution/shared'
import './evolution/evolution.css'

const AXIS_LINE = ARCHITECTURE_AXES.map(a => a.english).join(' · ')
const DOSSIER_ID = 'evo-dossier-anchor'
const VIEWS: { id: EvolutionView; label: string; sub: string }[] = [
  { id: 'map', label: 'Map', sub: '演进图' },
  { id: 'list', label: 'List', sub: '目录' },
]

/**
 * The 「模型演进」 tab. A thin orchestrator: every piece of state lives in the URL (read through
 * `readEvolutionState`), and the views below are composed from it.
 */
export default function ModelEvolution() {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const state = useMemo(() => readEvolutionState(params, EVOLUTION_KNOWN), [params])
  const [rootRef, width] = useElementWidth<HTMLDivElement>()
  const compact = width < COMPACT_BELOW
  // True while the comparison sheet was opened from this page (a history entry was pushed for it), so closing it
  // can simply go back; a sheet opened by a pasted link is closed by rewriting the URL instead.
  const pushedSheet = useRef(false)

  const update = useCallback(
    (patch: Partial<EvolutionState>, options: { push?: boolean } = {}) => {
      setParams(previous => evolutionParams({ ...readEvolutionState(previous, EVOLUTION_KNOWN), ...patch }), { replace: !options.push })
    },
    [setParams],
  )

  const selected = getArchitectureModel(state.model)
  const beat = getBeat(state.beat)
  const roles = useMemo(() => (beat ? beatRoles(beat) : null), [beat])
  const compared = state.compare.flatMap(id => getArchitectureModel(id) ?? [])

  const toggleCompare = (id: string) => {
    const next = state.compare.includes(id) ? state.compare.filter(x => x !== id) : [...state.compare, id].slice(0, MAX_COMPARE)
    update({ compare: next, compareOpen: state.compareOpen && next.length >= 2 })
  }
  const openCompare = () => {
    pushedSheet.current = true
    update({ compareOpen: true }, { push: true })
  }
  const closeCompare = () => {
    if (pushedSheet.current) {
      pushedSheet.current = false
      navigate(-1)
    } else {
      update({ compareOpen: false })
    }
  }
  useEffect(() => {
    if (!state.compareOpen) pushedSheet.current = false
  }, [state.compareOpen])

  const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ block: 'start', behavior: 'instant' })
  const selectFromBeat = (id: string) => update({ model: id })
  const jumpToLane = (laneId: string) => {
    const vendorId = laneId === OTHER_LANE ? ARCHITECTURE_MODELS.find(m => !ARCHITECTURE_MODELS.some(o => o.id !== m.id && o.vendorId === m.vendorId))?.vendorId : laneId
    if (vendorId) scrollTo(vendorGroupId(vendorId))
  }

  const dossier = (model: ArchitectureModel) => (
    <ModelDossier key={model.id} model={model} compareIds={state.compare} onToggleCompare={toggleCompare} onSelectModel={id => update({ model: id })} onBeat={id => update({ beat: id })} />
  )

  // One polite line for assistive tech: what is selected, which beat is active.
  const announcement = [
    selected ? `Selected ${selected.name}, ${diffOneLiner(selected).spoken}.` : '',
    beat ? `Storyline step ${STORY_BEATS.indexOf(beat) + 1} of ${STORY_BEATS.length}: ${beat.english}, ${resolveBeat(beat).exemplars.length} models highlighted.` : '',
  ].filter(Boolean).join(' ')

  const list = (variant: 'full' | 'companion') => (
    <CatalogList
      models={ARCHITECTURE_MODELS}
      variant={variant}
      vendor={state.vendor}
      feature={state.feature}
      onFilter={patch => update(patch)}
      defaultGrouping={compact ? 'vendor' : 'date'}
      selectedId={state.model}
      onSelect={id => update({ model: id })}
      compareIds={state.compare}
      onToggleCompare={toggleCompare}
      beatRoles={roles}
      renderDossier={dossier}
    />
  )

  return (
    <div className="architecture-catalog arch-evo" ref={rootRef} data-testid="evo-root" data-view={state.view} data-compact={compact} data-has-tray={state.compare.length > 0}>
      <header className="arch-evo-hero">
        <div>
          <div className="arch-evo-eyebrow">ARCHITECTURE ATLAS / {CATALOG_VERIFIED_ON}</div>
          <h2>理解每一次架构变化。</h2>
          <p>
            {ARCHITECTURE_MODELS.length} 个开放权重模型，按厂商排在一条时间线上。每个模型都沿同样的 {ARCHITECTURE_AXES.length} 个维度来读：
            <span className="arch-evo-hero-axes">{AXIS_LINE}</span>
          </p>
        </div>
        <div className="arch-evo-hero-count">
          <strong>{ARCHITECTURE_MODELS.length}</strong>
          <span>Architecture profiles</span>
          <small>Snapshot {CATALOG_VERSION}</small>
        </div>
      </header>

      <StorylineRail activeId={state.beat} onChange={id => update({ beat: id })} selectedModelId={state.model} onSelectModel={selectFromBeat} />

      <div className="arch-evo-views" role="group" aria-label="View" data-testid="evo-view-switch">
        {VIEWS.map(view => (
          <button key={view.id} type="button" data-testid={`evo-view-${view.id}`} aria-pressed={state.view === view.id} onClick={() => update({ view: view.id })}>
            {view.label} <span>{view.sub}</span>
          </button>
        ))}
        <span className="arch-evo-helper">{state.view === 'map' ? '先看全貌，再点一个模型。' : '可搜索、筛选、勾选对比的完整目录。'}</span>
      </div>

      {state.view === 'map' && (
        <>
          <EvolutionMap
            models={ARCHITECTURE_MODELS}
            selectedId={state.model}
            onSelect={id => update({ model: id })}
            beatRoles={roles}
            compareIds={state.compare}
            onToggleCompare={toggleCompare}
            onViewDossier={() => scrollTo(DOSSIER_ID)}
            onJumpToLane={jumpToLane}
            compact={compact}
          />
          {compact ? (
            list('companion')
          ) : (
            <section id={DOSSIER_ID} className="arch-evo-dossier-slot arch-box" aria-label="Model dossier" data-testid="evo-dossier-slot">
              {selected ? (
                dossier(selected)
              ) : (
                <p className="arch-evo-helper">
                  Model dossier · 在图上点一个模型，这里会依次给出：它改了什么、为什么重要、一个 token 怎么走、八个维度相对上一代的差异、参数口径，最后是证据与来源。
                </p>
              )}
            </section>
          )}
        </>
      )}
      {state.view === 'list' && list('full')}

      {UNPROFILED_RELEASES.length > 0 && (
        <p className="arch-evo-helper" data-testid="unprofiled-releases">
          Released · architecture not disclosed <span>已发布，但官方资料不足以支撑三个维度，暂不建档：</span>
          {UNPROFILED_RELEASES.map((r, i) => (
            <span key={r.weightsUrl}>
              {i > 0 && '；'}
              <a href={r.weightsUrl} target="_blank" rel="noreferrer" title={r.reason}>
                {r.name} ↗
              </a>{' '}
              · {vendorOfFamily(r.family).name} · {r.released}
            </span>
          ))}
        </p>
      )}

      <Glossary />
      <p className="arch-evo-helper">
        目录独立于旧 ModelSpec / KVSpec，复杂模型暂不自动加入显存计算器。“未披露”不代表不存在。只给出月份的发布记录画在月中，同月的条目不分先后。
      </p>

      <CompareTray compareIds={state.compare} onRemove={toggleCompare} onClear={() => update({ compare: [], compareOpen: false })} onOpen={openCompare} />
      <CompareSheet models={compared} open={state.compareOpen} onClose={closeCompare} />
      <div className="arch-evo-live" aria-live="polite" data-testid="evo-live">
        {announcement}
      </div>
    </div>
  )
}
