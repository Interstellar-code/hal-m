// hal-m-omp-hook: puts HAL-M memories in front of the first prompt of an OMP (oh-my-pi) session, and again after the
// session is switched, cleared or compacted. Copy it to ~/.omp/agent/hooks/pre/hal-m.ts (docs/agents/omp.md).
//
// It talks only to the HAL-M server's POST /api/plugin/context (hooks/context.ts, ui/remote.ts) and has no imports, so it
// loads from any folder. Environment: HALM_URL, HALM_KEY (a device key, read from the environment only), optional
// HALM_OWNER (global, or project-<id>) and HALM_HOOK_TIMEOUT_MS (default 4000). With no URL or key, or on any failure or
// timeout, it adds nothing and OMP carries on. It never logs the key.
//
// OMP calls the default export once with its hook API. `before_agent_start` carries the user's prompt text and may return
// a message that goes into the session's context (checked against @oh-my-pi/pi-coding-agent 19.4.11: hooks/types.ts).

type HookEvent = { prompt?: unknown }
type HookApi = { on(event: string, handler: (event: HookEvent) => unknown): void }

const REARM_EVENTS = ['session_start', 'session_switch', 'session_clear', 'session_compact'] as const

/** The context text for a prompt, or '' when there is none or anything goes wrong. */
export async function fetchContext(prompt: string, env: Record<string, string | undefined> = process.env): Promise<string> {
  const base = (env.HALM_URL ?? '').trim().replace(/\/+$/, '')
  const key = (env.HALM_KEY ?? '').trim()
  if (base === '' || key === '') return ''
  const headers: Record<string, string> = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
  const owner = (env.HALM_OWNER ?? '').trim()
  if (owner !== '') headers['HAL-M-Owner'] = owner
  const timeout = Number(env.HALM_HOOK_TIMEOUT_MS) > 0 ? Number(env.HALM_HOOK_TIMEOUT_MS) : 4000
  try {
    const response = await fetch(`${base}/api/plugin/context`, { method: 'POST', headers, body: JSON.stringify({ prompt: prompt.slice(0, 8000) }), signal: AbortSignal.timeout(timeout) })
    if (!response.ok) return ''
    const answer = (await response.json()) as { text?: unknown }
    return typeof answer?.text === 'string' ? answer.text : ''
  } catch {
    return ''
  }
}

export default function (pi: HookApi): void {
  // Armed at start: the first prompt of a session gets the context; the events below arm it again.
  let armed = true
  for (const event of REARM_EVENTS) pi.on(event, () => void (armed = true))
  pi.on('before_agent_start', async event => {
    if (!armed) return undefined
    armed = false
    const text = await fetchContext(typeof event.prompt === 'string' ? event.prompt : '')
    if (text === '') return undefined
    return { message: { customType: 'hal-m-memory', content: text, display: false } }
  })
}
