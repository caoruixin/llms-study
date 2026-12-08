import { describe, expect, it } from 'vitest'
import { LAB_SHORTCUT_KEYS, SHORTCUT_BLOCKERS, resolveShortcut, type LabShortcutContext, type ShortcutContext, type ShortcutEvent, type ShortcutTarget } from './shortcuts'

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

describe('Lab keyboard shortcuts', () => {
  const lab: LabShortcutContext = { mode: 'lab', active: true, canPrev: true, canNext: true, canPrevToken: true, canNextToken: true }

  it('maps the keys: arrows step, Shift+arrows move a token, 1–6 pick a stage, Space toggles Auto, ? opens help', () => {
    expect(resolveShortcut(key('ArrowRight'), lab)).toBe('next')
    expect(resolveShortcut(key('ArrowLeft'), lab)).toBe('prev')
    expect(resolveShortcut(key('ArrowRight', { shiftKey: true }), lab)).toBe('next-token')
    expect(resolveShortcut(key('ArrowLeft', { shiftKey: true }), lab)).toBe('prev-token')
    for (const n of [1, 2, 3, 4, 5, 6]) expect(resolveShortcut(key(String(n)), lab)).toBe(`stage-${n}`)
    expect(resolveShortcut(key(' '), lab)).toBe('toggle-auto')
    expect(resolveShortcut(key('Spacebar'), lab)).toBe('toggle-auto')
    expect(resolveShortcut(key('?', { shiftKey: true }), lab)).toBe('help')
    expect(resolveShortcut(key('?'), lab)).toBe('help')
    expect(resolveShortcut(key('ArrowRight', { target: element('BODY') }), lab)).toBe('next')
    expect(resolveShortcut(key('ArrowRight', { target: element('BUTTON') }), lab)).toBe('next')
    expect(resolveShortcut(key('3', { target: element('BUTTON') }), lab)).toBe('stage-3')
    expect(resolveShortcut({ key: 'ArrowRight' }, lab)).toBe('next')
  })

  it.each(['ArrowUp', 'ArrowDown', 'Enter', 'Tab', 'Escape', 'Home', 'End', 'a', '0', '7', '/', 'Left'])('ignores %j', name => {
    expect(resolveShortcut(key(name), lab)).toBeNull()
  })

  it.each<[string, Partial<ShortcutEvent>]>([
    ['Alt (browser back / forward)', { altKey: true }],
    ['Ctrl', { ctrlKey: true }],
    ['Meta (⌘← is browser back, ⌘1 switches browser tabs)', { metaKey: true }],
    ['an event another handler already consumed', { defaultPrevented: true }],
    ['IME composition', { isComposing: true }],
  ])('ignores every key with %s', (_name, extra) => {
    for (const name of ['ArrowRight', 'ArrowLeft', '1', '6', ' ', '?']) expect(resolveShortcut(key(name, extra), lab)).toBeNull()
  })

  it('Shift only belongs to the arrows and to "?"', () => {
    expect(resolveShortcut(key('1', { shiftKey: true }), lab)).toBeNull()
    expect(resolveShortcut(key('!', { shiftKey: true }), lab)).toBeNull()
    expect(resolveShortcut(key(' ', { shiftKey: true }), lab)).toBeNull()
  })

  it.each<[string, ShortcutTarget]>([
    ['a text input', element('INPUT')],
    ['the Step range slider', element('INPUT', ['input'])],
    ['a select', element('SELECT')],
    ['a textarea', element('TEXTAREA')],
    ['a contenteditable element', element('DIV', [], { isContentEditable: true })],
    ['a tab of the page tab strip', element('BUTTON', ['[role="tablist"]'])],
    ['a custom slider', element('DIV', ['[role="slider"]'])],
    ['a button inside a native dialog', element('BUTTON', ['dialog'])],
    ['the term popover (role=dialog)', element('DIV', ['[role="dialog"]'])],
    ['the shortcut help panel (role=dialog)', element('BUTTON', ['[role="dialog"]'])],
    ['a native popover', element('DIV', ['[popover]'])],
  ])('leaves every key to %s', (_name, target) => {
    for (const name of ['ArrowRight', 'ArrowLeft', '1', '6', ' ', '?']) expect(resolveShortcut(key(name, { target }), lab)).toBeNull()
    expect(resolveShortcut(key('ArrowRight', { target, shiftKey: true }), lab)).toBeNull()
  })

  it.each<[string, ShortcutTarget]>([
    ['a button', element('BUTTON')],
    ['a link', element('A')],
    ['a disclosure summary', element('SUMMARY')],
    ['a label', element('LABEL')],
    ['an icon inside a button', element('SPAN', ['button'])],
    ['a custom button', element('DIV', ['[role="button"]'])],
  ])('Space on %s activates that control, not Auto', (_name, target) => {
    expect(resolveShortcut(key(' ', { target }), lab)).toBeNull()
    // …while the other keys still work from there.
    expect(resolveShortcut(key('ArrowRight', { target }), lab)).toBe('next')
    expect(resolveShortcut(key('2', { target }), lab)).toBe('stage-2')
  })

  it('does nothing when the Lab is not active', () => {
    for (const name of ['ArrowRight', 'ArrowLeft', '1', ' ', '?']) expect(resolveShortcut(key(name), { ...lab, active: false })).toBeNull()
  })

  it('does not consume an arrow at either end, per axis', () => {
    expect(resolveShortcut(key('ArrowLeft'), { ...lab, canPrev: false })).toBeNull()
    expect(resolveShortcut(key('ArrowRight'), { ...lab, canPrev: false })).toBe('next')
    expect(resolveShortcut(key('ArrowRight'), { ...lab, canNext: false })).toBeNull()
    expect(resolveShortcut(key('ArrowLeft', { shiftKey: true }), { ...lab, canPrevToken: false })).toBeNull()
    expect(resolveShortcut(key('ArrowRight', { shiftKey: true }), { ...lab, canNextToken: false })).toBeNull()
    expect(resolveShortcut(key('ArrowRight', { shiftKey: true }), { ...lab, canNext: false })).toBe('next-token')
  })

  it('the Guide context is unchanged by the Lab key map', () => {
    for (const name of ['1', ' ', '?']) expect(resolveShortcut(key(name), middle)).toBeNull()
    expect(resolveShortcut(key('ArrowRight', { shiftKey: true }), middle)).toBeNull()
  })

  it('documents every key it handles', () => {
    expect(LAB_SHORTCUT_KEYS.map(item => item.label)).toEqual(['Step', 'Token', 'Stage', 'Auto', 'Help'])
    for (const item of LAB_SHORTCUT_KEYS) expect(item.chinese).toMatch(/[\u4e00-\u9fff]/)
  })
})
