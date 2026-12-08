import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { CONCEPTS, TERMS, TERM_PLAIN, type ConceptId } from '../../data/architectureTerms'
import type { TermId } from '../../data/architectureTypes'

// ── One popover open at a time, across every Term / Concept on the page ─────────────────────────────────────────
let openKey: string | null = null
const listeners = new Set<() => void>()
function setOpenKey(next: string | null) {
  if (openKey === next) return
  openKey = next
  listeners.forEach(listener => listener())
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
const getOpenKey = () => openKey

const FOCUSABLE = 'a[href],button,input,select,textarea,summary,[tabindex]'
const VIEWPORT_MARGIN = 8
const ANCHOR_GAP = 6

interface PopoverContent {
  title: string
  explanation: string
  plain?: string
  sourceUrl?: string
}

function termText(id: TermId, full: boolean): string {
  const t = TERMS[id]
  return full && t.short !== t.english ? `${t.short} · ${t.english}` : t.short
}

function PopoverButton({ label, content, testId, dataName, dataValue }: {
  label: ReactNode
  content: PopoverContent
  testId: string
  dataName: 'data-term-id' | 'data-concept-id'
  dataValue: string
}) {
  const key = useId()
  const open = useSyncExternalStore(subscribe, getOpenKey, () => null) === key
  const buttonRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState({ top: 0, left: 0 })
  // A native modal <dialog> lives in the top layer: a popover portaled to <body> would sit beneath it and be inert.
  const [container, setContainer] = useState<Element | null>(null)

  const close = useCallback((returnFocus: boolean) => {
    setOpenKey(null)
    if (returnFocus) buttonRef.current?.focus({ preventScroll: true })
  }, [])

  const place = useCallback(() => {
    const button = buttonRef.current, popover = popoverRef.current
    if (!button || !popover) return
    const anchor = button.getBoundingClientRect()
    const width = popover.offsetWidth, height = popover.offsetHeight
    let top = anchor.bottom + ANCHOR_GAP
    // Flip above the term when it would run off the bottom and there is room above.
    if (top + height > window.innerHeight - VIEWPORT_MARGIN && anchor.top - ANCHOR_GAP - height >= VIEWPORT_MARGIN) top = anchor.top - ANCHOR_GAP - height
    top = Math.max(VIEWPORT_MARGIN, Math.min(top, window.innerHeight - height - VIEWPORT_MARGIN))
    const left = Math.max(VIEWPORT_MARGIN, Math.min(anchor.left, window.innerWidth - width - VIEWPORT_MARGIN))
    setPosition(previous => (previous.top === top && previous.left === left ? previous : { top, left }))
  }, [])

  useLayoutEffect(() => {
    if (!open) return
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, container, place])

  useEffect(() => {
    if (!open) return
    popoverRef.current?.focus({ preventScroll: true })
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      // Cancelling the keydown also keeps an enclosing modal <dialog> open: Esc closes only the popover.
      event.preventDefault()
      event.stopPropagation()
      close(true)
    }
    const onPointerDown = (event: Event) => {
      const target = event.target as Node | null
      if (target && (popoverRef.current?.contains(target) || buttonRef.current?.contains(target))) return
      // Focus goes back to the term unless the click lands on something that takes focus itself.
      const landsOnFocusable = target instanceof Element && target.closest(FOCUSABLE) !== null
      close(!landsOnFocusable)
    }
    document.addEventListener('keydown', onKeyDown, true)
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      document.removeEventListener('pointerdown', onPointerDown, true)
    }
  }, [open, container, close])

  // A term that unmounts while open must not leave a dangling "open" key behind.
  useEffect(() => () => { if (openKey === key) setOpenKey(null) }, [key])

  const toggle = () => {
    if (open) { close(false); return }
    setContainer(buttonRef.current?.closest('dialog') ?? document.body)
    setOpenKey(key)
  }
  const onBlur = (event: React.FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget as Node | null
    // Tabbing out of the popover closes it; a null target (window blur, click on plain text) does not.
    if (next && !popoverRef.current?.contains(next) && !buttonRef.current?.contains(next)) close(false)
  }

  const popoverId = `arch-term-popover-${key.replace(/[^a-zA-Z0-9_-]/g, '')}`
  const dataAttribute = { [dataName]: dataValue }
  return <>
    <button ref={buttonRef} type="button" className="arch-term" data-testid={testId} {...dataAttribute}
      aria-expanded={open} aria-haspopup="dialog" aria-controls={open ? popoverId : undefined} onClick={toggle}>
      {label}
    </button>
    {open && container && createPortal(
      <div ref={popoverRef} id={popoverId} className="arch-term-popover" role="dialog" aria-label={content.title}
        data-testid="arch-term-popover" tabIndex={-1} style={{ top: position.top, left: position.left }} onBlur={onBlur}>
        <div className="arch-term-popover-head">
          <strong>{content.title}</strong>
          <button type="button" className="arch-term-popover-close" aria-label="Close · 关闭" onClick={() => close(true)}>×</button>
        </div>
        <p>{content.explanation}</p>
        {content.plain && <p className="arch-term-popover-plain"><span>In plain words · 大白话</span>{content.plain}</p>}
        {content.sourceUrl && <a href={content.sourceUrl} target="_blank" rel="noreferrer">Source ↗</a>}
      </div>,
      container,
    )}
  </>
}

/** A catalog term as a button with a dotted underline; click opens its explanation popover. */
export function Term({ id, full = false }: { id: TermId; full?: boolean }) {
  const t = TERMS[id]
  return <PopoverButton label={termText(id, full)} testId="arch-term" dataName="data-term-id" dataValue={id}
    content={{ title: `${t.english} · ${t.chinese}`, explanation: t.explanation, plain: TERM_PLAIN[id], sourceUrl: t.sourceUrl }} />
}

/** The same text as `Term`, without the button: for use inside `<a>`, `<option>` or another button. */
export function TermLabel({ id, full = false }: { id: TermId; full?: boolean }) {
  return <span>{termText(id, full)}</span>
}

/** A background concept (KV cache, prefill, …) with the same popover; the label defaults to its English name. */
export function Concept({ id, children }: { id: ConceptId; children?: ReactNode }) {
  const c = CONCEPTS[id]
  return <PopoverButton label={children ?? c.english} testId="arch-concept" dataName="data-concept-id" dataValue={id}
    content={{ title: `${c.english} · ${c.chinese}`, explanation: c.explanation }} />
}

export function Glossary() {
  return <details className="arch-box arch-glossary" data-testid="arch-glossary">
    <summary>Terminology · 统一术语表 <span className="arch-muted">English term / 中文解释 / 官方定义</span></summary>
    <section data-testid="arch-glossary-basics">
      <h4 className="arch-glossary-heading">Basics · 基础概念</h4>
      <div className="arch-grid-2">
        {Object.values(CONCEPTS).map(c => <div key={c.id}>
          <strong>{c.english}</strong>
          <p>{c.chinese} · {c.explanation}</p>
        </div>)}
      </div>
    </section>
    <section data-testid="arch-glossary-mechanisms">
      <h4 className="arch-glossary-heading">Architecture mechanisms · 架构机制</h4>
      <div className="arch-grid-2">
        {Object.values(TERMS).map(t => <div key={t.id}>
          <a href={t.sourceUrl} target="_blank" rel="noreferrer"><strong><TermLabel id={t.id} full /> ↗</strong></a>
          <p>{t.chinese} · {t.explanation}</p>
        </div>)}
      </div>
    </section>
  </details>
}
