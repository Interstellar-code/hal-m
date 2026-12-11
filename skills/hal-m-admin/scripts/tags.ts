// HAL-M admin skill: tag backfill for an agent (the same writes as /hal-m-tags apply, without the model calls: the agent
// proposes the tags itself).
//   bun tags.ts --root <data root> [--store <dir>] list [--all]    memories to tag (untagged, or --all for a retag), as JSON
//   bun tags.ts --root <data root> [--store <dir>] save            the proposals on stdin ({"mode":"tags"|"retag","proposals":[...]}), checked and saved
//   bun tags.ts --root <data root> [--store <dir>] apply --confirm writes the saved proposals
//
// A proposal is { id, owner, sha256, tags: [...], kind?, candidates?, prior? }; id, owner, sha256 (and tagsSha256 as `prior`
// for a retag) are copied from `list`. Never include a memory's text. `apply` is exactly /hal-m-tags apply: it backs the store up
// first, rereads every row, skips any that changed or gained tags since `list`, writes only metadata.tags (and a kind a retag may
// fill), keeps at most tags.maxPerMemory tags, and counts new tags toward the vocabulary. It refuses without --confirm: pass it
// only after the user has said yes. It does not work against a HAL-M server.
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { GET_BATCH, judge, judgeRetag, kindIsOpen, PROPOSALS_FILE, parseProposalsFile, parseRows } from '../../../hooks/backfill'
import type { Proposal, Row } from '../../../hooks/backfill'
import { callOutcome } from '../../../hooks/activity-log'
import { buildRequests, engineEnv, parseReplies } from '../../../hooks/engine'
import type { EngineRequest } from '../../../hooks/engine'
import { CONFIG_FILE, parseConfig } from '../../../hooks/settings'

const ENGINE_PACKAGE = '@oh-my-pi/pi-mnemopi'
const BIN = resolve(import.meta.dir, '..', '..', '..', 'bin')

const fail = (message: string): never => {
  console.error(`hal-m tags: ${message}`)
  process.exit(1)
}

const argv = process.argv.slice(2)
const take = (flag: string): string | undefined => {
  const at = argv.indexOf(flag)
  if (at < 0) return undefined
  const value = argv[at + 1]
  if (!value || value.startsWith('--')) return fail(`${flag} needs a value`)
  argv.splice(at, 2)
  return value
}
const flag = (name: string) => {
  const at = argv.indexOf(name)
  if (at >= 0) argv.splice(at, 1)
  return at >= 0
}
const rootArg = take('--root')
const storeArg = take('--store')
const confirmed = flag('--confirm')
const all = flag('--all')
const [command, ...extra] = argv
if (extra.length > 0 || !['list', 'save', 'apply'].includes(command ?? '')) fail('usage: tags.ts --root <data root> [--store <dir>] list [--all] | save | apply --confirm')
if (!rootArg || !rootArg.startsWith('/')) fail('--root <absolute data root> is required (usually ~/.hal-m)')
const root = rootArg!.replace(/\/+$/, '')
const store = storeArg ?? `${root}/store`
const memories = (args: string[], stdin?: string) =>
  Bun.spawnSync(['bun', `${BIN}/memories.ts`, ...args], { ...(stdin === undefined ? {} : { stdin: Buffer.from(stdin) }) })

if (command === 'list') {
  const ran = memories(['--store', store, 'list', all ? '--all' : '--untagged'])
  if (ran.exitCode !== 0) fail(ran.stderr.toString().trim().slice(-300))
  process.stdout.write(ran.stdout)
  process.exit(0)
}

const file = `${root}/${PROPOSALS_FILE}`
if (command === 'save') {
  const text = await Bun.stdin.text()
  try {
    parseProposalsFile(text)
  } catch (error) {
    fail((error as Error).message)
  }
  const ran = memories(['save', file], text)
  if (ran.exitCode !== 0) fail(ran.stderr.toString().trim().slice(-300))
  console.log(`saved the proposals to ${file}; next: apply --confirm after the user agrees`)
  process.exit(0)
}

// apply
if (!confirmed) fail('apply changes the store: run it again with --confirm only after the user has said yes to it')
const cli = `${root}/engine/node_modules/${ENGINE_PACKAGE}/src/cli.ts`
if (!existsSync(cli)) fail(`the engine is not installed under ${root}: the user runs /hal-m-setup first`)
if (!existsSync(file)) fail('no saved proposals: run save first')
let saved: ReturnType<typeof parseProposalsFile>
try {
  saved = parseProposalsFile(readFileSync(file, 'utf8'))
} catch (error) {
  fail(`the saved proposals cannot be used (${(error as Error).message})`)
}
const { mode, proposals } = saved!
const retag = mode === 'retag'
if (proposals.length === 0) fail('the saved proposals list is empty')

const backup = memories(['--store', store, 'backup', root])
if (backup.exitCode !== 0) fail(`stopped: the backup failed, nothing was changed (${backup.stderr.toString().trim().slice(-300)})`)
console.log(`backed up: ${backup.stdout.toString().trim()}`)

const tagMax = parseConfig(existsSync(`${root}/${CONFIG_FILE}`) ? readFileSync(`${root}/${CONFIG_FILE}`, 'utf8') : undefined).tags.maxPerMemory
const byOwner = new Map<string, Proposal[]>()
for (const proposal of proposals) byOwner.set(proposal.owner, [...(byOwner.get(proposal.owner) ?? []), proposal])
const counts = { gone: 0, tagged: 0, untaggable: 0, changed: 0, same: 0 }
let written = 0
let failed = 0
let firstError = ''
const offered: string[] = []

for (const [owner, proposed] of byOwner) {
  const current = new Map<string, Row>()
  for (let at = 0; at < proposed.length; at += GET_BATCH) {
    const got = memories(['--store', store, 'get', ...proposed.slice(at, at + GET_BATCH).map(p => p.id)])
    if (got.exitCode !== 0) fail(`reading the memories failed: ${got.stderr.toString().trim().slice(-300)}`)
    for (const row of parseRows(got.stdout.toString())) current.set(row.id, row)
  }
  const list: Proposal[] = []
  for (const proposal of proposed) {
    const verdict = (retag ? judgeRetag : judge)(proposal, current.get(proposal.id))
    if (verdict === 'write') list.push(proposal)
    else counts[verdict]++
  }
  if (list.length === 0) continue
  const requests: EngineRequest[] = list.map(p => [
    'mnemopi_update',
    { memory_id: p.id, metadata: { tags: p.tags.slice(0, tagMax) }, ...(retag && p.kind !== undefined && kindIsOpen(current.get(p.id)!) ? { memory_type: p.kind } : {}) },
  ])
  // Metadata only: embeddings stay off for these runs, so no model is loaded.
  const run = Bun.spawnSync(['bun', cli, 'mcp'], {
    stdin: Buffer.from(buildRequests(requests)),
    env: { ...process.env, ...engineEnv(store, owner, { embeddings: false }) },
    timeout: 120_000,
  })
  const answers = parseReplies(requests.length, run.stdout.toString(), run.exitCode, run.stderr.toString())
  list.forEach((proposal, i) => {
    const answer = answers[i]
    if (typeof answer === 'string' && callOutcome('update', {}, answer).ok) {
      written++
      offered.push(...(proposal.candidates ?? []))
    } else {
      failed++
      firstError ||= answer instanceof Error ? answer.message : (callOutcome('update', {}, answer ?? '').error ?? 'the engine gave no reply')
    }
  })
}

console.log(`${retag ? 'Retagged' : 'Tagged'} ${written} of ${proposals.length} proposed.`)
console.log(
  retag
    ? `Skipped: ${counts.gone} gone, ${counts.same} already as proposed, ${counts.untaggable} cannot be tagged, ${counts.changed} changed since list.`
    : `Skipped: ${counts.gone} gone, ${counts.tagged} already tagged, ${counts.untaggable} cannot be tagged, ${counts.changed} changed since list.`,
)
if (failed > 0) console.log(`${failed} update(s) failed (${firstError}).`)
if (offered.length > 0) {
  const counted = Bun.spawnSync(['bun', `${BIN}/vocab.ts`, '--root', root, 'candidates'], { stdin: Buffer.from(JSON.stringify({ tags: offered })) })
  console.log(counted.exitCode === 0 ? counted.stdout.toString().trim() : `New tags were not counted: ${counted.stderr.toString().trim().slice(-200)}`)
}
process.exit(failed > 0 ? 1 : 0)
