// The Settings tab's data and pure helpers (the routes are ui/settings-routes.ts).
//
// Rows, help, defaults, ranges and "applies" badges come from GET /api/settings only, so a setting the
// server adds later shows up with no change here. This file holds the parsing, filtering, validation and
// formatting; ui/settings-page.ts draws the page (tabs, sections, staged edits, the Save bar) from it.
// Nothing here parses HTML from data (the CSP refuses inline styles and scripts).
import { commandName, oldCommandName } from '../hooks/names'

export type Group = { id: string; label: string }

export type SettingRow = {
  id: string
  ref: string
  group: string
  label: string
  help: string
  type: string
  home: string
  applies: string
  default: unknown
  value: unknown
  configured?: boolean
  isDefault?: boolean
  advanced?: boolean
  min?: number
  max?: number
  choices?: string[]
  confirm?: boolean
  note?: string
  restartNeeded?: boolean
  maxItems?: number
  minItemLength?: number
  maxItemLength?: number
  action?: string
  keep?: number
}

export type SettingsData = {
  plugin: { id: string | null; optionsEditable: boolean; note: string; reason: string }
  groups: Group[]
  settings: SettingRow[]
  warnings: string[]
  restartNeeded: string[]
}

/** What the page gives the tab: the token-carrying POST, the clipboard, and this browser's preferences. */
export type SettingsHost = {
  /** POST with the token. Status 0 means the request never got an answer (the body then holds `error`). */
  post: (path: string, body: unknown) => Promise<{ status: number; body: unknown }>
  /** Copies text to the clipboard; false when the browser refused. */
  copy: (text: string) => Promise<boolean>
  /** Reads the settings again and redraws (after Reset all and Back up now). */
  reload: () => void
  /** The "This browser" rows: each returns its value and takes a new one. */
  browser: BrowserPrefs
}

export type BrowserPref = { label: string; help: string; choices: { value: string; label: string; disabled?: boolean; title?: string }[]; get: () => string; set: (value: string) => void }
export type BrowserPrefs = BrowserPref[]

const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)
const text = (value: unknown, fallback = '') => (typeof value === 'string' ? value : fallback)
const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

// ---- Reading the reply ----

const optionalNumber = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : undefined)

function parseRow(raw: unknown): SettingRow | null {
  if (!isObject(raw) || typeof raw.id !== 'string' || raw.id === '') return null
  const choices = Array.isArray(raw.choices) ? raw.choices.filter((item): item is string => typeof item === 'string') : undefined
  const row: SettingRow = {
    id: raw.id,
    ref: text(raw.ref),
    group: text(raw.group, 'other'),
    label: text(raw.label, raw.id),
    help: text(raw.help),
    type: text(raw.type, 'text'),
    home: text(raw.home, 'read-only'),
    applies: text(raw.applies),
    default: raw.default ?? null,
    value: raw.value ?? null,
  }
  if (typeof raw.configured === 'boolean') row.configured = raw.configured
  if (typeof raw.isDefault === 'boolean') row.isDefault = raw.isDefault
  if (raw.advanced === true) row.advanced = true
  if (raw.confirm === true) row.confirm = true
  if (raw.restartNeeded === true) row.restartNeeded = true
  if (typeof raw.note === 'string' && raw.note !== '') row.note = raw.note
  if (typeof raw.action === 'string') row.action = raw.action
  const numbers = { min: optionalNumber(raw.min), max: optionalNumber(raw.max), maxItems: optionalNumber(raw.maxItems), minItemLength: optionalNumber(raw.minItemLength), maxItemLength: optionalNumber(raw.maxItemLength), keep: optionalNumber(raw.keep) }
  for (const [key, value] of Object.entries(numbers)) if (value !== undefined) (row as Record<string, unknown>)[key] = value
  if (choices !== undefined && choices.length > 0) row.choices = choices
  return row
}

/** A GET /api/settings reply made safe to use; null when it is not a settings reply. */
export function parseSettings(body: unknown): SettingsData | null {
  if (!isObject(body) || !Array.isArray(body.settings)) return null
  const plugin = isObject(body.plugin) ? body.plugin : {}
  const groups: Group[] = (Array.isArray(body.groups) ? body.groups : []).flatMap(group => (isObject(group) && typeof group.id === 'string' ? [{ id: group.id, label: text(group.label, group.id) }] : []))
  const warnings = (Array.isArray(body.warnings) ? body.warnings : []).flatMap(item => {
    if (typeof item === 'string') return [item]
    if (isObject(item) && typeof item.key === 'string') return [`${item.key}: ${text(item.reason, 'a problem')}`]
    return []
  })
  return {
    plugin: { id: typeof plugin.id === 'string' ? plugin.id : null, optionsEditable: plugin.optionsEditable === true, note: text(plugin.note), reason: text(plugin.reason) },
    groups,
    settings: body.settings.map(parseRow).filter((row): row is SettingRow => row !== null),
    warnings,
    restartNeeded: (Array.isArray(body.restartNeeded) ? body.restartNeeded : []).filter((id): id is string => typeof id === 'string'),
  }
}

// ---- Words ----

/** A value in plain words: on/off, a list joined, "none" for an empty list, "not set" for no value. */
export function formatValue(value: unknown): string {
  if (typeof value === 'boolean') return value ? 'on' : 'off'
  if (value === null || value === undefined) return 'not set'
  if (Array.isArray(value)) return value.length === 0 ? 'none' : value.map(String).join(', ')
  if (typeof value === 'string') return value === '' ? '(empty)' : value
  if (isObject(value)) return JSON.stringify(value)
  return String(value)
}

/** The badge words for a server "applies" value ("now", "next session", "after restart"). */
export const appliesText = (applies: string) => (applies === '' ? '' : `Applies ${applies}`)

const HOMES: Record<string, string> = { config: 'HAL-M config', option: 'Plugin option', 'read-only': 'Read-only' }
export const homeText = (home: string) => HOMES[home] ?? home

/** The range in words, for the hint under a number field. */
export function rangeText(row: SettingRow): string {
  if (row.min !== undefined && row.max !== undefined) return `${row.min} to ${row.max}`
  if (row.min !== undefined) return `${row.min} or more`
  if (row.max !== undefined) return `${row.max} or less`
  return ''
}

/** Rows a person can change: not read-only, not a facts row. */
export const isEditable = (row: SettingRow) => row.home !== 'read-only' && row.type !== 'facts'

/**
 * 0.25.0: a plugin option, whether this page can write it (home option) or not (the server then sends it as read-only, with a
 * note to change it in /config). Facts rows are never plugin options.
 */
export const isPluginRow = (row: SettingRow) => row.home === 'option' || (row.home === 'read-only' && row.type !== 'facts')

/** 0.25.0: whether a row differs from its default (a facts row never does; an option only counts once it is set). */
export function isChanged(row: SettingRow): boolean {
  if (row.type === 'facts' || row.home === 'read-only') return false
  if (row.home === 'option' && row.configured !== true) return false
  return !sameJson(row.value, row.default)
}

/** 0.25.0: the quick filters. Changed, Next session (applies later than now), Plugin options, Read-only. */
export type QuickMode = 'all' | 'changed' | 'next' | 'plugin' | 'readonly'
export const QUICK_MODES: readonly { id: QuickMode; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'changed', label: 'Changed' },
  { id: 'next', label: 'Next session' },
  { id: 'plugin', label: 'Plugin options' },
  { id: 'readonly', label: 'Read-only' },
]

/** Whether a row passes a quick filter. */
export function matchesMode(row: SettingRow, mode: QuickMode): boolean {
  if (mode === 'changed') return isChanged(row)
  if (mode === 'next') return row.applies !== '' && row.applies !== 'now' && row.home !== 'read-only'
  if (mode === 'plugin') return isPluginRow(row)
  if (mode === 'readonly') return !isEditable(row)
  return true
}

/**
 * The rows matching the filter box (name, help, id, group label), case ignored, and (0.25.0) the quick filter; an empty
 * filter and 'all' keep all.
 */
export function filterRows(rows: readonly SettingRow[], groups: readonly Group[], filter: string, mode: QuickMode = 'all'): SettingRow[] {
  const needle = filter.trim().toLowerCase()
  const label = (id: string) => groups.find(group => group.id === id)?.label ?? id
  return rows.filter(row => matchesMode(row, mode) && (needle === '' || [row.label, row.help, row.id, row.note ?? '', label(row.group)].some(part => part.toLowerCase().includes(needle))))
}

/** How many rows each quick filter holds (under the find text). */
export function modeCounts(rows: readonly SettingRow[], groups: readonly Group[], filter: string): Record<QuickMode, number> {
  return Object.fromEntries(QUICK_MODES.map(({ id }) => [id, filterRows(rows, groups, filter, id).length])) as Record<QuickMode, number>
}

/** 0.25.0: a value checked against the other rows it must agree with: the warn length stays below the max length. */
export function crossCheck(row: SettingRow, value: unknown, rows: readonly SettingRow[]): Checked {
  const other = (id: string) => rows.find(item => item.id === id)?.value
  if (row.id === 'guard.warnLength' && typeof value === 'number') {
    const max = other('guard.maxLength')
    if (typeof max === 'number' && value >= max) return { ok: false, reason: `Must stay below Max length (${max}). Allowed ${row.min ?? 0} to ${max - 1}.` }
  }
  if (row.id === 'guard.maxLength' && typeof value === 'number') {
    const warn = other('guard.warnLength')
    if (typeof warn === 'number' && value <= warn) return { ok: false, reason: `Must stay above Warn length (${warn}).` }
  }
  return { ok: true, value }
}

/** Where a number sits on its range, in twentieths (for the track's dot and default tick); null without a range. */
export function rangeStep(row: SettingRow, value: unknown): number | null {
  if (typeof value !== 'number' || row.min === undefined || row.max === undefined || row.max <= row.min) return null
  return Math.round((Math.min(row.max, Math.max(row.min, value)) - row.min) / (row.max - row.min) * 20)
}

/** The changed rows Reset all would put back, as "label: value → default" pairs (config rows only; plugin options stay). */
export function resetDiff(rows: readonly SettingRow[]): { label: string; from: string; to: string }[] {
  return rows.filter(row => row.home === 'config' && isChanged(row)).map(row => ({ label: row.label, from: formatValue(row.value), to: formatValue(row.default) }))
}

// ---- Checking a value before it is sent ----

export type Checked = { ok: true; value: unknown } | { ok: false; reason: string }

const CONTROL = /[\p{Cc}\u2028\u2029]/u

/** The value the field holds, checked against the row's type and range. The server checks again; this only saves the trip. */
export function checkValue(row: SettingRow, raw: string): Checked {
  if (row.type === 'integer' || row.type === 'number') {
    const trimmed = raw.trim()
    const number = trimmed === '' ? Number.NaN : Number(trimmed)
    const range = rangeText(row)
    if (!Number.isFinite(number)) return { ok: false, reason: `Enter a number${range ? ` from ${range}` : ''}.` }
    if (row.type === 'integer' && !Number.isInteger(number)) return { ok: false, reason: `Enter a whole number${range ? ` from ${range}` : ''}.` }
    if ((row.min !== undefined && number < row.min) || (row.max !== undefined && number > row.max)) return { ok: false, reason: `Enter a number from ${range}.` }
    return { ok: true, value: number }
  }
  if (row.type === 'choice') {
    return row.choices === undefined || row.choices.includes(raw) ? { ok: true, value: raw } : { ok: false, reason: `Pick one of ${row.choices.join(', ')}.` }
  }
  const value = raw.trim()
  if (CONTROL.test(value)) return { ok: false, reason: 'Use one line of plain text.' }
  if (Array.from(value).length > 1000) return { ok: false, reason: 'Use at most 1000 characters.' }
  return { ok: true, value }
}

/** One list item, checked against the row's length limits (a words list) and its choices (a pick list). */
export function checkItem(row: SettingRow, raw: string, current: readonly string[]): Checked {
  const item = raw.trim()
  if (item === '') return { ok: false, reason: 'Type a word or phrase first.' }
  if (CONTROL.test(item)) return { ok: false, reason: 'Use one line of plain text.' }
  if (row.choices !== undefined) {
    if (!row.choices.includes(item)) return { ok: false, reason: `Pick one of ${row.choices.join(', ')}.` }
  } else {
    const length = Array.from(item).length
    if (row.minItemLength !== undefined && length < row.minItemLength) return { ok: false, reason: `Use at least ${row.minItemLength} characters.` }
    if (row.maxItemLength !== undefined && length > row.maxItemLength) return { ok: false, reason: `Use at most ${row.maxItemLength} characters.` }
  }
  if (row.type === 'terms' && item.includes(',')) return { ok: false, reason: 'No commas inside one entry.' }
  if (current.some(seen => seen.toLowerCase() === item.toLowerCase())) return { ok: false, reason: 'That one is already in the list.' }
  if (row.maxItems !== undefined && current.length >= row.maxItems) return { ok: false, reason: `The list holds at most ${row.maxItems} entries.` }
  return { ok: true, value: item }
}

/** The line shown when the server accepted a change: "Saved. Applies next session." (the server's own words for when). */
export function savedText(reply: Record<string, unknown>, reset = false): string {
  const applies = text(reply.applies)
  const base = reply.changed === false ? 'Nothing changed.' : reset ? 'Back at the default.' : 'Saved.'
  return `${base}${applies ? ` ${appliesText(applies)}.` : ''}`
}

/** A refusal or failure as one line for the row. */
export function failureText(status: number, body: unknown): string {
  const error = isObject(body) && typeof body.error === 'string' ? body.error : ''
  if (status === 0) return error || 'The server did not answer.'
  return error || `The server answered ${status}.`
}

// ---- Read-only facts ----

/** A facts value as lines: a list of text as one line, an object as "name: value" lines, text as is. */
export function factLines(value: unknown, prefix = ''): string[] {
  if (Array.isArray(value)) return [`${prefix}${value.length === 0 ? 'none' : value.map(String).join(', ')}`]
  if (isObject(value)) return Object.entries(value).flatMap(([key, inner]) => (isObject(inner) ? factLines(inner, `${prefix}${key} · `) : [`${prefix}${key}: ${formatValue(inner)}`]))
  return [`${prefix}${formatValue(value)}`]
}

// ---- Setup and backups (UI.3) ----

export const SETUP_COMMANDS: readonly { command: string; what: string }[] = [
  { command: `/${commandName('setup')}`, what: 'Installs or repairs the engine, the model and the wrapper.' },
  { command: `/${commandName('embed')}`, what: 'Turns on meaning search and builds the vectors.' },
  { command: `/${commandName('tags')}`, what: 'Reviews and tidies the tag vocabulary.' },
  { command: `/${commandName('knowledge')}`, what: 'Extracts facts and preferences from memories.' },
]

/** Said once under the list: the 0.37 command names stay as aliases. */
export const OLD_COMMANDS_NOTE = `The old names (/${oldCommandName('setup')} and the rest) still work.`

type SetupFacts = {
  engine?: { installed?: boolean; build?: string | null; expected?: string; current?: boolean }
  embeddings?: { marker?: boolean; modelFiles?: number; modelFilesExpected?: number; modelReady?: boolean }
  wrapper?: boolean
  bun?: string
}

/** The setup status as short lines: what is installed and what is missing. */
export function setupLines(value: unknown): string[] {
  if (!isObject(value)) return []
  const facts = value as SetupFacts
  const lines: string[] = []
  const engine = facts.engine
  if (engine !== undefined) {
    lines.push(engine.installed !== true ? 'Engine: not installed.' : engine.current === true ? `Engine: installed, build ${text(engine.build)} (current).` : `Engine: installed, build ${text(engine.build, 'unknown')}; this plugin expects ${text(engine.expected, 'a newer one')}.`)
  }
  const embeddings = facts.embeddings
  if (embeddings !== undefined) {
    lines.push(`Model files: ${embeddings.modelFiles ?? 0} of ${embeddings.modelFilesExpected ?? 0} present${embeddings.modelReady === true ? ' (ready)' : ''}.`)
    lines.push(`Embeddings marker: ${embeddings.marker === true ? 'present' : 'absent'}.`)
  }
  if (typeof facts.wrapper === 'boolean') lines.push(`MCP wrapper for outside agents: ${facts.wrapper ? 'present' : 'missing'}.`)
  if (typeof facts.bun === 'string') lines.push(`Bun ${facts.bun}.`)
  return lines
}

export type BackupInfo = { name: string; size: number; date: string }

export function parseBackups(value: unknown): BackupInfo[] {
  if (!Array.isArray(value)) return []
  return value.flatMap(item => (isObject(item) && typeof item.name === 'string' ? [{ name: item.name, size: optionalNumber(item.size) ?? 0, date: text(item.date) }] : []))
}

/** An ISO date as "2026-10-25 14:03" (UTC); anything else as is. */
export function dateText(iso: string): string {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(iso) ? `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC` : iso
}
