// HAL-M admin skill: the embeddings backfill, runnable by an agent (the same work as /hal-m-embed).
//   bun embed.ts --root <data root> [--store <dir>] [status|apply|rebuild] [--confirm]
//
// status (the default) is a dry run: it counts the memories with no vector and writes nothing.
// apply fills the missing vectors; rebuild wipes and redoes every vector (needed after a model change). Both back the store up
// first (bin/memories.ts backup) and stop if the backup fails, and both refuse to run without --confirm: the agent passes it
// only after the user has said yes to this exact run. Local only, with the same pins the plugin sends (hooks/engine.ts engineEnv):
// no memory text ever goes to an embedding service.
// The root is required (no default), so the script never reaches the real folder by leaving it out. It does not read the plugin's
// `embeddings` option: do not run it when the user has set that to off. It does not work against a HAL-M server.
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

import { EMBEDDINGS_MODEL, engineEnv } from '../../../hooks/engine'

const ENGINE_PACKAGE = '@oh-my-pi/pi-mnemopi'
const MODEL_DIR = 'Qdrant_bge-small-en-v1.5-onnx-Q'
const MODEL_FILES = ['model_optimized.onnx', 'tokenizer.json', 'tokenizer_config.json', 'config.json', 'special_tokens_map.json']
const TIMEOUT_MS = 600_000
const BIN = resolve(import.meta.dir, '..', '..', '..', 'bin')

const fail = (message: string): never => {
  console.error(`hal-m embed: ${message}`)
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
const rootArg = take('--root')
const storeArg = take('--store')
const confirmed = argv.includes('--confirm')
const words = argv.filter(arg => arg !== '--confirm')
const mode = words[0] ?? 'status'
if (words.length > 1 || !['status', 'apply', 'rebuild'].includes(mode)) fail('usage: embed.ts --root <data root> [--store <dir>] [status|apply|rebuild] [--confirm]')
if (!rootArg || !rootArg.startsWith('/')) fail('--root <absolute data root> is required (usually ~/.hal-m)')
const root = rootArg!.replace(/\/+$/, '')
const store = storeArg ?? `${root}/store`
const cli = `${root}/engine/node_modules/${ENGINE_PACKAGE}/src/cli.ts`
const modelCache = `${root}/model-cache`

if (!existsSync(cli)) fail(`the engine is not installed under ${root}: the user runs /hal-m-setup first`)
if (!existsSync(`${root}/embeddings.json`) || !MODEL_FILES.every(file => existsSync(`${modelCache}/cache/fastembed/${MODEL_DIR}/${file}`))) {
  fail('embeddings are not set up (no downloaded model): the user runs /hal-m-setup with the embeddings option on')
}
if (mode !== 'status' && !confirmed) fail(`${mode} changes the store: run it again with --confirm only after the user has said yes to it`)

if (mode !== 'status') {
  const backup = Bun.spawnSync(['bun', `${BIN}/memories.ts`, '--store', store, 'backup', root])
  if (backup.exitCode !== 0) fail(`stopped: the backup before the change failed, nothing was changed (${backup.stderr.toString().trim().slice(-300)})`)
  console.log(`backed up: ${backup.stdout.toString().trim()}`)
}

const run = Bun.spawnSync(['bun', cli, 'reembed', ...(mode === 'status' ? [] : [mode])], {
  env: { ...process.env, ...engineEnv(store, 'global', { embeddings: true, modelCacheDir: modelCache }) },
  timeout: TIMEOUT_MS,
})
const output = `${run.stdout.toString()}${run.stderr.toString()}`.trim()
console.log(output.split('\n').slice(-8).join('\n'))
console.log(`(model ${EMBEDDINGS_MODEL})`)
process.exit(run.exitCode ?? 1)
