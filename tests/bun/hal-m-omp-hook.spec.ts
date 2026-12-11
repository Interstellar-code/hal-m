// bin/hal-m-omp-hook.ts with a fake OMP hook API and a stub server: when it injects, what it sends, and that it never blocks OMP.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import hook, { fetchContext } from '../../bin/hal-m-omp-hook'

const KEY = 'mn_test_key_for_the_omp_hook_spec_only'

type Handler = (event: { prompt?: unknown }) => unknown
function fakePi() {
  const handlers = new Map<string, Handler>()
  hook({ on: (event, handler) => void handlers.set(event, handler) })
  return {
    names: [...handlers.keys()],
    fire: (event: string, payload: { prompt?: unknown } = {}) => handlers.get(event)?.(payload),
  }
}

describe('hal-m-omp-hook', () => {
  let stub: ReturnType<typeof Bun.serve>
  const seen: { auth: string | null; owner: string | null; body: unknown }[] = []
  let answer: () => Response = () => Response.json({ text: 'Long-term memories that may be relevant (HAL-M):\n- [a1 owner=global] we deploy on Fridays' })
  const saved = { ...process.env }

  beforeAll(() => {
    stub = Bun.serve({
      port: 0,
      async fetch(request) {
        seen.push({ auth: request.headers.get('authorization'), owner: request.headers.get('hal-m-owner'), body: await request.json() })
        return answer()
      },
    })
    process.env.HALM_URL = `http://127.0.0.1:${stub.port}`
    process.env.HALM_KEY = KEY
    process.env.HALM_OWNER = ''
  })
  afterAll(() => {
    stub.stop(true)
    for (const name of ['HALM_URL', 'HALM_KEY', 'HALM_OWNER', 'HALM_HOOK_TIMEOUT_MS']) {
      if (saved[name] === undefined) delete process.env[name]
      else process.env[name] = saved[name]
    }
  })

  test('it listens for the prompt and the four events that re-arm it', () => {
    expect(fakePi().names.sort()).toEqual(['before_agent_start', 'session_clear', 'session_compact', 'session_start', 'session_switch'])
  })

  test('the first prompt returns a hidden custom message; the second adds nothing', async () => {
    seen.length = 0
    const pi = fakePi()
    const first = (await pi.fire('before_agent_start', { prompt: 'When do we deploy?' })) as { message: { customType: string; content: string; display: boolean } }
    expect(first.message).toMatchObject({ customType: 'hal-m-memory', display: false })
    expect(first.message.content).toContain('we deploy on Fridays')
    expect(seen).toEqual([{ auth: `Bearer ${KEY}`, owner: null, body: { prompt: 'When do we deploy?' } }])
    expect(await pi.fire('before_agent_start', { prompt: 'and now?' })).toBeUndefined()
    expect(seen.length).toBe(1)
  })

  test('a session switch, clear, start or compaction makes the next prompt get the context again', async () => {
    for (const event of ['session_switch', 'session_clear', 'session_start', 'session_compact']) {
      seen.length = 0
      const pi = fakePi()
      await pi.fire('before_agent_start', { prompt: 'one' })
      expect(await pi.fire('before_agent_start', { prompt: 'two' })).toBeUndefined()
      pi.fire(event)
      expect(await pi.fire('before_agent_start', { prompt: 'three' })).toBeDefined()
      expect(seen.length).toBe(2)
    }
  })

  test('HALM_OWNER becomes the HAL-M-Owner header', async () => {
    seen.length = 0
    expect((await fetchContext('x', { ...process.env, HALM_OWNER: 'project-billing' })).length).toBeGreaterThan(0)
    expect(seen[0]?.owner).toBe('project-billing')
  })

  test('with no setup, a bad answer, an empty answer or a slow server it adds nothing', async () => {
    expect(await fetchContext('x', { HALM_URL: process.env.HALM_URL })).toBe('')
    expect(await fetchContext('x', { HALM_KEY: KEY })).toBe('')
    expect(await fetchContext('x', { HALM_URL: 'http://127.0.0.1:1', HALM_KEY: KEY })).toBe('')
    answer = () => new Response('no', { status: 401 })
    expect(await fetchContext('x')).toBe('')
    answer = () => Response.json({ text: '' })
    expect(await fetchContext('x')).toBe('')
    answer = () => new Response(new ReadableStream({ start() {} }), { status: 200 })
    const started = Date.now()
    expect(await fetchContext('x', { ...process.env, HALM_HOOK_TIMEOUT_MS: '300' })).toBe('')
    expect(Date.now() - started).toBeLessThan(3000)
    answer = () => Response.json({ text: 'x' })
  })

  test('a handler that fails to reach the server returns nothing, not an error', async () => {
    const pi = fakePi()
    const url = process.env.HALM_URL
    process.env.HALM_URL = 'http://127.0.0.1:1'
    expect(await pi.fire('before_agent_start', { prompt: 'x' })).toBeUndefined()
    process.env.HALM_URL = url
  })
})
