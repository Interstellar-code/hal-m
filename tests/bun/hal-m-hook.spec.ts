// bin/hal-m-hook.mjs against a stub server: what it sends, what it prints, and that it never blocks the agent.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { join } from 'node:path'
import { isolatedEnv, ROOT, tempDir } from './helpers'

const HOOK = join(ROOT, 'bin', 'hal-m-hook.mjs')
const KEY = 'mn_test_key_for_the_hook_spec_only'

describe('hal-m-hook', () => {
  let stub: ReturnType<typeof Bun.serve>
  let url: string
  const seen: { auth: string | null; owner: string | null; body: unknown }[] = []
  let answer: () => Response = () => Response.json({ text: 'Long-term memories that may be relevant (HAL-M):\n- [a1 owner=global] we deploy on Fridays', ids: ['a1'], count: 1, ok: true })
  const tmp = tempDir('hook')

  beforeAll(() => {
    stub = Bun.serve({
      port: 0,
      async fetch(request) {
        seen.push({ auth: request.headers.get('authorization'), owner: request.headers.get('hal-m-owner'), body: await request.json() })
        return answer()
      },
    })
    url = `http://127.0.0.1:${stub.port}`
  })
  afterAll(() => stub.stop(true))

  async function run(mode: string, input: object, env: Record<string, string> = {}) {
    const child = Bun.spawn([process.execPath, HOOK, mode], {
      env: { ...(process.env as Record<string, string>), ...isolatedEnv(), TMPDIR: tmp.dir, TEMP: tmp.dir, TMP: tmp.dir, HALM_URL: url, HALM_KEY: KEY, HALM_OWNER: '', ...env },
      stdin: new Blob([JSON.stringify(input)]),
      stdout: 'pipe',
      stderr: 'pipe',
    })
    const [stdout, stderr, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
    return { stdout, stderr, code }
  }

  test('the first prompt of a session prints the context as additionalContext; the key is sent as a Bearer header only', async () => {
    seen.length = 0
    const out = await run('prompt', { session_id: 's1', hook_event_name: 'UserPromptSubmit', prompt: 'When do we deploy?' })
    expect(out.code).toBe(0)
    expect(JSON.parse(out.stdout)).toEqual({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: expect.stringContaining('we deploy on Fridays') } })
    expect(seen).toEqual([{ auth: `Bearer ${KEY}`, owner: null, body: { prompt: 'When do we deploy?' } }])
    expect(out.stdout + out.stderr).not.toContain(KEY)
  })

  test('the second prompt of the same session prints nothing and asks nothing; another session asks again', async () => {
    seen.length = 0
    const again = await run('prompt', { session_id: 's1', prompt: 'and now?' })
    expect(again.stdout).toBe('')
    expect(seen).toEqual([])
    const other = await run('prompt', { session_id: 's2', prompt: 'new session' })
    expect(other.stdout).not.toBe('')
    expect(seen.length).toBe(1)
  })

  test('reset (after a compaction) makes the next prompt get the context again', async () => {
    seen.length = 0
    expect((await run('reset', { session_id: 's1' })).stdout).toBe('')
    const out = await run('prompt', { session_id: 's1', prompt: 'after the compaction' })
    expect(out.stdout).not.toBe('')
    expect(seen.length).toBe(1)
  })

  test('HALM_OWNER becomes the HAL-M-Owner header', async () => {
    seen.length = 0
    await run('prompt', { session_id: 's-owner', prompt: 'x' }, { HALM_OWNER: 'project-billing' })
    expect(seen[0]?.owner).toBe('project-billing')
  })

  test('nothing is printed, and the exit code is 0, when the setup or the server is wrong', async () => {
    seen.length = 0
    expect(await run('prompt', { session_id: 'n1' }, { HALM_KEY: '' })).toMatchObject({ stdout: '', code: 0 })
    expect(await run('prompt', { session_id: 'n2' }, { HALM_URL: '' })).toMatchObject({ stdout: '', code: 0 })
    expect(await run('prompt', { session_id: 'n3' }, { HALM_URL: 'http://127.0.0.1:1' })).toMatchObject({ stdout: '', code: 0 })
    answer = () => new Response('nope', { status: 401 })
    expect(await run('prompt', { session_id: 'n4' })).toMatchObject({ stdout: '', code: 0 })
    answer = () => Response.json({ text: '' })
    expect(await run('prompt', { session_id: 'n5' })).toMatchObject({ stdout: '', code: 0 })
    answer = () => new Response(null, { status: 200 })
    expect(await run('prompt', { session_id: 'n6' })).toMatchObject({ stdout: '', code: 0 })
    expect(await run('bogus', { session_id: 'n7' })).toMatchObject({ stdout: '', code: 0 })
  })

  test('a slow server is cut at the timeout and the agent goes on', async () => {
    answer = () => new Response(new ReadableStream({ start() {} }), { status: 200 })
    const started = Date.now()
    const out = await run('prompt', { session_id: 'slow' }, { HALM_HOOK_TIMEOUT_MS: '300' })
    expect(out).toMatchObject({ stdout: '', code: 0 })
    expect(Date.now() - started).toBeLessThan(3000)
  })
})
