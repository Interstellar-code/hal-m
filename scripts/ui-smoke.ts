// A local browser smoke check of the dashboard: `bun run smoke:ui [out-dir]`.
//
// It starts the real dashboard server (ui/server.ts) on 127.0.0.1 against a temporary store made by the real engine,
// opens each of the nine tabs in a real Chromium, fails on any console error, page error or failed request, opens a
// memory and runs one search, and saves a light and a dark screenshot of every tab to <out-dir> (default
// ./ui-smoke-out, which is git-ignored). It never touches your own HAL-M data: the root, the store and the home folder
// are all temporary, and the activity log is a temporary file.
//
// The browser: Playwright's own when it is installed, else HALM_SMOKE_CHROMIUM (a path to a Chrome or Chromium binary),
// else /opt/pw-browsers/chromium when that exists. This is a local tool for now; nothing in CI runs it.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright-core'
import type { ConsoleMessage, Page } from 'playwright-core'
import { activityLine } from '../hooks/activity-log'
import { body, engineCall, isolatedEnv, ROOT, tempDir, toolCall } from '../tests/bun/helpers'

const CLI = join(ROOT, 'engine', 'src', 'cli.ts')
const SERVER = join(ROOT, 'ui', 'server.ts')
const OUT = resolve(process.argv[2] ?? 'ui-smoke-out')
const TABS = ['map', 'memories', 'activity', 'search', 'knowledge', 'review', 'health', 'vocabulary', 'settings'] as const

const failures: string[] = []
const fail = (text: string) => {
  failures.push(text)
  console.error(`FAIL ${text}`)
}
const pass = (text: string) => console.log(`ok   ${text}`)

// A few memories in three projects, so every page has something to draw.
const SEED: { owner: string; content: string; kind: string; scope: 'global' | 'session'; tags: string[] }[] = [
  { owner: 'global', content: 'Rohit prefers small pull requests, reviewed one at a time.', kind: 'preference', scope: 'global', tags: ['git', 'review'] },
  { owner: 'global', content: 'Every pull request needs an assignee and a review request.', kind: 'rule', scope: 'global', tags: ['review', 'git'] },
  { owner: 'hal-m', content: 'The dashboard keeps the teal brand colour; only grays and radii are tidied.', kind: 'decision', scope: 'session', tags: ['design', 'dashboard'] },
  { owner: 'hal-m', content: 'Link expired error when the dashboard token is under 32 characters.', kind: 'bug note', scope: 'session', tags: ['dashboard', 'bug'] },
  { owner: 'hal-m', content: 'The live server is on Tailscale and is never touched from agents.', kind: 'fact', scope: 'global', tags: ['deploy', 'tailscale'] },
  { owner: 'sap-notes', content: 'The SAP client prefers ABAP RAP over classic BAPI wrappers for new work.', kind: 'fact', scope: 'session', tags: ['sap', 'abap'] },
  { owner: 'client-sites', content: 'Client sites run on a shared host; deploys go through the staging branch.', kind: 'reference', scope: 'session', tags: ['deploy', 'staging'] },
]

const KNOWLEDGE: Record<string, Record<string, unknown>> = {
  'The dashboard keeps the teal brand colour; only grays and radii are tidied.': { facts: ['Dashboard tokens are CSS custom properties with light-dark pairs.'], preferences: ['Keep the teal brand colour.'], instructions: ['Tidy only grays and radii.'], timelines: [], kg: [] },
  'The live server is on Tailscale and is never touched from agents.': { facts: ['The live server is on Tailscale and is never touched from agents.'], preferences: [], instructions: [], timelines: ['Server moved to Tailscale on 2026-10-02'], kg: [{ subject: 'HAL-M', predicate: 'runs on', object: 'Tailscale' }] },
  'The SAP client prefers ABAP RAP over classic BAPI wrappers for new work.': { facts: ['SAP client prefers ABAP RAP over BAPI wrappers.'], preferences: [], instructions: [], timelines: [], kg: [] },
  'Client sites run on a shared host; deploys go through the staging branch.': { facts: ['Client sites deploy through the staging branch.'], preferences: [], instructions: [], timelines: [], kg: [] },
}

function browserPath(): string | undefined {
  const named = process.env.HALM_SMOKE_CHROMIUM
  if (named) return named
  return existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined
}

async function firstLine(stream: ReadableStream<Uint8Array>): Promise<{ port: number; pid: number }> {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let text = ''
  while (!text.includes('\n')) {
    const { value, done } = await reader.read()
    if (done) throw new Error(`the server printed no ready line; got: ${text}`)
    text += decoder.decode(value, { stream: true })
  }
  reader.releaseLock()
  return JSON.parse(text.slice(0, text.indexOf('\n')))
}

/** Records what a page does wrong while a check runs. */
function watch(page: Page, where: () => string) {
  page.on('console', (message: ConsoleMessage) => {
    if (message.type() === 'error') fail(`${where()}: console error: ${message.text()}`)
  })
  page.on('pageerror', error => fail(`${where()}: page error: ${error.message}`))
  page.on('requestfailed', request => {
    // A request cancelled by a tab change or the closing page is not a fault.
    if (request.failure()?.errorText === 'net::ERR_ABORTED') return
    fail(`${where()}: request failed: ${request.method()} ${request.url()} ${request.failure()?.errorText ?? ''}`)
  })
  page.on('response', response => {
    if (response.status() >= 400 && !response.url().endsWith('/favicon.ico')) fail(`${where()}: ${response.status()} ${response.url()}`)
  })
}

const temp = tempDir('ui-smoke')
const root = join(temp.dir, 'root')
const store = join(temp.dir, 'store')
let server: ReturnType<typeof Bun.spawn> | undefined

try {
  mkdirSync(OUT, { recursive: true })
  for (const item of SEED) {
    const replies = await engineCall(CLI, store, item.owner, [toolCall(1, 'mnemopi_remember', { content: item.content, metadata: { tags: item.tags }, source: 'imported', scope: item.scope, memory_type: item.kind })])
    const made = body(replies.get(1)) as { memory_id?: string } | null
    if (made === null) throw new Error(`could not seed a memory: ${JSON.stringify(replies.get(1))}`)
    // Knowledge mined from the memory, so the Knowledge tab has items (a prompt gives the hash the store call needs).
    const mined = KNOWLEDGE[item.content]
    if (mined && made.memory_id) {
      const prompt = body((await engineCall(CLI, store, item.owner, [toolCall(2, 'mnemopi_knowledge_prompt', { memory_id: made.memory_id })])).get(2)) as { sha256: string }
      await engineCall(CLI, store, item.owner, [toolCall(3, 'mnemopi_knowledge_store', { memory_id: made.memory_id, reply: JSON.stringify(mined), sha256: prompt.sha256 })])
    }
  }
  // An activity log with a few lines from today, so the Activity tab has a feed.
  const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()
  const line = (minutes: number, fields: Record<string, unknown>) => activityLine({ t: ago(minutes), owner: 'hal-m', ok: true, ids: [], ...fields } as Parameters<typeof activityLine>[0])
  writeFileSync(
    join(temp.dir, 'activity.jsonl'),
    `${[
      line(4, { action: 'recall', origin: 'hook', text: 'design tokens', count: 3, client: 'claude-code' }),
      line(4, { action: 'recall', origin: 'tool', text: 'settings tabs', count: 2, client: 'claude-code' }),
      line(9, { action: 'remember', origin: 'tool', text: 'decision: default settings label', count: 1, client: 'claude-code' }),
      line(22, { action: 'recall', origin: 'external', owner: 'client-sites', text: 'billing schema', count: 1, client: 'cursor' }),
      line(35, { action: 'update', origin: 'ui', text: 'importance 0.7', count: 1 }),
      line(48, { action: 'recall', origin: 'tool', owner: 'client-sites', text: 'deploy staging', ok: false, error: 'The engine did not answer within 30 s. Nothing was changed.', client: 'claude-code' }),
      line(70, { action: 'retire', origin: 'ui', text: 'replaced by a newer one', count: 1 }),
    ].join('\n')}\n`,
    { mode: 0o600 },
  )
  // A tag vocabulary, so the Vocabulary tab has something to draw (tags used twice are admitted, the rest wait).
  Bun.spawnSync([process.execPath, join(ROOT, 'bin/vocab.ts'), '--root', root, '--store', store, 'init'], { env: { ...(process.env as Record<string, string>), ...isolatedEnv('ui-smoke') } })
  server = Bun.spawn([process.execPath, SERVER], {
    env: {
      ...(process.env as Record<string, string>),
      ...isolatedEnv('ui-smoke'),
      HALM_ROOT: root,
      HALM_STORE: store,
      HALM_CLI: CLI,
      HALM_ACTIVITY_LOG: join(temp.dir, 'activity.jsonl'),
      HALM_PLUGIN_ROOT: ROOT,
    },
    stdin: 'pipe',
    stdout: 'pipe',
    stderr: 'inherit',
  })
  const { port } = await firstLine(server.stdout as ReadableStream<Uint8Array>)
  const token = (JSON.parse(readFileSync(join(root, 'ui.json'), 'utf8')) as { token: string }).token
  const link = `http://127.0.0.1:${port}/#token=${token}`

  const browser = await chromium.launch({ executablePath: browserPath(), args: ['--no-sandbox'] })
  try {
    for (const scheme of ['light', 'dark'] as const) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: scheme })
      const page = await context.newPage()
      let where = `${scheme}: start`
      watch(page, () => where)
      await page.goto(link)
      await page.waitForSelector('#tabs button.tab')
      // The self-hosted font (ui/fonts) loaded: the page drew with it, not with a fallback.
      await page.evaluate(() => document.fonts.load('14px Inter'))
      const fontLoaded = await page.evaluate(() => [...document.fonts].some(face => face.family.includes('Inter') && face.status === 'loaded'))
      if (fontLoaded) pass(`${scheme}: the Inter font loaded`)
      else fail(`${scheme}: the Inter font did not load`)
      for (const tab of TABS) {
        where = `${scheme}: ${tab}`
        await page.click(`#tabs button.tab[data-view="${tab}"]`)
        // Settle: a tab loads on its own request or two; the map draws a canvas.
        await page.waitForTimeout(tab === 'map' ? 2500 : 900)
        const view = page.locator(`#view-${tab}`)
        if (!(await view.isVisible())) fail(`${where}: the view is not shown`)
        else if ((await view.locator('h1').count()) === 0) fail(`${where}: the view has no heading`)
        else pass(where)
        await page.screenshot({ path: join(OUT, `${tab}-${scheme}.png`) })
      }

      // One memory opens in the shared sheet and Escape closes it.
      where = `${scheme}: open a memory`
      await page.click('#tabs button.tab[data-view="memories"]')
      await page.waitForSelector('#mem-rows tr.row')
      await page.locator('#mem-rows tr.row').first().click()
      await page.waitForSelector('#sheet:not([hidden])')
      await page.screenshot({ path: join(OUT, `memory-sheet-${scheme}.png`) })
      await page.keyboard.press('Escape')
      await page.waitForSelector('#sheet', { state: 'hidden' })
      pass(where)

      // One search, by keyword (embeddings are off in this store).
      where = `${scheme}: search`
      await page.click('#tabs button.tab[data-view="search"]')
      await page.fill('#search-query', 'pull request')
      await page.keyboard.press('Enter')
      await page.waitForSelector('#search-results > *', { timeout: 15_000 })
      await page.screenshot({ path: join(OUT, `search-results-${scheme}.png`) })
      pass(where)

      // The facet drop-downs narrow the hits; clearing brings them back.
      where = `${scheme}: search facets`
      const before = await page.locator('#search-results > li.hit').count()
      await page.selectOption('#search-facets select[aria-label="Kind"]', { index: 1 })
      const narrowed = await page.locator('#search-results > li.hit').count()
      if (narrowed === 0 || narrowed > before) fail(`${where}: a kind filter left ${narrowed} of ${before} hits`)
      else pass(where)

      // Bulk: tick a row, Pin it; the message shows and its dismiss button hides it.
      where = `${scheme}: bulk pin and dismiss`
      await page.click('#tabs button.tab[data-view="memories"]')
      await page.waitForSelector('#mem-rows tr.row')
      await page.locator('#mem-rows tr.row .mem-check').first().check()
      await page.click('#mem-bulk button[data-bulk="pin"]')
      await page.waitForSelector('#status-dismiss:not([hidden])')
      const said = (await page.textContent('#status')) ?? ''
      if (!/Pinned 1/.test(said)) fail(`${where}: the message said "${said}"`)
      await page.screenshot({ path: join(OUT, `memories-bulk-${scheme}.png`) })
      await page.click('#status-dismiss')
      if (await page.locator('#status').isVisible()) fail(`${where}: the message was not dismissed`)
      else pass(where)
      // Settings: every tab draws, and an edit is staged (the Save bar appears) until it is discarded.
      where = `${scheme}: settings tabs and a staged edit`
      await page.click('#tabs button.tab[data-view="settings"]')
      await page.waitForSelector('#settings-panel .st-card')
      for (const name of ['Recall', 'Storage', 'Map', 'Tools', 'Plugin and browser']) {
        await page.click(`#settings-tabs .st-tab:has-text("${name}")`)
        await page.waitForSelector('#settings-panel .st-card')
        await page.screenshot({ path: join(OUT, `settings-${name.toLowerCase().replace(/ /g, '-')}-${scheme}.png`) })
      }
      await page.click('#settings-tabs .st-tab:has-text("Saving")')
      await page.fill('#settings-panel [data-id="tags.maxPerMemory"] input[type="number"]', '4')
      await page.waitForSelector('#settings-bar:not([hidden])')
      await page.screenshot({ path: join(OUT, `settings-staged-${scheme}.png`) })
      await page.click('#settings-bar button:has-text("Discard")')
      await page.waitForSelector('#settings-bar', { state: 'hidden' })
      pass(where)
      await context.close()
    }
  } finally {
    await browser.close()
  }
} catch (error) {
  fail(`the run stopped: ${error instanceof Error ? error.message : String(error)}`)
} finally {
  try {
    await (server?.stdin as import('bun').FileSink | undefined)?.end()
  } catch {
    // already gone
  }
  server?.kill()
  temp.dispose()
}

console.log(`\nScreenshots: ${OUT}`)
if (failures.length > 0) {
  console.error(`${failures.length} problem${failures.length === 1 ? '' : 's'}.`)
  process.exit(1)
}
console.log('All checks passed.')
