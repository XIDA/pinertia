// The judge of first touches finds each way in which a hard touch can get lost, and lets one pass that the next step tells.
import assert from 'node:assert/strict'
import test from 'node:test'
import * as now from '../src/index.ts'
import type { Hit, XYZ } from '../src/index.ts'
import { STEP } from './support.ts'
import { box } from './exact-piles.ts'
import { judge, lost, touchesOf } from './touch-judge.ts'

const R = 12
/** A ball that falls onto the floor of the box with 1.1 m/s, and is so far above it at the end of the first step. */
function endsAbove(gap: number): now.World {
  const [world] = box(now, 1, [R])
  const way = 1.1 * STEP + (9.81 / 2) * STEP * STEP
  world.add({ at: [150, 2 + R + way * 1000 + gap, 0], velocity: [0, -1.1, 0], radius: R, mass: 0.06 })
  world.step()
  return world
}
const without = ({ balls }: now.World): Pick<now.World, 'balls' | 'hits' | 'ballHits'> => ({ balls, hits: [], ballHits: [] })
/** The exact way of the same step, a hair faster. */
const [exact] = [endsAbove(-0.001)]
const [touch] = touchesOf(exact)

test('a touch that a step ends just before is due, and the next step tells it with the same speed', () => {
  const world = endsAbove(0.006)
  assert.equal(world.hits.length, 0)
  const became = judge(world, exact, touch!)
  assert.ok(typeof became === 'object' && became.due.length === 1, JSON.stringify(became))
  assert.ok(Math.abs(became.due[0]!.speed - touch!.speed) < 0.001)
  world.step()
  assert.deepEqual(lost(world, became.due), [])
  // Each of these is a fault: nobody tells it, or with another speed, or at another side.
  const [hit] = world.hits as [Hit]
  const told = (more: Partial<Hit>): number => lost({ ...without(world), hits: [{ ...hit, ...more }] }, became.due).length
  assert.equal(told({}), 0)
  assert.equal(lost(without(world), became.due).length, 1)
  assert.equal(told({ speed: hit.speed - 0.1 }), 1)
  assert.equal(told({ speed: hit.speed + 0.1 }), 1)
  assert.equal(told({ away: [1, 0, 0] satisfies XYZ }), 1)
  assert.equal(told({ ball: 2 }), 1)
})

test('a hit that came about and is not told is silent, also when the ball has gone again', () => {
  const world = endsAbove(-0.001)
  assert.equal(world.hits.length, 1)
  assert.equal(judge(without(world), exact, touch!), 'silent')
  const later = endsAbove(-3)
  assert.equal(judge(without(later), endsAbove(-3), touch!), 'silent')
})

test('a ball that is somewhere else went another way', () => {
  assert.equal(judge(endsAbove(1), exact, touch!), 'other')
})
