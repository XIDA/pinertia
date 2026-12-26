// A ball that a part of the game holds, for example a saucer. Solids go through it, and other balls bounce off it and lie on it.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World, Ball, XYZ } from '../src/index.ts'
import { step as stepWorld } from '../src/solver/step.ts'
import { findOverlapsWithBalls } from '../src/solver/contacts.ts'
import { Meetings } from '../src/solver/meetings.ts'
import { Ball as SolverBall, SolverWorld } from '../src/solver/world.ts'
import { dice, flipper, floor, near, open, R, run, SLOPE, solid, state, STEP, STILL, wall } from './support.ts'

/** Two balls bounce with this share of their speed. */
const BOUNCE = 0.92
/** Balls may be this deep in each other, in mm. */
const DEEPEST = 0.011
const other = (physics: World, id: number): Ball => physics.balls.find((ball) => ball.id === id)!

function deepest({ balls }: World): number {
  let deep = 0
  for (const a of balls)
    for (const b of balls)
      if (a.id < b.id) deep = Math.max(deep, a.radius + b.radius - Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z))
  return deep
}

test('a ball bounces off a held ball as off a wall that cannot move', () => {
  // Its number must not matter: the solver keeps the contact with the ball that can move.
  for (const heldFirst of [true, false]) {
    for (const speed of [0.3, 3, 25]) {
      const physics = open([], STILL, 2)
      const ids = [physics.add(state(heldFirst ? [0, 0, R] : [60, 0, R]))]
      ids.push(physics.add(state(heldFirst ? [60, 0, R] : [0, 0, R])))
      const [held, free] = heldFirst ? [ids[0]!, ids[1]!] : [ids[1]!, ids[0]!]
      physics.push(held, [0, 0.5, 0])
      physics.hold(held, true)
      physics.push(free, [-speed, 0, 0])
      let deep = 0
      const hits = run(physics, Math.ceil(0.06 / speed / STEP) + 2, () => (deep = Math.max(deep, deepest(physics))))
      const { x, vx, vy } = other(physics, free)
      assert.ok(near(vx, speed * BOUNCE, 1e-6) && Math.abs(vy) < 1e-9, `${speed} m/s comes back with ${vx} m/s`)
      assert.ok(x > 2 * R && deep < DEEPEST)
      assert.equal(hits.length, 0)
      assert.deepEqual(
        [other(physics, held).x, other(physics, held).y, other(physics, held).vy],
        [0, 0, 0.5],
        'it keeps its speed',
      )
    }
  }
})

test('solids go through a held ball', () => {
  const physics = open([flipper('bat', 0, 0, 1)], STILL, 1)
  const id = physics.add(state([60, 20, R]))
  physics.hold(id, true)
  physics.power('bat', true)
  run(physics, 60)
  assert.ok(physics.moved('bat') > 24.9)
  assert.deepEqual([other(physics, id).x, other(physics, id).y], [60, 20])
})

/** A lane, as wide as a ball and a little more. A ball is held at its lower end, and others lie on it. */
function queue(others: number): { physics: World; held: number } {
  const sides = [wall([[-R - 5.5, -50], [-R - 5.5, 400]]), wall([[R + 5.5, -50], [R + 5.5, 400]])] // prettier-ignore
  const physics = open([floor(), solid('lane', sides)], SLOPE, others + 1)
  const held = physics.add(state([0, 0, R]))
  physics.hold(held, true)
  for (let i = 1; i <= others; i++) physics.add(state([0.3 * (-1) ** i, i * 40, R]))
  return { physics, held }
}

test('balls lie still on a held ball, and all go on when it is let go', () => {
  const { physics, held } = queue(3)
  let strained = 0
  run(physics, 5 / STEP, () => {
    if (physics.strained) strained++
    assert.ok(deepest(physics) < DEEPEST)
  })
  assert.equal(strained, 0)
  for (const ball of physics.balls) assert.ok(ball.held || Math.hypot(ball.vx, ball.vy, ball.vz) < 0.002, `ball ${ball.id} moves`)
  assert.ok(near(other(physics, held + 1).y, 2 * R, 0.05))
  assert.equal(physics.hold(held, false), true, 'a ball that only touches it is no reason to refuse')
  run(physics, 0.3 / STEP, () => assert.ok(deepest(physics) < DEEPEST))
  for (const ball of physics.balls) assert.ok(ball.vy < -0.2, `ball ${ball.id} stays`)
})

test('a held ball that is shot takes the balls that lie on it along', () => {
  const { physics, held } = queue(2)
  // Livelier balls pass the shot on to the last one, and those before it get little. With stiff springs, see springs.ts, the three have 0.01, 0.85, and 1.97 m/s.
  physics.ballBounce = 0.5
  run(physics, 2 / STEP)
  physics.hold(held, false)
  physics.push(held, [0, 3, 0])
  run(physics, 0.05 / STEP, () => assert.ok(deepest(physics) < DEEPEST))
  for (const { id, vy } of physics.balls) assert.ok(vy > (id === held ? 0 : 0.5), `ball ${id}: ${vy} m/s`)
})

test('a saved game goes on exactly, while a ball lies on a held one', () => {
  const { physics, held } = queue(2)
  run(physics, 100)
  const saved = JSON.parse(JSON.stringify(physics.save())) as ReturnType<World['save']>
  const twin = queue(2).physics
  twin.load(saved)
  for (const game of [physics, twin]) {
    run(game, 100)
    game.hold(held, false)
    run(game, 100)
  }
  assert.deepEqual(twin.balls, physics.balls)
})

test('a flipper that presses a ball against a held ball waits', () => {
  const d = dice(5)
  for (let i = 0; i < (process.env['LONG'] ? 3000 : 100); i++) {
    const physics = open([floor(), flipper('bat', 0, 0, 1)], SLOPE, 3)
    while (physics.balls.length < 3) {
      const place: XYZ = [d.between(10, 85), d.between(-10, 90), R]
      if (!physics.isFree(place, R)) continue
      const id = physics.add(state(place))
      if (id === 1 + (i % 3)) physics.hold(id, true)
    }
    let strained = 0
    run(physics, 200, (step) => {
      if (step % 60 === 20) physics.power('bat', true)
      if (step % 60 === 50) physics.power('bat', false)
      if (physics.strained) strained++
      for (const ball of physics.balls)
        if (!ball.held) assert.ok(physics.room([ball.x, ball.y, ball.z], R) > -DEEPEST, `case ${i}, step ${step}: in a solid`)
      assert.ok(deepest(physics) < DEEPEST, `case ${i}, step ${step}: ${deepest(physics)} mm deep`)
    })
    assert.equal(strained, 0, `case ${i}`)
  }
})

test('a ball that already is inside of a held ball moves out slowly', () => {
  // The table lets no ball get there. But a saucer must never fail, so the solver must bring them apart, whichever ball has the lower number.
  for (const heldFirst of [true, false]) {
    const size = { radius: 0.0135, mass: 0.08, inverseMass: 12.5, inverseInertia: 171_468 }
    const balls = [0, 0.018].map((x) => Object.assign(new SolverBall(), size, { x }))
    const world = Object.assign(new SolverWorld(), { gravityX: 0, gravityY: 0, gravityZ: 0, balls, meetings: new Meetings(2) })
    const [held, free] = (heldFirst ? balls : balls.toReversed()) as [SolverBall, SolverBall]
    Object.assign(held, { active: false, parked: true })
    findOverlapsWithBalls(world, world.balls.indexOf(held))
    let most = 0
    for (let i = 0; i < 60; i++) {
      const before = free.x
      stepWorld(world, STEP)
      most = Math.max(most, Math.abs(free.x - before))
    }
    assert.ok(Math.abs(free.x - held.x) > 0.027 - 1e-5, `still ${Math.abs(free.x - held.x)} m apart`)
    assert.ok(most <= 0.001 + 1e-9 && Math.hypot(free.vx, free.vy, free.vz) < 0.05, 'it is not shot away')
  }
})
