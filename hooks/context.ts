// The context an agent without the plugin gets on a session's first prompt (POST /api/plugin/context, bin/hal-m-hook.mjs):
// memories related to the prompt, plus the last session's summary and the pinned memories, as plain text for the model.
// The same ideas as the Claude Code plugin's first-prompt recall (register.ts), which this file does not change, with
// tool names left out of the text: another agent names the tools its own way.
import { buildSessionBlock } from './session'
import type { BlockRead } from './session'

/** A prompt as recall queries: its first sentences, at most 300 characters each (a long prompt as one query finds nothing). */
export function contextQueries(prompt: string, sentences: number): string[] {
  const parts = prompt
    .split(/(?<=[.?!])\s+|\n+/)
    .map(part => part.trim())
    .filter(part => part !== '')
    .slice(0, Math.max(0, sentences))
  return [...new Set(parts.map(part => part.slice(0, 300)))]
}

export type ContextRow = { id: string; owner: string; content: string; truncated: boolean }

/** The rows of one engine recall reply; a reply that is not a recall gives none. */
export function recallRows(reply: string): ContextRow[] {
  try {
    const { results } = JSON.parse(reply) as { results?: unknown }
    if (!Array.isArray(results)) return []
    return results.flatMap((row: Record<string, unknown>) =>
      row !== null && typeof row === 'object' && typeof row.id === 'string' && typeof row.content === 'string'
        ? [{ id: row.id, owner: typeof row.session_id === 'string' ? row.session_id : 'global', content: row.content, truncated: row.truncated === true }]
        : [],
    )
  } catch {
    return []
  }
}

/**
 * The text and the ids it shows. A memory the block shows is not listed again; at most `count` recalled rows, in the
 * order the queries gave them, except that the caller's own memories (a project's) come before the global ones: the engine
 * ranks by relevance alone, and a repo's own memory should win a tie. Nothing to show gives an empty text.
 */
export function buildContext(read: BlockRead, answers: readonly ContextRow[][], count: number, pinned: number, owner = 'global'): { text: string; ids: string[] } {
  const block = buildSessionBlock(read, pinned, undefined, false)
  const shown = new Set(block?.ids ?? [])
  const byId = new Map<string, ContextRow>()
  for (const rows of answers) for (const row of rows) if (!shown.has(row.id) && !byId.has(row.id)) byId.set(row.id, row)
  // A stable sort: each group keeps the engine's order.
  const own = (row: ContextRow) => (owner !== 'global' && row.owner === owner ? 0 : 1)
  const found = [...byId.values()].sort((a, b) => own(a) - own(b)).slice(0, Math.max(0, count))
  const parts: string[] = []
  if (block !== undefined) parts.push(block.text)
  if (found.length > 0) {
    const lines = found.map(row => `- [${row.id} owner=${row.owner}] ${row.content.replace(/\s+/g, ' ').trim()}${row.truncated ? ' [cut]' : ''}`)
    parts.push(`Long-term memories that may be relevant (HAL-M):\n${lines.join('\n')}`)
  }
  return { text: parts.join('\n\n'), ids: [...(block?.ids ?? []), ...found.map(row => row.id)] }
}
