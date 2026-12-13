// The Settings page as the approved mockup draws it: tabs, collapsible sections, staged edits with a sticky Save bar.
//
// Every edit is staged here (view.edits) and nothing is written until Save changes, which sends them together to
// POST /api/settings/batch. The per-row "Reset to default" and the section, tab and all-settings resets stage nothing: they
// ask the server (POST /api/settings/reset) after a confirm that lists what goes back. Server text is only ever
// textContent; every style is a class in ui/style.css (the CSP refuses inline styles).
import {
  type Checked,
  checkItem,
  checkValue,
  crossCheck,
  dateText,
  failureText,
  formatValue,
  isChanged,
  isEditable,
  isPluginRow,
  OLD_COMMANDS_NOTE,
  parseBackups,
  rangeText,
  type SettingRow,
  type SettingsData,
  type SettingsHost,
  SETUP_COMMANDS,
  setupLines,
  factLines,
  matchesMode,
  type QuickMode,
} from './settings'
import { bytes } from './health'

const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

function h<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, content?: string) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (content !== undefined) node.textContent = content
  return node
}

function btn(label: string, className: string, onClick: () => void, title?: string) {
  const node = h('button', className, label)
  node.type = 'button'
  if (title) node.title = title
  node.addEventListener('click', onClick)
  return node
}

let ids = 0
const uid = (prefix: string) => `${prefix}-${++ids}`

// ---- The tabs: the server's groups, laid out as the mockup groups them ----

export type TabId = 'saving' | 'recall' | 'storage' | 'map' | 'tools' | 'mcp' | 'plugin'

type TabDef = { id: TabId; label: string; groups: string[] }

/** The tabs in order; `mcp` shows only in server mode. A group the server adds later lands in "Plugin and browser". */
export const TABS: readonly TabDef[] = [
  { id: 'saving', label: 'Saving', groups: ['guard', 'tags', 'expiry'] },
  { id: 'recall', label: 'Recall', groups: ['recall'] },
  { id: 'storage', label: 'Storage', groups: ['storage'] },
  { id: 'map', label: 'Map', groups: ['map'] },
  { id: 'tools', label: 'Tools', groups: ['tools'] },
  { id: 'mcp', label: 'MCP connection', groups: [] },
  { id: 'plugin', label: 'Plugin and browser', groups: ['other', 'setup'] },
]

/** One line under each section title, for the groups the server names today. */
const NOTES: Record<string, string> = {
  guard: 'Every save is checked first. Secrets, empty text and over-length text are always refused.',
  tags: 'How many tags a memory keeps, and when a new tag joins the vocabulary.',
  expiry: 'When project-state notes stop being recalled.',
  recall: 'How a recall looks things up and ranks what it finds.',
  storage: 'Where the log rolls over, where memories live and how many backups stay.',
  map: 'How the map turns your projects into bodies and links.',
  tools: 'Switching a tool off removes it and its rules from the next session, so Claude is never told to call a missing tool.',
  other: 'Stored by Claude Code. Change them with /config; they apply after the plugin reloads.',
  setup: 'What the setup command installed. Run that command to install or repair.',
}

export type Section = { key: string; title: string; note: string; rows: SettingRow[]; kind?: 'setup' | 'backups' | 'browser' }

export type Draft = { value: unknown; ok: boolean; reason: string; confirm: string }

export type PageView = {
  data: SettingsData | null
  tab: TabId
  filter: string
  mode: QuickMode
  /** Staged edits by setting id. */
  edits: Map<string, Draft>
  /** Section keys folded shut. */
  closed: Set<string>
  /** The "Saved …" line after a save or a reset (kept across the reload). */
  notice: string
  busy: boolean
  copied: string
  backup: { text: string; error: boolean; list: { name: string; size: number; date: string }[] | null }
  pendingOpen: boolean
  dialog: null | { kind: 'section' | 'tab' | 'all'; title: string; ids: string[] }
  dialogText: string
  dialogMsg: string
  saveMsg: string
  serverMode: boolean
  /** Redraws the whole page (set by the page that owns the view). */
  redraw: () => void
  /** Draws the MCP tab body (server mode). */
  mcp: () => HTMLElement
  /** Called after any edit, so the bar, counts and dots follow. */
  touched: () => void
}

export function newPageView(): PageView {
  return { data: null, tab: 'saving', filter: '', mode: 'all', edits: new Map(), closed: new Set(), notice: '', busy: false, copied: '', backup: { text: '', error: false, list: null }, pendingOpen: false, dialog: null, dialogText: '', dialogMsg: '', saveMsg: '', serverMode: false, redraw: () => {}, mcp: () => h('div'), touched: () => {} }
}

/** The tabs this view shows (MCP only in server mode). */
export const visibleTabs = (view: PageView) => TABS.filter(tab => tab.id !== 'mcp' || view.serverMode)

const knownGroup = (data: SettingsData, id: string) => data.groups.some(group => group.id === id)

/** The rows of one tab (a group the server names that no tab claims goes to the last tab). */
export function tabRows(view: PageView, tab: TabDef): SettingRow[] {
  const data = view.data
  if (data === null) return []
  if (tab.id === 'mcp') return []
  return data.settings.filter(row => {
    if (tab.groups.includes(row.group)) return true
    const claimed = TABS.some(other => other.groups.includes(row.group))
    return tab.id === 'plugin' && (!claimed || !knownGroup(data, row.group))
  })
}

const draftOf = (view: PageView, row: SettingRow) => (view.edits.has(row.id) ? view.edits.get(row.id)!.value : row.value)
const isDirty = (view: PageView, id: string) => view.edits.has(id)

/** The rows with the staged values laid over them: what the cross-checks must see. */
const withDrafts = (view: PageView): SettingRow[] => (view.data?.settings ?? []).map(row => (view.edits.has(row.id) ? { ...row, value: view.edits.get(row.id)!.value } : row))

/** Whether the row, as staged, differs from its default (a facts or read-only row never does). */
function changedNow(view: PageView, row: SettingRow) {
  if (!isEditable(row)) return false
  if (view.edits.has(row.id)) return !same(view.edits.get(row.id)!.value, row.default)
  return isChanged(row)
}

const GROUP_ORDER = ['guard', 'tags', 'expiry', 'recall', 'storage', 'map', 'tools', 'other', 'setup']

/** The sections of the tab after the filter and the quick mode. */
export function sectionsOf(view: PageView, tab: TabDef): Section[] {
  const data = view.data
  if (data === null) return []
  const needle = view.filter.trim().toLowerCase()
  const label = (id: string) => data.groups.find(group => group.id === id)?.label ?? id
  const keep = (row: SettingRow) => matchesMode(row, view.mode) && (needle === '' || [row.label, row.help, row.id, row.note ?? '', label(row.group)].some(part => part.toLowerCase().includes(needle)))
  const rows = tabRows(view, tab).filter(keep)
  const out: Section[] = []
  const order = [...new Set([...GROUP_ORDER.filter(id => tab.groups.includes(id)), ...rows.map(row => row.group)])]
  for (const group of order) {
    const inGroup = rows.filter(row => row.group === group)
    if (inGroup.length === 0) continue
    const title = label(group)
    if (group === 'setup') {
      const status = inGroup.filter(row => row.id !== 'setup.backups')
      if (status.length > 0) out.push({ key: `${tab.id}:setup`, title: 'Setup', note: NOTES.setup!, rows: status, kind: 'setup' })
      continue
    }
    const plain = inGroup.filter(row => row.advanced !== true)
    const advanced = inGroup.filter(row => row.advanced === true)
    if (plain.length > 0) out.push({ key: `${tab.id}:${group}`, title, note: NOTES[group] ?? '', rows: plain })
    if (advanced.length > 0) out.push({ key: `${tab.id}:${group}:advanced`, title: `${title} (advanced)`, note: 'Rarely needed; the defaults suit most stores.', rows: advanced })
  }
  // Backups (a setup row) sit with Storage, as the mockup has them.
  if (tab.id === 'storage') {
    const backups = data.settings.find(row => row.id === 'setup.backups')
    if (backups !== undefined && keep(backups)) out.push({ key: 'storage:backups', title: 'Backups', note: 'Copies of the store.', rows: [backups], kind: 'backups' })
  }
  if (tab.id === 'plugin' && view.filter.trim() === '' && view.mode === 'all') out.push({ key: 'plugin:browser', title: 'This browser', note: 'Saved in this browser only, and applied at once.', rows: [], kind: 'browser' })
  return out
}

/** How many rows each tab holds, for its count. */
function tabCount(view: PageView, tab: TabDef): number {
  if (tab.id === 'mcp') return 0
  const n = tabRows(view, tab).filter(row => row.id !== 'setup.backups').length + (tab.id === 'storage' && view.data?.settings.some(row => row.id === 'setup.backups') ? 1 : 0)
  return n
}

// ---- One row ----

type Refs = { box: HTMLElement; meta: HTMLElement; err: HTMLElement; reset: HTMLButtonElement; changed: HTMLElement; sync: () => void }

/** The "applies" pill words: only a later one is shown (the default "now" says nothing). */
const laterText = (row: SettingRow) => (row.applies !== '' && row.applies !== 'now' && row.home !== 'read-only' ? `Applies ${row.applies}` : '')

function metaText(row: SettingRow): string {
  const unit = ''
  if (row.type === 'integer' || row.type === 'number') {
    const range = rangeText(row)
    return `Default ${formatValue(row.default)}${range ? ` · ${range}` : ''}${unit}`
  }
  return `Default ${formatValue(row.default)}`
}

/** Stages a new value for a row (or drops the edit when it is the saved value again). */
function stage(view: PageView, row: SettingRow, value: unknown, checked: Checked) {
  if (same(value, row.value) && view.edits.get(row.id)?.confirm === undefined) view.edits.delete(row.id)
  else view.edits.set(row.id, { value, ok: checked.ok, reason: checked.ok ? '' : checked.reason, confirm: view.edits.get(row.id)?.confirm ?? '' })
  view.saveMsg = ''
  view.notice = ''
}

function checkRow(view: PageView, row: SettingRow, raw: string): Checked {
  const checked = checkValue(row, raw)
  return checked.ok ? crossCheck(row, checked.value, withDrafts(view)) : checked
}

function numberControl(view: PageView, row: SettingRow, refs: () => Refs): HTMLElement[] {
  const wrap = h('div', 'st-numline')
  const input = h('input', 'st-num')
  input.type = 'number'
  input.setAttribute('aria-label', row.label)
  if (row.min !== undefined) input.min = String(row.min)
  if (row.max !== undefined) input.max = String(row.max)
  const step = row.type === 'integer' ? 1 : row.min !== undefined && row.max !== undefined && row.max - row.min <= 2 ? 0.01 : 0.05
  input.step = String(step)
  const show = () => {
    const value = draftOf(view, row)
    input.value = value === null || value === undefined ? '' : String(value)
    if (slider) slider.value = input.value
  }
  let slider: HTMLInputElement | null = null
  if (row.min !== undefined && row.max !== undefined) {
    slider = h('input', 'st-range')
    slider.type = 'range'
    slider.min = String(row.min)
    slider.max = String(row.max)
    slider.step = String(step)
    slider.setAttribute('aria-label', `${row.label} slider`)
  }
  show()
  const onValue = (raw: string, from: HTMLInputElement) => {
    const checked = raw === '' ? ({ ok: false, reason: `Enter a number${rangeText(row) ? ` from ${rangeText(row)}` : ''}.` } as Checked) : checkRow(view, row, raw)
    const value = checked.ok ? checked.value : raw === '' ? '' : Number(raw)
    stage(view, row, value, checked)
    if (from !== input) input.value = raw
    else if (slider && raw !== '') slider.value = raw
    refs().sync()
    view.touched()
  }
  input.addEventListener('input', () => onValue(input.value, input))
  slider?.addEventListener('input', () => onValue(slider!.value, slider!))
  wrap.append(input)
  if (slider) wrap.append(slider)
  return [wrap]
}

function switchControl(view: PageView, row: SettingRow, refs: () => Refs): HTMLElement[] {
  const wrap = h('div', 'st-switchline')
  const sw = h('button', 'st-switch')
  sw.type = 'button'
  sw.setAttribute('role', 'switch')
  sw.setAttribute('aria-label', row.label)
  sw.append(h('span', 'st-knob'))
  const word = h('span', 'st-onword')
  const show = () => {
    const on = draftOf(view, row) === true
    sw.setAttribute('aria-checked', String(on))
    word.textContent = on ? 'On' : 'Off'
  }
  show()
  sw.addEventListener('click', () => {
    stage(view, row, draftOf(view, row) !== true, { ok: true, value: null })
    show()
    refs().sync()
    view.touched()
  })
  wrap.append(sw, word)
  return [wrap]
}

function choiceControl(view: PageView, row: SettingRow, refs: () => Refs): HTMLElement[] {
  const choices = row.choices ?? []
  const group = h('div', 'st-seg')
  group.setAttribute('role', 'group')
  group.setAttribute('aria-label', row.label)
  const buttons = choices.map(choice => {
    const b = h('button', 'st-seg-btn', choice)
    b.type = 'button'
    b.addEventListener('click', () => {
      stage(view, row, choice, { ok: true, value: choice })
      paint()
      refs().sync()
      view.touched()
    })
    return b
  })
  const paint = () => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(choices[i] === draftOf(view, row))))
  paint()
  group.append(...buttons)
  return [group]
}

function textControl(view: PageView, row: SettingRow, refs: () => Refs): HTMLElement[] {
  const input = h('input', 'st-text')
  input.type = 'text'
  input.setAttribute('aria-label', row.label)
  input.value = String(draftOf(view, row) ?? '')
  input.addEventListener('input', () => {
    const checked = checkValue(row, input.value)
    stage(view, row, checked.ok ? checked.value : input.value, checked)
    refs().sync()
    view.touched()
  })
  return [input]
}

function listControl(view: PageView, row: SettingRow, refs: () => Refs): HTMLElement[] {
  const current = () => (Array.isArray(draftOf(view, row)) ? (draftOf(view, row) as unknown[]).map(String) : [])
  const entries = h('div', 'st-entries')
  const draw = () => {
    entries.replaceChildren(
      ...current().map(item => {
        const chip = h('span', 'st-entry')
        chip.append(item)
        const remove = h('button', 'st-entry-x', '×')
        remove.type = 'button'
        remove.setAttribute('aria-label', `Remove ${item}`)
        remove.addEventListener('click', () => {
          stage(view, row, current().filter(other => other !== item), { ok: true, value: null })
          draw()
          refs().sync()
          view.touched()
        })
        chip.append(remove)
        return chip
      }),
    )
  }
  draw()
  const line = h('div', 'st-addline')
  const input = h('input', 'st-text')
  input.type = 'text'
  input.setAttribute('aria-label', 'Add a word or phrase')
  input.placeholder = 'Add a word or phrase'
  const message = h('div', 'st-err')
  message.setAttribute('role', 'alert')
  message.hidden = true
  const add = btn('Add', 'st-btn', () => {
    const checked = checkItem(row, input.value, current())
    if (!checked.ok) {
      message.textContent = checked.reason
      message.hidden = false
      return
    }
    message.hidden = true
    stage(view, row, [...current(), String(checked.value)], { ok: true, value: null })
    input.value = ''
    draw()
    refs().sync()
    view.touched()
  })
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault()
      add.click()
    }
  })
  line.append(input, add)
  return [entries, line, message]
}

/** A pick list with fixed choices (the tool list): every choice a chip, on or off. */
function chipsControl(view: PageView, row: SettingRow, refs: () => Refs): HTMLElement[] {
  const wrap = h('div', 'st-chips')
  const current = () => (Array.isArray(draftOf(view, row)) ? (draftOf(view, row) as unknown[]).map(String) : [])
  const paint = () => {
    wrap.replaceChildren(
      ...(row.choices ?? []).map(choice => {
        const on = current().includes(choice)
        const chip = h('button', 'st-chip', choice)
        chip.type = 'button'
        chip.setAttribute('aria-pressed', String(on))
        chip.addEventListener('click', () => {
          const next = on ? current().filter(item => item !== choice) : [...current(), choice]
          stage(view, row, (row.choices ?? []).filter(item => next.includes(item)), { ok: true, value: null })
          paint()
          refs().sync()
          view.touched()
        })
        return chip
      }),
    )
  }
  paint()
  return [wrap]
}

function lockedControl(view: PageView, row: SettingRow, host: SettingsHost): HTMLElement[] {
  const line = h('div', 'st-lockline')
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  icon.setAttribute('width', '14')
  icon.setAttribute('height', '14')
  icon.setAttribute('viewBox', '0 0 16 16')
  icon.setAttribute('fill', 'none')
  icon.setAttribute('stroke', 'currentColor')
  icon.setAttribute('stroke-width', '1.5')
  icon.setAttribute('stroke-linecap', 'round')
  icon.setAttribute('aria-hidden', 'true')
  icon.classList.add('st-lock')
  const body = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
  for (const [k, v] of Object.entries({ x: '3', y: '7', width: '10', height: '7', rx: '2' })) body.setAttribute(k, v)
  const shackle = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  shackle.setAttribute('d', 'M5.5 7V5a2.5 2.5 0 015 0v2')
  icon.append(body, shackle)
  line.append(icon, h('code', 'st-code', formatValue(row.value)))
  if (isPluginRow(row)) {
    const copy = btn(view.copied === '/config' ? 'Copied' : 'Copy /config', 'st-btn small', () => {
      void (async () => {
        const ok = await host.copy('/config')
        copy.textContent = ok ? 'Copied' : 'Copy failed'
        view.copied = ok ? '/config' : ''
      })()
    })
    line.append(copy)
  }
  return [line]
}

/** One setting row; `confirm` rows (memoryDir, scope) ask for the new value typed again once it is edited. */
export function settingRow(view: PageView, row: SettingRow, host: SettingsHost): HTMLElement {
  const box = h('div', 'st-row')
  box.dataset.id = row.id
  const about = h('div', 'st-about')
  const head = h('div', 'st-head')
  head.append(h('span', 'st-name', row.label))
  const changed = h('span', 'st-pill', 'Changed')
  head.append(changed)
  const later = laterText(row)
  if (later !== '') head.append(h('span', 'st-pill is-amber', later))
  if (row.restartNeeded === true) head.append(h('span', 'st-pill is-amber', 'Restart needed'))
  about.append(head)
  if (row.help !== '') about.append(h('p', 'st-help', row.help))
  if (row.note !== undefined && row.note !== '' && !(row.home === 'read-only' && isPluginRow(row))) about.append(h('p', 'st-help', row.note))
  about.append(h('div', 'st-id', row.id))
  box.append(about)

  if (row.type === 'facts') {
    const facts = h('div', 'st-facts')
    for (const line of factLines(row.value)) facts.append(h('p', 'st-fact', line))
    if (facts.childElementCount === 0) facts.append(h('p', 'st-fact', formatValue(row.value)))
    box.append(facts)
    return box
  }

  const control = h('div', 'st-control')
  const err = h('div', 'st-err')
  err.setAttribute('role', 'alert')
  const meta = h('div', 'st-meta')
  const metaLabel = h('span', undefined, metaText(row))
  const reset = h('button', 'st-link', 'Reset to default')
  reset.type = 'button'
  meta.append(metaLabel, reset)
  const confirmBox = h('label', 'st-confirm')
  const confirmInput = h('input', 'st-text')
  confirmInput.type = 'text'
  if (row.confirm === true) confirmBox.append(h('span', undefined, 'Type the new value again to confirm'), confirmInput)
  confirmBox.hidden = true

  const refs = (): Refs => ({ box, meta, err, reset, changed, sync })
  const sync = () => {
    const draft = view.edits.get(row.id)
    const dirty = draft !== undefined
    const isNow = changedNow(view, row)
    box.classList.toggle('is-changed', isNow)
    box.classList.toggle('is-dirty', dirty)
    changed.hidden = !isNow
    reset.hidden = !isNow
    const bad = dirty && !draft!.ok
    err.textContent = bad ? draft!.reason : ''
    err.hidden = !bad
    box.classList.toggle('is-bad', bad)
    confirmBox.hidden = !(row.confirm === true && dirty)
  }
  confirmInput.addEventListener('input', () => {
    const draft = view.edits.get(row.id)
    if (draft !== undefined) draft.confirm = confirmInput.value
    view.touched()
  })

  let parts: HTMLElement[]
  if (!isEditable(row)) parts = lockedControl(view, row, host)
  else if (row.type === 'integer' || row.type === 'number') parts = numberControl(view, row, refs)
  else if (row.type === 'boolean') parts = switchControl(view, row, refs)
  else if (row.type === 'choice' && (row.choices?.length ?? 0) <= 4 && row.confirm !== true) parts = choiceControl(view, row, refs)
  else if (row.type === 'choice') {
    const select = h('select', 'st-select')
    select.setAttribute('aria-label', row.label)
    for (const choice of row.choices ?? []) select.append(Object.assign(h('option', undefined, choice), { value: choice }))
    select.value = String(draftOf(view, row) ?? '')
    select.addEventListener('change', () => {
      stage(view, row, select.value, { ok: true, value: null })
      sync()
      view.touched()
    })
    parts = [select]
  } else if (row.type === 'pick' && row.choices !== undefined) parts = chipsControl(view, row, refs)
  else if (row.type === 'words' || row.type === 'terms' || row.type === 'pick') parts = listControl(view, row, refs)
  else parts = textControl(view, row, refs)

  const limits = row.type === 'words' && row.maxItems !== undefined ? `Up to ${row.maxItems} entries, ${row.minItemLength ?? 1} to ${row.maxItemLength ?? 80} characters each. Plain text, not patterns.` : ''
  if (limits !== '') metaLabel.textContent = limits

  reset.addEventListener('click', () => {
    if (row.confirm === true || row.home === 'option') {
      // These need the default typed again, or go through the plugin CLI: the server resets them, then the page loads again.
      void resetIds(view, host, [row.id], 'Back at the default.', row.confirm === true ? String(row.default ?? '') : undefined)
      return
    }
    if (same(row.default, row.value)) view.edits.delete(row.id)
    else view.edits.set(row.id, { value: row.default, ok: true, reason: '', confirm: '' })
    view.redraw()
    view.touched()
  })

  control.append(...parts, confirmBox, err, meta)
  if (!isEditable(row)) meta.hidden = row.type !== 'facts' && !isPluginRow(row) ? false : true
  box.append(control)
  sync()
  return box
}

// ---- Resets (the server writes; the page reloads) ----

/** Sends one reset to the server; on success the page loads again. `confirm` is the default typed again (memoryDir, scope). */
export async function resetIds(view: PageView, host: SettingsHost, idsToReset: string[], done: string, confirm?: string, all = false): Promise<boolean> {
  if (view.busy) return false
  view.busy = true
  try {
    const body = all ? { all: true, confirm: 'reset' } : idsToReset.length === 1 && confirm !== undefined ? { id: idsToReset[0], confirm } : idsToReset.length === 1 ? { id: idsToReset[0] } : { ids: idsToReset }
    const reply = await host.post('/api/settings/reset', body)
    if (reply.status >= 200 && reply.status < 300 && isObject(reply.body) && reply.body.ok === true) {
      view.notice = done
      for (const id of idsToReset) view.edits.delete(id)
      if (all) view.edits.clear()
      view.dialog = null
      view.busy = false
      host.reload()
      return true
    }
    view.dialogMsg = failureText(reply.status, reply.body)
  } catch (err) {
    view.dialogMsg = `The request failed: ${err instanceof Error ? err.message : String(err)}`
  }
  view.busy = false
  view.redraw()
  return false
}

// ---- Sections ----

function backupsBody(view: PageView, host: SettingsHost, row: SettingRow): HTMLElement {
  const body = h('div', 'st-wide')
  const top = h('div', 'st-backline')
  const note = h('p', view.backup.error ? 'st-err' : 'st-status', view.backup.text)
  note.hidden = view.backup.text === ''
  const list = h('ul', 'st-list')
  const drawList = () => {
    const shown = view.backup.list ?? parseBackups(row.value)
    list.replaceChildren(
      ...(shown.length === 0
        ? [h('li', 'st-li', 'No backups yet.')]
        : shown.map(item => {
            const li = h('li', 'st-li mono')
            li.append(h('span', 'st-grow', item.name), h('span', 'st-muted', bytes(item.size)), h('span', 'st-muted', dateText(item.date)))
            return li
          })),
    )
  }
  drawList()
  const now = btn('Back up now', 'st-primary', () => {
    if (view.busy) return
    view.busy = true
    now.disabled = true
    note.textContent = 'Backing up…'
    note.className = 'st-status'
    note.hidden = false
    void (async () => {
      try {
        const reply = await host.post('/api/backup', {})
        if (reply.status >= 200 && reply.status < 300 && isObject(reply.body) && reply.body.ok === true) {
          view.backup = { text: `Backed up as ${String(reply.body.name)} (${bytes(typeof reply.body.size === 'number' ? reply.body.size : 0)}).`, error: false, list: parseBackups(reply.body.backups) }
        } else view.backup = { text: failureText(reply.status, reply.body), error: true, list: view.backup.list }
      } catch (err) {
        view.backup = { text: `The request failed: ${err instanceof Error ? err.message : String(err)}`, error: true, list: view.backup.list }
      } finally {
        view.busy = false
        now.disabled = false
      }
      note.textContent = view.backup.text
      note.className = view.backup.error ? 'st-err' : 'st-status'
      note.hidden = false
      drawList()
    })()
  })
  top.append(now, h('span', 'st-muted', row.keep !== undefined ? `The newest ${row.keep} are kept.` : ''))
  body.append(top, note, list)
  return body
}

function setupBody(view: PageView, host: SettingsHost, rows: SettingRow[]): HTMLElement[] {
  const out: HTMLElement[] = []
  const status = rows.find(row => row.id === 'setup.status')
  if (status !== undefined) {
    const box = h('div', 'st-row st-block')
    const lines = setupLines(status.value)
    box.append(h('div', 'st-name', status.label))
    for (const line of lines.length > 0 ? lines : ['No setup status was reported.']) box.append(h('p', 'st-fact', line))
    box.append(h('p', 'st-help', 'These buttons copy a command. Paste it into Claude Code to run it; this page never runs setup or rebuilds vectors.'))
    const list = h('ul', 'st-list')
    for (const item of SETUP_COMMANDS) {
      const li = h('li', 'st-li')
      const copy = btn(view.copied === item.command ? 'Copied' : 'Copy', 'st-btn small', () => {
        void (async () => {
          const ok = await host.copy(item.command)
          copy.textContent = ok ? 'Copied' : 'Copy failed: select the command and copy it'
          view.copied = ok ? item.command : ''
        })()
      }, `Copy ${item.command}`)
      li.append(h('code', 'st-cmd', item.command), h('span', 'st-grow st-muted', item.what), copy)
      list.append(li)
    }
    box.append(list, h('p', 'st-help', OLD_COMMANDS_NOTE))
    out.push(box)
  }
  for (const row of rows.filter(item => item !== status)) out.push(settingRow(view, row, host))
  return out
}

function browserBody(host: SettingsHost): HTMLElement[] {
  return host.browser.map(pref => {
    const box = h('div', 'st-row')
    const about = h('div', 'st-about')
    const head = h('div', 'st-head')
    head.append(h('span', 'st-name', pref.label), h('span', 'st-pill is-soft', 'This browser'))
    about.append(head, h('p', 'st-help', pref.help))
    const group = h('div', 'st-seg')
    group.setAttribute('role', 'group')
    group.setAttribute('aria-label', pref.label)
    const buttons = pref.choices.map(choice => {
      const b = h('button', 'st-seg-btn', choice.label)
      b.type = 'button'
      if (choice.disabled === true) b.disabled = true
      if (choice.title) b.title = choice.title
      b.addEventListener('click', () => {
        if (choice.disabled === true) return
        pref.set(choice.value)
        paint()
      })
      return b
    })
    const paint = () => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(pref.choices[i]!.value === pref.get())))
    paint()
    group.append(...buttons)
    const control = h('div', 'st-control')
    control.append(group)
    box.append(about, control)
    return box
  })
}

function drawSection(view: PageView, host: SettingsHost, section: Section): HTMLElement {
  const card = h('section', 'st-card')
  card.dataset.section = section.key
  const open = !view.closed.has(section.key)
  const changedRows = section.rows.filter(row => changedNow(view, row) && row.home === 'config')
  const head = h('div', open ? 'st-sec-head is-open' : 'st-sec-head')
  const title = h('h2', 'st-sec-title')
  const toggle = h('button', 'st-sec-btn')
  toggle.type = 'button'
  toggle.setAttribute('aria-expanded', String(open))
  const words = h('span', 'st-sec-words')
  const line = h('span', 'st-sec-line')
  line.append(h('span', 'st-sec-name', section.title))
  const count = section.kind === 'browser' ? host.browser.length : section.rows.length
  line.append(h('span', 'st-sec-count', `${count} ${count === 1 ? 'setting' : 'settings'}`))
  const changedCount = section.rows.filter(row => changedNow(view, row)).length
  if (changedCount > 0) line.append(h('span', 'st-pill', `${changedCount} changed`))
  words.append(line)
  if (section.note !== '') words.append(h('span', 'st-sec-note', section.note))
  const chev = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  chev.setAttribute('width', '20')
  chev.setAttribute('height', '20')
  chev.setAttribute('viewBox', '0 0 20 20')
  chev.setAttribute('fill', 'none')
  chev.setAttribute('stroke', 'currentColor')
  chev.setAttribute('stroke-width', '2')
  chev.setAttribute('stroke-linecap', 'round')
  chev.setAttribute('stroke-linejoin', 'round')
  chev.setAttribute('aria-hidden', 'true')
  chev.classList.add('st-chev')
  const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  arrow.setAttribute('d', 'M5 8l5 5 5-5')
  chev.append(arrow)
  toggle.append(words, chev)
  toggle.addEventListener('click', () => {
    if (open) view.closed.add(section.key)
    else view.closed.delete(section.key)
    view.redraw()
  })
  title.append(toggle)
  const resetIdsList = changedRows.filter(row => row.confirm !== true).map(row => row.id)
  const resetBtn = btn('Default settings', 'st-danger-btn', () => {
    view.dialog = { kind: 'section', title: section.title, ids: resetIdsList }
    view.dialogText = ''
    view.dialogMsg = ''
    view.redraw()
  })
  resetBtn.disabled = resetIdsList.length === 0
  head.append(title, resetBtn)
  card.append(head)
  if (!open) return card
  if (section.kind === 'backups') card.append(backupsBody(view, host, section.rows[0]!))
  else if (section.kind === 'setup') card.append(...setupBody(view, host, section.rows))
  else if (section.kind === 'browser') card.append(...browserBody(host))
  else for (const row of section.rows) card.append(settingRow(view, row, host))
  return card
}

// ---- The bar, the pending panel and the dialog ----

const labelOf = (view: PageView, id: string) => view.data?.settings.find(row => row.id === id)?.label ?? id
const fmt = (value: unknown) => formatValue(value)

export const dirtyIds = (view: PageView) => [...view.edits.keys()]

/** Saves the staged edits together; a refusal keeps them all and says which setting was refused. */
export async function saveAll(view: PageView, host: SettingsHost): Promise<void> {
  if (view.busy || view.edits.size === 0) return
  const bad = [...view.edits.entries()].find(([, draft]) => !draft.ok)
  if (bad !== undefined) return
  view.busy = true
  view.saveMsg = 'Saving…'
  view.touched()
  const rows = view.data?.settings ?? []
  const count = view.edits.size
  try {
    const changes = [...view.edits.entries()].map(([id, draft]) => {
      const row = rows.find(item => item.id === id)
      return { id, value: draft.value, ...(row?.confirm === true ? { confirm: draft.confirm.trim() } : {}) }
    })
    const reply = await host.post('/api/settings/batch', { changes })
    if (reply.status >= 200 && reply.status < 300 && isObject(reply.body) && reply.body.ok === true) {
      view.notice = `Saved ${count} ${count === 1 ? 'setting' : 'settings'} together.`
      view.edits.clear()
      view.saveMsg = ''
      view.busy = false
      host.reload()
      return
    }
    view.saveMsg = failureText(reply.status, reply.body)
  } catch (err) {
    view.saveMsg = `The request failed: ${err instanceof Error ? err.message : String(err)}`
  }
  view.busy = false
  view.touched()
}

export function drawBar(bar: HTMLElement, view: PageView, host: SettingsHost) {
  const n = view.edits.size
  bar.hidden = n === 0
  if (n === 0) return bar.replaceChildren()
  const bad = [...view.edits.entries()].filter(([, draft]) => !draft.ok)
  const needConfirm = [...view.edits.entries()].filter(([id, draft]) => view.data?.settings.find(row => row.id === id)?.confirm === true && draft.confirm.trim() === '')
  const text = h('span', 'st-bar-text')
  text.append(h('b', undefined, `${n} unsaved`), ' ')
  text.append(h('span', 'st-muted', view.saveMsg !== '' ? view.saveMsg : bad.length > 0 ? 'Fix the highlighted values before saving.' : needConfirm.length > 0 ? 'Type the new value again where asked.' : 'Nothing is written until you save.'))
  const discard = btn('Discard', 'st-btn', () => {
    view.edits.clear()
    view.saveMsg = ''
    view.redraw()
    view.touched()
  })
  const save = btn('Save changes', 'st-primary', () => void saveAll(view, host))
  save.disabled = bad.length > 0 || needConfirm.length > 0 || view.busy
  bar.replaceChildren(text, discard, save)
}

function drawPending(view: PageView): HTMLElement {
  const pop = h('div', 'st-pop st-pending')
  pop.setAttribute('role', 'dialog')
  pop.setAttribute('aria-label', 'Pending changes')
  if (view.edits.size === 0) pop.append(h('p', 'st-help', 'Nothing yet. Edit a value and it appears here, old value to new, before anything is written.'))
  for (const [id, draft] of view.edits) {
    const row = view.data?.settings.find(item => item.id === id)
    const line = h('div', 'st-pend')
    const words = h('div')
    words.append(h('div', 'st-pend-name', labelOf(view, id)), h('div', 'st-pend-diff mono', `${fmt(row?.value)} → ${fmt(draft.value)}`))
    line.append(words, btn('Revert', 'st-link', () => {
      view.edits.delete(id)
      view.redraw()
      view.touched()
    }))
    pop.append(line)
  }
  return pop
}

function drawDialog(view: PageView, host: SettingsHost): HTMLElement | null {
  const dialog = view.dialog
  if (dialog === null || view.data === null) return null
  const rows = view.data.settings
  const scoped = dialog.kind === 'all' ? rows.filter(row => row.home === 'config' && isChanged(row)) : rows.filter(row => dialog.ids.includes(row.id))
  const back = h('div', 'st-modal-back')
  const box = h('section', 'st-modal')
  box.setAttribute('role', 'dialog')
  box.setAttribute('aria-modal', 'true')
  box.setAttribute('aria-label', 'Reset to defaults')
  const name = dialog.kind === 'all' ? 'all settings' : dialog.kind === 'tab' ? 'this tab' : `the “${dialog.title}” group`
  box.append(h('p', 'st-modal-title', `Put ${name} back to their defaults?`))
  if (scoped.length === 0) box.append(h('p', 'st-help', 'Everything in this scope is already at its default.'))
  const list = h('ul', 'st-diff')
  for (const row of scoped) {
    const li = h('li')
    li.append(h('span', undefined, row.label), h('span', 'mono st-muted', fmt(row.value)), h('span', 'st-muted', '→'), h('span', 'mono', fmt(row.default)))
    list.append(li)
  }
  box.append(list, h('p', 'st-help', 'The old config.json is kept as config.json.bak. Plugin options are not changed.'))
  const input = h('input', 'st-text')
  input.type = 'text'
  input.setAttribute('aria-label', 'Type reset to confirm')
  if (dialog.kind === 'all') {
    const label = h('label', 'st-confirm')
    label.append(h('span', undefined, 'Type reset to confirm'), input)
    box.append(label)
  }
  const msg = h('p', 'st-err', view.dialogMsg)
  msg.hidden = view.dialogMsg === ''
  msg.setAttribute('role', 'alert')
  const go = btn(dialog.kind === 'all' ? 'Reset all settings' : `Put ${scoped.length} back`, 'st-danger-solid', () => {
    if (dialog.kind === 'all') {
      if (input.value.trim() !== 'reset') {
        msg.textContent = 'Type reset to confirm.'
        msg.hidden = false
        return
      }
      void resetIds(view, host, [], 'Every HAL-M setting is back at its default.', undefined, true)
    } else void resetIds(view, host, scoped.map(row => row.id), `${scoped.length} ${scoped.length === 1 ? 'setting is' : 'settings are'} back at ${scoped.length === 1 ? 'its default' : 'their defaults'}.`)
  })
  go.disabled = scoped.length === 0
  const cancel = btn('Cancel', 'st-btn', () => {
    view.dialog = null
    view.dialogMsg = ''
    view.redraw()
  })
  const buttons = h('div', 'st-buttons')
  buttons.append(go, cancel)
  box.append(msg, buttons)
  back.append(box)
  return back
}

// ---- The whole page ----

/** Counts for the quick modes over the whole page (the filter box applies). */
function modeCount(view: PageView, mode: QuickMode): number {
  const data = view.data
  if (data === null) return 0
  const needle = view.filter.trim().toLowerCase()
  return data.settings.filter(row => matchesMode(row, mode) && (needle === '' || [row.label, row.help, row.id].some(part => part.toLowerCase().includes(needle)))).length
}

const MODES: readonly { id: QuickMode; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'changed', label: 'Changed' },
  { id: 'next', label: 'Next session' },
  { id: 'readonly', label: 'Read-only' },
]

/** The banner lines: the restart note, config warnings and the last saved or reset line. */
function bannerLines(view: PageView): string[] {
  const data = view.data
  if (data === null) return []
  const lines: string[] = []
  if (data.restartNeeded.length > 0) {
    const names = data.restartNeeded.map(id => labelOf(view, id))
    lines.push(`Restart needed for: ${names.join(', ')}. The dashboard still runs with the old value until Claude Code restarts.`)
  }
  for (const warning of data.warnings) lines.push(`Warning: ${warning}`)
  return lines
}

export type PageNodes = { controls: HTMLElement; tabs: HTMLElement; body: HTMLElement; bar: HTMLElement }

/** Draws the controls row, the tab row and the tab body into the page's containers. */
export function drawPage(view: PageView, host: SettingsHost, nodes: PageNodes) {
  drawChrome(view, host, nodes)
  drawBody(view, host, nodes)
}

/** After an edit: the counts, tab dots, the bar and each section head follow; the rows stay (so the caret stays). */
export function refreshPage(view: PageView, host: SettingsHost, nodes: PageNodes) {
  drawChrome(view, host, nodes)
  const tab = TABS.find(item => item.id === view.tab)
  if (tab === undefined) return
  for (const section of sectionsOf(view, tab)) {
    const card = nodes.body.querySelector<HTMLElement>(`[data-section="${section.key}"]`)
    if (card === null) continue
    const line = card.querySelector('.st-sec-line')
    line?.querySelector('.st-pill')?.remove()
    const n = section.rows.filter(row => changedNow(view, row)).length
    if (n > 0) line?.append(h('span', 'st-pill', `${n} changed`))
    const reset = card.querySelector<HTMLButtonElement>('.st-sec-head > .st-danger-btn')
    const ids = section.rows.filter(row => changedNow(view, row) && row.home === 'config' && row.confirm !== true).map(row => row.id)
    if (reset !== null) reset.disabled = ids.length === 0
  }
}

function drawChrome(view: PageView, host: SettingsHost, nodes: PageNodes) {
  const data = view.data
  if (data === null) return
  if (!visibleTabs(view).some(tab => tab.id === view.tab)) view.tab = 'saving'
  const tab = TABS.find(item => item.id === view.tab)!

  // Controls: Pending changes, the filter, the quick modes.
  const controls: HTMLElement[] = []
  const pendingWrap = h('div', 'st-rel')
  const pendingBtn = h('button', 'st-btn st-pending-btn')
  pendingBtn.type = 'button'
  pendingBtn.setAttribute('aria-expanded', String(view.pendingOpen))
  pendingBtn.append('Pending changes ', h('span', view.edits.size > 0 ? 'st-count is-on' : 'st-count', String(view.edits.size)))
  pendingBtn.addEventListener('click', () => {
    view.pendingOpen = !view.pendingOpen
    view.redraw()
  })
  pendingWrap.append(pendingBtn)
  if (view.pendingOpen) pendingWrap.append(drawPending(view))
  controls.push(pendingWrap)
  const find = h('label', 'st-find')
  find.append(h('span', 'sr-only', 'Filter settings'))
  const filter = h('input', 'st-filter')
  filter.id = 'settings-filter'
  filter.type = 'search'
  filter.placeholder = 'Filter this tab'
  filter.value = view.filter
  filter.autocomplete = 'off'
  filter.addEventListener('input', () => {
    view.filter = filter.value
    const at = filter.selectionStart
    view.redraw()
    const again = document.getElementById('settings-filter') as HTMLInputElement | null
    again?.focus()
    if (again && at !== null) again.setSelectionRange(at, at)
  })
  find.append(filter)
  controls.push(find)
  const modes = h('div', 'st-modes')
  modes.setAttribute('role', 'group')
  modes.setAttribute('aria-label', 'Show')
  for (const mode of MODES) {
    const b = h('button', 'st-mode')
    b.type = 'button'
    b.setAttribute('aria-pressed', String(view.mode === mode.id))
    b.append(`${mode.label} `, h('span', 'st-muted', String(modeCount(view, mode.id))))
    b.addEventListener('click', () => {
      view.mode = mode.id
      view.redraw()
    })
    modes.append(b)
  }
  controls.push(modes)
  nodes.controls.replaceChildren(...controls)

  // Tabs.
  const tabList = h('div', 'st-tabs')
  tabList.setAttribute('role', 'tablist')
  tabList.setAttribute('aria-label', 'Settings groups')
  for (const item of visibleTabs(view)) {
    const b = h('button', 'st-tab')
    b.type = 'button'
    b.setAttribute('role', 'tab')
    b.setAttribute('aria-selected', String(item.id === view.tab))
    b.append(item.label)
    const n = item.id === 'mcp' ? null : tabCount(view, item)
    if (n !== null) b.append(h('span', 'st-tab-n', String(n)))
    if (item.id !== 'mcp' && tabRows(view, item).some(row => isDirty(view, row.id))) {
      const dot = h('span', 'st-dot')
      dot.title = 'Unsaved changes'
      b.append(dot)
    }
    b.addEventListener('click', () => {
      view.tab = item.id
      view.redraw()
    })
    tabList.append(b)
  }
  const tools = h('div', 'st-tabtools')
  const tabDiff = tab.id === 'mcp' ? [] : tabRows(view, tab).filter(row => row.home === 'config' && changedNow(view, row) && row.confirm !== true)
  if (tab.id !== 'mcp') {
    const resetTab = btn('Reset tab', 'st-danger-btn', () => {
      view.dialog = { kind: 'tab', title: tab.label, ids: tabDiff.map(row => row.id) }
      view.dialogText = ''
      view.dialogMsg = ''
      view.redraw()
    })
    resetTab.disabled = tabDiff.length === 0
    tools.append(resetTab)
  }
  const anyDiff = data.settings.some(row => row.home === 'config' && isChanged(row))
  const resetAll = btn('Reset all', 'st-danger-btn', () => {
    view.dialog = { kind: 'all', title: 'all settings', ids: [] }
    view.dialogText = ''
    view.dialogMsg = ''
    view.redraw()
  })
  resetAll.disabled = !anyDiff
  tools.append(resetAll)
  if (tab.id !== 'mcp') {
    const sections = sectionsOf(view, tab)
    const allClosed = sections.length > 0 && sections.every(section => view.closed.has(section.key))
    tools.append(btn(allClosed ? 'Expand all' : 'Collapse all', 'st-btn', () => {
      for (const section of sections) {
        if (allClosed) view.closed.delete(section.key)
        else view.closed.add(section.key)
      }
      view.redraw()
    }))
  }
  const row = h('div', 'st-tabrow')
  row.append(tabList, tools)
  nodes.tabs.replaceChildren(row)
  drawBar(nodes.bar, view, host)
}

function drawBody(view: PageView, host: SettingsHost, nodes: PageNodes) {
  const data = view.data
  if (data === null) return
  const tab = TABS.find(item => item.id === view.tab)!
  const body: HTMLElement[] = []
  const lines = bannerLines(view)
  if (lines.length > 0) {
    const banner = h('div', 'st-banner')
    banner.setAttribute('role', 'status')
    for (const line of lines) banner.append(h('p', undefined, line))
    body.push(banner)
  }
  if (view.notice !== '') {
    const saved = h('div', 'st-saved', view.notice)
    saved.setAttribute('role', 'status')
    body.push(saved)
  }
  if (tab.id === 'mcp') body.push(view.mcp())
  else {
    const sections = sectionsOf(view, tab)
    if (sections.length === 0) {
      const empty = h('div', 'st-empty')
      empty.append('Nothing in this tab matches. ')
      const clear = h('button', 'st-link', 'Clear the filter')
      clear.type = 'button'
      clear.addEventListener('click', () => {
        view.filter = ''
        view.mode = 'all'
        view.redraw()
      })
      empty.append(clear)
      body.push(empty)
    }
    const stack = h('div', 'st-stack')
    stack.setAttribute('role', 'tabpanel')
    stack.setAttribute('aria-label', tab.label)
    for (const section of sections) stack.append(drawSection(view, host, section))
    body.push(stack)
  }
  const dialog = drawDialog(view, host)
  if (dialog !== null) body.push(dialog)
  nodes.body.replaceChildren(...body)
}
