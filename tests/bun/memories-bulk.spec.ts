// PR 6 of the dashboard redesign wiring: POST /api/memory/bulk, run for real against ui/server.ts and a store made by the
// real engine. Each action goes through the single-memory handlers, so these specs check the batch behaviour: one result
// per id, partial failure, the cap, the forget confirm, the tag merge.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { BULK_MAX_IDS, startServer } from '../../ui/server'
import type { Started } from '../../ui/server'
import { body, engineCall, ROOT, tempDir, toolCall } from './helpers'

const CLI = join(ROOT, 'engine', 'src', 'cli.ts')
const temp = tempDir('memories-bulk')
const log = join(temp.dir, 'root', 'activity.jsonl')
let started: Started
let url = ''
let auth: Record<string, string> = {}
const ids: string[] = []

async function remember(owner: string, content: string) {
  const reply = body((await engineCall(CLI, join(temp.dir, 'store'), owner, [toolCall(1, 'mnemopi_remember', { content, memory_type: 'fact' })])).get(1))
  if (typeof reply?.memory_id !== 'string') throw new Error(`remember failed: ${JSON.stringify(reply)}`)
  return reply.memory_id as string
}
const bulk = async (payload: unknown) => {
  const response = await fetch(`${url}/api/memory/bulk`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json', Origin: url }, body: JSON.stringify(payload) })
  return { status: response.status, body: (await response.json()) as any }
}
const row = async (id: string) => (await (await fetch(`${url}/api/memories?limit=1000`, { headers: auth })).json() as any).memories.find((m: any) => m.id === id)
const logged = () => readFileSync(log, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line))

beforeAll(async () => {
  for (let i = 0; i < 6; i++) ids.push(await remember(i < 3 ? 'alpha' : 'beta', `Bulk spec memory ${i}, a short fact written for the spec.`))
  started = await startServer({ root: join(temp.dir, 'root'), store: join(temp.dir, 'store'), cli: CLI, activityLog: log, pluginRoot: ROOT })
  url = `http://127.0.0.1:${started.port}`
  auth = { Authorization: `Bearer ${started.token}` }
}, 120_000)

afterAll(() => {
  started?.stop()
  temp.dispose()
})

describe('POST /api/memory/bulk', () => {
  test('pin and unpin several memories, one result each', async () => {
    const pinned = await bulk({ ids: ids.slice(0, 3), action: 'pin' })
    expect(pinned.status).toBe(200)
    expect(pinned.body).toMatchObject({ action: 'pin', requested: 3, done: 3, failed: 0 })
    expect(pinned.body.results.map((r: any) => r.id)).toEqual(ids.slice(0, 3))
    expect((await row(ids[0]!)).metadata.pinned).toBe(true)
    const unpinned = await bulk({ ids: ids.slice(0, 3), action: 'unpin' })
    expect(unpinned.body.done).toBe(3)
    expect((await row(ids[0]!)).metadata.pinned).toBe(false)
  })

  test('retire, then retire again: the second batch fails per id, not as a whole', async () => {
    const first = await bulk({ ids: ids.slice(0, 2), action: 'retire' })
    expect(first.body).toMatchObject({ done: 2, failed: 0 })
    expect((await row(ids[0]!)).state).not.toBe('live')
    const second = await bulk({ ids: [ids[0], ids[2]], action: 'retire' })
    expect(second.status).toBe(200)
    expect(second.body).toMatchObject({ done: 1, failed: 1 })
    expect(second.body.results[0]).toMatchObject({ id: ids[0], ok: false, status: 409 })
    expect(second.body.results[1]).toMatchObject({ id: ids[2], ok: true })
  })

  test('restore brings the retired ones back', async () => {
    const reply = await bulk({ ids: ids.slice(0, 3), action: 'restore' })
    expect(reply.body).toMatchObject({ done: 3, failed: 0 })
    expect((await row(ids[0]!)).state).toBe('live')
  })

  test('add_tag keeps each memory\'s own tags and adds one, and a repeat changes nothing', async () => {
    await fetch(`${url}/api/memory/update`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json', Origin: url }, body: JSON.stringify({ memory_id: ids[3], tags: ['first'] }) })
    const reply = await bulk({ ids: [ids[3], ids[4]], action: 'add_tag', tag: 'Design' })
    expect(reply.body).toMatchObject({ done: 2, failed: 0 })
    expect((await row(ids[3]!)).tags).toEqual(['first', 'design'])
    expect((await row(ids[4]!)).tags).toEqual(['design'])
    const again = await bulk({ ids: [ids[3]], action: 'add_tag', tag: 'design' })
    expect(again.body.done).toBe(1)
    expect((await row(ids[3]!)).tags).toEqual(['first', 'design'])
  })

  test('an unknown id is a failed result with 404, the rest still run', async () => {
    const reply = await bulk({ ids: ['no-such-memory', ids[5]], action: 'pin' })
    expect(reply.body).toMatchObject({ done: 1, failed: 1 })
    expect(reply.body.results[0]).toMatchObject({ id: 'no-such-memory', ok: false, status: 404 })
  })

  test('duplicate ids run once', async () => {
    const reply = await bulk({ ids: [ids[5], ids[5]], action: 'unpin' })
    expect(reply.body.requested).toBe(1)
  })

  test('forget needs confirm: true, and then deletes for good', async () => {
    const refused = await bulk({ ids: [ids[5]], action: 'forget' })
    expect(refused.status).toBe(400)
    expect(await row(ids[5]!)).toBeDefined()
    const done = await bulk({ ids: [ids[5]], action: 'forget', confirm: true })
    expect(done.body).toMatchObject({ done: 1, failed: 0 })
    expect(await row(ids[5]!)).toBeUndefined()
  })

  test('a malformed request is a 400 and changes nothing', async () => {
    expect((await bulk({ ids: [], action: 'pin' })).status).toBe(400)
    expect((await bulk({ ids: ids.slice(0, 1), action: 'explode' })).status).toBe(400)
    expect((await bulk({ ids: ids.slice(0, 1), action: 'add_tag' })).status).toBe(400)
    expect((await bulk({ ids: ids.slice(0, 1), action: 'pin', extra: 1 })).status).toBe(400)
    expect((await bulk({ ids: Array.from({ length: BULK_MAX_IDS + 1 }, (_, i) => `id-${i}`), action: 'pin' })).status).toBe(400)
    expect((await bulk({ ids: [5], action: 'pin' })).status).toBe(400)
  })

  test('each memory leaves its own line in the activity log, origin ui', async () => {
    const lines = logged().filter(line => line.origin === 'ui' && ['retire', 'restore', 'forget'].includes(line.action))
    expect(lines.length).toBeGreaterThanOrEqual(6)
  })

  test('the route is POST only and needs the same origin', async () => {
    expect((await fetch(`${url}/api/memory/bulk`, { headers: auth })).status).toBe(405)
    const response = await fetch(`${url}/api/memory/bulk`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json', Origin: 'http://evil.example' }, body: '{}' })
    expect(response.status).toBe(403)
  })
})
