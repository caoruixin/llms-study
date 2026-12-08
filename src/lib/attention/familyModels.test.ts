import { describe, expect, it } from 'vitest'
import { ARCHITECTURE_MODELS, getArchitectureModel } from '../../data/architectureModels'
import { MECHANISMS } from '../../data/architectureTerms'
import type { ArchitectureModel, MechanismId } from '../../data/architectureTypes'
import { countModelsUsing, isClassified, modelsUsing } from './familyModels'

/** A minimal catalog entry for the ordering rules. */
const model = (id: string, released: string, mechanisms: MechanismId[], classified: MechanismId[] = []): ArchitectureModel =>
  ({ id, name: id.toUpperCase(), released, mechanisms, changes: [{ classified }] }) as unknown as ArchitectureModel

describe('where models use a mechanism', () => {
  it('lists only catalog models that list the mechanism, at most three', () => {
    for (const id of MECHANISMS) {
      const users = modelsUsing(id, ARCHITECTURE_MODELS)
      expect(users.length, id).toBeLessThanOrEqual(3)
      expect(users.length, id).toBe(Math.min(3, countModelsUsing(id, ARCHITECTURE_MODELS)))
      expect(new Set(users.map(user => user.id)).size, id).toBe(users.length)
      for (const user of users) {
        const entry = getArchitectureModel(user.id)
        expect(entry, `${id}: ${user.id} is a catalog id`).toBeDefined()
        expect(entry!.mechanisms, `${user.id} lists ${id}`).toContain(id)
        expect(user.name).toBe(entry!.name)
        expect(user.released).toBe(entry!.released)
        // "classified" is said exactly when the entry marks the term as this catalog's classification.
        expect(user.classified, `${user.id} ${id}`).toBe(entry!.changes.some(change => change.classified?.includes(id) ?? false))
        expect(isClassified(entry!, id)).toBe(user.classified)
      }
    }
  })

  it('counts every catalog model that lists the mechanism', () => {
    for (const id of MECHANISMS) expect(countModelsUsing(id, ARCHITECTURE_MODELS), id).toBe(ARCHITECTURE_MODELS.filter(entry => entry.mechanisms.includes(id)).length)
    // Every mechanism the modern catalog uses is covered; the two it does not list show the "none" line.
    const unused = MECHANISMS.filter(id => countModelsUsing(id, ARCHITECTURE_MODELS) === 0)
    expect(unused).toEqual(['mha', 'mqa'])
  })

  it('puts vendor-named uses before classified ones, then newest first', () => {
    const catalog = [
      model('old', '2024-04-18', ['gqa']),
      model('guess-new', '2026-10-15', ['gqa'], ['gqa']),
      model('month', '2026-04', ['gqa']),
      model('new', '2026-06-03', ['gqa']),
      model('other', '2026-12', ['mla']),
      model('guess-old', '2025-01', ['gqa'], ['gqa']),
    ]
    expect(modelsUsing('gqa', catalog, 10).map(user => user.id)).toEqual(['new', 'month', 'old', 'guess-new', 'guess-old'])
    expect(modelsUsing('gqa', catalog).map(user => [user.id, user.classified])).toEqual([['new', false], ['month', false], ['old', false]])
    expect(modelsUsing('gqa', catalog, 1).map(user => user.id)).toEqual(['new'])
    expect(modelsUsing('kda', catalog)).toEqual([])
    // A term classified on one mechanism is not classified on another.
    expect(isClassified(model('x', '2026-01', ['gqa', 'mla'], ['gqa']), 'mla')).toBe(false)
    // Same release date: catalog order decides.
    expect(modelsUsing('mla', [model('a', '2026-01', ['mla']), model('b', '2026-01', ['mla'])]).map(user => user.id)).toEqual(['a', 'b'])
  })

  it('says "classified" for the entries the catalog documents as its own classification', () => {
    const csa2 = modelsUsing('csa2', ARCHITECTURE_MODELS)
    expect(csa2.map(user => [user.id, user.classified])).toEqual([['deepseek-v41-flash', false], ['deepseek-v41-flash-1017', true]])
    const mla = modelsUsing('mla', ARCHITECTURE_MODELS, 99)
    expect(mla.find(user => user.id === 'mistral-large-4')?.classified).toBe(true)
    expect(mla.find(user => user.id === 'deepseek-v3')?.classified).toBe(false)
    // Classified uses come last, so the three shown are vendor-named whenever three exist.
    for (const id of MECHANISMS) {
      const all = modelsUsing(id, ARCHITECTURE_MODELS, 99)
      const firstClassified = all.findIndex(user => user.classified)
      if (firstClassified !== -1) expect(all.slice(firstClassified).every(user => user.classified), id).toBe(true)
    }
  })
})
