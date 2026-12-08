// ← / → step navigation for the Guided lesson, decided by a pure function so the guards can be table-tested.
// The lesson listens on `document`, so the arrows work wherever focus is on the tab — but they must never take a
// key away from a control that uses it natively (the page's tab strip, inputs, selects, sliders, dialogs).

/** Elements that own the arrow keys. A target inside any of them keeps its keys. */
export const SHORTCUT_BLOCKERS = [
  'input',
  'select',
  'textarea',
  '[contenteditable=""]',
  '[contenteditable="true"]',
  '[role="tablist"]',
  '[role="slider"]',
  '[role="spinbutton"]',
  '[role="listbox"]',
  '[role="combobox"]',
  '[role="menu"]',
  '[role="menubar"]',
  '[role="radiogroup"]',
  '[role="tree"]',
  '[role="grid"]',
  'dialog',
  '[role="dialog"]',
  '[role="alertdialog"]',
  '[aria-modal="true"]',
  '[popover]',
].join(', ')

const BLOCKING_TAGS = new Set(['INPUT', 'SELECT', 'TEXTAREA'])

/** The part of an event target the decision needs; a DOM `Element` satisfies it. */
export interface ShortcutTarget {
  tagName?: string | null
  isContentEditable?: boolean
  closest?: (selector: string) => unknown
}

/** The part of a `KeyboardEvent` the decision needs. */
export interface ShortcutEvent {
  key: string
  altKey?: boolean
  ctrlKey?: boolean
  metaKey?: boolean
  shiftKey?: boolean
  defaultPrevented?: boolean
  isComposing?: boolean
  target?: ShortcutTarget | null
}

export interface ShortcutContext {
  /** False when the lesson is not the thing on screen (for example the Lab is showing). */
  active: boolean
  canPrev: boolean
  canNext: boolean
}

export type ShortcutAction = 'prev' | 'next'

function ownsArrowKeys(target: ShortcutTarget | null | undefined): boolean {
  if (!target) return false
  if (typeof target.tagName === 'string' && BLOCKING_TAGS.has(target.tagName.toUpperCase())) return true
  if (target.isContentEditable) return true
  return typeof target.closest === 'function' && Boolean(target.closest(SHORTCUT_BLOCKERS))
}

/**
 * `'prev'` / `'next'` when the key should move the lesson, otherwise `null` (leave the event alone).
 * Ignored: any key but ← / →, a held modifier, an event another handler already consumed, IME composition,
 * a target that owns the arrow keys, an inactive lesson, and a move past either end.
 */
export function resolveShortcut(event: ShortcutEvent, context: ShortcutContext): ShortcutAction | null {
  if (!context.active) return null
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return null
  if (event.defaultPrevented || event.isComposing) return null
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return null
  if (ownsArrowKeys(event.target)) return null
  if (event.key === 'ArrowLeft') return context.canPrev ? 'prev' : null
  return context.canNext ? 'next' : null
}
