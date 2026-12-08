// Query-param ownership for `#/architecture`. Pure: no React, no router.
// Each tab owns the params that describe ITS state. Switching tabs keeps only the target tab's params, so one
// tab's state (for example the evolution tab's open `model`) cannot leak into another tab's URL.

export const ARCHITECTURE_TABS = ['transformer', 'evolution', 'attention', 'pricing'] as const
export type ArchitectureTab = (typeof ARCHITECTURE_TABS)[number]
export const DEFAULT_ARCHITECTURE_TAB: ArchitectureTab = 'transformer'

export const TAB_PARAMS: Record<ArchitectureTab, readonly string[]> = {
  transformer: [],
  // `model`: the selected profile; `models`: up to three profiles being compared; `evo`: map | list view;
  // `cmp`: the comparison sheet is open; `beat`: the active storyline beat; `vendor` / `feature`: list filters.
  evolution: ['model', 'models', 'evo', 'cmp', 'beat', 'vendor', 'feature'],
  // `mode`: guide | lab (see src/lib/attention/routeState.ts for how a URL without it is resolved).
  // Guide: `lesson` (chapter), `step`, `q` (query token), `h` (head), `m` (mechanism selected in a chapter-3 family
  // step), `n` (the step's own number: prompt length, window size, top-k). Lab: `mechanism` … `head2`.
  // `from`: the catalog profile a mechanism link was opened from (context only; it does not open a card).
  // `back`: the evolution tab's own query at the moment such a link was followed (see `evolutionReturn`), so the
  // "← Back to <model>" link of a family step returns to exactly that state — and still does after a reload.
  attention: ['mode', 'lesson', 'step', 'q', 'h', 'm', 'n', 'mechanism', 'compare', 'trace', 'frame', 'view', 'head', 'head2', 'from', 'back'],
  pricing: [],
}

export function isArchitectureTab(value: string | null | undefined): value is ArchitectureTab {
  return ARCHITECTURE_TABS.includes(value as ArchitectureTab)
}
/** The tab a URL shows; an absent or unknown `tab` falls back to the default tab. */
export function tabFromParams(params: URLSearchParams): ArchitectureTab {
  const requested = params.get('tab')
  return isArchitectureTab(requested) ? requested : DEFAULT_ARCHITECTURE_TAB
}

/**
 * Params for showing `tab`: `tab` itself plus the params that tab owns — everything else is dropped.
 * `remembered` is that tab's last known params (per-tab memory); a value present in `params` wins over it,
 * so an explicit URL is never overridden by memory. Neither input is mutated.
 */
export function paramsForTab(params: URLSearchParams, tab: ArchitectureTab, remembered?: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams()
  next.set('tab', tab)
  for (const key of TAB_PARAMS[tab]) {
    const value = params.get(key) ?? remembered?.get(key) ?? null
    if (value !== null && value !== '') next.set(key, value)
  }
  return next
}

// ── Evolution tab state ────────────────────────────────────────────────────────────────────────────────────────
export const EVOLUTION_VIEWS = ['map', 'list'] as const
export type EvolutionView = (typeof EVOLUTION_VIEWS)[number]
export const MAX_COMPARE = 3

export interface EvolutionState {
  view: EvolutionView
  /** The selected model (its dossier is shown). */
  model: string | null
  /** Models picked for comparison, at most MAX_COMPARE. */
  compare: string[]
  /** The comparison sheet is open. Only ever true with two or more models. */
  compareOpen: boolean
  beat: string | null
  vendor: string | null
  feature: string | null
}

/** The ids a URL may refer to. Anything else in the URL is ignored, never trusted. */
export interface EvolutionKnown {
  models: Iterable<string>
  beats: Iterable<string>
  vendors: Iterable<string>
  features: Iterable<string>
}

export const DEFAULT_EVOLUTION_STATE: EvolutionState = { view: 'map', model: null, compare: [], compareOpen: false, beat: null, vendor: null, feature: null }

/**
 * Reads the evolution tab's state from the query. Unknown ids are dropped.
 * Links written before the `evo` param existed keep their meaning:
 *   · `models=a,b` (two or more valid ids, no `evo`) → the list view with the comparison sheet open;
 *   · `model=a` alone (no `evo`) → the map with that model selected.
 */
export function readEvolutionState(params: URLSearchParams, known: EvolutionKnown): EvolutionState {
  const models = new Set(known.models)
  const pick = (key: string, allowed: Iterable<string>) => {
    const value = params.get(key)
    return value !== null && new Set(allowed).has(value) ? value : null
  }
  const compare = [...new Set((params.get('models') ?? '').split(',').map(id => id.trim()))].filter(id => models.has(id)).slice(0, MAX_COMPARE)
  const requested = params.get('evo')
  const explicit = (EVOLUTION_VIEWS as readonly string[]).includes(requested ?? '') ? (requested as EvolutionView) : null
  const comparable = compare.length >= 2
  return {
    view: explicit ?? (comparable ? 'list' : 'map'),
    model: pick('model', models),
    compare,
    compareOpen: comparable && (explicit ? params.get('cmp') === '1' : true),
    beat: pick('beat', known.beats),
    vendor: pick('vendor', known.vendors),
    feature: pick('feature', known.features),
  }
}

/**
 * The query for a state, in `TAB_PARAMS.evolution` order. `evo` is written whenever leaving it out would change the
 * meaning under the legacy rules (list view, or two or more compared models), so every state round-trips.
 */
export function evolutionParams(state: EvolutionState): URLSearchParams {
  const next = new URLSearchParams()
  next.set('tab', 'evolution')
  const compare = state.compare.slice(0, MAX_COMPARE)
  if (state.model) next.set('model', state.model)
  if (compare.length) next.set('models', compare.join(','))
  if (state.view === 'list' || compare.length >= 2) next.set('evo', state.view)
  if (state.compareOpen && compare.length >= 2) next.set('cmp', '1')
  if (state.beat) next.set('beat', state.beat)
  if (state.vendor) next.set('vendor', state.vendor)
  if (state.feature) next.set('feature', state.feature)
  return next
}

/** Router path (inside the HashRouter) for an evolution state. */
export function evolutionLink(state: Partial<EvolutionState> = {}): string {
  return `/architecture?${evolutionParams({ ...DEFAULT_EVOLUTION_STATE, ...state }).toString()}`
}

/**
 * The evolution tab's own state in a URL, as a query string without `tab` (`model=…&evo=list&beat=…`): what a link
 * out of the evolution tab carries in its `back` param. Empty when the tab is in its default state. Only the params
 * the evolution tab owns are copied, in the tab's canonical order.
 */
export function evolutionReturn(params: URLSearchParams): string {
  const own = paramsForTab(params, 'evolution')
  own.delete('tab')
  return own.toString()
}

/**
 * Router path back into the evolution tab from a link that carried `back`: the exact state the reader left. Only
 * evolution-owned params are honoured (anything else in `back` is dropped; the tab itself ignores unknown ids).
 * Without a carried state — a hand-written link with only `from` — it opens that model's dossier, or the bare tab.
 */
export function evolutionReturnLink(back: string | null | undefined, modelId?: string | null): string {
  const carried = back ? paramsForTab(new URLSearchParams(back), 'evolution') : null
  if (carried && [...carried.keys()].length > 1) return `/architecture?${carried.toString()}`
  return evolutionLink(modelId ? { model: modelId } : {})
}

/**
 * Where an app-generated Lab link lands: Trace v2, frame 45 = token t8 at the fourth stage (Score for attention
 * mechanisms), a state in which every token is in the cache and weights are on screen — not the empty first frame.
 * Restated here (this module does not load the Lab engine) and pinned to it by architectureUrl.test.ts.
 */
export const LAB_LINK_TRACE = '2'
export const LAB_LINK_FRAME = 45

/** Router path into the Attention lab from the evolution tab. `from` is context only (a model id or `beat:<id>`). */
export function attentionLabLink(mechanism: string, options: { compare?: string; from?: string } = {}): string {
  const next = new URLSearchParams()
  next.set('tab', 'attention')
  next.set('mechanism', mechanism)
  if (options.compare) next.set('compare', options.compare)
  next.set('trace', LAB_LINK_TRACE)
  next.set('frame', String(LAB_LINK_FRAME))
  if (options.from) next.set('from', options.from)
  return `/architecture?${next.toString()}`
}
