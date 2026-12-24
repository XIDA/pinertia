// What two balls do when they hit each other: `ballBounce` and `ballFriction`. No value may give the balls energy or keep a pile awake.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World } from '../src/index.ts'
import { dice, energyOf, floor, near, open, R, SLOPE, solid, state, STEP, STILL, wall } from './support.ts'

const ROOMS = process.env['LONG'] ? 200 : 12
const BOUNCES = [0, 0.5, 0.85, 0.92, 0.95, 1]
const BOX = wall([[-90, -90], [90, -90], [90, 90], [-90, 90], [-90, -90]], 5, 0, 200) // prettier-ignore

/** Speeds along the way of a ball with 2 m/s and of the resting ball that it hits. */
function headOn(bounce?: number): [number, number] {
  const physics = open([], STILL, 2)
  if (bounce !== undefined) physics.ballBounce = bounce
  physics.add(state([0, 0, 0], [2, 0, 0]))
  physics.add(state([2 * R + 5, 0, 0]))
  for (let i = 0; i < 10; i++) physics.step()
  return physics.balls.map((ball) => ball.vx) as [number, number]
}

test('the bounce of two balls is what the table says, and 0.92 without a word', () => {
  for (const bounce of BOUNCES) {
    const [first, second] = headOn(bounce)
    assert.ok(near(first, 1 - bounce, 1e-9) && near(second, 1 + bounce, 1e-9), `${bounce}: ${first} and ${second} m/s`)
  }
  assert.deepEqual(headOn(), headOn(0.92))
})

test('without friction, a spinning ball does not turn the one that it hits', () => {
  for (const grip of [0, 0.2]) {
    const physics = open([], STILL, 2)
    physics.ballFriction = grip
    physics.add(state([0, 0, 0], [2, 0, 0], [0, 0, 3000]))
    physics.add(state([2 * R + 5, 0, 0]))
    for (let i = 0; i < 10; i++) physics.step()
    assert.equal(physics.balls[1]!.sz !== 0, grip > 0, `friction ${grip}`)
  }
})

test('a value that cannot be is refused, and a save keeps the values', () => {
  const physics = open()
  for (const wrong of [-0.1, 1.1, NaN]) {
    assert.throws(() => (physics.ballBounce = wrong), /ballBounce: it is [^]*Fix:/)
    assert.throws(() => (physics.ballFriction = wrong), /ballFriction: it is [^]*Fix:/)
  }
  assert.deepEqual([physics.ballBounce, physics.ballFriction], [0.92, 0.15])
  physics.ballBounce = 0.5
  physics.ballFriction = 0.2
  const other = open()
  other.load(JSON.parse(JSON.stringify(physics.save())))
  assert.deepEqual([other.ballBounce, other.ballFriction], [0.5, 0.2])
})

/** Throws eight balls into a box without gravity. Returns the most that all balls together gained in one step, as a share. */
function mostGained(bounce: number, seed: number, change?: (physics: World) => void): { gained: number; met: number } {
  const d = dice(seed)
  const surface = { bounce: d.pick([0.5, 0.95]), grip: d.pick([0, 0.2, 0.8]) }
  const physics = open([solid('box', BOX, surface)], STILL, 8)
  physics.ballBounce = bounce
  physics.ballFriction = d.pick([0, 0.15, 0.2, 0.8])
  for (let i = 0; i < 8; i++) {
    const at = [-60 + 40 * (i % 4), i < 4 ? -30 : 30, 100] as const
    const spin = [d.between(-3000, 3000), d.between(-3000, 3000), d.between(-3000, 3000)] as const
    physics.add(state(at, [d.between(-6, 6), d.between(-6, 6), 0], spin))
  }
  const start = energyOf(physics, STILL)
  let [before, gained, met] = [start, 0, 0]
  for (let i = 0; i < 1.5 / STEP; i++) {
    change?.(physics)
    const speeds = physics.balls.map(({ vx, vy }) => vx + vy)
    physics.step()
    if (physics.hits.length === 0 && physics.balls.some(({ vx, vy }, n) => vx + vy !== speeds[n])) met++
    const now = energyOf(physics, STILL)
    gained = Math.max(gained, (now - before) / start)
    before = now
  }
  return { gained, met }
}

for (const bounce of BOUNCES) {
  test(`eight balls with a bounce of ${bounce} never get energy from each other`, () => {
    let hits = 0
    for (let i = 0; i < ROOMS; i++) {
      const { gained, met } = mostGained(bounce, 700 + i)
      hits += met
      assert.ok(gained < 1e-9, `room ${i}: one step gives ${gained} of the first energy`)
    }
    assert.ok(hits > ROOMS * 5, `only ${hits} steps with a hit between balls`)
  })
}

test('the judge of the energy sees pushes of 1 mm/s', () => {
  const { gained } = mostGained(0.5, 700, (physics) =>
    physics.push(physics.balls[0]!.id, [physics.balls[0]!.vx > 0 ? 0.001 : -0.001, 0, 0]),
  )
  assert.ok(gained > 1e-9, `${gained}`)
})

test('a pile of ten balls comes to rest, however well they bounce', () => {
  const funnel = solid('funnel', wall([[-150, 100], [-20, 0], [20, 0], [150, 100], [150, 500]], 5, 0, 60)) // prettier-ignore
  const side = solid('side', wall([[-150, 100], [-150, 500]], 5, 0, 60)) // prettier-ignore
  for (const bounce of BOUNCES) {
    const physics = open([floor(), funnel, side], SLOPE, 10)
    physics.ballBounce = bounce
    physics.ballFriction = 0.15
    for (let i = 0; i < 10; i++) physics.add(state([-110 + 50 * (i % 5) + (i > 4 ? 13 : 0), i < 5 ? 200 : 260, R]))
    for (let i = 0; i < 20 / STEP; i++) physics.step()
    let fastest = 0
    const before = physics.balls.map(({ x, y }) => [x, y] as const)
    for (let i = 0; i < 240; i++) {
      physics.step()
      for (const { vx, vy, vz } of physics.balls) fastest = Math.max(fastest, Math.hypot(vx, vy, vz))
    }
    const moved = Math.max(...physics.balls.map(({ x, y }, i) => Math.hypot(x - before[i]![0], y - before[i]![1])))
    assert.ok(fastest < 0.01, `bounce ${bounce}: a ball still has ${fastest} m/s`)
    assert.ok(moved < 0.1, `bounce ${bounce}: a ball creeps ${moved} mm in a second`)
  }
})
