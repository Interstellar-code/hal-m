// The rules an MCP client reads in the `initialize` reply (`instructions`), for agents that have no
// HAL-M plugin: Codex, Claude Desktop, OMP, OpenCode, Antigravity and any other client.
//
// This is the neutral twin of the Claude Code plugin's rules block (rulesSection in register.ts, which this
// file does not change): tools are named plainly (memory_remember), never with the plugin's mcp__hal-m__ prefix,
// because every client names an MCP server's tools its own way. The text is static: it holds no memory content.
// The first paragraph stands alone, since some clients show only the start of the field.
import type { ToolName } from './settings'

const tagCountText = (most: number) => (most >= 2 ? `2 to ${most}` : '1')

/**
 * The instructions for a server that serves `allowed` tools. A tool that is not served is not named; with
 * memory_remember not served there is nothing to save with, so only the recall rule is left. `maxTags` is the
 * tags.maxPerMemory setting (T1).
 */
export function serverInstructions(allowed: readonly string[], maxTags = 5): string {
  const on = (tool: ToolName) => allowed.includes(tool)
  const lines = ['# Long-term memory (HAL-M)']
  if (on('memory_remember')) {
    lines.push(
      `HAL-M keeps facts across sessions and repos.${on('memory_recall') ? ' Recall before answering about past decisions, preferences or conventions.' : ''} Save lasting preferences, conventions, decisions and runbooks the user states, one self-contained fact per call. Never save secrets, credentials or one-off task details.`,
      '- memory_remember needs kind (required, a save without it is refused): fact, preference, instruction (a rule or runbook), decision, context (project state), error (a bug note), artifact (a reference) or event.',
      `- With each fact, pass tags: ${tagCountText(maxTags)} short lowercase topic words (for example ["git", "ci"]).`,
    )
    if (on('memory_recall')) {
      lines.push(
        on('memory_update')
          ? '- Never save a near-duplicate: memory_recall first, and if a close memory exists, change it with memory_update (by id and owner) instead of saving another.'
          : '- Never save a near-duplicate: memory_recall first, and if a close memory exists, save the new fact with replaces: the old id, which retires the old one.',
      )
    }
  } else if (on('memory_recall')) {
    lines.push('HAL-M keeps facts across sessions and repos. Recall before answering about past decisions, preferences or conventions.')
  } else {
    return ''
  }
  if (on('memory_recall')) lines.push("- memory_recall covers this project's memories and the shared global ones.")
  if (on('memory_forget')) lines.push('- Use memory_forget only to delete.')
  return lines.join('\n')
}

