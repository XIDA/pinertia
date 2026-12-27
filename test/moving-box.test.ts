// A box that changes width or passes other boxes must still see every possible partner.
import assert from 'node:assert/strict'
import test from 'node:test'
import { Meetings } from '../src/solver/meetings.ts'

test('moving one box keeps every overlapping pair in the search range', () => {
  const ids = [0, 1, 2, 3, 4]
  const m = new Meetings(ids.length)
  const set = (i: number, x: number, vx: number) =>
    m.setBox(i, { x, vx, y: 0, z: 0, vy: 0, vz: 0, radius: 0.1, held: false, outline: null }, 1)
  for (const i of ids) set(i, i, 0)
  m.sort(ids)
  for (const [x, vx] of [[6, -6], [6, 0], [-1, 5], [2, 0]] as const) {
    set(2, x, vx)
    m.move(2)
    for (const i of ids) {
      const seen = m.order.slice(m.from(i)).filter((j) => !m.isRightOf(i, j) && !m.areApart(i, j))
      assert.deepEqual(seen.sort(), ids.filter((j) => !m.areApart(i, j)))
    }
  }
})
