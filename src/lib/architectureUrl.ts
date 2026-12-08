// Query-param ownership for `#/architecture`. Pure: no React, no router.
// Each tab owns the params that describe ITS state. Switching tabs keeps only the target tab's params, so one
// tab's state (for example the evolution tab's open `model`) cannot leak into another tab's URL.

export const ARCHITECTURE_TABS = ['transformer', 'evolution', 'attention', 'pricing'] as const
export type ArchitectureTab = (typeof ARCHITECTURE_TABS)[number]
export const DEFAULT_ARCHITECTURE_TAB: ArchitectureTab = 'transformer'

export const TAB_PARAMS: Record<ArchitectureTab, readonly string[]> = {
  transformer: [],
  // `model`: the open profile; `models`: up to three profiles being compared.
  evolution: ['model', 'models'],
  // `from`: the catalog profile a mechanism link was opened from (context only; it does not open a card).
  attention: ['mechanism', 'compare', 'trace', 'frame', 'view', 'head', 'head2', 'from'],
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
