// Text of a catalog entry as authored (facts only), for checking that narrative copy introduces no new number. Pure.
import type { ArchitectureModel } from '../../data/architectureTypes'

/** Everything the entry itself states. The joined narrative (`story`) and reviewer notes (`delta`) are excluded. */
export function entryText(model: ArchitectureModel): string {
  const { story: _story, mapLabel: _mapLabel, predecessorKind: _kind, changes, ...facts } = model
  return JSON.stringify({ ...facts, changes: changes.map(({ delta: _delta, ...change }) => change) })
}

/** Whole numbers and decimals in a text, with thousands separators removed ("2,048" → "2048", "1.04T" → "1.04"). */
export function numbersIn(text: string): string[] {
  return (text.match(/\d+(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g) ?? []).map(n => n.replace(/,/g, ''))
}

const nameMatcher = (name: string) => new RegExp(`(?<![A-Za-z0-9])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\.?\\d)`, 'g')

/**
 * The catalog models a text mentions by catalog name or map label (whole tokens only; longest names win, so
 * "DeepSeek-V4.1-Flash" is not also read as the label "V4").
 */
export function mentionedModels(text: string, models: readonly ArchitectureModel[]): ArchitectureModel[] {
  const names = models.flatMap(m => [m.name, m.mapLabel ?? ''].filter(n => n.length > 1).map(name => ({ name, model: m }))).sort((a, b) => b.name.length - a.name.length)
  const found: ArchitectureModel[] = []
  let rest = text
  for (const { name, model } of names) {
    if (!nameMatcher(name).test(rest)) continue
    rest = rest.replace(nameMatcher(name), ' ')
    if (!found.includes(model)) found.push(model)
  }
  return found
}

/**
 * Removes the catalog names (and short map labels) of models, so "GLM-5.2" in a story is a reference, not a number.
 * A name only matches as a whole token: the label "V3" does not eat the start of "V3.2".
 */
export function withoutModelNames(text: string, models: readonly ArchitectureModel[]): string {
  const names = models.flatMap(m => [m.name, m.mapLabel ?? '']).filter(n => n.length > 1).sort((a, b) => b.length - a.length)
  return names.reduce((out, name) => {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return out.replace(new RegExp(`(?<![A-Za-z0-9])${escaped}(?!\\.?\\d)`, 'g'), ' ')
  }, text)
}
