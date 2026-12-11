// The usage skill (skills/hal-m-memory) ships with the plugin and is plain SKILL.md, so other agents can load it too.
import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { KIND_NAMES } from '../../hooks/kinds'
import { TOOL_NAMES } from '../../hooks/settings'
import { ROOT } from './helpers'

const SKILL = readFileSync(join(ROOT, 'skills', 'hal-m-memory', 'SKILL.md'), 'utf8')
const FRONT = SKILL.match(/^---\n([\s\S]*?)\n---\n/)?.[1] ?? ''
const ALLOWED_KEYS = new Set(['name', 'description', 'license', 'compatibility', 'metadata', 'allowed-tools'])

describe('hal-m-memory skill', () => {
  test('frontmatter uses only portable Agent Skills fields, and the name matches the folder', () => {
    const keys = FRONT.split('\n').filter(line => /^[a-z-]+:/.test(line)).map(line => line.split(':')[0])
    expect(keys.filter(key => !ALLOWED_KEYS.has(key))).toEqual([])
    expect(FRONT).toContain('name: hal-m-memory')
    const description = FRONT.match(/^description: (.+)$/m)?.[1] ?? ''
    expect(description.length).toBeGreaterThan(40)
    expect(description.length).toBeLessThanOrEqual(1024)
  })

  test('stays short enough to load whole', () => {
    expect(SKILL.split('\n').length).toBeLessThan(200)
  })

  test('every kind and every tool it names is real, and every real kind is listed', () => {
    for (const kind of KIND_NAMES) expect(SKILL).toContain(`\`${kind}\``)
    const named = new Set([...SKILL.matchAll(/\bmemory_[a-z]+\b/g)].map(match => match[0]))
    named.delete('memory_id')
    for (const name of named) expect((TOOL_NAMES as readonly string[]).includes(name)).toBe(true)
  })

  test('it never tells an outside agent to use a plugin-only argument without saying so', () => {
    for (const line of SKILL.split('\n').filter(line => line.includes('replaces'))) expect(line).toContain('plugin')
  })

  test('the rules say no secrets and no delete to tidy up', () => {
    expect(SKILL).toContain('Never save secrets')
    expect(SKILL).toContain('Never delete to tidy up')
  })
})
