// @vitest-environment happy-dom

import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, useLocation, useNavigate, useSearchParams, type NavigateFunction } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

// The real Lab pulls in the trace engine UI and (lazily) three.js. Here it is a stub that does the one thing that
// matters for routing: like the Lab, it can write `trace` / `frame` back and remove one of its own params.
vi.mock('./lab/AttentionLab', () => ({
  default: function LabStub() {
    const [params, setParams] = useSearchParams()
    const write = (change: (next: URLSearchParams) => void) => setParams(current => { const next = new URLSearchParams(current); change(next); return next }, { replace: true })
    return createElement(
      'div',
      { 'data-testid': 'lab-stub', 'data-mechanism': params.get('mechanism') ?? 'gqa' },
      createElement('button', { 'data-testid': 'lab-write-frame', onClick: () => write(next => { next.set('trace', '2'); next.set('frame', '0') }) }),
      createElement('button', { 'data-testid': 'lab-clear-view', onClick: () => write(next => { next.delete('view'); next.set('trace', '2'); next.set('frame', '0') }) }),
    )
  },
}))

import AttentionTab from './AttentionTab'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
let container: HTMLDivElement | null = null
let search = ''
let navigate: NavigateFunction | null = null

function Probe() {
  search = useLocation().search
  navigate = useNavigate()
  return null
}

async function render(query: string) {
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(async () => {
    root?.render(createElement(MemoryRouter, { initialEntries: [`/architecture?${query}`] }, createElement(Probe), createElement(AttentionTab)))
  })
  // Let the lazy Lab chunk (the stub) resolve when the URL opens the Lab.
  await act(async () => { await Promise.resolve() })
}
const $ = <T extends HTMLElement = HTMLElement>(testId: string) => container!.querySelector<T>(`[data-testid="${testId}"]`)
const mode = () => $('attn-root')?.getAttribute('data-mode')
const step = () => $('attn-guide')?.getAttribute('data-step')
const click = async (testId: string) => { await act(async () => { $(testId)!.click() }) }
const settle = async () => { await act(async () => { await Promise.resolve() }) }
const press = async (key: string, target: EventTarget = document.body, init: KeyboardEventInit = {}) => {
  await act(async () => { target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })) })
}

afterEach(() => {
  if (root) act(() => root?.unmount())
  container?.remove()
  root = null
  container = null
  navigate = null
})

describe('Attention tab: Guide | Lab', () => {
  it('lands on the Guide for the bare tab, with both options labelled', async () => {
    await render('tab=attention')
    expect(mode()).toBe('guide')
    expect(step()).toBe('1')
    expect($('lab-stub')).toBeNull()
    expect($('attn-mode-guide')!.getAttribute('aria-pressed')).toBe('true')
    expect($('attn-mode-lab')!.getAttribute('aria-pressed')).toBe('false')
    expect($('attn-mode-guide')!.textContent).toContain('Guide · 导览')
    expect($('attn-mode-guide')!.textContent).toContain('Step by step, one idea at a time · 一步一个概念')
    expect($('attn-mode-lab')!.textContent).toContain('Lab · 实验室')
    expect($('attn-mode-lab')!.textContent).toContain('All 13 mechanisms, every tensor · 13 种机制的完整轨迹')
    expect($('attn-fidelity')!.textContent).toContain('Teaching values, not model weights')
    expect(search).toBe('?tab=attention')
  })

  it('lands on the Guide for the bookmark the Lab used to write, and drops the stale Lab params', async () => {
    await render('tab=attention&trace=2&frame=0')
    expect(mode()).toBe('guide')
    expect(search).toBe('?tab=attention')
  })

  it('opens the Lab for a legacy deep link and names the mode without changing the state', async () => {
    await render('tab=attention&mechanism=kda&trace=2&frame=45&from=kimi-k3')
    expect(mode()).toBe('lab')
    expect($('lab-stub')!.getAttribute('data-mechanism')).toBe('kda')
    expect($('attn-guide')).toBeNull()
    expect(search).toBe('?tab=attention&mode=lab&mechanism=kda&trace=2&frame=45&from=kimi-k3')
  })

  it('stays in the Lab when the Lab clears its last distinguishing param', async () => {
    await render('tab=attention&view=2d')
    expect(mode()).toBe('lab')
    await click('lab-clear-view')
    expect(search).toBe('?tab=attention&mode=lab&trace=2&frame=0')
    expect(mode()).toBe('lab')
  })

  it('switching to the Lab pushes one entry; the Lab writing its frame back does not bounce to the Guide; Back returns to the lesson step', async () => {
    await render('tab=attention&lesson=1&step=3&q=2')
    expect(step()).toBe('3')
    await click('attn-mode-lab')
    await settle()
    expect(mode()).toBe('lab')
    expect(search).toBe('?tab=attention&mode=lab')
    await click('lab-write-frame')
    expect(search).toBe('?tab=attention&mode=lab&trace=2&frame=0')
    expect(mode()).toBe('lab')
    await act(async () => { navigate!(-1) })
    expect(mode()).toBe('guide')
    expect(search).toBe('?tab=attention&lesson=1&step=3&q=2')
    expect(step()).toBe('3')
    expect($('attn-guide')!.getAttribute('data-query')).toBe('2')
  })

  it('the switch restores each mode\'s last state', async () => {
    await render('tab=attention&mechanism=mla&trace=2&frame=9')
    await click('attn-mode-guide')
    expect(search).toBe('?tab=attention&mode=guide')
    await click('attn-next')
    await click('attn-next')
    expect(search).toBe('?tab=attention&mode=guide&lesson=1&step=3')
    await click('attn-mode-lab')
    await settle()
    expect(search).toBe('?tab=attention&mode=lab&mechanism=mla&trace=2&frame=9')
    await click('attn-mode-guide')
    expect(search).toBe('?tab=attention&mode=guide&lesson=1&step=3')
    expect(step()).toBe('3')
  })
})

describe('Guided lesson navigation', () => {
  it('moves with Next / Prev and the rail, writing lesson and step to the URL', async () => {
    await render('tab=attention')
    expect($<HTMLButtonElement>('attn-prev')!.disabled).toBe(true)
    await click('attn-next')
    expect(search).toBe('?tab=attention&lesson=1&step=2')
    expect($('attn-progress')!.textContent).toBe('Step 2 of 7')
    // Every announcement names the chapter, chapter 1 included: moving back from chapter 2 must say so.
    expect($('attn-live')!.textContent).toBe('Chapter 1, Step 2 of 7: Three roles: Q, K, V')
    expect(document.activeElement).toBe($('attn-step-title'))
    const rail = Array.from(container!.querySelectorAll<HTMLButtonElement>('[data-testid="attn-rail-step"]'))
    expect(rail).toHaveLength(7)
    expect(rail.filter(button => button.getAttribute('aria-current') === 'step').map(button => button.dataset.step)).toEqual(['2'])
    await act(async () => { rail[6].click() })
    expect(step()).toBe('7')
    // The last step of chapter 1 is no longer a dead end: Next leads on into chapter 2.
    expect($<HTMLButtonElement>('attn-next')!.disabled).toBe(false)
    expect($('attn-next')!.getAttribute('data-chapter')).toBe('2')
    await click('attn-prev')
    expect(search).toBe('?tab=attention&lesson=1&step=6')
  })

  it('crosses chapter boundaries with Next / Prev and the arrow keys, and stops at the two ends of the lesson', async () => {
    const chapter = () => $('attn-guide')?.getAttribute('data-lesson')
    const loaded = async () => { await act(async () => { await vi.dynamicImportSettled() }) }
    await render('tab=attention&lesson=1&step=7&q=3')
    await click('attn-next')
    expect(search).toBe('?tab=attention&lesson=2&step=1&q=3')
    expect([chapter(), step()]).toEqual(['2', '1'])
    expect($('attn-live')!.textContent).toBe('Chapter 2, Step 1 of 5: Generation is one token at a time')
    expect(document.activeElement).toBe($('attn-step-title'))
    expect(container!.querySelectorAll('[data-testid="attn-rail-step"]')).toHaveLength(5)
    // Chapter 2 is a lazy chunk: its figure arrives after the frame.
    await loaded()
    expect($('attn-gen-summary')!.getAttribute('data-needed')).toBe('3')
    expect($<HTMLButtonElement>('attn-prev')!.disabled).toBe(false)
    expect($('attn-prev')!.getAttribute('data-chapter')).toBe('1')
    await press('ArrowLeft')
    expect(search).toBe('?tab=attention&lesson=1&step=7&q=3')
    expect($('attn-live')!.textContent).toBe('Chapter 1, Step 7 of 7: Four heads, then Concat → Wᴼ')
    await press('ArrowRight')
    expect([chapter(), step()]).toEqual(['2', '1'])
    // The last step of the last chapter is the end: Next is disabled and → does nothing.
    await act(async () => { navigate!('/architecture?tab=attention&lesson=3&step=8') })
    await loaded()
    expect([chapter(), step()]).toEqual(['3', '8'])
    expect($<HTMLButtonElement>('attn-next')!.disabled).toBe(true)
    await press('ArrowRight')
    expect(search).toBe('?tab=attention&lesson=3&step=8')
    await click('attn-prev')
    expect(search).toBe('?tab=attention&lesson=3&step=7')
  })

  it('switches chapters, keeps the query token, and gives a family step its own mechanism and number params', async () => {
    const chapters = () => Array.from(container!.querySelectorAll<HTMLButtonElement>('[data-testid="attn-chapter"]'))
    const loaded = async () => { await act(async () => { await vi.dynamicImportSettled() }) }
    await render('tab=attention&lesson=1&step=4&q=2')
    expect(chapters().map(button => [button.dataset.chapter, button.getAttribute('aria-current')])).toEqual([['1', 'true'], ['2', null], ['3', null]])
    await act(async () => { chapters()[2].click() })
    expect(search).toBe('?tab=attention&lesson=3&step=1&q=2')
    expect(chapters().map(button => button.getAttribute('aria-current'))).toEqual([null, null, 'true'])
    expect(container!.querySelectorAll('[data-testid="attn-rail-step"]')).toHaveLength(8)
    expect($('attn-chapter-title')!.textContent).toContain('How attention evolved')
    // A family step: the window family, with its default window; the slider writes `n`.
    await act(async () => { navigate!('/architecture?tab=attention&lesson=3&step=4&from=deepseek-v4-pro') })
    await loaded()
    expect($('attn-guide')!.getAttribute('data-mechanism')).toBe('swa')
    expect($('attn-guide')!.getAttribute('data-number')).toBe('3')
    expect($('attn-window-summary')!.getAttribute('data-peak-lost')).toBe('true')
    expect($('attn-back-model')!.getAttribute('data-model-id')).toBe('deepseek-v4-pro')
    // With only `from`, Back opens that model's dossier.
    expect($('attn-back-model')!.getAttribute('href')).toBe('/architecture?tab=evolution&model=deepseek-v4-pro')
    // The share family: choosing MQA writes `m`; `from` is kept; leaving the step drops `m`.
    await act(async () => { navigate!('/architecture?tab=attention&lesson=3&step=2&from=deepseek-v4-pro') })
    await loaded()
    await act(async () => { container!.querySelector<HTMLButtonElement>('[data-testid="attn-mechanism"][data-mechanism="mqa"]')!.click() })
    expect(search).toBe('?tab=attention&lesson=3&step=2&m=mqa&from=deepseek-v4-pro')
    expect($('attn-share-summary')!.getAttribute('data-stored')).toBe('8')
    await click('attn-next')
    expect(search).toBe('?tab=attention&lesson=3&step=3&from=deepseek-v4-pro')
    // A URL with another family's mechanism is rewritten to what the page shows.
    await act(async () => { navigate!('/architecture?tab=attention&lesson=3&step=7&m=gqa&n=4') })
    await loaded()
    expect(search).toBe('?tab=attention&lesson=3&step=7')
    expect($('attn-guide')!.getAttribute('data-mechanism')).toBe('gdn')
    // Chapters 2 and 3 never mount a canvas.
    expect(container!.querySelector('canvas')).toBeNull()
  })

  it('"Back to <model>" returns to the evolution state the link carried, and keeps it through moves inside the lesson', async () => {
    const loaded = async () => { await act(async () => { await vi.dynamicImportSettled() }) }
    const back = 'model=deepseek-v3&models=deepseek-v3%2Cglm-45&evo=map&beat=kv-compress'
    const origin = `/architecture?tab=evolution&${back}`
    await render(`tab=attention&lesson=3&step=3&m=mla&from=deepseek-v3&back=${encodeURIComponent(back)}`)
    await loaded()
    expect($('attn-back-model')!.textContent).toContain('Back to DeepSeek-V3')
    expect($('attn-back-model')!.getAttribute('href')).toBe(origin)
    // Next, a Try it on the next step, and a link inside a figure all keep `from` and `back`.
    await click('attn-next')
    await loaded()
    expect(new URLSearchParams(search).get('back')).toBe(back)
    expect($('attn-back-model')!.getAttribute('href')).toBe(origin)
    await act(async () => { container!.querySelector<HTMLInputElement>('[data-testid="attn-window-size"]')!.focus() })
    await act(async () => { navigate!(`/architecture?tab=attention&lesson=3&step=1&from=deepseek-v3&back=${encodeURIComponent(back)}`) })
    await loaded()
    const card = container!.querySelector('[data-testid="attn-family-card"][data-family="latent"]')!
    expect(new URLSearchParams(card.getAttribute('href')!.split('?')[1]).get('back')).toBe(back)
    // The Lab link carries it as well, so coming back from the Lab still knows the way.
    await act(async () => { navigate!(`/architecture?tab=attention&lesson=3&step=3&from=deepseek-v3&back=${encodeURIComponent(back)}`) })
    await loaded()
    expect(new URLSearchParams($('attn-open-lab')!.getAttribute('href')!.split('?')[1]).get('back')).toBe(back)
    // Nothing but evolution params comes back out of `back`.
    await act(async () => { navigate!(`/architecture?tab=attention&lesson=3&step=3&from=deepseek-v3&back=${encodeURIComponent('model=deepseek-v3&tab=pricing&mechanism=kda')}`) })
    await loaded()
    expect($('attn-back-model')!.getAttribute('href')).toBe('/architecture?tab=evolution&model=deepseek-v3')
  })

  it('a stepper that reaches the end of its range keeps the focus, and does nothing more', async () => {
    const loaded = async () => { await act(async () => { await vi.dynamicImportSettled() }) }
    const pressButton = async (testId: string) => { const button = $<HTMLButtonElement>(testId)!; button.focus(); await act(async () => { button.click() }) }
    const settled = async () => { await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) }) }
    // Chapter 2, step 1: Earlier from t2 reaches t1.
    await render('tab=attention&lesson=2&step=1&q=2')
    await loaded()
    await pressButton('attn-gen-earlier')
    await settled()
    expect(search).toBe('?tab=attention&lesson=2&step=1&q=1')
    const earlier = $<HTMLButtonElement>('attn-gen-earlier')!
    expect(earlier.disabled).toBe(false)
    expect(earlier.getAttribute('aria-disabled')).toBe('true')
    expect(document.activeElement).toBe(earlier)
    // Pressing it again changes nothing — not the token, not the lesson step.
    await pressButton('attn-gen-earlier')
    await settled()
    expect(search).toBe('?tab=attention&lesson=2&step=1&q=1')
    expect(document.activeElement).toBe(earlier)
    expect($('attn-gen-later')!.getAttribute('aria-disabled')).toBeNull()
    // Chapter 2, step 3: the prompt length, both ends.
    await act(async () => { navigate!('/architecture?tab=attention&lesson=2&step=3&n=2') })
    await loaded()
    await pressButton('attn-prefill-shorter')
    await settled()
    expect(search).toBe('?tab=attention&lesson=2&step=3&n=1')
    expect(document.activeElement).toBe($('attn-prefill-shorter'))
    expect($('attn-prefill-shorter')!.getAttribute('aria-disabled')).toBe('true')
    await pressButton('attn-prefill-shorter')
    await settled()
    expect(search).toBe('?tab=attention&lesson=2&step=3&n=1')
    // Chapter 1's mask step uses the same stepper.
    await act(async () => { navigate!('/architecture?tab=attention&lesson=1&step=4&q=5') })
    await settle()
    await pressButton('attn-mask-later')
    await settled()
    expect(search).toBe('?tab=attention&lesson=1&step=4&q=6')
    expect($<HTMLButtonElement>('attn-mask-later')!.disabled).toBe(false)
    expect($('attn-mask-later')!.getAttribute('aria-disabled')).toBe('true')
    expect(document.activeElement).toBe($('attn-mask-later'))
  })

  it('applies every step of a burst: three quick presses move the stepper three positions, a slider keeps every value', async () => {
    const loaded = async () => { await act(async () => { await vi.dynamicImportSettled() }) }
    await render('tab=attention&lesson=2&step=1&q=1')
    await loaded()
    // Three presses in quick succession, each handled before the URL has caught up with the one before.
    await act(async () => { const later = $<HTMLButtonElement>('attn-gen-later')!; later.click() })
    await act(async () => { $<HTMLButtonElement>('attn-gen-later')!.click() })
    await act(async () => { $<HTMLButtonElement>('attn-gen-later')!.click() })
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 350)) })
    expect(search).toBe('?tab=attention&lesson=2&step=1&q=4')
    expect($('attn-gen-summary')!.getAttribute('data-needed')).toBe('4')
    // The window slider shows the value the hand set, at once, and the picture follows it.
    await act(async () => { navigate!('/architecture?tab=attention&lesson=3&step=4') })
    await loaded()
    const slider = $<HTMLInputElement>('attn-window-size')!
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    for (const value of ['4', '5', '6']) await act(async () => { setValue.call(slider, value); slider.dispatchEvent(new Event('input', { bubbles: true })) })
    expect($('attn-window-value')!.textContent).toBe('6')
    expect($('attn-window-summary')!.getAttribute('data-window')).toBe('6')
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 350)) })
    expect(search).toBe('?tab=attention&lesson=3&step=4&n=6')
    expect($('attn-window-value')!.textContent).toBe('6')
    // A value that arrives from outside (a link, Back) still wins once the hand is off the control.
    await act(async () => { navigate!('/architecture?tab=attention&lesson=3&step=4&n=2') })
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 350)) })
    expect($('attn-window-value')!.textContent).toBe('2')
    expect($('attn-window-summary')!.getAttribute('data-window')).toBe('2')
  })

  it('moves with ← / → from the page, and leaves the keys to controls that own them', async () => {
    await render('tab=attention&lesson=1&step=3')
    await press('ArrowRight')
    expect(step()).toBe('4')
    await press('ArrowLeft')
    await press('ArrowLeft')
    expect(step()).toBe('2')

    const input = document.createElement('input')
    const tablist = document.createElement('div')
    tablist.setAttribute('role', 'tablist')
    const tab = document.createElement('button')
    tablist.append(tab)
    const select = document.createElement('select')
    document.body.append(input, tablist, select)
    for (const target of [input, tab, select]) await press('ArrowRight', target)
    await press('ArrowRight', document.body, { metaKey: true })
    await press('ArrowRight', document.body, { altKey: true })
    expect(step()).toBe('2')
    input.remove(); tablist.remove(); select.remove()

    // A key another handler already consumed is left alone.
    const consume = (event: Event) => event.preventDefault()
    container!.addEventListener('keydown', consume)
    await press('ArrowRight', container!)
    expect(step()).toBe('2')
    container!.removeEventListener('keydown', consume)
    await press('ArrowRight', container!)
    expect(step()).toBe('3')
  })

  it('stops listening for the arrows when the Lab is showing', async () => {
    await render('tab=attention&lesson=1&step=3')
    await click('attn-mode-lab')
    await settle()
    await press('ArrowRight')
    await act(async () => { navigate!(-1) })
    expect(step()).toBe('3')
  })

  it('changes the query token from any figure and keeps it across steps', async () => {
    await render('tab=attention&lesson=1&step=4')
    const tokens = () => Array.from(container!.querySelectorAll<HTMLButtonElement>('[data-testid="attn-token"]'))
    expect(tokens().find(button => button.getAttribute('aria-pressed') === 'true')!.dataset.token).toBe('5')
    await act(async () => { tokens()[2].click() })
    expect(search).toBe('?tab=attention&lesson=1&step=4&q=3')
    expect($('attn-mask-summary')!.dataset.visible).toBe('3')
    await click('attn-mask-later')
    expect(search).toBe('?tab=attention&lesson=1&step=4&q=4')
    await click('attn-next')
    expect(search).toBe('?tab=attention&lesson=1&step=5&q=4')
    expect($('attn-guide')!.getAttribute('data-query')).toBe('4')
  })

  it('clamps a bad URL instead of breaking', async () => {
    await render('tab=attention&lesson=9&step=99&q=0&h=12')
    expect(step()).toBe('7')
    expect($('attn-guide')!.getAttribute('data-query')).toBe('1')
    expect($('attn-guide')!.getAttribute('data-head')).toBe('3')
    // …and the URL is rewritten to the state the page shows.
    expect(search).toBe('?tab=attention&lesson=1&step=7&q=1&h=3')
  })

  it('leaves a valid URL exactly as it is', async () => {
    for (const query of ['tab=attention', 'tab=attention&lesson=1', 'tab=attention&lesson=1&step=3&q=5&h=0', 'tab=attention&mode=guide&from=kimi-k3']) {
      await render(query)
      expect(search, query).toBe(`?${query}`)
      act(() => root?.unmount())
      container?.remove()
      root = null
    }
  })
})
