#!/usr/bin/env node
// hal-m-hook: puts HAL-M memories in front of an agent's first prompt, for agents that have hooks but not the Claude Code
// plugin (Codex, and Claude Code without the plugin). No dependencies: it runs on Node 18+ and on Bun, and talks only to
// the HAL-M server's POST /api/plugin/context.
//
//   hal-m-hook prompt   a UserPromptSubmit hook: on the first prompt of a session, prints the context as JSON
//                       { hookSpecificOutput: { hookEventName, additionalContext } } on stdout; later prompts print nothing.
//   hal-m-hook reset    a PostCompact (or similar) hook: the next prompt gets the context again.
//
// Environment: HALM_URL (the server, for example https://hal-m.<tailnet>.ts.net), HALM_KEY (a device key; read from the
// environment only, never from an argument), HALM_OWNER (optional: global, or project-<id>), HALM_HOOK_TIMEOUT_MS (default 4000).
// It never blocks the agent: any problem (no URL or key, server down, bad answer, slow answer) prints nothing and exits 0.
// It never prints the key, and it writes nothing but one empty marker file per session under the temp folder.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const stdin = async () => {
  let text = ''
  process.stdin.setEncoding('utf8')
  for await (const chunk of process.stdin) text += chunk
  return text
}

async function main() {
  const mode = process.argv[2]
  if (mode !== 'prompt' && mode !== 'reset') return
  let input = {}
  try {
    input = JSON.parse((await stdin()) || '{}')
  } catch {
    input = {}
  }
  const session = String(input.session_id ?? input.sessionId ?? 'default')
  const dir = join(tmpdir(), 'hal-m-hook')
  const marker = join(dir, createHash('sha256').update(session).digest('hex').slice(0, 32))
  if (mode === 'reset') {
    rmSync(marker, { force: true })
    return
  }
  const base = (process.env.HALM_URL ?? '').trim().replace(/\/+$/, '')
  const key = (process.env.HALM_KEY ?? '').trim()
  if (base === '' || key === '' || existsSync(marker)) return
  // Marked before the call: a slow or failed first prompt does not retry on the next one and delay every prompt.
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  writeFileSync(marker, '', { mode: 0o600 })
  const headers = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
  const owner = (process.env.HALM_OWNER ?? '').trim()
  if (owner !== '') headers['HAL-M-Owner'] = owner
  const timeout = Number(process.env.HALM_HOOK_TIMEOUT_MS) > 0 ? Number(process.env.HALM_HOOK_TIMEOUT_MS) : 4000
  const prompt = typeof input.prompt === 'string' ? input.prompt.slice(0, 8000) : ''
  const response = await fetch(`${base}/api/plugin/context`, { method: 'POST', headers, body: JSON.stringify({ prompt }), signal: AbortSignal.timeout(timeout) })
  if (!response.ok) return
  const answer = await response.json()
  if (typeof answer?.text !== 'string' || answer.text === '') return
  const event = typeof input.hook_event_name === 'string' ? input.hook_event_name : 'UserPromptSubmit'
  process.stdout.write(`${JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: answer.text } })}\n`)
}

main().then(
  () => process.exit(0),
  () => process.exit(0),
)
