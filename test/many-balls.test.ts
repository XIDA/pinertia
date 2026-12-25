// A table has no fixed number of balls or solids. The lists grow, and so do the contacts of a step.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld, type World, type XYZ } from '../src/index.ts'
import { dice, flipper, floor, open, R, SLOPE, solid, state, STILL, wall } from './support.ts'

const COUNT = 240
const ROOM = 1500

test(`${COUNT} balls that roll around in a box never wait`, () => {
  const physics = createWorld()
  physics.put({ ...floor(-20, -20, ROOM + 20, ROOM + 20), bounce: 0.9 })
  const corners = [[0, 0], [0, ROOM], [ROOM, ROOM], [ROOM, 0], [0, 0]] as const // prettier-ignore
  physics.put(solid('box', wall(corners, 4, 0, 60), { bounce: 0.9 }))
  physics.gravity = [0, 0, -9.81]
  const d = dice(3)
  for (let i = 0; i < COUNT; i++) {
    const at = [50 + (i % 16) * 90, 50 + Math.floor(i / 16) * 90, R] as const
    physics.add(state(at, [d.between(-2, 2), d.between(-2, 2), 0]))
  }
  for (let i = 0; i < 24; i++) {
    physics.step()
    assert.equal(physics.strained, null, `step ${i}: a ball waits`)
  }
})

/** Balls come and go, and fall on a flipper. `isFull`: the list grew before, so that no ball needs a new place. */
function comeAndGo(isFull: boolean): World {
  const physics = createWorld()
  physics.gravity = SLOPE
  const corners = [[-100, -60], [100, -60], [100, 900], [-100, 900], [-100, -60]] as const // prettier-ignore
  for (const one of [floor(), flipper('bat', -60, 0, 1), solid('room', wall(corners, 5, 0, 200))]) physics.put(one)
  const placeOf = (n: number): XYZ => [-75 + (n % 5) * 37, 100 + Math.floor(n / 5) * 37, R]
  if (isFull) {
    const all = Array.from({ length: 60 }, (_, n) => physics.add(state(placeOf(n))))
    for (const id of all) physics.remove(id)
  }
  const ids: number[] = []
  for (let i = 0; i < 480; i++) {
    const at = [((i * 37) % 160) - 80, 860, R] as const
    if (i % 4 === 0 && physics.isFree(at, R)) ids.push(physics.add(state(at, [0, -1, 0])))
    if (i % 60 === 59) physics.remove(ids.splice(i % ids.length, 1)[0]!)
    physics.power('bat', i % 60 < 20)
    physics.step()
  }
  return physics
}
const bitsOf = (physics: World): readonly number[] =>
  physics.balls.flatMap(({ x, y, z, vx, vy, vz, sx, sy, sz }) => [x, y, z, vx, vy, vz, sx, sy, sz])

test('a ball that goes to and fro in a narrow channel never waits because of another one far away', () => {
  const walls = [-14.05, 14.05].map((x) => solid(`wall ${x}`, wall([[x, 0], [x, 1000]], 0.5, -20, 700), { bounce: 1, grip: 0 })) // prettier-ignore
  // Up to 125 hits in a step, each.
  const play = (count: number): string[] => {
    const physics = open(walls, STILL, count)
    const ids = Array.from({ length: count }, (_, i) => physics.add(state([0, 100, 100 * i], [3, 1, 0])))
    return Array.from({ length: 60 }, (_, i) => {
      physics.step()
      assert.equal(physics.strained, null, `${count} balls, step ${i}`)
      return JSON.stringify({ ...physics.ball(ids[0]!) })
    })
  }
  const alone = play(1)
  for (const count of [2, 6]) assert.deepEqual(play(count), alone)
})

test('a list that grows during play gives the same bits as one that was long before', () => {
  const [grows, long] = [comeAndGo(false), comeAndGo(true)]
  assert.ok(grows.balls.length > 33, `only ${grows.balls.length} balls`)
  assert.deepEqual(bitsOf(grows), bitsOf(long))
})

test('a saved game brings its places with it, also to a new table', () => {
  const played = comeAndGo(false)
  const saved = structuredClone(played.save())
  const fresh = createWorld()
  const corners = [[-100, -60], [100, -60], [100, 900], [-100, 900], [-100, -60]] as const // prettier-ignore
  for (const one of [floor(), flipper('bat', -60, 0, 1), solid('room', wall(corners, 5, 0, 200))]) fresh.put(one)
  fresh.load(saved)
  for (const physics of [played, fresh]) {
    for (let i = 0; i < 40; i++) {
      if (i % 5 === 0 && physics.isFree([0, 860, R], R)) physics.add(state([0, 860, R]))
      physics.step()
    }
  }
  assert.deepEqual(bitsOf(fresh), bitsOf(played))
})

test('a game can have an own limit', () => {
  const physics = createWorld({ maxBalls: 2 })
  physics.add(state([0, 0, R]))
  const second = physics.add(state([100, 0, R]))
  assert.throws(() => physics.add(state([200, 0, R])), /full with 2 balls[^]*Fix:/)
  physics.remove(second)
  physics.add(state([200, 0, R]))
})
