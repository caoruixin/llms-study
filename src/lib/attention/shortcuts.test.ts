import { describe, expect, it } from 'vitest'
import { SHORTCUT_BLOCKERS, resolveShortcut, type ShortcutContext, type ShortcutEvent, type ShortcutTarget } from './shortcuts'

const middle: ShortcutContext = { active: true, canPrev: true, canNext: true }
const key = (name: string, extra: Partial<ShortcutEvent> = {}): ShortcutEvent => ({ key: name, target: plain, ...extra })

/** A fake element: `inside` lists the selectors (as written in SHORTCUT_BLOCKERS) of the ancestors it sits in. */
const element = (tagName: string, inside: readonly string[] = [], extra: Partial<ShortcutTarget> = {}): ShortcutTarget => ({
  tagName,
  closest: (selector: string) => (selector.split(',').map(part => part.trim()).some(part => inside.includes(part)) ? {} : null),
  ...extra,
})
const plain = element('DIV')

describe('lesson keyboard shortcuts', () => {
  it('moves with the arrow keys from anywhere ordinary', () => {
    expect(resolveShortcut(key('ArrowRight'), middle)).toBe('next')
    expect(resolveShortcut(key('ArrowLeft'), middle)).toBe('prev')
    expect(resolveShortcut(key('ArrowRight', { target: element('BODY') }), middle)).toBe('next')
    expect(resolveShortcut(key('ArrowRight', { target: element('BUTTON') }), middle)).toBe('next')
    expect(resolveShortcut(key('ArrowLeft', { target: element('A') }), middle)).toBe('prev')
    expect(resolveShortcut(key('ArrowRight', { target: element('SUMMARY') }), middle)).toBe('next')
    expect(resolveShortcut(key('ArrowRight', { target: null }), middle)).toBe('next')
    expect(resolveShortcut({ key: 'ArrowRight' }, middle)).toBe('next')
  })

  it.each(['ArrowUp', 'ArrowDown', 'Enter', ' ', 'Tab', 'Escape', 'Home', 'End', 'a', 'Left', 'Right'])('ignores %j', name => {
    expect(resolveShortcut(key(name), middle)).toBeNull()
  })

  it.each<[string, Partial<ShortcutEvent>]>([
    ['Alt (browser back / forward)', { altKey: true }],
    ['Ctrl', { ctrlKey: true }],
    ['Meta (⌘← is browser back)', { metaKey: true }],
    ['Shift (text selection)', { shiftKey: true }],
    ['an event another handler already consumed', { defaultPrevented: true }],
    ['IME composition', { isComposing: true }],
  ])('ignores the arrows with %s', (_name, extra) => {
    expect(resolveShortcut(key('ArrowRight', extra), middle)).toBeNull()
    expect(resolveShortcut(key('ArrowLeft', extra), middle)).toBeNull()
  })

  it.each<[string, ShortcutTarget]>([
    ['a text input', element('INPUT')],
    ['a range slider', element('INPUT', ['input'])],
    ['a lowercase tag name', element('input')],
    ['a select', element('SELECT')],
    ['a textarea', element('TEXTAREA')],
    ['a contenteditable element', element('DIV', [], { isContentEditable: true })],
    ['something inside a contenteditable', element('SPAN', ['[contenteditable="true"]'])],
    ['a tab of the page tab strip', element('BUTTON', ['[role="tablist"]'])],
    ['a custom slider', element('DIV', ['[role="slider"]'])],
    ['an option list', element('LI', ['[role="listbox"]'])],
    ['a menu item', element('BUTTON', ['[role="menu"]'])],
    ['a radio group', element('BUTTON', ['[role="radiogroup"]'])],
    ['a button inside a native dialog', element('BUTTON', ['dialog'])],
    ['the term popover (role=dialog)', element('DIV', ['[role="dialog"]'])],
    ['a button inside the term popover', element('BUTTON', ['[role="dialog"]'])],
    ['a modal', element('DIV', ['[aria-modal="true"]'])],
    ['a native popover', element('DIV', ['[popover]'])],
  ])('leaves the arrows to %s', (_name, target) => {
    expect(resolveShortcut(key('ArrowRight', { target }), middle)).toBeNull()
    expect(resolveShortcut(key('ArrowLeft', { target }), middle)).toBeNull()
  })

  it('does nothing when the lesson is not active', () => {
    expect(resolveShortcut(key('ArrowRight'), { ...middle, active: false })).toBeNull()
    expect(resolveShortcut(key('ArrowLeft'), { ...middle, active: false })).toBeNull()
  })

  it('does not consume a key at either end, so the page keeps its default behaviour', () => {
    expect(resolveShortcut(key('ArrowLeft'), { active: true, canPrev: false, canNext: true })).toBeNull()
    expect(resolveShortcut(key('ArrowRight'), { active: true, canPrev: false, canNext: true })).toBe('next')
    expect(resolveShortcut(key('ArrowRight'), { active: true, canPrev: true, canNext: false })).toBeNull()
    expect(resolveShortcut(key('ArrowLeft'), { active: true, canPrev: true, canNext: false })).toBe('prev')
  })

  it('lists the controls that own the arrow keys', () => {
    for (const selector of ['input', 'select', 'textarea', '[role="tablist"]', '[role="slider"]', 'dialog', '[role="dialog"]']) expect(SHORTCUT_BLOCKERS.split(', ')).toContain(selector)
  })
})
