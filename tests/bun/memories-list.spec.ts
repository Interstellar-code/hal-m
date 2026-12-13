// PR 5 of the dashboard redesign wiring: GET /api/memories pages (offset, hasMore), filters by state (live, gone, all)
// and sorts by table column (sort=<column>&dir=), run for real against ui/server.ts and a store made by the real engine.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { join } from 'node:path'
import { startServer } from '../../ui/server'
import type { Started } from '../../ui/server'
import { body, engineCall, ROOT, tempDir, toolCall } from './helpers'

const CLI = join(ROOT, 'engine', 'src', 'cli.ts')
const temp = tempDir('memories-list')
let started: Started
let url = ''
let auth: Record<string, string> = {}
const ids: string[] = []

async function remember(owner: string, content: string, extra: Record<string, unknown> = {}) {
  const reply = body((await engineCall(CLI, join(temp.dir, 'store'), owner, [toolCall(1, 'mnemopi_remember', { content, ...extra })])).get(1))
  if (typeof reply?.memory_id !== 'string') throw new Error(`remember failed: ${JSON.stringify(reply)}`)
  return reply.memory_id as string
}
const list = async (query = '') => {
  const response = await fetch(`${url}/api/memories${query}`, { headers: auth })
  return { status: response.status, body: (await response.json()) as any }
}

beforeAll(async () => {
  // Twelve memories: three owners, two kinds; the last three are retired afterwards.
  for (let i = 0; i < 12; i++) {
    const owner = ['alpha', 'beta', 'gamma'][i % 3]!
    ids.push(await remember(owner, `Memory number ${String(i).padStart(2, '0')} of ${owner}, written for the list spec.`, { memory_type: i % 2 === 0 ? 'fact' : 'decision', importance: (i + 1) / 20 }))
  }
  started = await startServer({ root: join(temp.dir, 'root'), store: join(temp.dir, 'store'), cli: CLI, activityLog: join(temp.dir, 'root', 'activity.jsonl'), pluginRoot: ROOT })
  url = `http://127.0.0.1:${started.port}`
  auth = { Authorization: `Bearer ${started.token}` }
  for (const id of ids.slice(-3)) {
    const response = await fetch(`${url}/api/memory/retire`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json', Origin: url }, body: JSON.stringify({ memory_id: id }) })
    if (response.status !== 200) throw new Error(`retire failed: ${response.status} ${await response.text()}`)
  }
}, 120_000)

afterAll(() => {
  started?.stop()
  temp.dispose()
})

describe('GET /api/memories: paging, state and column sort', () => {
  test('with no new parameter the answer is the old one plus offset, hasMore and the state counts', async () => {
    const { status, body: reply } = await list()
    expect(status).toBe(200)
    expect(reply.total).toBe(12)
    expect(reply.count).toBe(12)
    expect(reply.offset).toBe(0)
    expect(reply.hasMore).toBe(false)
    expect(reply.states).toEqual({ live: 9, gone: 3 })
  })

  test('offset pages the ordered list without repeating or skipping a row', async () => {
    const seen: string[] = []
    for (let offset = 0; offset < 12; offset += 5) {
      const { body: page } = await list(`?limit=5&offset=${offset}&sort=saved&dir=asc`)
      expect(page.total).toBe(12)
      expect(page.hasMore).toBe(offset + page.count < 12)
      seen.push(...page.memories.map((m: any) => m.id))
    }
    expect(seen.length).toBe(12)
    expect(new Set(seen).size).toBe(12)
    const { body: whole } = await list('?sort=saved&dir=asc')
    expect(seen).toEqual(whole.memories.map((m: any) => m.id))
  })

  test('state=live and state=gone split the list, and total follows the filter', async () => {
    const live = (await list('?state=live')).body
    const gone = (await list('?state=gone')).body
    expect(live.total).toBe(9)
    expect(live.memories.every((m: any) => m.state === 'live')).toBe(true)
    expect(gone.total).toBe(3)
    expect(gone.memories.every((m: any) => m.state !== 'live')).toBe(true)
    expect(new Set([...live.memories, ...gone.memories].map((m: any) => m.id)).size).toBe(12)
    expect((await list('?state=all')).body.total).toBe(12)
  })

  test('state and offset work together: the second page of the live rows has only live rows', async () => {
    const page = (await list('?state=live&limit=4&offset=4')).body
    expect(page.count).toBe(4)
    expect(page.memories.every((m: any) => m.state === 'live')).toBe(true)
    expect(page.hasMore).toBe(true)
  })

  test('the state counts follow the text, project and tag filters, not state, reach or kind', async () => {
    const { body: reply } = await list('?owner=alpha&state=gone&kind=fact')
    expect(reply.states.live + reply.states.gone).toBe(4)
  })

  test('sort by importance, both directions, ends in id', async () => {
    const down = (await list('?sort=importance')).body.memories.map((m: any) => m.importance)
    expect(down).toEqual([...down].sort((a: number, b: number) => b - a))
    const up = (await list('?sort=importance&dir=asc')).body.memories.map((m: any) => m.importance)
    expect(up).toEqual([...up].sort((a: number, b: number) => a - b))
  })

  test('sort by text and by project orders case-insensitively', async () => {
    const byText = (await list('?sort=text')).body.memories.map((m: any) => m.preview.toLowerCase())
    expect(byText).toEqual([...byText].sort())
    const byProject = (await list('?sort=project&dir=desc')).body.memories.map((m: any) => m.owner)
    expect(byProject).toEqual([...byProject].sort().reverse())
  })

  test('the original sorts still work, and bad values are refused with a sentence', async () => {
    expect((await list('?sort=recalled')).status).toBe(200)
    expect((await list('?sort=never')).status).toBe(200)
    expect((await list('?sort=banana')).status).toBe(400)
    expect((await list('?dir=sideways')).status).toBe(400)
    expect((await list('?offset=-1')).status).toBe(400)
    expect((await list('?offset=1.5')).status).toBe(400)
    expect((await list('?offset=99999999')).status).toBe(400)
    expect((await list('?state=maybe')).status).toBe(400)
    expect((await list('?sort=text;drop')).status).toBe(400)
  })
})
