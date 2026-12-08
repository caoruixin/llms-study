// @vitest-environment happy-dom

import { act, createElement, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { CONCEPTS, TERMS, TERM_PLAIN } from '../../data/architectureTerms'
import { Concept, Glossary, Term, TermLabel } from './Term'

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
let container: HTMLDivElement | null = null

afterEach(() => {
  if (root) act(() => root?.unmount())
  container?.remove()
  root = null
  container = null
})

function render(element: ReactElement): HTMLDivElement {
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  act(() => root?.render(element))
  return container
}
const popovers = () => Array.from(document.querySelectorAll<HTMLElement>('[data-testid="arch-term-popover"]'))
const click = (element: HTMLElement) => act(() => element.click())

describe('Term popover', () => {
  it('renders a button with the short text, or short · english when full', () => {
    const host = render(createElement('div', null, createElement(Term, { id: 'gqa' }), createElement(Term, { id: 'gqa', full: true }), createElement(Term, { id: 'state', full: true })))
    const buttons = Array.from(host.querySelectorAll<HTMLButtonElement>('button[data-testid="arch-term"]'))
    expect(buttons.map(b => b.textContent)).toEqual(['GQA', 'GQA · Grouped-query Attention', 'Recurrent State'])
    expect(buttons[0].type).toBe('button')
    expect(buttons[0].getAttribute('data-term-id')).toBe('gqa')
    expect(buttons[0].getAttribute('aria-expanded')).toBe('false')
    expect(buttons[0].getAttribute('aria-haspopup')).toBe('dialog')
    expect(popovers()).toHaveLength(0)
  })

  it('opens a popover in document.body with the explanation, plain line and source link', () => {
    const host = render(createElement(Term, { id: 'mla' }))
    const button = host.querySelector<HTMLButtonElement>('button.arch-term')!
    click(button)

    const [popover] = popovers()
    expect(popover).toBeDefined()
    expect(popover.parentElement).toBe(document.body)
    expect(host.contains(popover)).toBe(false)
    expect(popover.getAttribute('role')).toBe('dialog')
    expect(popover.getAttribute('aria-label')).toBe(`${TERMS.mla.english} · ${TERMS.mla.chinese}`)
    expect(popover.textContent).toContain(TERMS.mla.explanation)
    expect(popover.textContent).toContain(TERM_PLAIN.mla)
    const link = popover.querySelector<HTMLAnchorElement>('a')!
    expect(link.getAttribute('href')).toBe(TERMS.mla.sourceUrl)
    expect(link.getAttribute('target')).toBe('_blank')
    expect(button.getAttribute('aria-expanded')).toBe('true')
    expect(button.getAttribute('aria-controls')).toBe(popover.id)
    // Focus moves into the popover so keyboard users land on its content.
    expect(document.activeElement).toBe(popover)
  })

  it('closes on Escape and returns focus to the button', () => {
    const host = render(createElement(Term, { id: 'dsa' }))
    const button = host.querySelector<HTMLButtonElement>('button.arch-term')!
    click(button)
    expect(popovers()).toHaveLength(1)

    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    act(() => { document.dispatchEvent(event) })

    expect(popovers()).toHaveLength(0)
    expect(event.defaultPrevented).toBe(true)
    expect(button.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(button)
  })

  it('toggles closed on a second click and through its close button', () => {
    const host = render(createElement(Term, { id: 'moe' }))
    const button = host.querySelector<HTMLButtonElement>('button.arch-term')!
    click(button)
    click(button)
    expect(popovers()).toHaveLength(0)

    click(button)
    click(popovers()[0].querySelector<HTMLButtonElement>('.arch-term-popover-close')!)
    expect(popovers()).toHaveLength(0)
    expect(document.activeElement).toBe(button)
  })

  it('keeps one popover open at a time across Term and Concept instances', () => {
    const host = render(createElement('div', null, createElement(Term, { id: 'gdn' }), createElement(Term, { id: 'kda' }), createElement(Concept, { id: 'kv-cache' })))
    const [first, second, concept] = Array.from(host.querySelectorAll<HTMLButtonElement>('button.arch-term'))
    click(first)
    expect(popovers().map(p => p.getAttribute('aria-label'))).toEqual([`${TERMS.gdn.english} · ${TERMS.gdn.chinese}`])

    click(second)
    expect(popovers().map(p => p.getAttribute('aria-label'))).toEqual([`${TERMS.kda.english} · ${TERMS.kda.chinese}`])
    expect(first.getAttribute('aria-expanded')).toBe('false')
    expect(second.getAttribute('aria-expanded')).toBe('true')

    click(concept)
    expect(popovers()).toHaveLength(1)
    expect(popovers()[0].textContent).toContain(CONCEPTS['kv-cache'].explanation)
    expect(second.getAttribute('aria-expanded')).toBe('false')
  })

  it('closes on an outside pointerdown, returning focus unless the target takes focus itself', () => {
    const host = render(createElement('div', null, createElement(Term, { id: 'swa' }), createElement('p', { id: 'plain' }, 'text'), createElement('input', { id: 'field' })))
    const button = host.querySelector<HTMLButtonElement>('button.arch-term')!

    click(button)
    act(() => { popovers()[0].dispatchEvent(new Event('pointerdown', { bubbles: true })) })
    expect(popovers(), 'a pointerdown inside the popover keeps it open').toHaveLength(1)

    act(() => { host.querySelector('#plain')!.dispatchEvent(new Event('pointerdown', { bubbles: true })) })
    expect(popovers()).toHaveLength(0)
    expect(document.activeElement).toBe(button)

    click(button)
    const field = host.querySelector<HTMLInputElement>('#field')!
    act(() => { field.dispatchEvent(new Event('pointerdown', { bubbles: true })) })
    expect(popovers()).toHaveLength(0)
    expect(document.activeElement, 'focus is left for the clicked control').not.toBe(button)
  })

  it('portals into an enclosing <dialog> so the popover is usable above a modal sheet', () => {
    const host = render(createElement('dialog', { open: true }, createElement(Term, { id: 'csa' })))
    click(host.querySelector<HTMLButtonElement>('button.arch-term')!)
    expect(popovers()[0].parentElement).toBe(host.querySelector('dialog'))
  })

  it('removes its popover when the term unmounts while open', () => {
    const host = render(createElement(Term, { id: 'hca' }))
    click(host.querySelector<HTMLButtonElement>('button.arch-term')!)
    expect(popovers()).toHaveLength(1)
    act(() => root?.render(createElement('span')))
    expect(popovers()).toHaveLength(0)
  })
})

describe('Concept', () => {
  it('labels the button with the English name by default, or with its children', () => {
    const host = render(createElement('div', null, createElement(Concept, { id: 'prefill' }), createElement(Concept, { id: 'decode' }, '逐 token 生成')))
    const buttons = Array.from(host.querySelectorAll<HTMLButtonElement>('button[data-testid="arch-concept"]'))
    expect(buttons.map(b => b.textContent)).toEqual(['Prefill', '逐 token 生成'])
    expect(buttons.map(b => b.getAttribute('data-concept-id'))).toEqual(['prefill', 'decode'])

    click(buttons[1])
    const [popover] = popovers()
    expect(popover.getAttribute('aria-label')).toBe(`${CONCEPTS.decode.english} · ${CONCEPTS.decode.chinese}`)
    expect(popover.textContent).toContain(CONCEPTS.decode.explanation)
    expect(popover.querySelector('a'), 'concepts carry no source link').toBeNull()
  })
})

describe('TermLabel', () => {
  it('renders the same text without a button', () => {
    const host = render(createElement('a', { href: '#' }, createElement(TermLabel, { id: 'csa2', full: true })))
    expect(host.textContent).toBe('CSA2 · Compressed Sparse Attention 2')
    expect(host.querySelector('button')).toBeNull()
  })
})

describe('Glossary', () => {
  it('lists Basics before Architecture mechanisms and nests no button inside a link', () => {
    const host = render(createElement(Glossary))
    const details = host.querySelector('details.arch-box.arch-glossary')!
    expect(details.querySelector('summary')!.textContent!.startsWith('Terminology · 统一术语表')).toBe(true)

    const headings = Array.from(details.querySelectorAll('h4')).map(h => h.textContent)
    expect(headings).toEqual(['Basics · 基础概念', 'Architecture mechanisms · 架构机制'])
    const basics = details.querySelector('[data-testid="arch-glossary-basics"]')!
    const mechanisms = details.querySelector('[data-testid="arch-glossary-mechanisms"]')!
    expect(basics.compareDocumentPosition(mechanisms) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    for (const c of Object.values(CONCEPTS)) expect(basics.textContent).toContain(c.english)
    for (const t of Object.values(TERMS)) expect(mechanisms.textContent).toContain(t.english)
    expect(mechanisms.querySelectorAll('a[href]')).toHaveLength(Object.keys(TERMS).length)
    expect(details.querySelectorAll('a button')).toHaveLength(0)
    expect(details.querySelectorAll('button')).toHaveLength(0)
  })
})
