// The limit of the push of a part that the game leads: what it must not slow down.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World, Solid } from '../src/index.ts'
import { flipper, floor, open, R, SLOPE, solid, state, STEP, wall } from './support.ts'

test('a gate goes on with its full speed while a flipper far away throws two balls', () => {
  const gate = solid('gate', wall([[-300, 400], [-300, 460]], 4), { motion: { is: 'slide', along: [1, 0, 0] } }) // prettier-ignore
  const shelf = solid('shelf', wall([[-320, 396], [-100, 440]], 5)) // prettier-ignore
  const physics = open([floor(), shelf, gate, flipper('bat', 0, 0, 1)], SLOPE, 3)
  physics.add(state([-300 + 4 + R + 0.1, 410 + R, R]))
  physics.add(state([30, 9 + R + 0.1, R]))
  physics.add(state([30, 9 + 3 * R + 0.2, R]))
  const step = 0.1 * STEP * 1000
  let thrown = 0
  for (let i = 0; i < 200; i++) {
    if (i === 100) physics.power('bat', true)
    const q = physics.moved('gate')
    physics.aim('gate', q + step)
    physics.step()
    assert.ok(
      Math.abs(physics.moved('gate') - q - step) < 1e-9,
      `step ${i}: the gate went ${physics.moved('gate') - q} mm, not ${step}`,
    )
    thrown = Math.max(thrown, ...physics.balls.map(({ vx, vy }) => Math.hypot(vx, vy)))
  }
  assert.ok(thrown > 1, `the flipper threw the balls with ${thrown} m/s only`)
})

/** A flat part, 60 mm to the right and `left` mm to the left, that pushes one ball against a post until the post goes away. */
function behindPost(motion: Solid['motion'], left: number, gravity: number, slope: number, grip: number, mass: number) {
  const angle = (slope * Math.PI) / 180
  const g = [0, -9.81 * gravity * Math.sin(angle), -9.81 * gravity * Math.cos(angle)] as const
  const part = solid('part', wall([[-left, 0], [60, 0]], 4, 0, 60), { grip, motion }) // prettier-ignore
  const post = solid('post', wall([[-55, 19 + 2 * R], [55, 19 + 2 * R]], 4, 0, 60)) // prettier-ignore
  const physics = open([{ ...floor(-400, -300, 400, 900), grip }, part, post], g)
  physics.add({ ...state([0, 4 + R + 0.01, R]), mass })
  return physics
}

/** Moves the part by `way` for each step, always from where it is. Returns which share of its way it came. */
function shareOfWay(physics: World, way: number, steps: number): number {
  const from = physics.moved('part')
  for (let i = 0; i < steps; i++) {
    physics.aim('part', physics.moved('part') + way)
    physics.step()
  }
  return (physics.moved('part') - from) / (way * steps)
}

for (const grip of [0, 0.3, 0.8])
  test(`a stopped gate starts again with grip ${grip}, for each gravity, slope, and weight of the ball`, () => {
    for (const gravity of [0.2, 1, 3])
      for (const slope of [3, 6.5, 20, 90])
        for (const mass of [0.008, 0.8]) {
          const speed = 0.1
          const physics = behindPost({ is: 'slide', along: [0, 1, 0] }, 60, gravity, slope, grip, mass)
          shareOfWay(physics, speed * STEP * 1000, 60)
          assert.ok(physics.blocked('part'), 'the ball between gate and post stops the gate')
          physics.remove('post')
          const share = shareOfWay(physics, speed * STEP * 1000, 240)
          assert.ok(share > 0.95, `${gravity} g, ${slope} degrees, ${mass} kg: it came ${share} of its way`)
        }
  })

for (const [gravity, slope, speed] of [
  [0.2, 6.5, 0.1],
  [1, 20, 0.3],
] as const)
  // prettier-ignore
  test(`a stopped arm starts again at ${gravity} g and ${slope} degrees while the ball slides along it`, () => {
    const physics = behindPost({ is: 'turn', at: [-300, 0, 0] }, 300, gravity, slope, 0, 0.08)
    const way = ((speed * STEP * 1000) / 300) * (180 / Math.PI)
    const before = shareOfWay(physics, way, Math.ceil(4.32 / speed))
    assert.ok(before < 0.8, `the ball between arm and post stops the arm, but it came ${before} of its way`)
    physics.remove('post')
    const share = shareOfWay(physics, way, Math.ceil(24 / speed))
    assert.ok(share > 0.9, `it came ${share} of its way`)
  })

for (const [grip, count, speed] of [
  [0.2, 3, 0.05],
  [0.5, 3, 0.1],
  [0.8, 1, 0.1],
] as const)
  // prettier-ignore
  test(`a stopped gate pushes ${count} balls on along a rail with grip ${grip}, for each gravity and slope`, () => {
    for (const gravity of [0.2, 1, 3])
      for (const slope of [3, 6.5, 30, 90]) {
        const angle = (slope * Math.PI) / 180
        const g = [0, -9.81 * gravity * Math.sin(angle), -9.81 * gravity * Math.cos(angle)] as const
        const part = solid('part', wall([[0, -17], [0, 60]], 4), { grip, motion: { is: 'slide', along: [1, 0, 0] } }) // prettier-ignore
        const rail = solid('rail', wall([[-50, -25], [450, -25]], 4), { grip }) // prettier-ignore
        const place = (n: number): number => 4 + R + 0.01 + n * (2 * R + 0.02)
        const x = place(count - 1) + R + 12
        const post = solid('post', wall([[x, -8], [x, 40]], 4)) // prettier-ignore
        const physics = open([{ ...floor(), grip }, part, rail, post], g, count)
        for (let n = 0; n < count; n++) physics.add(state([place(n), -21 + R + 0.01, R]))
        shareOfWay(physics, speed * STEP * 1000, Math.round(10 / (speed * STEP * 1000)) + 60)
        physics.remove('post')
        const share = shareOfWay(physics, speed * STEP * 1000, 300)
        assert.ok(share > 0.95, `${gravity} g, ${slope} degrees: it came ${share} of its way`)
      }
  })

test('a part pushes balls with an own gravity as hard as on a table with this gravity', () => {
  const [table, pull] = [[0, -0.9, -24] as const, [2.2, -9.9, 23.1] as const]
  // Not written as numbers: 23.1 - 24 is not exactly -0.9, and balls that hit each other make such a difference large.
  const own = [table[0] + pull[0], table[1] + pull[1], table[2] + pull[2]] as const
  const run = (gravity: readonly [number, number, number], force: World['force']) => {
    const part = solid('part', wall([[-150, 0], [150, 0]], 4, 0, 60), { grip: 0.1, motion: { is: 'slide', along: [0, 1, 0] } }) // prettier-ignore
    const post = solid('post', wall([[-150, 45], [150, 105]], 4, 0, 60), { grip: 0.1 }) // prettier-ignore
    const physics = open([{ ...floor(-400, -300, 400, 900), grip: 0.1 }, part, post], gravity, 3)
    physics.force = force
    for (const x of [-40, -10, 20]) physics.add(state([x, 4 + R + 0.01, R]))
    const ways: number[] = []
    for (let i = 0; i < 240; i++) {
      physics.aim('part', physics.moved('part') + 0.75)
      physics.step()
      ways.push(physics.moved('part'))
    }
    return ways
  }
  assert.deepEqual(
    run(table, () => pull),
    // A force of nothing, because the whole push comes at the start of a step if there is a force, and else half of it.
    run(own, () => [1e-30, 0, 0]),
  )
})
