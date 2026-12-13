import { expect, test } from 'bun:test'
import { nextSort, sortRows } from '../../ui/sort-table'

test('a press on a new column starts at its first direction, the same column flips', () => {
  expect(nextSort({ column: 'a', dir: 'asc' }, 'b', 'desc')).toEqual({ column: 'b', dir: 'desc' })
  expect(nextSort({ column: 'b', dir: 'desc' }, 'b')).toEqual({ column: 'b', dir: 'asc' })
})

test('sortRows sorts numbers by value and text by locale, on a copy', () => {
  const rows = [{ n: 'b', v: 10 }, { n: 'a', v: 2 }, { n: 'c', v: 33 }]
  const pick = (row: { n: string; v: number }, column: string) => (column === 'v' ? row.v : row.n)
  expect(sortRows(rows, { column: 'v', dir: 'desc' }, pick).map(r => r.n)).toEqual(['c', 'b', 'a'])
  expect(sortRows(rows, { column: 'n', dir: 'asc' }, pick).map(r => r.n)).toEqual(['a', 'b', 'c'])
  expect(rows[0]!.n).toBe('b')
})
