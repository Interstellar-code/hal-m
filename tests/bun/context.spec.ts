// POST /api/plugin/context and hooks/context.ts: the first-prompt context for an agent without the plugin,
// run for real against a temporary store made by the real engine.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { join } from 'node:path'
import { buildContext, contextQueries, recallRows } from '../../hooks/context'
import { serverModeFromEnv } from '../../ui/remote'
import type { ServerMode } from '../../ui/remote'
import { startServer } from '../../ui/server'
import type { Started } from '../../ui/server'
import { engineCall, ROOT, tempDir, toolCall } from './helpers'

const CLI = join(ROOT, 'engine', 'src', 'cli.ts')
const PASSWORD = 'a long enough password'
// biome-ignore lint: test helper
const json = (response: Response): Promise<any> => response.json()

describe('hooks/context.ts', () => {
  test('a prompt becomes its first sentences, each cut to 300 characters, without repeats', () => {
    expect(contextQueries('When do we deploy? Also fix the build. When do we deploy? One more. Last one.', 4)).toEqual(['When do we deploy?', 'Also fix the build.', 'One more.'])
    expect(contextQueries('x'.repeat(500), 2)[0]?.length).toBe(300)
    expect(contextQueries('   ', 3)).toEqual([])
  })

  test('recall rows are read from the engine reply; anything else gives none', () => {
    expect(recallRows(JSON.stringify({ results: [{ id: 'a1', session_id: 'project-x', content: 'one', truncated: true }, { nope: 1 }] }))).toEqual([{ id: 'a1', owner: 'project-x', content: 'one', truncated: true }])
    expect(recallRows('not json')).toEqual([])
    expect(recallRows('{}')).toEqual([])
  })

  test("the caller's own memories come before the global ones, each group in the engine's order", () => {
    const rows = [
      { id: 'g1', owner: 'global', content: 'global one', truncated: false },
      { id: 'p1', owner: 'project-x', content: 'project one', truncated: false },
      { id: 'g2', owner: 'global', content: 'global two', truncated: false },
      { id: 'p2', owner: 'project-x', content: 'project two', truncated: false },
    ]
    expect(buildContext({ summary: null, pinned: [] }, [rows], 5, 5, 'project-x').ids).toEqual(['p1', 'p2', 'g1', 'g2'])
    expect(buildContext({ summary: null, pinned: [] }, [rows], 5, 5, 'global').ids).toEqual(['g1', 'p1', 'g2', 'p2'])
    expect(buildContext({ summary: null, pinned: [] }, [rows], 3, 5, 'project-x').ids).toEqual(['p1', 'p2', 'g1'])
  })

  test('the text has the block first, shows a memory once, names no tool, and is empty when there is nothing', () => {
    const read = { summary: { id: 's1', owner: 'global', content: 'we fixed the build' }, pinned: [{ id: 'p1', owner: 'global', content: 'always use bun' }] }
    const answers = [[{ id: 'p1', owner: 'global', content: 'always use bun', truncated: false }, { id: 'r1', owner: 'project-x', content: 'deploys on thursdays', truncated: false }]]
    const built = buildContext(read, answers, 5, 5)
    expect(built.ids).toEqual(['s1', 'p1', 'r1'])
    expect(built.text.indexOf('Last session')).toBeLessThan(built.text.indexOf('may be relevant'))
    expect(built.text.match(/p1/g)?.length).toBe(1)
    expect(built.text).not.toContain('mcp__')
    expect(buildContext({ summary: null, pinned: [] }, [[]], 5, 5)).toEqual({ text: '', ids: [] })
  })
})

describe('POST /api/plugin/context, end to end', () => {
  let started: Started
  let base: string
  let auth: Record<string, string>
  const port = 18_000 + Math.floor(Math.random() * 20_000)

  beforeAll(async () => {
    const temp = tempDir('context')
    const store = join(temp.dir, 'store')
    // The same fact in two owners: the repo's own memory and a global one.
    await engineCall(CLI, store, 'global', [toolCall(1, 'mnemopi_remember', { content: 'Deploys of the billing service happen on Fridays at noon (global rule).', scope: 'global', memory_type: 'fact' })])
    await engineCall(CLI, store, 'project-billing', [toolCall(1, 'mnemopi_remember', { content: 'Deploys of the billing service happen on Thursdays at noon (billing repo).', scope: 'session', memory_type: 'fact' })])
    const mode = serverModeFromEnv({ MNEMOSYNE_UI_PASSWORD: PASSWORD, MNEMOSYNE_PORT: String(port), MNEMOSYNE_BIND: '127.0.0.1', MNEMOSYNE_SECURE_COOKIE: 'off' }) as ServerMode
    started = await startServer({ root: join(temp.dir, 'root'), store, cli: CLI, activityLog: join(temp.dir, 'activity.jsonl'), pluginRoot: ROOT, mode }, { warm: null, upkeep: false })
    base = `http://127.0.0.1:${started.port}`
    const login = await fetch(`${base}/api/login`, { method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json' }, body: JSON.stringify({ password: PASSWORD }) })
    const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    const made = await json(await fetch(`${base}/api/keys/create`, { method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ name: 'Codex on laptop' }) }))
    auth = { Authorization: `Bearer ${made.key}`, 'Content-Type': 'application/json' }
  }, 60_000)

  afterAll(() => started?.stop())

  const ask = (owner: string | undefined, body: unknown) =>
    fetch(`${base}/api/plugin/context`, { method: 'POST', headers: { ...auth, ...(owner === undefined ? {} : { 'HAL-M-Owner': owner }) }, body: JSON.stringify(body) })

  test('it needs a key, a valid owner and a text prompt', async () => {
    expect((await fetch(`${base}/api/plugin/context`, { method: 'POST', body: '{}' })).status).toBe(401)
    expect((await ask('someone-else', { prompt: 'x' })).status).toBe(400)
    expect((await ask('global', { prompt: 42 })).status).toBe(400)
  })

  test('a project owner sees its own memory and the global one; a global owner sees only the global one', async () => {
    const project = await json(await ask('project-billing', { prompt: 'When do deploys of the billing service happen?' }))
    expect(project.ok).toBe(true)
    expect(project.text).toContain('Thursdays')
    expect(project.text).toContain('Fridays')
    const global = await json(await ask(undefined, { prompt: 'When do deploys of the billing service happen?' }))
    expect(global.text).toContain('Fridays')
    expect(global.text).not.toContain('Thursdays')
  })

  test('the project memory is listed before the global one, although the engine ranks them by relevance alone', async () => {
    const project = await json(await ask('project-billing', { prompt: 'When do deploys of the billing service happen?' }))
    expect(project.text.indexOf('Thursdays')).toBeGreaterThan(-1)
    expect(project.text.indexOf('Thursdays')).toBeLessThan(project.text.indexOf('Fridays'))
  })

  test('an empty prompt asks only for the summary and pinned memories; nothing to show is an empty text', async () => {
    const empty = await json(await ask('global', {}))
    expect(empty.ok).toBe(true)
    expect(empty.text).toBe('')
  })
})
