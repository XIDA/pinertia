// The lines that the build writes into the page: they lose points, but nobody sees a difference.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { XY } from 'pinertia'
import { pathOf, thinned } from '../src/table/lines.ts'
import { PRESSES, ShotTable } from '../src/table/shot.ts'

/** How far a point lies beside a line of several pieces, in mm. */
const beside = ([x, y]: XY, line: readonly XY[]): number =>
  Math.min(
    ...line.slice(1).map((to, i) => {
      const from = line[i]!
      const way = [to[0] - from[0], to[1] - from[1]] as const
      const share = Math.min(1, Math.max(0, ((x - from[0]) * way[0] + (y - from[1]) * way[1]) / (way[0] ** 2 + way[1] ** 2 || 1)))
      return Math.hypot(x - from[0] - share * way[0], y - from[1] - share * way[1])
    }),
  )

test('a line with fewer points lies where the whole one lies', () => {
  const { way } = new ShotTable().shot(PRESSES.normal)
  const line = thinned(way)
  assert.ok(line.length < way.length / 2, `${line.length} of ${way.length} points are left`)
  assert.deepEqual([line[0], line.at(-1)], [way[0], way.at(-1)])
  assert.ok(line.every((point) => way.includes(point)), 'a point is a new one')
  assert.ok(Math.max(...way.map((point) => beside(point, line))) <= 0.1)
})

test('a line that ends where it starts keeps its shape, and a short one all of its points', () => {
  const ring = Array.from({ length: 101 }, (_, i): XY => [50 * Math.cos((i * Math.PI) / 50), 50 * Math.sin((i * Math.PI) / 50)])
  const line = thinned(ring, 1)
  assert.ok(line.length > 8 && line.length < 40, `${line.length} points`)
  assert.ok(Math.max(...ring.map((point) => beside(point, line))) <= 1)
  for (const few of [[], [[1, 2]], [[1, 2], [3, 4]]] as XY[][]) assert.deepEqual(thinned(few), few)
})

test('a path names each point as the way from the one before, also over a gap, and it ends where the ball is', () => {
  assert.equal(pathOf([[[1, 2]], [[1, 2], [3, 4.25]], [[-0.04, 0], [0.5, 0]]]), 'm1,-2 2,-2.2m-3,4.2 0.5,0')
  const way = Array.from({ length: 999 }, (_, i): XY => [i / 7, 80 * Math.sin(i / 50)])
  let at = [0, 0]
  for (const [i, step] of pathOf([way]).slice(1).split(' ').entries()) {
    at = step.split(',').map((one, axis) => at[axis]! + Number(one))
    assert.ok(Math.abs(at[0]! - way[i]![0]) < 0.051 && Math.abs(at[1]! + way[i]![1]) < 0.051, `point ${i}: ${at} for ${way[i]}`)
  }
})
