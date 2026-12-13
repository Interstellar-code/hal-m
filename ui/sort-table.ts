// A small shared piece for lists with sortable columns: the sort state, the next state after a press, and
// the header buttons (with aria-sort). Memories and the Health storage list use it.

export type SortState = { column: string; dir: 'asc' | 'desc' }

/** The state after a press on `column`: a new column starts at `first`, the same column flips. */
export function nextSort(now: SortState, column: string, first: 'asc' | 'desc' = 'asc'): SortState {
  return now.column === column ? { column, dir: now.dir === 'asc' ? 'desc' : 'asc' } : { column, dir: first }
}

/** Sorts a copy of `rows` by the value `pick` reads for the state's column; numbers by value, text by locale. */
export function sortRows<T>(rows: readonly T[], state: SortState, pick: (row: T, column: string) => string | number): T[] {
  const sign = state.dir === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const x = pick(a, state.column)
    const y = pick(b, state.column)
    const order = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))
    return order * sign
  })
}

/** Header buttons for the columns, in a group; each press calls `change` with the new state. */
export function sortButtons(columns: readonly { column: string; label: string; first?: 'asc' | 'desc' }[], state: SortState, change: (next: SortState) => void): HTMLButtonElement[] {
  return columns.map(({ column, label, first }) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'chip-btn sort-btn'
    const on = state.column === column
    button.textContent = on ? `${label} ${state.dir === 'asc' ? '↑' : '↓'}` : label
    button.setAttribute('aria-pressed', String(on))
    button.setAttribute('aria-label', on ? `${label}, sorted ${state.dir === 'asc' ? 'ascending' : 'descending'}. Press to reverse.` : `Sort by ${label}`)
    button.addEventListener('click', () => change(nextSort(state, column, first)))
    return button
  })
}

/** Table header cells (th with aria-sort) holding a sort button each; a press calls `change` with the new state. */
export function sortHeaders(columns: readonly { column: string; label: string; first?: 'asc' | 'desc' }[], state: SortState, change: (next: SortState) => void): HTMLTableCellElement[] {
  return columns.map(({ column, label, first }) => {
    const cell = document.createElement('th')
    cell.scope = 'col'
    const on = state.column === column
    cell.setAttribute('aria-sort', on ? (state.dir === 'asc' ? 'ascending' : 'descending') : 'none')
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'th-btn'
    button.textContent = on ? `${label} ${state.dir === 'asc' ? '↑' : '↓'}` : label
    button.addEventListener('click', () => change(nextSort(state, column, first)))
    cell.append(button)
    return cell
  })
}
