// Balls that are squeezed or pinned: the game hears each hit once, and no hit that is none.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Hit, World } from '../src/index.ts'
import type { SolverWorld } from '../src/solver/world.ts'
import { flipper, floor, open, R, SLOPE, solid, state, STEP, STILL, wall } from './support.ts'

test('a jammed ball that gets free, flies to a target, and jams again gives the hit', () => {
  const physics = open(
    [
      floor(),
      solid('right', wall([[60, -90], [60, 40]])), // prettier-ignore
      solid('target', wall([[60, 41], [60, 90]])), // prettier-ignore
      solid('ram', wall([[1.4, -90], [1.4, 90]]), { motion: { is: 'slide', along: [1, 0, 0] } }), // prettier-ignore
      solid('low', wall([[-90, -68.6], [90, -68.6]])), // prettier-ignore
      solid('top', wall([[-90, 68.6], [90, 68.6]])), // prettier-ignore
    ],
    STILL,
    5,
  )
  const starts: readonly (readonly [number, number, number, number])[] = [
    [37.1, 37.5, -3.2, 0],
    [41, -3.7, -1, 3.1],
    [23.7, -25.7, 4, -2.8],
    [39.2, -49.6, 1.8, -0.9],
    [20.8, 14.9, 1.5, 2.4],
  ]
  const [ball] = starts.map(([x, y, vx, vy]) => physics.add(state([x, y, R + 0.001], [vx, vy, 0])))
  // The solver asks `decide` at each hit, so this list is complete.
  const met: Hit[] = []
  const told: Hit[] = []
  physics.put(solid('target', wall([[60, 41], [60, 90]]), { decide: (hit) => (met.push(hit), 'bounce') })) // prettier-ignore
  for (let i = 0; i < 14; i++) {
    physics.aim('ram', physics.moved('ram') + 4 * 1000 * STEP)
    physics.step()
    told.push(...physics.hits)
  }
  const isIt = (hit: Hit): boolean => hit.ball === ball && hit.solid === 'target' && hit.speed > 0.5
  assert.ok(met.some(isIt), 'the ball meets the target')
  assert.ok(told.some(isIt), 'and the game hears it')
})

test('balls that push a resting flipper away exactly at the start of a step have its motor against them at once', () => {
  const bat = flipper('bat', 0, 0, 1, { stops: [-25, 0], tipWeight: 0.05 })
  const physics = open([floor(), bat], STILL, 2)
  physics.power('bat', true)
  for (let i = 0; i < 80; i++) physics.step()
  physics.add(state([60, 9 + R + 1e-6, 20]))
  physics.add(state([60, 9 + 3 * R + 2e-6, 20]))
  physics.force = () => [0, -1, 0]
  for (let i = 0; i < 5; i++) physics.step()
  // Now a magnet that is stronger than the motor.
  physics.force = () => [0, -100, 0]
  const world = (physics as unknown as { solver: SolverWorld }).solver
  let [asleep, turned] = [0, false]
  world.onMoved = () => {
    if (world.movers[0]!.speed === 0) return
    turned = true
    if (world.motorsIdle) asleep = Math.max(asleep, world.nextMotorTick - world.now)
  }
  for (let i = 0; i < 4; i++) physics.step()
  assert.ok(turned, 'the balls push the bat')
  assert.ok(asleep < 1e-6, `the motor sleeps for ${(asleep * 1000).toFixed(3)} ms while the bat turns`)
})

/** The speeds of all hits of the target in the third second, while the player holds the button. */
function hitsWhilePinned(up: number): number[] {
  const target = solid('target', wall([[-60, 44.51376820914447], [200, 44.51376820914447]])) // prettier-ignore
  const bat = flipper('bat', 0, 0, 1, { stops: [0, 45], tipSpeed: { up, down: up / 3 }, tipWeight: 0.2 })
  const physics: World = open([floor(), bat, target], SLOPE)
  physics.add(state([39.191679797368124, 9 + R + 0.1, R]))
  physics.power('bat', true)
  const hits: number[] = []
  for (let i = 0; i < 720; i++) {
    physics.step()
    if (i >= 480) hits.push(...physics.hits.filter((hit) => hit.solid === 'target').map((hit) => hit.speed))
  }
  return hits
}
test('a flipper of 9.5 m/s that pins a ball to a target is silent', () => {
  assert.deepEqual(hitsWhilePinned(9.5), [])
})
/** A known limit: the strongest flipper lets a pinned ball hum. A game hears it only just above REST_SPEED. */
test('a flipper of 12 m/s that pins a ball to a target makes no hit above 0.1 m/s', () => {
  const fastest = Math.max(0, ...hitsWhilePinned(12))
  assert.ok(fastest < 0.1, `${fastest} m/s`)
})
