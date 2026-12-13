// The admin skill (skills/hal-m-admin) ships with the plugin. It is plain SKILL.md, so other agents can load it too:
// the frontmatter keeps to the Agent Skills fields, and every script and command it names exists.
import { describe, expect, test } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { COMMANDS } from '../../hooks/names'
import { isolatedEnv, ROOT } from './helpers'

const DIR = join(ROOT, 'skills', 'hal-m-admin')
const SKILL = readFileSync(join(DIR, 'SKILL.md'), 'utf8')
const REFERENCE = readFileSync(join(DIR, 'references', 'operations.md'), 'utf8')
const FRONT = SKILL.match(/^---\n([\s\S]*?)\n---\n/)?.[1] ?? ''
const ALLOWED_KEYS = new Set(['name', 'description', 'license', 'compatibility', 'metadata', 'allowed-tools'])

describe('hal-m-admin skill', () => {
  test('frontmatter uses only portable Agent Skills fields', () => {
    const keys = FRONT.split('\n').filter(line => /^[a-z-]+:/.test(line)).map(line => line.split(':')[0])
    expect(keys.filter(key => !ALLOWED_KEYS.has(key))).toEqual([])
    expect(FRONT).toContain('name: hal-m-admin')
    expect(FRONT.match(/^description: (.+)$/m)?.[1].length ?? 0).toBeGreaterThan(40)
    expect(FRONT.match(/^description: (.+)$/m)?.[1].length ?? 0).toBeLessThanOrEqual(1024)
  })

  test('stays short enough to load whole', () => {
    expect(SKILL.split('\n').length).toBeLessThan(500)
  })

  test('every bin script it names exists', () => {
    const named = new Set([...(SKILL + REFERENCE).matchAll(/bin\/([a-z-]+\.ts)/g)].map(match => match[1]))
    expect(named.size).toBeGreaterThan(0)
    for (const file of named) expect(existsSync(join(ROOT, 'bin', file))).toBe(true)
  })

  test('every slash command it names is registered', () => {
    const named = new Set([...(SKILL + REFERENCE).matchAll(/(?<![\w/])\/hal-m-([a-z]+)/g)].map(match => match[1]))
    for (const key of named) expect((COMMANDS as readonly string[]).includes(key)).toBe(true)
  })

  test('the reference file it points to exists', () => {
    expect(SKILL).toContain('references/operations.md')
    expect(existsSync(join(DIR, 'references', 'operations.md'))).toBe(true)
  })

  test('carries no key or password', () => {
    expect(SKILL + REFERENCE).not.toMatch(/(sk-[A-Za-z0-9]{10,}|Bearer [A-Za-z0-9]{12,})/)
  })
})

describe('hal-m-admin skill scripts', () => {
  const run = (script: string, ...args: string[]) =>
    Bun.spawnSync(['bun', join(DIR, 'scripts', script), ...args], { env: { ...(process.env as Record<string, string>), ...isolatedEnv() } })
  test('both need an absolute --root', () => {
    for (const script of ['tags.ts', 'embed.ts']) {
      const ran = run(script)
      expect(ran.exitCode).toBe(1)
      expect(ran.stderr.toString()).toContain('--root')
    }
  })
  test('embed and tags apply say to run /hal-m-setup when there is no engine', () => {
    const root = mkdtempSync(join(tmpdir(), 'hal-m-skill-'))
    try {
      expect(run('embed.ts', '--root', root, 'apply', '--confirm').stderr.toString()).toContain('/hal-m-setup')
      expect(run('tags.ts', '--root', root, 'apply', '--confirm').stderr.toString()).toContain('/hal-m-setup')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
  test('tags apply refuses without --confirm', () => {
    const ran = run('tags.ts', '--root', '/tmp/none', 'apply')
    expect(ran.exitCode).toBe(1)
    expect(ran.stderr.toString()).toContain('--confirm')
  })
})
