// A flat table: gravity lies in its plane, there is no floor, and upright walls guide the balls. The promise: if gravity and `force` have no part
// along the height, every ball starts without speed along the height and without spin around x or y, and each wall reaches at least 1 mm past the
// middle of the ball, up and down, and stays farther than one radius from balls of other heights, then after each step each ball has exactly its
// height, no speed along it, and no spin around x or y. Not nearly: a ball that leaves by one bit goes on leaving.
//
// It does not cover a wall that ends at the middle of a ball or closer to it than 1 mm, a floor or a road that a ball touches, a solid that turns
// around an axis that leans or slides up and down, and balls that touch with their middles at different heights.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Mm, Shape, XY, XYZ } from '../src/index.ts'
import { ALL, checkFlat, playFlat } from './flat-worlds.ts'
import { box, pushed } from './pushed-shapes.ts'
import { ballOf, near, open, post, R, run, solid, state, wall } from './support.ts'

/** It reaches 1 mm past the middle of a ball at this height. */
const thin = (path: readonly XY[], height: Mm, r = 1): Shape => wall(path, r, height - 1, height + 1)
const room = (half: Mm): XY[] => [...box(-half, -half, half, half), [-half, -half]]

test('on random flat tables, each ball has exactly its height after each step, whatever it hits', () => {
  const met = new Map<string, number>()
  for (let seed = 1; seed <= 60; seed++) playFlat(seed, 240, met)
  for (const what of ALL) assert.ok((met.get(what) ?? 0) >= 15, `the balls met '${what}' only ${met.get(what) ?? 0} times`)
})

test('a wall that reaches only 1 mm past the middle of a ball keeps it flat, at each angle, and also where it lies', () => {
  for (const height of [0, R, -7]) {
    for (let angle = 0; angle < 360; angle += 7) {
      const way = [Math.cos(angle), Math.sin(angle)] as const
      const physics = open([solid('room', thin(room(100), height), { grip: 0.8 }), solid('post', thin([[0, 0]], height, 10))])
      physics.gravity = [5 * way[1], -5 * way[0], 0]
      physics.add(state([-60 * way[0], -60 * way[1], height], [4 * way[0], 4 * way[1], 0], [0, 0, 5000]))
      let hits = 0
      for (let step = 0; step < 480; step++) {
        physics.step()
        hits += physics.hits.length
        checkFlat(ballOf(physics), height, `angle ${angle}, step ${step}`)
      }
      assert.ok(hits > 1 && physics.touching(1).length > 0, 'it bounced, and in the end it lies in a corner or at a wall')
    }
  }
})

test('two layers are the same place at two heights: their balls never meet, and a wall with a shape at each height stops both', () => {
  const heights = [0, 50]
  const physics = open([solid('wall', heights.map((height) => thin([[100, -50], [100, 50]], height)))], [0, 0, 0], 4) // prettier-ignore
  const [low, high] = heights.map((height) => physics.add(state([0, 0, height], [2, 0, 0]))) as [number, number]
  const hits = run(physics, 25)
  assert.deepEqual(hits.map(({ ball }) => ball), [low, high]) // prettier-ignore
  // On its way back, the lower one goes through under a ball that lies in the other layer.
  physics.remove(high)
  const still = physics.add(state([0, 0, 50]))
  for (let step = 0; step < 60; step++) {
    physics.step()
    assert.deepEqual(physics.ballHits, [])
    checkFlat(physics.ball(low)!, 0, `step ${step}`)
    checkFlat(physics.ball(still)!, 50, `step ${step}`)
  }
  assert.ok(physics.ball(low)!.x < -30 && physics.ball(still)!.x === 0)
})

test('`place` moves a ball to the other layer with its speed and spin, and from the next step on it is exactly there', () => {
  const physics = open([solid('room', [0, 50].map((height) => thin(room(100), height)), { grip: 0.8 })], [1, -3, 0])
  const id = physics.add(state([0, 0, 0], [3, 2, 0], [0, 0, 4000]))
  for (let change = 1; change <= 40; change++) {
    const height = change % 2 === 0 ? 0 : 50
    const { x, y, vx, vy, vz, sx, sy, sz } = ballOf(physics)
    const to = state([x, y, height], [vx, vy, vz], [sx, sy, sz])
    physics.place(id, to)
    const after = ballOf(physics)
    assert.deepEqual([after.x, after.y].map((one, i) => near(one, to.at[i]!, 1e-9)), [true, true]) // prettier-ignore
    assert.ok(near(after.vx, vx, 1e-12) && near(after.vy, vy, 1e-12) && near(after.sz, sz, 1e-9), 'it keeps its speed and spin')
    for (let step = 0; step < 17; step++) {
      physics.step()
      checkFlat(ballOf(physics), height, `change ${change}, step ${step}`)
    }
  }
})

test('a closed thin outline is hollow: its inside is free, and a ball that is put there stays there', () => {
  const physics = open([solid('island', thin(room(50), 0), { bounce: 0.9 }), solid('filled', post(200, 0, 50))], [0, -5, 0])
  assert.equal(physics.isFree([200, 0, 0], R), false, 'a post is filled')
  assert.equal(physics.isFree([0, 0, 0], R), true, 'an outline is not, although it looks like an island')
  physics.add(state([0, 0, 0], [6, 5, 0]))
  let hits = 0
  for (let step = 0; step < 480; step++) {
    physics.step()
    hits += physics.hits.length
    const ball = ballOf(physics)
    assert.ok(Math.max(Math.abs(ball.x), Math.abs(ball.y)) < 49 - R + 0.01, 'no way leads out')
    checkFlat(ball, 0, `step ${step}`)
  }
  assert.ok(hits > 10)
})

test('a crate needs no floor: a ball pushes it, and both keep their heights', () => {
  const physics = open([pushed('crate', [0, 0], box(-20, -20, 20, 20), { from: -1, to: 1, brake: 0.3 })], [0, -2, 0], 2)
  /** Where a ball that comes from above meets the crate says how high it is. */
  const top = (): Mm => {
    const [x, y] = physics.where('crate').at
    return physics.ahead([x, y, 100], [0, 0, -200], R)!.at[2]
  }
  const before = top()
  physics.add(state([-60, 5, 0], [3, 0, 0], [0, 0, 3000]))
  physics.add(state([10, -80, 0], [0, 3, 0]))
  const hitBy = new Set<number>()
  for (let step = 0; step < 60; step++) {
    physics.step()
    for (const { ball } of physics.hits) hitBy.add(ball)
    for (const ball of physics.balls) checkFlat(ball, 0, `step ${step}`)
  }
  assert.equal(hitBy.size, 2, 'both hit it')
  assert.equal(top(), before)
  assert.ok(physics.where('crate').velocity[0] > 0.5, 'nothing presses it down, so its brake does nothing')
})

test('the brake of a crate works on a flat table if the world presses it down and each ball has its own gravity', () => {
  const flat: XYZ = [0, -2, 0]
  const physics = open([pushed('crate', [0, 0], box(-20, -20, 20, 20), { from: -1, to: 1, brake: 0.3 })], [0, -2, -9.81])
  physics.add({ ...state([-60, 5, 0], [3, 0, 0]), gravity: flat })
  let [step, fastest] = [0, 0]
  for (; step < 240; step++) {
    physics.step()
    checkFlat(ballOf(physics), 0, `step ${step}`)
    fastest = Math.max(fastest, physics.where('crate').velocity[0])
  }
  assert.ok(fastest > 0.5)
  assert.deepEqual(physics.where('crate').velocity, [0, 0], 'it slid and came to rest')
})
