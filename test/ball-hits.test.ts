// Hits between two balls: every real one is told once, and balls that only lie on each other are silent.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { BallHit, World, XYZ } from '../src/index.ts'
import type { Balls } from '../src/world/balls.ts'
import { BallHits } from '../src/world/ball-hits.ts'
import { near, open, R, SLOPE, solid, state, STEP, STILL, wall } from './support.ts'

const UPRIGHT: XYZ = [0, -9.81, 0]
const BOX = solid('box', wall([[-65, 300], [-65, -5], [65, -5], [65, 300]], 5, 0, 200)) // prettier-ignore
const bare = ({ ball, other, speed }: BallHit) => ({ ball, other, speed: Math.round(speed * 1e6) / 1e6 })

function run(physics: World, steps: number): BallHit[] {
  const all: BallHit[] = []
  for (let i = 0; i < steps; i++) {
    physics.step()
    all.push(...physics.ballHits)
  }
  return all
}

/** A ball with 2 m/s, 5 mm before a resting one. */
function twoBalls(more: XYZ[] = []): World {
  const physics = open([], STILL, 4)
  physics.add(state([2 * R + 5, 0, 0]))
  physics.add(state([0, 0, 0], [2, 0, 0]))
  for (const at of more) physics.add(state(at))
  return physics
}

test('a hit has both balls, the speed, the moment, and the place, and no other step has one', () => {
  const physics = twoBalls()
  physics.step()
  const [hit] = physics.ballHits
  assert.equal(physics.ballHits.length, 1)
  assert.deepEqual(bare(hit!), { ball: 1, other: 2, speed: 2 })
  assert.ok(near(hit!.after, 0.0025, 1e-9) && near(hit!.place[0], 5 + R, 1e-6), JSON.stringify(hit))
  assert.equal(physics.hits.length, 0)
  physics.step()
  const none = physics.ballHits
  physics.step()
  assert.equal(none.length, 0)
  assert.equal(physics.ballHits, none, 'steps without a hit share one list')
})

test('the place of a hit is where the two touch, also if one of them is larger', () => {
  for (const [first, second] of [[5, 20], [20, 5]] as const) {
    const physics = open([], STILL, 2)
    physics.add({ ...state([first, 0, 0]), radius: first })
    physics.add({ ...state([-second - 5, 0, 0], [2, 0, 0]), radius: second })
    physics.step()
    // The left edge of the first ball was at 0.
    assert.ok(Math.hypot(...physics.ballHits[0]!.place) < 0.001, `${physics.ballHits[0]!.place}`)
  }
}) // prettier-ignore

test('a hit goes on through balls that touch', () => {
  const physics = twoBalls([[4 * R + 5, 0, 0]])
  // Each hit passes on half of the speed and half of the bounce of 0.92: 2 m/s, then 1.92.
  assert.deepEqual(run(physics, 5).map(bare), [{ ball: 1, other: 2, speed: 2 }, { ball: 1, other: 3, speed: 1.92 }]) // prettier-ignore
})

test('a held ball is hit like any other, and a load forgets the hits', () => {
  const physics = twoBalls()
  physics.hold(1, true)
  const saved = physics.save()
  physics.step()
  assert.deepEqual(physics.ballHits.map(bare), [{ ball: 1, other: 2, speed: 2 }])
  assert.ok(!JSON.stringify(physics.save()).includes('ballHits'))
  physics.load(saved)
  assert.deepEqual(physics.ballHits, [])
})

test('in a break of 16 balls, each ball that changes its way without a wall is in a hit', () => {
  const cage = solid('cage', wall([[-200, -200], [200, -200], [200, 200], [-200, 200], [-200, -200]], 5, -50, 50), { grip: 0 }) // prettier-ignore
  const physics = open([cage], STILL, 16)
  physics.ballGrip = 0
  physics.add(state([3, -150, 0], [0, 5, 0]))
  for (let row = 0; row < 5; row++)
    for (let i = 0; i <= row; i++) physics.add(state([(i - row / 2) * (2 * R + 0.01), row * (R * Math.sqrt(3) + 0.01), 0]))
  let met = 0
  for (let i = 0; i < 2 / STEP; i++) {
    const before = physics.balls
    physics.step()
    const inHit = new Set([...physics.ballHits.flatMap(({ ball, other }) => [ball, other]), ...physics.hits.map(({ ball }) => ball)]) // prettier-ignore
    met += physics.ballHits.length
    const pairs = physics.ballHits.map(({ ball, other }) => `${ball}+${other}`)
    assert.equal(new Set(pairs).size, pairs.length, 'each pair once')
    for (const [n, { id, vx, vy }] of physics.balls.entries()) {
      const change = Math.hypot(vx - before[n]!.vx, vy - before[n]!.vy)
      // Below 0.05 m/s, a touch is no hit, and one ball can have several of them in a step.
      if (change > 0.2) assert.ok(inHit.has(id), `step ${i}: ball ${id} changed by ${change} m/s, and nothing tells why`)
    }
  }
  assert.ok(met > 30, `${met} hits`)
})

test('a hit looks at no other hits, and at the place of the ball only if it is the fastest of the two', () => {
  let looks = 0
  const at = (place: number) => ({ id: place + 1, x: looks++, y: 0, z: 0, radius: R })
  const hits = new BallHits({ at, idAt: (place: number) => place + 1, jammed: () => [] } as unknown as Balls, 0.01)
  for (let i = 0; i < 10_000; i++) hits.add(i, i + 1, 1, 0.002, [1, 0, 0])
  for (const speed of [0.5, 1, 3, 2]) hits.add(1, 0, speed, 0.001, [1, 0, 0])
  assert.equal(looks, 10_001)
  const all = hits.finish([])
  assert.equal(all.length, 10_000)
  assert.deepEqual(all[0], { ball: 1, other: 2, speed: 3, after: 0.001, place: [10_000 - R, 0, 0] })
  hits.start()
  assert.equal(hits.finish([]).length, 0)
})

for (const [name, gravity, force] of [
  ['on a slope', SLOPE, null],
  ['in an upright box', UPRIGHT, null],
  ['pressed down by a force of twice the gravity', UPRIGHT, () => [0, -20, 0]],
] as [string, XYZ, World['force']][]) {
  test(`a pile of 16 balls ${name} falls silent`, () => {
    const floor = solid('floor', { is: 'floor', z: 0, outline: [[-300, -100], [300, -100], [300, 500], [-300, 500]] }) // prettier-ignore
    const physics = open([floor, BOX], gravity, 16)
    for (let i = 0; i < 16; i++) physics.add(state([-42 + 28 * (i % 4) + (Math.floor(i / 4) % 2) * 0.5, 20 + 30 * Math.floor(i / 4), R])) // prettier-ignore
    physics.force = force
    assert.ok(run(physics, 5 / STEP).length > 0, 'it falls together')
    assert.deepEqual(run(physics, 5 / STEP).map(bare), [])
  })
}
