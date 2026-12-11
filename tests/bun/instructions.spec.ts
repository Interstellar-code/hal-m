// hooks/instructions.ts: the rules an outside MCP client reads in the initialize reply.
import { describe, expect, test } from 'bun:test'
import { serverInstructions } from '../../hooks/instructions'
import { TOOL_NAMES } from '../../hooks/settings'

describe('serverInstructions', () => {
  test('with every tool it names the tools plainly, never with the plugin prefix', () => {
    const text = serverInstructions(TOOL_NAMES)
    expect(text).toContain('# Long-term memory (HAL-M)')
    for (const name of ['memory_remember', 'memory_recall', 'memory_update', 'memory_forget']) expect(text).toContain(name)
    expect(text).not.toContain('mcp__')
    expect(text).toContain('kind')
    expect(text).toContain('Never save secrets')
  })

  test('the first paragraph stands alone: the save and recall rules come before the detail lines', () => {
    const [heading, first] = serverInstructions(TOOL_NAMES).split('\n')
    expect(heading).toBe('# Long-term memory (HAL-M)')
    expect(first).toContain('Recall before answering')
    expect(first).toContain('Never save secrets')
    expect(first.length).toBeLessThan(512)
  })

  test('the tag count follows the setting', () => {
    expect(serverInstructions(TOOL_NAMES, 5)).toContain('2 to 5')
    expect(serverInstructions(TOOL_NAMES, 3)).toContain('2 to 3')
    expect(serverInstructions(TOOL_NAMES, 1)).toContain('tags: 1 short')
  })

  test('a tool that is not served is not named', () => {
    const text = serverInstructions(['memory_remember', 'memory_recall'])
    expect(text).not.toContain('memory_update')
    expect(text).not.toContain('memory_forget')
    expect(text).toContain('do not save another')
    // `replaces` is a plugin-only argument: outside agents do not have it.
    expect(text).not.toContain('replaces')
    expect(serverInstructions(['memory_remember', 'memory_recall', 'memory_update'])).not.toContain('replaces')
  })

  test('recall only: just the recall rule; nothing to recall or save: no instructions', () => {
    const text = serverInstructions(['memory_recall'])
    expect(text).toContain('Recall before answering')
    expect(text).not.toContain('memory_remember')
    expect(serverInstructions(['memory_stats'])).toBe('')
    expect(serverInstructions([])).toBe('')
  })

  test('it holds no memory content and no key: the text is the same on every call', () => {
    expect(serverInstructions(TOOL_NAMES)).toBe(serverInstructions(TOOL_NAMES))
  })
})
