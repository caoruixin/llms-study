// Keyboard shortcuts of the Attention tab, decided by a pure function so the guards can be table-tested.
//   · Guide: ← / → move one lesson step.
//   · Lab:   ← / → one stage, Shift+← / → one token, 1–6 a stage, Space toggles Auto, ? opens the shortcut help.
// Each mode listens on `document`, so the keys work wherever focus is on the tab — but they must never take a key
// away from a control that uses it natively (the page's tab strip, inputs, selects, sliders, dialogs).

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

/** Controls that Space activates: the key must stay theirs. */
const SPACE_OWNERS = 'button, a[href], summary, label, [role="button"], [role="checkbox"], [role="switch"], [role="tab"], [role="link"]'
const SPACE_TAGS = new Set(['BUTTON', 'A', 'SUMMARY', 'LABEL'])
function ownsSpace(target: ShortcutTarget | null | undefined): boolean {
  if (!target) return false
  if (typeof target.tagName === 'string' && SPACE_TAGS.has(target.tagName.toUpperCase())) return true
  return typeof target.closest === 'function' && Boolean(target.closest(SPACE_OWNERS))
}

/** The Lab's context: `mode: 'lab'` selects the Lab key map. */
export interface LabShortcutContext {
  mode: 'lab'
  /** False when the Lab is not the thing on screen. */
  active: boolean
  canPrev: boolean
  canNext: boolean
  canPrevToken: boolean
  canNextToken: boolean
}
export type LabStageAction = 'stage-1' | 'stage-2' | 'stage-3' | 'stage-4' | 'stage-5' | 'stage-6'
export type LabShortcutAction = 'prev' | 'next' | 'prev-token' | 'next-token' | 'toggle-auto' | 'help' | LabStageAction

/** The keys shown in the Lab's hint row and help panel, in the order they are listed there. */
export const LAB_SHORTCUT_KEYS: readonly { keys: readonly string[]; label: string; chinese: string }[] = [
  { keys: ['←', '→'], label: 'Step', chinese: '上一步 / 下一步（一个阶段）' },
  { keys: ['Shift', '←', '→'], label: 'Token', chinese: '上一个 / 下一个 token' },
  { keys: ['1', '…', '6'], label: 'Stage', chinese: '直接跳到当前 token 的第 1–6 个阶段' },
  { keys: ['Space'], label: 'Auto', chinese: '开始 / 暂停自动播放' },
  { keys: ['?'], label: 'Help', chinese: '打开 / 关闭这份快捷键说明' },
]

function resolveLabShortcut(event: ShortcutEvent, context: LabShortcutContext): LabShortcutAction | null {
  if (!context.active) return null
  if (event.defaultPrevented || event.isComposing) return null
  if (event.altKey || event.ctrlKey || event.metaKey) return null
  if (ownsArrowKeys(event.target)) return null
  switch (event.key) {
    case 'ArrowLeft':
      return event.shiftKey ? (context.canPrevToken ? 'prev-token' : null) : context.canPrev ? 'prev' : null
    case 'ArrowRight':
      return event.shiftKey ? (context.canNextToken ? 'next-token' : null) : context.canNext ? 'next' : null
    case ' ':
    case 'Spacebar':
      // Space on a button, link or disclosure activates it; Shift+Space scrolls the page up.
      return event.shiftKey || ownsSpace(event.target) ? null : 'toggle-auto'
    case '?':
      return 'help'
    default:
      return !event.shiftKey && /^[1-6]$/.test(event.key) ? (`stage-${event.key}` as LabStageAction) : null
  }
}

/**
 * `'prev'` / `'next'` when the key should move the lesson, otherwise `null` (leave the event alone).
 * Ignored: any key but ← / →, a held modifier, an event another handler already consumed, IME composition,
 * a target that owns the arrow keys, an inactive lesson, and a move past either end.
 */
export function resolveShortcut(event: ShortcutEvent, context: ShortcutContext): ShortcutAction | null
/** With a Lab context (`mode: 'lab'`): the Lab action for the key, or `null`. Same guards, plus Space on a control. */
export function resolveShortcut(event: ShortcutEvent, context: LabShortcutContext): LabShortcutAction | null
export function resolveShortcut(event: ShortcutEvent, context: ShortcutContext | LabShortcutContext): ShortcutAction | LabShortcutAction | null {
  if ('mode' in context) return resolveLabShortcut(event, context)
  if (!context.active) return null
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return null
  if (event.defaultPrevented || event.isComposing) return null
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return null
  if (ownsArrowKeys(event.target)) return null
  if (event.key === 'ArrowLeft') return context.canPrev ? 'prev' : null
  return context.canNext ? 'next' : null
}
