import { describe, expect, it } from 'vitest'
import { MECHANISMS } from '../../data/architectureTerms'
import { LAST_FRAME, PHASES } from './engine'
import { LAB_STATE_KEYS, classifyUrlChange, frameIsSkipped, frameOf, labUrlSignature, needsWriteBack, nextFrame, stageOf, tokenOf, writeStillValid, writeTokenOf } from './playback'

describe('Lab playback stepping', () => {
  it('frameOf / tokenOf / stageOf round-trip and clamp', () => {
    for (let frame = 0; frame <= LAST_FRAME; frame++) expect(frameOf(tokenOf(frame), stageOf(frame))).toBe(frame)
    expect(frameOf(4, 3)).toBe(27)
    expect(frameOf(7, 5)).toBe(LAST_FRAME)
    expect(frameOf(-1, 0)).toBe(0)
    expect(frameOf(8, 0)).toBe(7 * PHASES)
    expect(frameOf(2, 9)).toBe(2 * PHASES + 5)
    expect(frameOf(2, -3)).toBe(2 * PHASES)
  })

  it('a dense mechanism skips Route in both directions', () => {
    expect(nextFrame(['gqa'], 25, 1)).toBe(27) // Prepare Memory → Score
    expect(nextFrame(['gqa'], 27, -1)).toBe(25)
    expect(nextFrame(['gqa'], 24, 1)).toBe(25)
    expect(nextFrame(['gqa'], 29, 1)).toBe(30) // Output → next token's Project
    expect(frameIsSkipped(['gqa'], 26)).toBe(true)
    expect(frameIsSkipped(['gqa'], 27)).toBe(false)
  })

  it('a mechanism with an indexer stops at Route', () => {
    for (const id of ['dsa', 'qsa', 'msa', 'csa', 'csa2', 'gdn', 'kda'] as const) {
      expect(nextFrame([id], 25, 1)).toBe(26)
      expect(nextFrame([id], 27, -1)).toBe(26)
    }
  })

  it('compare mode keeps one clock: a stage is skipped only when it is empty for EVERY panel', () => {
    expect(nextFrame(['gqa', 'mla'], 25, 1)).toBe(27) // both empty at Route
    expect(nextFrame(['gqa', 'dsa'], 25, 1)).toBe(26) // DSA routes, so both panels stop there
    expect(nextFrame(['dsa', 'gqa'], 25, 1)).toBe(26)
    expect(nextFrame(['gqa', 'kda'], 25, 1)).toBe(26) // KDA's third stage is Decay
    expect(frameIsSkipped(['gqa', 'dsa'], 26)).toBe(false)
    expect(frameIsSkipped(['gqa', 'mla'], 26)).toBe(true)
  })

  it('stays put at either end', () => {
    for (const id of MECHANISMS) {
      expect(nextFrame([id], LAST_FRAME, 1)).toBe(LAST_FRAME)
      expect(nextFrame([id], 0, -1)).toBe(0)
    }
  })

  it('leaves an empty frame in one step when the playhead was put there by a link', () => {
    expect(nextFrame(['gqa'], 26, 1)).toBe(27)
    expect(nextFrame(['gqa'], 26, -1)).toBe(25)
    expect(nextFrame(['gqa'], 2, -1)).toBe(1)
  })

  it('never lands on a skipped frame and visits every other frame once', () => {
    for (const ids of [['mha'], ['gqa', 'mla'], ['gqa', 'dsa'], ['kda'], ['csa2'], ['hca', 'swa']] as const) {
      const visited = [0]
      for (let frame = 0, guard = 0; guard < 100; guard++) {
        const next = nextFrame(ids, frame, 1)
        if (next === frame) break
        visited.push(next); frame = next
      }
      const expected = Array.from({ length: LAST_FRAME + 1 }, (_, frame) => frame).filter(frame => frame === 0 || !frameIsSkipped(ids, frame))
      expect(visited).toEqual(expected)
    }
  })

  it('an empty panel list skips nothing', () => {
    expect(nextFrame([], 25, 1)).toBe(26)
    expect(frameIsSkipped([], 26)).toBe(false)
  })
})

describe('Lab URL reconciliation', () => {
  const sig = (query: string) => labUrlSignature(new URLSearchParams(query))
  const none = new Set<string>()
  const withParam = (query: string, key: string, value: string) => { const params = new URLSearchParams(query); params.set(key, value); return params.toString() }

  it('a signature covers every param the Lab owns and nothing else', () => {
    expect(LAB_STATE_KEYS).toEqual(['mechanism', 'compare', 'trace', 'frame', 'view', 'head', 'head2'])
    expect(sig('tab=attention&mode=lab&mechanism=gqa&trace=2&frame=7')).toBe('mechanism=gqa&compare=&trace=2&frame=7&view=&head=&head2=')
    // Param order, `tab`, `mode` and `from` do not matter: the tab adding mode=lab is not a navigation.
    expect(sig('frame=7&trace=2&mechanism=gqa')).toBe(sig('tab=attention&mode=lab&mechanism=gqa&trace=2&frame=7&from=kimi-k3'))
    expect(sig('tab=attention&mechanism=gqa&trace=2&frame=7')).toBe(sig('tab=attention&mode=lab&mechanism=gqa&trace=2&frame=7'))
    for (const key of LAB_STATE_KEYS) expect(sig(withParam('mechanism=gqa&trace=2&frame=7', key, 'x')), key).not.toBe(sig('mechanism=gqa&trace=2&frame=7'))
  })

  it('QA-P0-01: a link to the SAME frame number with another comparison is an external change', () => {
    const before = sig('tab=attention&mode=lab&mechanism=gqa&trace=2&frame=7')
    const link = sig('tab=attention&mode=lab&mechanism=gqa&compare=dsa&trace=2&frame=7')
    expect(classifyUrlChange(before, link, null, none)).toBe('external')
    // …also with the Lab's own write of the old playhead still pending.
    expect(classifyUrlChange(before, link, null, new Set(['w1']))).toBe('external')
    expect(classifyUrlChange(before, link, undefined, new Set(['w1']))).toBe('external')
  })

  it('only the mechanism differs, same frame: external', () => {
    expect(classifyUrlChange(sig('mechanism=gqa&trace=2&frame=9'), sig('mechanism=mla&trace=2&frame=9'), null, new Set(['w1']))).toBe('external')
    expect(classifyUrlChange(sig('trace=2&frame=9'), sig('mechanism=gqa&trace=2&frame=9'), null, none)).toBe('external')
  })

  it.each(['head', 'head2', 'view', 'compare', 'trace', 'frame'])('a different %s arriving by navigation is external', key => {
    expect(classifyUrlChange(sig('mechanism=gqa&trace=2&frame=9'), sig(withParam('mechanism=gqa&trace=2&frame=9', key, '3')), null, none)).toBe('external')
  })

  it('the Lab\'s own write arriving is own, exactly once', () => {
    const before = sig('mechanism=gqa&trace=2&frame=7'), written = sig('mechanism=gqa&trace=2&frame=9')
    const pending = new Set(['w1'])
    expect(classifyUrlChange(before, written, 'w1', pending)).toBe('own')
    // After it has been seen (the hook removes it), Back / Forward to that same entry is a navigation.
    pending.delete('w1')
    expect(classifyUrlChange(sig('mechanism=gqa&trace=2&frame=30'), written, 'w1', pending)).toBe('external')
    // A token from another page load (history state survives a reload) is not ours either.
    expect(classifyUrlChange(before, written, 'stale', new Set(['w2']))).toBe('external')
  })

  it('nothing to do when the Lab state in the URL is unchanged, whoever wrote the entry', () => {
    const same = sig('mechanism=gqa&trace=2&frame=7')
    expect(classifyUrlChange(same, sig('tab=attention&mode=lab&mechanism=gqa&trace=2&frame=7'), null, new Set(['w1']))).toBe('none')
    expect(classifyUrlChange(same, same, 'w1', new Set(['w1']))).toBe('none')
  })

  it('reads a write token only from a state the Lab wrote', () => {
    expect(writeTokenOf({ labWrite: 'w1' })).toBe('w1')
    for (const state of [null, undefined, 'w1', 7, {}, { labWrite: 7 }, { other: 'w1' }]) expect(writeTokenOf(state)).toBeNull()
  })

  it('writes back only when the URL does not already say the frame in the current trace version', () => {
    expect(needsWriteBack(9, 7, '2', '2')).toBe(true)
    expect(needsWriteBack(7, 7, '2', '2')).toBe(false)
    expect(needsWriteBack(39, 39, null, '2')).toBe(true) // a migrated legacy link is rewritten once
    expect(needsWriteBack(0, 0, '1', '2')).toBe(true)
  })

  it('a scheduled write is dropped when the URL has become a different Lab state', () => {
    const scheduled = sig('mechanism=gqa&trace=2&frame=7')
    expect(writeStillValid(scheduled, scheduled, '#/a', '#/a')).toBe(true)
    expect(writeStillValid(scheduled, sig('mechanism=gqa&compare=dsa&trace=2&frame=7'), '#/a', '#/a')).toBe(false)
    expect(writeStillValid(scheduled, sig('mechanism=mla&trace=2&frame=7'), '#/a', '#/a')).toBe(false)
    expect(writeStillValid(scheduled, scheduled, '#/a', '#/b')).toBe(false)
  })
})
