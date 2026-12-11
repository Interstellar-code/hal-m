// Benchmarks saving into a large, heavily-linked bank (engine changes 42 and 43, engine/UPSTREAM.md).
//
//   bun scripts/graph-link-bench.ts [memories=3000] [engine-src=engine/src]
//
// Saves `memories` synthetic notes that share words and entities, with proactive linking on, in a
// temporary store, and prints the median and p95 save time of each quarter, the edge-table size and the
// largest per-source link count. Point `engine-src` at another checkout's engine/src to compare builds.
// Never opens a real store.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const count = Number(process.argv[2] ?? 3000)
const src = resolve(process.argv[3] ?? join(import.meta.dir, '..', 'engine', 'src'))
process.env.MNEMOPI_NO_EMBEDDINGS = '1'
process.env.MNEMOPI_PROACTIVE_LINKING = '1'
const { BeamMemory } = await import(join(src, 'core', 'beam', 'index.ts'))

const dir = mkdtempSync(join(tmpdir(), 'hal-m-graph-bench-'))
const beam = new BeamMemory({ sessionId: 'bench', dbPath: join(dir, 'bench.db') })
const topics = ['deploy pipeline', 'billing service', 'search index', 'auth gateway', 'report builder', 'mail queue']
const verbs = ['restarts', 'migrates', 'caches', 'retries', 'validates', 'archives']
const names = ['Alice Chen', 'Bob Rivera', 'Carol Singh', 'Dmitri Volkov', 'Eve Okafor', 'Farid Haddad']
const pct = (xs: number[], p: number) => xs.slice().sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))]!
const times: number[] = []
try {
  for (let i = 0; i < count; i++) {
    const text = `${names[i % 6]} says the ${topics[i % 6]} ${verbs[(i >> 1) % 6]} the ${topics[(i * 7) % 6]} after release ${i % 50}. ${names[(i * 5) % 6]} has a note about ticket ${i}.`
    const t0 = performance.now()
    beam.remember(text, { source: 'imported', extractEntities: true })
    times.push(performance.now() - t0)
  }
  const q = Math.ceil(count / 4)
  for (let k = 0; k < 4; k++) {
    const part = times.slice(k * q, (k + 1) * q)
    console.log(`saves ${k * q + 1}-${Math.min(count, (k + 1) * q)}: median ${pct(part, 0.5).toFixed(1)} ms, p95 ${pct(part, 0.95).toFixed(1)} ms, max ${Math.max(...part).toFixed(0)} ms`)
  }
  const edges = (beam.db.query('SELECT COUNT(*) AS n FROM graph_edges').get() as { n: number }).n
  const top = (beam.db.query("SELECT MAX(n) AS n FROM (SELECT COUNT(*) AS n FROM graph_edges WHERE edge_type IN ('related_to','references') GROUP BY source, edge_type)").get() as { n: number }).n
  console.log(`graph_edges rows: ${edges}; most links of one type from one memory: ${top}`)
} finally {
  beam.close()
  rmSync(dir, { recursive: true, force: true })
}
