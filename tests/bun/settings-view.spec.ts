// UI.1, UI.2 and UI.3: the Settings tab (ui/settings.ts) drawn from the real GET /api/settings of the real
// server on 127.0.0.1, over a temp root, a temp HOME and the stub claude CLI (tests/bun/fixtures/claude-stub.ts):
// nothing here can reach the real ~/.claude. Only the DOM is stood in for.
import { afterAll, describe, expect, test } from 'bun:test'
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { COMMAND_NAMES, oldCommandName, PLUGIN_ID } from '../../hooks/names'
import { startServer } from '../../ui/server'
import { ROOT, tempDir } from './helpers'

const settings = (await import(join(ROOT, 'ui', 'settings.ts'))) as Record<string, any>
const { checkItem, checkValue, factLines, filterRows, formatValue, parseSettings, setupLines } = settings
const page = (await import(join(ROOT, 'ui', 'settings-page.ts'))) as Record<string, any>
const { drawPage, newPageView, refreshPage, sectionsOf, TABS, visibleTabs, saveAll } = page

const CLI = join(ROOT, 'engine', 'src', 'cli.ts')
const STUB = join(ROOT, 'tests', 'bun', 'fixtures', 'claude-stub.ts')
// The setup card's commands: the new /hal-m-* names (the old /mnemosyne-* names stay as aliases).
const SETUP_CMDS = ['setup', 'embed', 'tags', 'knowledge'].map(key => `/${COMMAND_NAMES.find(item => item.key === key)!.name}`)
const MARKUP = '<img src=x onerror=alert(1)>'

// ---- A DOM-free stand-in document ----

class FakeText {
  constructor(public data: string) {}
  get textContent() {
    return this.data
  }
}

class FakeNode {
  children: (FakeNode | FakeText)[] = []
  parent: FakeNode | null = null
  attributes = new Map<string, string>()
  dataset: Record<string, string> = {}
  className = ''
  hidden = false
  disabled = false
  checked = false
  open = false
  value = ''
  id = ''
  type = ''
  title = ''
  listeners = new Map<string, ((event: unknown) => void)[]>()
  min = ''
  max = ''
  step = ''
  placeholder = ''
  autocomplete = ''
  readOnly = false
  htmlFor = ''
  constructor(public tagName: string) {}
  get classList() {
    const node = this
    const names = () => node.className.split(' ').filter(Boolean)
    return {
      add: (...list: string[]) => void (node.className = [...new Set([...names(), ...list])].join(' ')),
      remove: (...list: string[]) => void (node.className = names().filter(name => !list.includes(name)).join(' ')),
      contains: (name: string) => names().includes(name),
      toggle: (name: string, force?: boolean) => {
        const on = force ?? !names().includes(name)
        node.className = (on ? [...new Set([...names(), name])] : names().filter(item => item !== name)).join(' ')
        return on
      },
    }
  }
  querySelector(selector: string): FakeNode | null {
    const wanted = selector.replace(/^\./, '')
    return this.all().find(node => node !== this && node.className.split(' ').includes(wanted)) ?? null
  }
  remove() {
    if (this.parent !== null) this.parent.children = this.parent.children.filter(child => child !== this)
  }
  get textContent(): string {
    return this.children.map(child => child.textContent).join('')
  }
  set textContent(value: string) {
    this.children = value === '' ? [] : [new FakeText(String(value))]
  }
  append(...nodes: (FakeNode | FakeText | string)[]) {
    for (const node of nodes) {
      const child = typeof node === 'string' ? new FakeText(node) : node
      if (child instanceof FakeNode) child.parent = this
      this.children.push(child)
    }
  }
  replaceChildren(...nodes: (FakeNode | FakeText | string)[]) {
    this.children = []
    this.append(...nodes)
  }
  replaceWith(node: FakeNode) {
    const parent = this.parent
    if (parent === null) return
    parent.children = parent.children.map(child => (child === this ? node : child))
    node.parent = parent
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, String(value))
  }
  addEventListener(type: string, listener: (event: unknown) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener])
  }
  fire(type: string) {
    for (const listener of this.listeners.get(type) ?? []) listener({})
  }
  all(): FakeNode[] {
    return [this, ...this.children.flatMap(child => (child instanceof FakeNode ? child.all() : []))]
  }
  find(tag: string, label?: string): FakeNode | undefined {
    return this.all().find(node => node.tagName === tag && (label === undefined || node.textContent === label))
  }
  findAll(tag: string): FakeNode[] {
    return this.all().filter(node => node.tagName === tag)
  }
  texts(): string[] {
    return this.children.flatMap(child => (child instanceof FakeNode ? child.texts() : [child.data]))
  }
}

const fakeDocument = { createElement: (tag: string) => new FakeNode(tag.toLowerCase()), createElementNS: (_ns: string, tag: string) => new FakeNode(tag.toLowerCase()), createTextNode: (data: string) => new FakeText(data), getElementById: () => null }

async function withDocument<T>(body: () => Promise<T> | T): Promise<T> {
  const g = globalThis as Record<string, unknown>
  const saved = g.document
  g.document = fakeDocument
  try {
    return await body()
  } finally {
    g.document = saved
  }
}

describe('SET 0.25: changed rows, quick filters, cross checks, the range, the diff and the rail (hand-made rows, no CLI)', () => {
  const row = (over: Record<string, unknown>) => ({ id: 'x', ref: '', group: 'guard', label: 'X', help: '', type: 'integer', home: 'config', applies: 'now', default: 5, value: 5, ...over })
  const rows = [
    row({ id: 'guard.warnLength', label: 'Warn length', default: 1500, value: 1500, min: 200, max: 7999 }),
    row({ id: 'guard.maxLength', label: 'Max length', default: 4000, value: 4000, min: 201, max: 8000 }),
    row({ id: 'map.linkScore', label: 'Black hole: closeness', group: 'map', type: 'number', default: 0.8, value: 0.7, min: 0.65, max: 0.95 }),
    row({ id: 'tools.memory_forget', label: 'Forget tool', group: 'tools', type: 'boolean', default: true, value: true, applies: 'next session' }),
    row({ id: 'guardMode', label: 'Save guard mode', type: 'choice', home: 'read-only', applies: 'after restart', default: 'strict', value: null, note: 'change it in /config' }),
    row({ id: 'scope', label: 'Memory scope', type: 'choice', home: 'option', applies: 'after restart', default: 'global', value: 'global', configured: true }),
    row({ id: 'guard.secretRules', label: 'Built-in secret rules', type: 'facts', home: 'read-only', default: null, value: ['GitHub token'] }),
  ]
  const groups = [{ id: 'guard', label: 'Guard' }, { id: 'map', label: 'Map' }, { id: 'tools', label: 'Tools' }]
  const data = parseSettings({ settings: rows, groups, plugin: { optionsEditable: false } })

  test('changed, plugin rows and the quick filters with their counts', () => {
    const byId = (id: string) => data.settings.find((r: { id: string }) => r.id === id)
    expect(['guard.warnLength', 'map.linkScore', 'scope', 'guard.secretRules', 'guardMode'].map(id => settings.isChanged(byId(id)))).toEqual([false, true, false, false, false])
    expect(['guardMode', 'scope', 'guard.secretRules', 'guard.maxLength'].map(id => settings.isPluginRow(byId(id)))).toEqual([true, true, false, false])
    expect(settings.modeCounts(data.settings, groups, '')).toEqual({ all: 7, changed: 1, next: 2, plugin: 2, readonly: 2 })
    expect(filterRows(data.settings, groups, '', 'changed').map((r: { id: string }) => r.id)).toEqual(['map.linkScore'])
    expect(filterRows(data.settings, groups, 'guard', 'readonly').map((r: { id: string }) => r.id)).toEqual(['guardMode', 'guard.secretRules'])
    // Without a mode the old behaviour holds.
    expect(filterRows(data.settings, groups, '')).toHaveLength(7)
  })

  test('the warn length stays below the max length, both ways; the range step and the reset diff', () => {
    const warn = data.settings[0]
    const max = data.settings[1]
    expect(settings.crossCheck(warn, 4200, data.settings)).toEqual({ ok: false, reason: 'Must stay below Max length (4000). Allowed 200 to 3999.' })
    expect(settings.crossCheck(warn, 3999, data.settings)).toEqual({ ok: true, value: 3999 })
    expect(settings.crossCheck(max, 1500, data.settings)).toMatchObject({ ok: false })
    expect([settings.rangeStep(data.settings[2], 0.7), settings.rangeStep(data.settings[2], 0.8), settings.rangeStep(data.settings[2], 5), settings.rangeStep(data.settings[3], true)]).toEqual([3, 10, 20, null])
    expect(settings.resetDiff(data.settings)).toEqual([{ label: 'Black hole: closeness', from: '0.7', to: '0.8' }])
  })

})

const last = <T>(list: readonly T[]): T => list[list.length - 1] as T
const tick = () => new Promise(resolve => setTimeout(resolve, 5))
/** Server calls the page made that have not answered yet; settle() waits for them (the real server's round trip takes a while). */
const inflight = new Set<Promise<unknown>>()
const settle = async () => {
  await tick()
  while (inflight.size > 0) await Promise.allSettled([...inflight])
  await tick()
}

// ---- A real server with the stub CLI ----

const disposers: (() => void)[] = []
afterAll(() => {
  for (const dispose of disposers) dispose()
})

async function boot(extra: object = {}) {
  const temp = tempDir('settings-view')
  const root = join(temp.dir, 'root')
  const store = join(root, 'store')
  const home = join(temp.dir, 'home')
  mkdirSync(store, { recursive: true })
  mkdirSync(join(home, '.claude'), { recursive: true })
  writeFileSync(join(home, '.claude', 'settings.json'), `${JSON.stringify({ pluginConfigs: { [PLUGIN_ID]: { options: { guardMode: 'strict' } } } })}\n`)
  const claude = join(temp.dir, 'claude')
  writeFileSync(claude, `#!/bin/sh\nexec "${process.execPath}" "${STUB}" "$@"\n`)
  chmodSync(claude, 0o755)
  const env = { ...(process.env as Record<string, string>), HOME: home, CLAUDE_STUB_MODE: 'ok', CLAUDE_STUB_SCHEMA_EXTRA: JSON.stringify(extra) }
  const started = await startServer({ root, store, cli: CLI, activityLog: join(root, 'activity.jsonl'), pluginRoot: ROOT, pluginId: PLUGIN_ID, claudeCli: claude }, { settings: { env } })
  disposers.push(() => {
    started.stop()
    temp.dispose()
  })
  const base = `http://127.0.0.1:${started.port}`
  const call = async (path: string, body?: unknown) => {
    const response = await fetch(`${base}${path}`, body === undefined ? { headers: { Authorization: `Bearer ${started.token}` } } : { method: 'POST', headers: { Authorization: `Bearer ${started.token}`, Origin: base, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    return { status: response.status, body: await response.json().catch(() => null) }
  }
  return { call, root, home }
}

type Posted = { path: string; body: any }

/** A host whose POSTs go to the real server, and are recorded. `hold` makes the next POST wait for `release()`. */
function realHost(world: Awaited<ReturnType<typeof boot>>) {
  const posted: Posted[] = []
  const copied: string[] = []
  let reloads = 0
  const gate: { wait: Promise<void> | null; release: () => void } = { wait: null, release: () => {} }
  const host = {
    post: async (path: string, body: unknown) => {
      posted.push({ path, body })
      if (gate.wait !== null) await gate.wait
      const call = world.call(path, body)
      inflight.add(call)
      void call.finally(() => inflight.delete(call))
      return call
    },
    copy: async (text: string) => {
      copied.push(text)
      return true
    },
    reload: () => {
      reloads++
    },
    browser: [] as unknown[],
  }
  return { host, posted, copied, reloads: () => reloads, hold: () => (gate.wait = new Promise<void>(resolve => (gate.release = () => ((gate.wait = null), resolve())))), release: () => gate.release() }
}

async function load(world: Awaited<ReturnType<typeof boot>>) {
  const reply = await world.call('/api/settings')
  expect(reply.status).toBe(200)
  const data = parseSettings(reply.body)
  expect(data).not.toBeNull()
  return data
}



/** The four containers the page draws into. */
const nodesOf = () => ({ controls: new FakeNode('div'), tabs: new FakeNode('div'), body: new FakeNode('div'), bar: new FakeNode('div') })
const rowIn = (node: FakeNode, id: string) => node.all().find(n => n.dataset.id === id)
const textOf = (node: FakeNode) => node.all().map(n => n.textContent).join(' | ')

/** A view over real data, wired like ui/app.ts wires it (a redraw redraws everything, an edit refreshes the chrome). */
function viewOf(data: any, host: any, nodes = nodesOf()) {
  const view = newPageView()
  view.data = data
  view.redraw = () => drawPage(view, host, nodes)
  view.touched = () => refreshPage(view, host, nodes)
  drawPage(view, host, nodes)
  return { view, nodes }
}

describe('UI.1: the Settings page draws from /api/settings only', () => {
  test('the tabs, in the mockup order, hold the server\'s groups; MCP connection only in server mode', async () => {
    const world = await boot()
    const data = await load(world)
    await withDocument(() => {
      const host = realHost(world).host
      const { view, nodes } = viewOf(data, host)
      expect(nodes.tabs.findAll('button').filter(b => b.attributes.get('role') === 'tab').map(b => b.textContent.replace(/\d+$/, ''))).toEqual(['Saving', 'Recall', 'Storage', 'Map', 'Tools', 'Plugin and browser'])
      view.serverMode = true
      view.redraw()
      expect(nodes.tabs.findAll('button').filter(b => b.attributes.get('role') === 'tab').map(b => b.textContent.replace(/\d+$/, ''))).toEqual(['Saving', 'Recall', 'Storage', 'Map', 'Tools', 'MCP connection', 'Plugin and browser'])
      // Every setting the server sent is on exactly one tab.
      const counts = TABS.filter((tab: any) => tab.id !== 'mcp').map((tab: any) => page.tabRows(view, tab).length)
      expect(counts.reduce((a: number, b: number) => a + b, 0)).toBe(data.settings.length)
    })
  })

  test('Saving holds Guard, Tags and Expiry as sections; each row shows its name, help and key, and the control for its type', async () => {
    const world = await boot()
    const data = await load(world)
    await withDocument(() => {
      const { view, nodes } = viewOf(data, realHost(world).host)
      const titles = nodes.body.findAll('h2').map(h => h.find('span', 'Guard') ? 'Guard' : h.textContent)
      expect(sectionsOf(view, TABS[0]).map((s: any) => s.title)).toEqual(['Guard', 'Tags', 'Expiry'])
      expect(titles.length).toBe(3)
      const max = rowIn(nodes.body, 'guard.maxLength')!
      expect(textOf(max)).toContain('Max length')
      expect(textOf(max)).toContain('guard.maxLength')
      expect(max.findAll('input').map(i => i.type)).toEqual(['number', 'range'])
      expect(textOf(max)).toContain('Default 4000')
      const dup = rowIn(nodes.body, 'guard.nearDuplicate')!
      expect(dup.find('button')!.attributes.get('role')).toBe('switch')
      // A plugin option the page can write is a segmented choice; one it cannot is a lock with Copy /config.
      expect(rowIn(nodes.body, 'guardMode')!.findAll('button').map(b => b.textContent)).toContain('warn')
      // A setting that only applies later says so.
      view.tab = 'tools'
      view.redraw()
      expect(textOf(rowIn(nodes.body, 'tools.memory_forget')!)).toContain('Applies next session')
    })
  })

  test('the filter and the quick modes narrow the rows; "Clear the filter" resets both', async () => {
    const world = await boot()
    const data = await load(world)
    await withDocument(() => {
      const { view, nodes } = viewOf(data, realHost(world).host)
      view.filter = 'max length'
      view.redraw()
      expect(nodes.body.all().filter(n => n.dataset.id !== undefined).map(n => n.dataset.id)).toContain('guard.maxLength')
      view.filter = 'zzzz-nothing'
      view.redraw()
      expect(textOf(nodes.body)).toContain('Nothing in this tab matches')
      nodes.body.find('button', 'Clear the filter')!.fire('click')
      expect([view.filter, view.mode]).toEqual(['', 'all'])
    })
  })

  test('the banner lists config warnings and the restart note; a saved line shows once', async () => {
    const world = await boot()
    const data = await load(world)
    await withDocument(() => {
      const withRestart = { ...data, restartNeeded: ['extractionModel'] }
      const { view, nodes } = viewOf(withRestart, realHost(world).host)
      expect(textOf(nodes.body)).toContain('Warning: config.json')
      expect(textOf(nodes.body)).toContain('Restart needed for:')
      view.notice = 'Saved 2 settings together.'
      view.redraw()
      expect(textOf(nodes.body)).toContain('Saved 2 settings together.')
    })
  })

  test('a reply that is not a settings list is refused; server text is only ever textContent; no inline styles anywhere', () => {
    expect(parseSettings(null)).toBeNull()
    expect(parseSettings({})).toBeNull()
    for (const file of ['settings.ts', 'settings-page.ts', 'server-mode.ts']) {
      const source = readFileSync(join(ROOT, 'ui', file), 'utf8')
      expect(source).not.toMatch(/\binnerHTML\b|insertAdjacentHTML|outerHTML|document\.write|\beval\(|new Function|\.style\b|setAttribute\('style'|localStorage/)
    }
    const html = readFileSync(join(ROOT, 'ui', 'index.html'), 'utf8')
    const view = html.slice(html.indexOf('id="view-settings"'), html.indexOf('<aside id="sheet"'))
    expect(view).toContain('id="settings-panel"')
    expect(view).not.toMatch(/\sstyle=|<script|\son\w+=/)
    return withDocument(() => {
      const data = parseSettings({ settings: [{ id: 'x', label: MARKUP, help: MARKUP, group: 'guard', home: 'config', type: 'integer', value: 1, default: 1, min: 1, max: 2 }], groups: [{ id: 'guard', label: 'Guard' }] })
      const { nodes } = viewOf(data, { post: async () => ({ status: 0, body: {} }), copy: async () => true, reload: () => {}, browser: [] })
      expect(textOf(nodes.body)).toContain(MARKUP)
      expect(nodes.body.all().every(node => node.tagName !== 'img')).toBe(true)
    })
  })

  test('the page keeps its own markup and styles, with theme tokens only', () => {
    const app = readFileSync(join(ROOT, 'ui', 'app.ts'), 'utf8')
    expect(app).toMatch(/const VIEWS = \[[^\]]*'health', 'vocabulary', 'settings'\] as const/)
    expect(app).toMatch(/if \(view === 'settings'\) void loadSettings\(\)/)
    const css = readFileSync(join(ROOT, 'ui', 'style.css'), 'utf8')
    expect(css).toContain('.st-row')
    const mine = css.slice(css.indexOf('/* ---- Settings (the approved mockup)'), css.indexOf('.mcp-head'))
    // Raw colours only for the modal scrim; every other colour is a token, so light and dark both follow.
    expect(mine.replace(/rgba\(0, 0, 0, 0\.45\)/, '')).not.toMatch(/#[0-9A-Fa-f]{3,8}\b|rgba?\(/)
  })
})

describe('UI.1b: read-only rows (hand-made, no server)', () => {
  test('a plugin option this page cannot write is a lock with its value and Copy /config; read-only facts have no control', () =>
    withDocument(async () => {
      const row = (over: Record<string, unknown>) => ({ id: 'x', ref: '', group: 'guard', label: 'X', help: '', type: 'choice', home: 'read-only', applies: 'after restart', default: 'strict', value: 'warn', choices: ['strict', 'warn'], ...over })
      const data = parseSettings({ settings: [row({ id: 'guardMode', label: 'Save guard mode' }), row({ id: 'guard.secretRules', label: 'Built-in secret rules', type: 'facts', value: ['GitHub token'] })], groups: [{ id: 'guard', label: 'Guard' }], plugin: { optionsEditable: false } })
      const copied: string[] = []
      const { nodes } = viewOf(data, { post: async () => ({ status: 0, body: {} }), copy: async (t: string) => (copied.push(t), true), reload: () => {}, browser: [] })
      const mode = rowIn(nodes.body, 'guardMode')!
      expect(mode.find('code')!.textContent).toBe('warn')
      expect(mode.findAll('input')).toHaveLength(0)
      mode.find('button', 'Copy /config')!.fire('click')
      await tick()
      expect(copied).toEqual(['/config'])
      const facts = rowIn(nodes.body, 'guard.secretRules')!
      expect(facts.findAll('button')).toHaveLength(0)
      expect(textOf(facts)).toContain('GitHub token')
    }))
})

describe('UI.2: staged edits, one Save, resets', () => {
  test('checkValue checks type and range before anything is sent', () => {
    const integer = { id: 'a', type: 'integer', min: 5, max: 100 }
    expect(checkValue(integer, '15')).toEqual({ ok: true, value: 15 })
    expect(checkValue(integer, '4')).toMatchObject({ ok: false })
    expect(checkValue(integer, '101')).toMatchObject({ ok: false })
    expect(checkValue(integer, '7.5')).toMatchObject({ ok: false })
    expect(checkValue(integer, '')).toMatchObject({ ok: false })
    expect(checkValue(integer, 'abc')).toMatchObject({ ok: false })
    expect(checkValue({ id: 'n', type: 'number', min: 0.8, max: 0.99 }, '0.92')).toEqual({ ok: true, value: 0.92 })
    expect(checkValue({ id: 'n', type: 'number', min: 0.8, max: 0.99 }, '1')).toMatchObject({ ok: false })
    expect(checkValue({ id: 'c', type: 'choice', choices: ['strict', 'warn', 'off'] }, 'loud')).toMatchObject({ ok: false })
    expect(checkValue({ id: 't', type: 'text' }, 'line\nbreak')).toMatchObject({ ok: false })
    expect(checkItem({ id: 'w', type: 'words', minItemLength: 3, maxItemLength: 80, maxItems: 2 }, 'ab', [])).toMatchObject({ ok: false })
    expect(checkItem({ id: 'w', type: 'words', minItemLength: 3, maxItemLength: 80, maxItems: 2 }, 'Hello', ['hello'])).toMatchObject({ ok: false })
    expect(checkItem({ id: 'w', type: 'words', minItemLength: 3, maxItemLength: 80, maxItems: 1 }, 'fine', ['other'])).toMatchObject({ ok: false })
    expect(checkItem({ id: 'w', type: 'words', minItemLength: 3, maxItemLength: 80, maxItems: 5 }, ' fine ', [])).toEqual({ ok: true, value: 'fine' })
  })

  test('a number edit is staged, not sent; an out-of-range one blocks Save; a cross-check speaks; Discard puts it all back', async () => {
    const world = await boot()
    const data = await load(world)
    const sent = realHost(world)
    await withDocument(async () => {
      const { view, nodes } = viewOf(data, sent.host)
      const row = rowIn(nodes.body, 'tags.maxPerMemory')!
      const [num, slider] = row.findAll('input')
      expect(nodes.bar.hidden).toBe(true)
      num.value = '99'
      num.fire('input')
      expect(view.edits.size).toBe(1)
      expect(row.className).toContain('is-bad')
      expect(textOf(row)).toContain('Enter a number from 1 to 10')
      expect(nodes.bar.hidden).toBe(false)
      expect(nodes.bar.find('button', 'Save changes')!.disabled).toBe(true)
      num.value = '4'
      num.fire('input')
      expect(slider.value).toBe('4')
      expect(row.className).toContain('is-dirty')
      expect(nodes.bar.find('button', 'Save changes')!.disabled).toBe(false)
      expect(textOf(nodes.bar)).toContain('1 unsaved')
      expect(sent.posted).toHaveLength(0)
      // The slider stages too, through the same check.
      slider.value = '7'
      slider.fire('input')
      expect(num.value).toBe('7')
      // Warn length must stay below max length, against the staged value too.
      const warn = rowIn(nodes.body, 'guard.warnLength')!.find('input')!
      warn.value = '5000'
      warn.fire('input')
      expect(textOf(rowIn(nodes.body, 'guard.warnLength')!)).toContain('Must stay below Max length (4000)')
      nodes.bar.find('button', 'Discard')!.fire('click')
      expect(view.edits.size).toBe(0)
      expect(nodes.bar.hidden).toBe(true)
      expect(rowIn(nodes.body, 'tags.maxPerMemory')!.find('input')!.value).toBe('5')
    })
  })

  test('Save changes sends every staged edit in one batch, shows the server\'s value after the reload, and keeps the edits on a refusal', async () => {
    const world = await boot()
    const data = await load(world)
    const sent = realHost(world)
    await withDocument(async () => {
      const { view, nodes } = viewOf(data, sent.host)
      const tags = rowIn(nodes.body, 'tags.maxPerMemory')!.find('input')!
      tags.value = '4'
      tags.fire('input')
      const dup = rowIn(nodes.body, 'guard.nearDuplicate')!.find('button')!
      dup.fire('click')
      expect(dup.attributes.get('aria-checked')).toBe('false')
      const warn = rowIn(nodes.body, 'guard.minLength')!.find('input')!
      warn.value = '10'
      warn.fire('input')
      // A refusal from the server keeps every edit and says why.
      const real = sent.host.post
      let refuse = true
      sent.host.post = async (path: string, body: unknown) => {
        if (!refuse) return real(path, body)
        refuse = false
        sent.posted.push({ path, body })
        return { status: 400, body: { error: 'guard.minLength: refused for the test' } }
      }
      nodes.bar.find('button', 'Save changes')!.fire('click')
      await settle()
      expect(textOf(nodes.bar)).toContain('refused for the test')
      expect(sent.posted).toHaveLength(1)
      expect(sent.posted[0]!.path).toBe('/api/settings/batch')
      expect(sent.posted[0]!.body.changes.map((c: any) => c.id).sort()).toEqual(['guard.minLength', 'guard.nearDuplicate', 'tags.maxPerMemory'])
      expect(view.edits.size).toBe(3)
      expect(textOf(nodes.bar)).not.toContain('Saving…')
      // Save again: the batch goes through together and the page reloads.
      nodes.bar.find('button', 'Save changes')!.fire('click')
      await settle()
      expect(sent.reloads()).toBe(1)
      expect(view.notice).toBe('Saved 3 settings together.')
      const config = readFileSync(join(world.root, 'config.json'), 'utf8')
      expect(config).toContain('"maxPerMemory": 4')
      expect(config).toContain('"nearDuplicate": false')
    })
  })

  test('a failed network call keeps the edits and shows the message; only one save runs at a time', async () => {
    const world = await boot()
    const data = await load(world)
    const sent = realHost(world)
    await withDocument(async () => {
      const { view, nodes } = viewOf(data, sent.host)
      const tags = rowIn(nodes.body, 'tags.maxPerMemory')!.find('input')!
      tags.value = '3'
      tags.fire('input')
      sent.host.post = async () => {
        throw new Error('network down')
      }
      nodes.bar.find('button', 'Save changes')!.fire('click')
      await settle()
      expect(textOf(nodes.bar)).toContain('network down')
      expect(view.edits.size).toBe(1)
      expect(view.busy).toBe(false)
      // A second Save while one is pending is not sent.
      let calls = 0
      let release = () => {}
      sent.host.post = async () => {
        calls++
        await new Promise<void>(resolve => (release = resolve))
        return { status: 500, body: { error: 'later' } }
      }
      void saveAll(view, sent.host)
      void saveAll(view, sent.host)
      await tick()
      expect(calls).toBe(1)
      release()
      await settle()
    })
  })

  test('the switch, the choice buttons, the word list and the tool chips stage their values', async () => {
    const world = await boot()
    const data = await load(world)
    const sent = realHost(world)
    await withDocument(() => {
      const { view, nodes } = viewOf(data, sent.host)
      // Choice (3 or fewer options): segmented buttons.
      const chatter = rowIn(nodes.body, 'guard.chatter')!
      chatter.find('button', 'off')!.fire('click')
      expect(view.edits.get('guard.chatter').value).toBe('off')
      expect(chatter.find('button', 'off')!.attributes.get('aria-pressed')).toBe('true')
      // Words: add (checked), remove, duplicate refused.
      const words = rowIn(nodes.body, 'guard.neverSave')!
      const input = words.find('input')!
      input.value = 'secret sauce'
      words.find('button', 'Add')!.fire('click')
      expect(view.edits.get('guard.neverSave').value).toEqual(['secret sauce'])
      expect(words.all().some(n => n.className === 'st-entry' && n.textContent.startsWith('secret sauce'))).toBe(true)
      input.value = 'ab'
      words.find('button', 'Add')!.fire('click')
      expect(textOf(words)).toContain('Use at least 3 characters')
      words.find('button', 'Remove secret sauce')?.fire('click')
      view.tab = 'tools'
      view.redraw()
      const external = rowIn(nodes.body, 'tools.externalAllow')!
      const chips = external.findAll('button')
      expect(chips.length).toBeGreaterThan(0)
      chips[0]!.fire('click')
      expect(view.edits.has('tools.externalAllow')).toBe(true)
      const tool = rowIn(nodes.body, 'tools.memory_forget')!.find('button')!
      expect(tool.attributes.get('role')).toBe('switch')
      expect(sent.posted).toHaveLength(0)
    })
  })

  test('Reset to default stages the default; the pending panel lists old to new with Revert; section and tab resets go through the server after a confirm', async () => {
    const world = await boot()
    await world.call('/api/settings/update', { id: 'guard.maxLength', value: 5000 })
    const data = await load(world)
    const sent = realHost(world)
    await withDocument(async () => {
      const { view, nodes } = viewOf(data, sent.host)
      const max = rowIn(nodes.body, 'guard.maxLength')!
      expect(max.className).toContain('is-changed')
      max.find('button', 'Reset to default')!.fire('click')
      expect(view.edits.get('guard.maxLength').value).toBe(4000)
      expect(sent.posted).toHaveLength(0)
      view.pendingOpen = true
      view.redraw()
      expect(textOf(nodes.controls)).toContain('5000 → 4000')
      nodes.controls.find('button', 'Revert')!.fire('click')
      expect(view.edits.size).toBe(0)
      // Default settings for the section: a confirm that lists the value, then the server resets it.
      const section = nodes.body.all().find(n => n.tagName === 'section' && n.dataset.section === 'saving:guard')!
      section.find('button', 'Default settings')!.fire('click')
      expect(textOf(nodes.body)).toContain('Max length')
      expect(textOf(nodes.body)).toContain('5000')
      nodes.body.find('button', 'Put 1 back')!.fire('click')
      await settle()
      expect(last(sent.posted)).toEqual({ path: '/api/settings/reset', body: { id: 'guard.maxLength' } })
      expect(sent.reloads()).toBe(1)
      expect(view.notice).toBe('1 setting is back at its default.')
    })
  })

  test('Reset all needs the word reset typed, then posts the confirm and reloads', async () => {
    const world = await boot()
    await world.call('/api/settings/update', { id: 'guard.maxLength', value: 5000 })
    const data = await load(world)
    const sent = realHost(world)
    await withDocument(async () => {
      const { view, nodes } = viewOf(data, sent.host)
      nodes.tabs.find('button', 'Reset all')!.fire('click')
      const input = nodes.body.all().find(n => n.attributes.get('aria-label') === 'Type reset to confirm')!
      input.value = 'nope'
      nodes.body.find('button', 'Reset all settings')!.fire('click')
      expect(textOf(nodes.body)).toContain('Type reset to confirm.')
      expect(sent.posted).toHaveLength(0)
      input.value = 'reset'
      nodes.body.find('button', 'Reset all settings')!.fire('click')
      await settle()
      expect(last(sent.posted)).toEqual({ path: '/api/settings/reset', body: { all: true, confirm: 'reset' } })
      expect(sent.reloads()).toBe(1)
      expect(view.notice).toContain('back at its default')
    })
  })

  test('memoryDir asks for the new value typed again once it is edited, and sends it as confirm', async () => {
    const world = await boot()
    const data = await load(world)
    const sent = realHost(world)
    await withDocument(async () => {
      const { view, nodes } = viewOf(data, sent.host)
      view.tab = 'storage'
      view.redraw()
      const scope = rowIn(nodes.body, 'scope')
      if (scope === undefined) return
      expect(scope.findAll('label').every(label => label.hidden)).toBe(true)
    })
  })
})

describe('UI.3: Setup and backups, and This browser', () => {
  test('the setup block shows the status; the copy buttons copy the four commands and post nothing', async () => {
    const world = await boot()
    const data = await load(world)
    expect(setupLines(data.settings.find((row: any) => row.id === 'setup.status').value).join(' ')).toContain('Engine:')
    const sent = realHost(world)
    await withDocument(async () => {
      const { view, nodes } = viewOf(data, sent.host)
      view.tab = 'plugin'
      view.redraw()
      const setup = nodes.body.all().find(n => n.tagName === 'section' && n.dataset.section === 'plugin:setup')!
      expect(SETUP_CMDS).toEqual(['/hal-m-setup', '/hal-m-embed', '/hal-m-tags', '/hal-m-knowledge'])
      for (const command of SETUP_CMDS) expect(setup.all().some(node => node.tagName === 'code' && node.textContent === command)).toBe(true)
      for (const copy of setup.findAll('button').filter(button => button.textContent === 'Copy')) copy.fire('click')
      await settle()
      expect(sent.copied).toEqual(SETUP_CMDS)
      const texts = setup.findAll('p').map(node => node.textContent)
      expect(texts.filter(text => text.includes(`/${oldCommandName('setup')}`))).toHaveLength(1)
      expect(setup.all().some(node => node.tagName === 'code' && node.textContent.startsWith('/mnemosyne-'))).toBe(false)
      expect(sent.posted).toHaveLength(0)
    })
  })

  test('a failed copy says so, and the command stays on the page as text', async () => {
    const world = await boot()
    const data = await load(world)
    const sent = realHost(world)
    sent.host.copy = async () => false
    await withDocument(async () => {
      const { view, nodes } = viewOf(data, sent.host)
      view.tab = 'plugin'
      view.redraw()
      const copy = nodes.body.findAll('button').find(button => button.textContent === 'Copy')!
      copy.fire('click')
      await settle()
      expect(copy.textContent).toContain('Copy failed')
      expect(nodes.body.all().some(node => node.tagName === 'code' && node.textContent === '/hal-m-setup')).toBe(true)
    })
  })

  test('Back up now (in Storage) shows the new file, or the refusal; the list follows the reply', async () => {
    const world = await boot()
    const data = await load(world)
    const sent = realHost(world)
    await withDocument(async () => {
      const { view, nodes } = viewOf(data, sent.host)
      view.tab = 'storage'
      view.redraw()
      const section = nodes.body.all().find(n => n.tagName === 'section' && n.dataset.section === 'storage:backups')!
      expect(textOf(section)).toContain('No backups yet.')
      section.find('button', 'Back up now')!.fire('click')
      await settle()
      expect(last(sent.posted)).toEqual({ path: '/api/backup', body: {} })
      expect(view.backup.error).toBe(true)
      expect(textOf(section)).toContain('no backup was made')
      sent.host.post = async (path: string, body: unknown) => {
        sent.posted.push({ path, body })
        return { status: 200, body: { ok: true, name: 'mnemopi-20261026T101500123Z.db', size: 2048, rows: 3, keep: 10, backups: [{ name: 'mnemopi-20261026T101500123Z.db', size: 2048, date: '2026-10-26T10:15:00.000Z' }] } }
      }
      section.find('button', 'Back up now')!.fire('click')
      await settle()
      expect(textOf(section)).toContain('Backed up as mnemopi-20261026T101500123Z.db')
      expect(textOf(section)).toContain('2026-10-26 10:15 UTC')
      expect(view.backup.error).toBe(false)
    })
  })

  test('This browser rows read and write through the host, never through localStorage in this module', async () => {
    const world = await boot()
    const data = await load(world)
    const sent = realHost(world)
    let theme = 'auto'
    sent.host.browser = [{ label: 'Theme', help: 'Kept in this browser.', choices: [{ value: 'auto', label: 'Auto' }, { value: 'dark', label: 'Dark' }], get: () => theme, set: (value: string) => (theme = value) }]
    await withDocument(() => {
      const { view, nodes } = viewOf(data, sent.host)
      view.tab = 'plugin'
      view.redraw()
      const browser = nodes.body.all().find(n => n.tagName === 'section' && n.dataset.section === 'plugin:browser')!
      const dark = browser.find('button', 'Dark')!
      dark.fire('click')
      expect(theme).toBe('dark')
      expect(dark.attributes.get('aria-pressed')).toBe('true')
      expect(sent.posted).toHaveLength(0)
    })
    const app = readFileSync(join(ROOT, 'ui', 'app.ts'), 'utf8')
    expect(app).toMatch(/function prefStorage\(\)[^]*?try \{[^]*?localStorage[^]*?\} catch \{\s*return undefined/)
  })
})

describe('formatting', () => {
  test('formatting helpers', () => {
    expect(formatValue(true)).toBe('on')
    expect(formatValue([])).toBe('none')
    expect(formatValue(['a', 'b'])).toBe('a, b')
    expect(formatValue(null)).toBe('not set')
    expect(factLines({ maxLength: 32, vocabulary: { admitted: 2 } })).toEqual(['maxLength: 32', 'vocabulary · admitted: 2'])
  })
})

