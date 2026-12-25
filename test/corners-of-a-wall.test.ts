// A wall is cut into bars with round ends. Where two of them meet, a ball rolls on the sides, and never gets speed from the round end behind it.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld, type Ball, type Solid, type World, type XY } from '../src/index.ts'
import { Watch } from '../src/testing.ts'
import { near } from './support.ts'

const R = 13.5
const G = 9.81
const THICK = 2
/** So far is the middle of the ball from the middle line of the wall. The tiny rest is no overlap by rounding. */
const HIGH = R + THICK / 2 + 1e-7
const STEP = 1 / 240

const wall = (path: XY[], more: Partial<Solid> = {}): Solid =>
  ({ id: 'wall', bounce: 0.3, grip: 0.3, shapes: [{ is: 'wall', path, thick: THICK, top: 40 }], ...more }) as Solid
/** Gravity pulls along the table, so the wall is a floor, seen from the side. */
function open(solids: Solid[], pull = G): World {
  const world = createWorld()
  world.gravity = [0, -pull, 0]
  for (const solid of solids) world.put(solid)
  return world
}
const row = (from: number, to: number, every: number): XY[] =>
  Array.from({ length: Math.round((to - from) / every) + 1 }, (_, i) => [from + i * every, 0])
/** It rolls from the beginning, and does not slide. */
const rolling = (at: XY, [x, y]: XY) => {
  const spin = -(Math.hypot(x, y) * Math.sign(x) * 1000 * 180) / (R * Math.PI)
  return { at: [...at, 20] as const, velocity: [x, y, 0] as const, spin: [0, 0, spin] as const, radius: R, mass: 1 }
}
/** Its energy as a height in mm: how high it could go. */
const energyOf = ({ y, vx, vy, vz, sx, sy, sz }: Ball): number => {
  const turning = 0.4 * ((R / 1000) * (Math.PI / 180)) ** 2 * (sx ** 2 + sy ** 2 + sz ** 2)
  return y + ((vx ** 2 + vy ** 2 + vz ** 2 + turning) / 2 / G) * 1000
}

for (const every of [1, 10, 32])
  test(`a slow ball on a level wall keeps its speed, with a corner every ${every} mm`, () => {
    const world = open([wall(row(-50, 350, every))])
    const id = world.add(rolling([0, HIGH], [0.05, 0]))
    const before = energyOf(world.ball(id)!)
    for (let step = 0; step < 5 / STEP; step++) world.step()
    const ball = world.ball(id)!
    assert.ok(near(energyOf(ball), before, 1e-5), `it has ${energyOf(ball) - before} mm more`)
    assert.ok(near(ball.vx, 0.05, 1e-6) && near(ball.x, 250, 0.01) && near(ball.y, HIGH, 1e-6))
  })

test('a ball that lies still beside a corner stays there', () => {
  for (const x of [32, 32.00005, 32.01, 31.99, 48]) {
    const world = open([wall(row(-64, 128, 32))])
    const id = world.add({ at: [x, HIGH, 20], radius: R, mass: 1 })
    for (let step = 0; step < 2 / STEP; step++) world.step()
    const { x: end, vx } = world.ball(id)!
    assert.ok(near(end, x, 0.01) && Math.abs(vx) < 1e-5, `from ${x} it went to ${end}`)
  }
})

/** A bowl of straight sides. The ball starts at rest on the middle of one, so it can never come higher than there, but for what a step cuts off. */
function bowl(sides: number, first: number): { world: World; id: number; high: number } {
  const angle = Math.PI / sides
  const world = open([
    wall(Array.from({ length: sides + 1 }, (_, i) => [-300 * Math.cos(i * angle), -300 * Math.sin(i * angle)])),
  ])
  const far = 300 * Math.cos(angle / 2) - HIGH
  const at = (first + 0.5) * angle
  const high = -far * Math.sin(at)
  return { world, high, id: world.add({ at: [-far * Math.cos(at), high, 20], radius: R, mass: 1 }) }
}

test('a ball in a bowl of many sides does not climb', () => {
  // Each corner is reached somewhere inside a step. The pull of the rest of this step comes from the wrong side, and that is as often too much as too
  // little. So a single ball says nothing, but the mean of many does.
  let sum = 0
  const firsts = Array.from({ length: 24 }, (_, i) => 290 + i * 2)
  for (const first of firsts) {
    const { world, id, high } = bowl(720, first)
    let highest = -Infinity
    for (let step = 0; step < 4 / STEP; step++) {
      world.step()
      const ball = world.ball(id)!
      if (step > 3 / STEP) highest = Math.max(highest, ball.y)
    }
    sum += highest - high
  }
  const mean = sum / firsts.length
  assert.ok(mean < 0.003, `it came ${mean} mm higher than its start`)
  assert.ok(mean > -0.1, `it lost ${-mean} mm`)
})

test('a small fast ball along a wall that kicks touches no corner', () => {
  const world = open(
    [
      {
        ...wall(row(0, 1000, 50), { bounce: 0.5, kick: 1 }),
        shapes: [{ is: 'wall', path: row(0, 1000, 50), thick: 0.1, top: 40 }],
      },
    ],
    0,
  )
  const id = world.add({ at: [3, 0.55 + 1e-7, 20], velocity: [10, 0, 0], radius: 0.5, mass: 1 })
  for (let step = 0; step < 20; step++) {
    world.step()
    assert.equal(world.hits.length, 0)
  }
  const { vx, vy, y } = world.ball(id)!
  assert.ok(near(vx, 10, 1e-9) && near(vy, 0, 1e-9) && near(y, 0.55, 1e-5))
})

/** The same wall twice: once with the corners that it needs, and once with more of them on its sides. */
const SHAPES: Record<string, readonly [needed: XY[], more: XY[]]> = {
  'with a free end': [
    [[-100, 0], [30, 0]],
    [[-100, 0], [-20, 0], [10, 0], [30, 0]],
  ],
  'over an outer corner': [
    [[-100, 0], [30, 0], [130, -60]],
    [[-100, 0], [0, 0], [30, 0], [80, -30], [130, -60]],
  ],
  'over a sharp outer corner': [
    [[-100, 0], [30, 0], [20, -90]],
    [[-100, 0], [0, 0], [30, 0], [25, -45], [20, -90]],
  ],
  'into an inner corner': [
    [[-100, 0], [30, 0], [130, 60]],
    [[-100, 0], [0, 0], [30, 0], [80, 30], [130, 60]],
  ],
} // prettier-ignore

for (const [name, paths] of Object.entries(SHAPES))
  test(`more corners on the sides of a wall change nothing for a ball that goes ${name}`, () => {
    for (const speed of [0.1, 0.5, 2])
      for (const drop of [0, 0.2, 20]) {
        const worlds = paths.map((path) => open([wall(path)]))
        const watch = new Watch(worlds[1]!)
        const ids = worlds.map((world) => world.add(rolling([-60, HIGH + drop], [speed, 0])))
        for (let step = 0; step < 300; step++) {
          worlds[0]!.step()
          assert.equal(watch.step(), undefined)
          const [one, other] = worlds.map((world, i) => world.ball(ids[i]!)!)
          // From here on it falls off, and there a rounding error grows.
          if (one!.y < HIGH - 3) break
          const far = Math.hypot(one!.x - other!.x, one!.y - other!.y, one!.z - other!.z)
          assert.ok(far < 0.02, `speed ${speed}, from ${drop} mm above, step ${step}: ${far} mm apart`)
        }
      }
  })
