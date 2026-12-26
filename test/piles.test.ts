// More than six balls that touch each other are a pile, and it is solved only as exactly as it needs, see src/solver/groups.ts. That may change
// nothing for a ball far away, and the pile must need much less work. First touches are in first-touches.test.ts.
import assert from 'node:assert/strict'
import test from 'node:test'
import * as now from '../src/index.ts'
import type { World } from '../src/index.ts'
import { RunningWorld } from '../src/world/running-world.ts'
import { BALLS, box, exact } from './exact-piles.ts'
import { dice, flipper, floor, post, R, SLOPE, solid, state, wall } from './support.ts'

test('a pile in the far corner changes no bit for a ball that plays', () => {
  function play(hasPile: boolean): number[] {
    const world = now.createWorld()
    world.gravity = SLOPE
    const room = [[-200, -200], [200, -200], [200, 500], [-200, 500], [-200, -200]] as const // prettier-ignore
    const corner = [[700, 900], [700, 0], [900, 0], [900, 900]] as const // prettier-ignore
    const posts = [post(-60, 200, 12), post(50, 260, 12), post(0, 330, 12)]
    for (const one of [
      floor(-500, -500, 1000, 1000),
      solid('room', wall(room, 5, 0, 60), { bounce: 0.7 }),
      solid('posts', posts, { bounce: 0.9 }),
      solid('corner', wall(corner, 5, 0, 60)),
      flipper('bat', -80, 0, 1),
    ])
      world.put(one)
    const id = world.add(state([-20, 420, R], [0.3, 0.2, 0]))
    if (hasPile) for (let i = 0; i < 30; i++) world.add(state([725 + (i % 5) * 36 + (i % 2), 60 + Math.floor(i / 5) * 40, R]))
    const all: number[] = []
    let wasPile = false
    for (let step = 0; step < 1440; step++) {
      world.power('bat', step % 90 < 30)
      world.step()
      assert.ok(world instanceof RunningWorld)
      wasPile ||= world['solver'].balls.some(({ inPile }) => inPile)
      const { x, y, z, vx, vy, vz, sx, sy, sz } = world.balls.find((ball) => ball.id === id)!
      all.push(x, y, z, vx, vy, vz, sx, sy, sz, world.moved('bat'))
      for (const { ball, after, speed } of world.hits) if (ball === id) all.push(after, speed)
    }
    assert.equal(wasPile, hasPile)
    return all
  }
  assert.deepEqual(play(true), play(false))
})

test('a pile in the far corner changes no bit for balls that come back to a corner', () => {
  function play(seed: number, hasPile: boolean): number[] {
    const world = now.createWorld()
    world.gravity = SLOPE
    const d = dice(seed)
    const room = [[-200, -200], [200, -200], [200, 500], [-200, 500], [-200, -200]] as const // prettier-ignore
    for (const one of [
      floor(-500, -500, 1000, 1000),
      solid('room', wall(room, 5, 0, 60), { bounce: 0.7 }),
      solid('vee', wall([[-150, 60], [0, -90], [150, 60]]), { bounce: d.pick([0, 0.3, 0.8]) }), // prettier-ignore
      solid('corner', wall([[700, 900], [700, 0], [900, 0], [900, 900]], 5, 0, 60)), // prettier-ignore
    ])
      world.put(one)
    const ids: number[] = []
    while (ids.length < 1 + (seed % 4)) {
      const at = [d.between(-150, 150), d.between(90, 450), R] as const
      if (world.isFree(at, R)) ids.push(world.add(state(at, [d.between(-2, 2), d.between(-2, 2), 0])))
    }
    if (hasPile) for (let i = 0; i < 12; i++) world.add(state([725 + (i % 5) * 36 + (i % 2), 60 + Math.floor(i / 5) * 40, R]))
    const all: number[] = []
    for (let step = 0; step < 720; step++) {
      world.step()
      for (const { id, x, y, z, vx, vy, vz, sx, sy, sz } of world.balls)
        if (ids.includes(id)) all.push(x, y, z, vx, vy, vz, sx, sy, sz)
    }
    return all
  }
  const differ = Array.from({ length: 24 }, (_, seed) => seed).filter((seed) => {
    const [own, other] = [play(seed, true), play(seed, false)]
    return own.some((value, i) => value !== other[i])
  })
  assert.deepEqual(differ, [], 'these games differ')
})

/** How far two balls are in each other, in mm. */
function deepest({ balls }: World): number {
  let deep = 0
  for (const a of balls)
    for (const b of balls)
      if (a.id < b.id) deep = Math.max(deep, a.radius + b.radius - Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z))
  return deep
}

test('a pile of balls of many sizes comes to rest, with about half of the joint solves', () => {
  const SIZES = [9, 13, 18, 23, 28]
  function solves(engine: typeof now, seed: number): readonly [number, number, number] {
    const [world, drop] = box(engine, seed, SIZES)
    for (let step = 0; step < 60 * BALLS + 3 * 240; step++) {
      drop(step)
      world.step()
    }
    return [
      (world as RunningWorld)['solver'].jointSolves,
      Math.max(...world.balls.map(({ vx, vy, vz }) => Math.hypot(vx, vy, vz))),
      deepest(world),
    ]
  }
  let [own, other] = [0, 0]
  // How many solves the other engine needs is chance: from 13,000 to 34,000 in nine such games. So one game alone would prove nothing, and two needed 30 to 58% of them, by chance.
  for (const seed of [7, 8, 9, 10]) {
    const [count, fastest, deep] = solves(now, seed)
    assert.ok(fastest < 0.005, `the fastest ball still has ${fastest} m/s`)
    assert.ok(deep > 0 && deep < 0.003, `two balls are ${deep} mm in each other`)
    own += count
    other += solves(exact, seed)[0]
  }
  // In 16 such games, this one needs 45% of them. The other engine needs fewer since fast bounces come before a solve, and this one as many as before.
  assert.ok(own < 0.55 * other, `${own} joint solves, and ${other} if a pile is solved like a few balls`)
})
