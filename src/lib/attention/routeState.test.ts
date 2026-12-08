import { describe, expect, it } from 'vitest'
import { TAB_PARAMS, attentionLabLink, paramsForTab } from '../architectureUrl'
import { MECHANISMS } from '../../data/architectureTerms'
import { STORY_BEATS } from '../../data/evolutionStoryline'
import { LAST_FRAME, TOKENS, TRACE_VERSION, frameFromUrl } from './engine'
import { GUIDE_PARAMS, LAB_LAST_FRAME, LAB_LAST_LEGACY_FRAME, LAB_PARAMS, LAB_TRACE_VERSION, guideHref, labFrameIsPastStart, hasOtherModeParams, labHref, resolveAttentionRoute, switchMode, withoutOtherMode, type AttentionMode, type AttentionRouteReason } from './routeState'

const q = (query: string) => new URLSearchParams(query)
const route = (query: string) => resolveAttentionRoute(q(query))
/** The query of a router path such as `/architecture?tab=attention&…` or a docs link `/#/architecture?…`. */
const queryOf = (href: string) => href.slice(href.indexOf('?') + 1)

describe('attention route: Guide or Lab', () => {
  it.each<[string, string, AttentionMode, AttentionRouteReason]>([
    // ── Rule 4: nothing that asks for the Lab → Guide ──
    ['the bare tab', 'tab=attention', 'guide', 'default'],
    ['the owner\'s bookmark: what the Lab writes back for its default state', 'tab=attention&trace=2&frame=0', 'guide', 'default'],
    ['trace alone', 'tab=attention&trace=2', 'guide', 'default'],
    ['frame=0 without trace', 'tab=attention&frame=0', 'guide', 'default'],
    ['only a source', 'tab=attention&from=kimi-k3', 'guide', 'default'],
    ['a frame beyond the trace resolves to 0', 'tab=attention&trace=2&frame=48', 'guide', 'default'],
    ['a legacy frame beyond the old trace resolves to 0', 'tab=attention&frame=40', 'guide', 'default'],
    ['a frame that is not a number', 'tab=attention&trace=2&frame=abc', 'guide', 'default'],
    ['a negative frame', 'tab=attention&trace=2&frame=-3', 'guide', 'default'],
    ['empty Lab params mean nothing', 'tab=attention&mechanism=&compare=&view=&head=&head2=', 'guide', 'default'],
    ['an unknown mode is ignored', 'tab=attention&mode=expert', 'guide', 'default'],
    ['no params at all', '', 'guide', 'default'],
    // ── Rule 1: mode wins ──
    ['mode=guide', 'tab=attention&mode=guide', 'guide', 'mode'],
    ['mode=lab', 'tab=attention&mode=lab', 'lab', 'mode'],
    ['mode=lab at the Lab\'s default state survives a reload', 'tab=attention&mode=lab&trace=2&frame=0', 'lab', 'mode'],
    ['mode=guide beats Lab params', 'tab=attention&mode=guide&mechanism=kda&frame=45', 'guide', 'mode'],
    ['mode=lab beats lesson', 'tab=attention&mode=lab&lesson=1&step=3', 'lab', 'mode'],
    // ── Rule 2: lesson → Guide ──
    ['a lesson', 'tab=attention&lesson=1', 'guide', 'lesson'],
    ['a lesson step', 'tab=attention&lesson=1&step=5&q=3&h=2', 'guide', 'lesson'],
    ['lesson beats Lab params', 'tab=attention&lesson=1&mechanism=mla&trace=2&frame=45', 'guide', 'lesson'],
    ['an unknown lesson still means the Guide', 'tab=attention&lesson=9', 'guide', 'lesson'],
    ['an unknown mode falls through to lesson', 'tab=attention&mode=nope&lesson=1', 'guide', 'lesson'],
    ['a chapter-3 family step with its mechanism', 'tab=attention&lesson=3&step=2&m=gqa&from=llama3-70b', 'guide', 'lesson'],
    ['the Guide\'s m and n alone are not Lab markers', 'tab=attention&m=gqa&n=3', 'guide', 'default'],
    ['a lesson wins over a Lab mechanism left in the URL', 'tab=attention&lesson=3&step=5&m=dsa&mechanism=dsa&trace=2&frame=44', 'guide', 'lesson'],
    ['mode=guide wins over a Lab mechanism even without a lesson', 'tab=attention&mode=guide&m=dsa&mechanism=kda', 'guide', 'mode'],
    // ── Rule 3: existing Lab deep links keep opening the Lab ──
    ['mechanism + trace + frame', 'tab=attention&mechanism=kda&trace=2&frame=45', 'lab', 'lab-param'],
    ['mechanism + compare', 'tab=attention&mechanism=gqa&compare=mla', 'lab', 'lab-param'],
    ['a mechanism chip from the evolution tab', 'tab=attention&mechanism=csa2&from=deepseek-v41-flash', 'lab', 'lab-param'],
    ['a storyline beat link', 'tab=attention&mechanism=gqa&compare=mla&from=deepseek-v3', 'lab', 'lab-param'],
    ['a mechanism at frame 0', 'tab=attention&mechanism=mha&trace=2&frame=0', 'lab', 'lab-param'],
    ['a mechanism the Lab does not know (it falls back to its default)', 'tab=attention&mechanism=nope', 'lab', 'lab-param'],
    ['compare alone', 'tab=attention&compare=mla', 'lab', 'lab-param'],
    ['view=2d', 'tab=attention&view=2d', 'lab', 'lab-param'],
    ['view=3d (opt-in 3D scene)', 'tab=attention&view=3d', 'lab', 'lab-param'],
    ['a mechanism in the 3D scene', 'tab=attention&mechanism=gqa&trace=2&frame=45&view=3d', 'lab', 'lab-param'],
    ['head', 'tab=attention&head=3', 'lab', 'lab-param'],
    ['head2', 'tab=attention&head2=1', 'lab', 'lab-param'],
    ['a Trace v2 frame without a mechanism', 'tab=attention&trace=2&frame=17', 'lab', 'lab-frame'],
    ['the last Trace v2 frame', 'tab=attention&trace=2&frame=47', 'lab', 'lab-frame'],
    ['a legacy link: frame > 0 and no trace', 'tab=attention&frame=37', 'lab', 'lab-frame'],
    ['a legacy link at its first non-zero frame', 'tab=attention&frame=1', 'lab', 'lab-frame'],
    ['a legacy link with a mechanism', 'tab=attention&mechanism=mha&frame=37', 'lab', 'lab-param'],
  ])('%s → %s (%s)', (_name, query, mode, reason) => {
    expect(route(query)).toEqual({ mode, reason, explicit: reason === 'mode' })
  })

  it('restates the Lab engine\'s trace facts without importing the engine', () => {
    expect(LAB_TRACE_VERSION).toBe(TRACE_VERSION)
    expect(LAB_LAST_FRAME).toBe(LAST_FRAME)
    expect(LAB_LAST_LEGACY_FRAME).toBe(TOKENS.length * 5 - 1)
  })

  it('judges a bare frame exactly as the Lab would read it', () => {
    const frames = [...Array.from({ length: 62 }, (_, i) => String(i - 1)), '', ' ', 'abc', '1.5', '5.0', '1e1', ' 7', '07', '0x10', '-0', 'Infinity', 'NaN', '999999']
    // The Lab's default mechanism is gqa; a recurrent mechanism migrates legacy frames through a different stage
    // table, and "past the first frame" must not depend on which one.
    for (const mechanism of ['gqa', 'mha', 'kda', 'gdn', 'csa2'] as const) for (const trace of [null, '2', '1', '']) for (const frame of [null, ...frames]) {
      const expected = frameFromUrl(frame, trace, mechanism) > 0
      expect(labFrameIsPastStart(frame, trace), `trace=${trace} frame=${JSON.stringify(frame)} ${mechanism}`).toBe(expected)
      if (mechanism !== 'gqa') continue
      const params = q('tab=attention')
      if (trace !== null) params.set('trace', trace)
      if (frame !== null) params.set('frame', frame)
      expect(resolveAttentionRoute(params).mode, `trace=${trace} frame=${JSON.stringify(frame)}`).toBe(expected ? 'lab' : 'guide')
    }
  })

  it.each([
    // Every attention link in docs/architecture-lab.md.
    '/#/architecture?tab=attention&mechanism=gqa&compare=mla&trace=2&frame=45',
    '/#/architecture?tab=attention&mechanism=gdn&compare=kda&trace=2&frame=46',
    '/#/architecture?tab=attention&mechanism=csa2&trace=2&frame=44',
    '/#/architecture?tab=attention&mechanism=csa2&trace=2&frame=44&view=2d',
    '/#/architecture?tab=attention&mechanism=csa2&trace=2&frame=44&view=3d',
    '/#/architecture?tab=attention&mode=lab&mechanism=mha&trace=2&frame=45',
    '/#/architecture?tab=attention&mechanism=csa2&from=deepseek-v41-flash',
    // …and the ones the browser regression scripts navigate to.
    '/#/architecture?tab=attention&mechanism=csa2&from=deepseek-v41-flash&model=deepseek-v41-flash',
    '/#/architecture?tab=attention&mechanism=mha&frame=37',
    '/#/architecture?tab=attention&mechanism=mha&trace=2&frame=47',
  ])('documented link %s opens the Lab', href => {
    expect(route(queryOf(href)).mode).toBe('lab')
  })

  it('every link the app generates into the Lab opens the Lab', () => {
    for (const mechanism of MECHANISMS) {
      expect(route(queryOf(attentionLabLink(mechanism))).mode).toBe('lab')
      expect(route(queryOf(attentionLabLink(mechanism, { from: 'kimi-k3' }))).mode).toBe('lab')
      expect(route(queryOf(labHref(mechanism))).mode).toBe('lab')
    }
    const beats = STORY_BEATS.filter(beat => beat.lab)
    expect(beats.length).toBeGreaterThan(0)
    for (const beat of beats) expect(route(queryOf(attentionLabLink(beat.lab!.mechanism, { compare: beat.lab!.compare, from: beat.startId }))).mode).toBe('lab')
  })

  it('does not mutate the params it reads', () => {
    const params = q('tab=attention&trace=2&frame=17&utm=1')
    resolveAttentionRoute(params)
    expect(params.toString()).toBe('tab=attention&trace=2&frame=17&utm=1')
  })
})

describe('switching between Guide and Lab', () => {
  const sw = (query: string, to: AttentionMode, remembered?: string) => switchMode(q(query), to, remembered === undefined ? undefined : q(remembered)).toString()

  it.each<[string, string, AttentionMode, string]>([
    ['Guide → Lab from the bare tab writes mode=lab', 'tab=attention', 'lab', 'tab=attention&mode=lab'],
    ['Guide → Lab drops the lesson params', 'tab=attention&lesson=1&step=3&q=2&h=1', 'lab', 'tab=attention&mode=lab'],
    ['Guide → Lab keeps from', 'tab=attention&lesson=1&step=3&from=kimi-k3', 'lab', 'tab=attention&mode=lab&from=kimi-k3'],
    ['Guide → Lab keeps the way back to the evolution tab', 'tab=attention&back=model%3Dkimi-k3%26beat%3Dfixed-state&lesson=3&step=7&m=kda&from=kimi-k3', 'lab', 'tab=attention&mode=lab&from=kimi-k3&back=model%3Dkimi-k3%26beat%3Dfixed-state'],
    ['Lab → Guide keeps it too', 'tab=attention&mode=lab&mechanism=kda&trace=2&frame=46&from=kimi-k3&back=model%3Dkimi-k3', 'guide', 'tab=attention&mode=guide&from=kimi-k3&back=model%3Dkimi-k3'],
    ['Guide → Lab drops the family step\'s m and n', 'tab=attention&lesson=3&step=5&q=6&m=msa&n=4&from=minimax-m3', 'lab', 'tab=attention&mode=lab&from=minimax-m3'],
    ['Lab → Guide never turns the Lab\'s mechanism into the Guide\'s m', 'tab=attention&mode=lab&mechanism=kda&trace=2&frame=46', 'guide', 'tab=attention&mode=guide'],
    ['Lab → Guide drops every Lab param', 'tab=attention&mode=lab&mechanism=kda&compare=gdn&trace=2&frame=45&view=2d&head=1&head2=2', 'guide', 'tab=attention&mode=guide'],
    ['Lab → Guide keeps from', 'tab=attention&mechanism=csa2&trace=2&frame=7&from=deepseek-v41-flash', 'guide', 'tab=attention&mode=guide&from=deepseek-v41-flash'],
    ['Lab → Guide from the Lab default', 'tab=attention&mode=lab&trace=2&frame=0', 'guide', 'tab=attention&mode=guide'],
    ['a stale mode is replaced', 'tab=attention&mode=guide&lesson=1&step=2', 'lab', 'tab=attention&mode=lab'],
    ['staying in the same mode keeps its params and names the mode', 'tab=attention&mechanism=mla&trace=2&frame=9', 'lab', 'tab=attention&mode=lab&mechanism=mla&trace=2&frame=9'],
    ['tab is set even when it was absent', 'lesson=1&step=2', 'lab', 'tab=attention&mode=lab'],
    ['params this module does not own are kept at the end', 'tab=attention&lesson=1&step=2&utm=x', 'lab', 'tab=attention&mode=lab&utm=x'],
  ])('%s', (_name, query, to, expected) => {
    expect(sw(query, to)).toBe(expected)
  })

  it('restores the target mode from its remembered params', () => {
    expect(sw('tab=attention&mode=lab&mechanism=kda&trace=2&frame=45', 'guide', 'tab=attention&lesson=1&step=6&q=3')).toBe('tab=attention&mode=guide&lesson=1&step=6&q=3')
    expect(sw('tab=attention&lesson=1&step=6', 'lab', 'tab=attention&mode=lab&mechanism=kda&compare=gdn&trace=2&frame=45&head=2')).toBe('tab=attention&mode=lab&mechanism=kda&compare=gdn&trace=2&frame=45&head=2')
    expect(sw('tab=attention&mode=lab&mechanism=kda&trace=2&frame=45', 'guide', 'tab=attention&lesson=3&step=5&q=6&m=msa&n=4')).toBe('tab=attention&mode=guide&lesson=3&step=5&q=6&m=msa&n=4')
    // Memory never re-introduces the other mode's params, and `from` comes from the current URL only.
    expect(sw('tab=attention&lesson=1&step=6&from=a', 'lab', 'tab=attention&mechanism=kda&lesson=1&step=2&from=b')).toBe('tab=attention&mode=lab&mechanism=kda&from=a')
  })

  it('the switched URL always resolves to the requested mode, and survives the Lab writing its frame back', () => {
    for (const query of ['tab=attention', 'tab=attention&trace=2&frame=0', 'tab=attention&lesson=1&step=4', 'tab=attention&mechanism=kda&trace=2&frame=45', 'tab=attention&mode=lab', 'tab=attention&mode=guide&lesson=1']) {
      for (const to of ['guide', 'lab'] as const) {
        const next = switchMode(q(query), to)
        expect(resolveAttentionRoute(next), `${query} → ${to}`).toEqual({ mode: to, reason: 'mode', explicit: true })
        expect(hasOtherModeParams(next, to)).toBe(false)
      }
      // What the Lab does ~400 ms after mounting: copy the params and set trace / frame.
      const lab = switchMode(q(query), 'lab')
      lab.set('trace', '2')
      lab.set('frame', '0')
      expect(resolveAttentionRoute(lab).mode).toBe('lab')
    }
  })

  it('does not mutate its inputs', () => {
    const params = q('tab=attention&lesson=1&step=3'), remembered = q('tab=attention&mechanism=kda')
    switchMode(params, 'lab', remembered)
    expect(params.toString()).toBe('tab=attention&lesson=1&step=3')
    expect(remembered.toString()).toBe('tab=attention&mechanism=kda')
  })

  it('strips the other mode\'s params without naming a mode', () => {
    expect(withoutOtherMode(q('tab=attention&trace=2&frame=0'), 'guide').toString()).toBe('tab=attention')
    expect(withoutOtherMode(q('tab=attention&lesson=1&step=2&trace=2&frame=0&from=a'), 'guide').toString()).toBe('tab=attention&lesson=1&step=2&from=a')
    expect(withoutOtherMode(q('tab=attention&mechanism=kda&step=3&h=1'), 'lab').toString()).toBe('tab=attention&mechanism=kda')
    expect(hasOtherModeParams(q('tab=attention&trace=2&frame=0'), 'guide')).toBe(true)
    expect(hasOtherModeParams(q('tab=attention&lesson=1'), 'guide')).toBe(false)
    expect(hasOtherModeParams(q('tab=attention&mechanism=kda&q=2'), 'lab')).toBe(true)
    // The Guide's own mechanism / number params are stripped from a Lab URL, and the Lab's from a Guide URL.
    expect(withoutOtherMode(q('tab=attention&mode=lab&mechanism=kda&m=gdn&n=3'), 'lab').toString()).toBe('tab=attention&mode=lab&mechanism=kda')
    expect(withoutOtherMode(q('tab=attention&lesson=3&step=7&m=kda&mechanism=kda&trace=2&frame=46&from=kimi-k3'), 'guide').toString()).toBe('tab=attention&lesson=3&step=7&m=kda&from=kimi-k3')
    expect(hasOtherModeParams(q('tab=attention&mode=lab&m=gdn'), 'lab')).toBe(true)
    expect(hasOtherModeParams(q('tab=attention&lesson=3&step=7&m=kda&n=2'), 'guide')).toBe(false)
  })

  it('owns exactly the attention tab\'s params, in the order paramsForTab keeps them', () => {
    // `from` and `back` are context: owned by neither mode, kept by both.
    expect(['mode', ...GUIDE_PARAMS, ...LAB_PARAMS, 'from', 'back']).toEqual([...TAB_PARAMS.attention])
    expect([...GUIDE_PARAMS]).toEqual(['lesson', 'step', 'q', 'h', 'm', 'n'])
    expect(GUIDE_PARAMS.filter(key => (LAB_PARAMS as readonly string[]).includes(key))).toEqual([])
    for (const query of ['tab=attention&mode=lab&mechanism=kda&compare=gdn&trace=2&frame=45&view=2d&head=1&head2=2&from=a', 'tab=attention&mode=guide&lesson=1&step=3&q=2&h=1&from=a', 'tab=attention&mode=guide&lesson=3&step=5&q=2&h=1&m=msa&n=4&from=a']) {
      const mode = resolveAttentionRoute(q(query)).mode
      const switched = switchMode(q(query), mode)
      expect(switched.toString()).toBe(query)
      // A tab round trip is a no-op on a URL this module wrote.
      expect(paramsForTab(switched, 'attention').toString()).toBe(query)
    }
  })
})

describe('link builders', () => {
  it('labHref names the mode, so the link opens the Lab whatever else it carries', () => {
    expect(labHref()).toBe('/architecture?tab=attention&mode=lab')
    expect(labHref('mha')).toBe('/architecture?tab=attention&mode=lab&mechanism=mha')
    expect(labHref('mha', { frame: 45 })).toBe('/architecture?tab=attention&mode=lab&mechanism=mha&trace=2&frame=45')
    expect(labHref('gqa', { compare: 'mla', frame: 0, view: '2d', head: 1, head2: 2, from: 'beat:kv-compress' })).toBe('/architecture?tab=attention&mode=lab&mechanism=gqa&compare=mla&trace=2&frame=0&view=2d&head=1&head2=2&from=beat%3Akv-compress')
    expect(labHref(undefined, { frame: -1 })).toBe('/architecture?tab=attention&mode=lab')
    expect(labHref('gqa', { frame: 45, view: '3d' })).toBe('/architecture?tab=attention&mode=lab&mechanism=gqa&trace=2&frame=45&view=3d')
    expect(route(queryOf(labHref())).mode).toBe('lab')
    expect(route(queryOf(labHref('mha', { frame: 0 }))).mode).toBe('lab')
  })

  it('guideHref always carries the lesson, which is what marks a Guide URL', () => {
    expect(guideHref()).toBe('/architecture?tab=attention&lesson=1')
    expect(guideHref({ step: 3 })).toBe('/architecture?tab=attention&lesson=1&step=3')
    expect(guideHref({ lesson: 1, step: 7, q: 5, h: 2, from: 'kimi-k3' })).toBe('/architecture?tab=attention&lesson=1&step=7&q=5&h=2&from=kimi-k3')
    expect(route(queryOf(guideHref({ step: 3 })))).toEqual({ mode: 'guide', reason: 'lesson', explicit: false })
    // A chapter-3 family step: the mechanism travels as `m`, never as the Lab's `mechanism`.
    expect(guideHref({ lesson: 3, step: 5, m: 'msa', n: 4, from: 'minimax-m3' })).toBe('/architecture?tab=attention&lesson=3&step=5&m=msa&n=4&from=minimax-m3')
    expect(guideHref({ lesson: 3, step: 2, m: 'gqa' })).not.toContain('mechanism=')
    expect(route(queryOf(guideHref({ lesson: 3, step: 2, m: 'gqa', from: 'llama3-70b' })))).toEqual({ mode: 'guide', reason: 'lesson', explicit: false })
    // The evolution state to return to rides along as one encoded param, after `from`.
    expect(guideHref({ lesson: 3, step: 3, m: 'mla', from: 'deepseek-v3', back: 'model=deepseek-v3&evo=map&beat=kv-compress' })).toBe('/architecture?tab=attention&lesson=3&step=3&m=mla&from=deepseek-v3&back=model%3Ddeepseek-v3%26evo%3Dmap%26beat%3Dkv-compress')
    expect(q(queryOf(guideHref({ lesson: 3, step: 3, back: 'model=a&beat=b' }))).get('back')).toBe('model=a&beat=b')
    expect(labHref('mla', { frame: 45, from: 'deepseek-v3', back: 'model=deepseek-v3' })).toBe('/architecture?tab=attention&mode=lab&mechanism=mla&trace=2&frame=45&from=deepseek-v3&back=model%3Ddeepseek-v3')
    // `back` holds evolution params such as `model=…`; they are a value, never params of the attention URL itself.
    expect(q(queryOf(guideHref({ lesson: 3, step: 3, back: 'model=a&mechanism=kda&mode=lab' }))).has('model')).toBe(false)
    expect(route(queryOf(guideHref({ lesson: 3, step: 3, back: 'model=a&mechanism=kda&mode=lab' }))).mode).toBe('guide')
  })

  it('builders write their params in tab order', () => {
    for (const href of [labHref('kda', { compare: 'gdn', frame: 45, view: '2d', head: 1, head2: 2, from: 'a' }), guideHref({ step: 3, q: 2, h: 1, from: 'a' }), guideHref({ lesson: 3, step: 5, q: 2, h: 1, m: 'msa', n: 4, from: 'a', back: 'model=a&evo=list' }), labHref('kda', { frame: 46, from: 'a', back: 'model=a' })]) {
      const params = q(queryOf(href))
      expect(paramsForTab(params, 'attention').toString()).toBe(params.toString())
    }
  })
})

describe('an unrecognised mode value', () => {
  it('falls back by the other rules and is cleaned out of the URL', () => {
    const params = q('tab=attention&mode=xyz&lesson=1&step=7&q=1')
    expect(resolveAttentionRoute(params)).toMatchObject({ mode: 'guide', explicit: false })
    expect(hasOtherModeParams(params, 'guide')).toBe(true)
    const cleaned = withoutOtherMode(params, 'guide')
    expect(cleaned.has('mode')).toBe(false)
    expect(cleaned.toString()).toBe('tab=attention&lesson=1&step=7&q=1')
    expect(hasOtherModeParams(cleaned, 'guide')).toBe(false)
  })

  it('leaves a valid mode value alone', () => {
    expect(withoutOtherMode(q('tab=attention&mode=guide&step=2'), 'guide').get('mode')).toBe('guide')
    expect(hasOtherModeParams(q('tab=attention&mode=lab&mechanism=kda'), 'lab')).toBe(false)
  })
})
