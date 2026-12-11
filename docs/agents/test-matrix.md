# Test matrix

What has been checked, on which agent version and when. Empty means not yet run. Method per check: [README](README.md#checking-that-it-works).

| Check | Claude Code | Claude Desktop | OMP | Codex | Antigravity | OpenCode |
|---|---|---|---|---|---|---|
| T1 connects, six tools listed | | | | | | |
| T2 a wrong key gives a clean 401 | | | | | | |
| T3 the rules reach the model | | | | | | |
| T4 a saved fact is recalled on the first prompt, unprompted | | | | | | |
| T5 "remember that ..." saves with a kind, shown as `mcp:<device>` | | | | | | |
| T6 recall still works after compaction | | n/a | | | | |
| T7 server down: no hang, a clear message | | | | | | |
| T8 the `HAL-M-Owner` header keeps projects apart | | n/a | | | | |
| T9 the key is in no committed file or log | | | | | | |

Record each pass as `version, date` in its cell. Use a throwaway owner and memories that expire; never use `memory_forget` or production data for a test.
