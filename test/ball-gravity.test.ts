// A ball with its own gravity: it moves as on a table with this gravity, to the last bit, and all others stay with the table.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World, SavedWorld, Solid, XYZ } from '../src/index.ts'
import { ballOf, dice, flipper, floor, near, open, post, R, SLOPE, solid, state, STEP, wall } from './support.ts'

const SECOND = Math.round(1 / STEP)
const LEVEL: XYZ = [0, 0, -9.81]
const MOON: XYZ = [0, -0.18, -1.6]

/** All that a game can see of the balls, without the gravity itself. */
const seen = ({ balls, hits, ballHits }: World): unknown => ({
  balls: balls.map(({ gravity: _, ...ball }) => ball),
  hits,
  ballHits,
})

/** A room with balls, posts, a flipper, and a wall that slides to and fro and pushes them. */
function room(seed: number, table: XYZ, own: XYZ | null | undefined): World {
  const { between } = dice(seed)
  const pusher = solid('pusher', wall([[-150, -40], [150, -40]], 5), { motion: { is: 'slide', along: [0, 1, 0] } }) // prettier-ignore
  const solids: Solid[] = [
    { ...floor(), spinBrake: 0.002, brake: seed % 3 ? 0 : 0.01 },
    solid('room', wall([[-160, -60], [160, -60], [160, 300], [-160, 300], [-160, -60]], 5, 0, 200), { bounce: 0.6 }), // prettier-ignore
    solid('post', post(between(-60, 60), between(120, 170), 10), { bounce: 0.8 }),
    flipper('bat', -60, 60, 1),
    pusher,
  ]
  const physics = open(solids, table, 5)
  for (let i = 0; i <= seed % 5; i++) {
    const at: XYZ = [-120 + i * 55, 250 - (i % 2) * 30, R + between(0, 40)]
    const start = state(at, [between(-2, 2), between(-2, 2), 0], [between(-900, 900), 0, between(-900, 900)])
    physics.add(own === undefined ? start : { ...start, gravity: own })
  }
  return physics
}

function play(physics: World, step: number): void {
  physics.power('bat', step % 90 < 30)
  // A held ball is a fixed thing for the others.
  const first = physics.balls[0]!
  if (step % 80 === 40) physics.hold(first.id, !first.held)
  physics.aim('pusher', 60 - 60 * Math.cos((step * Math.PI) / 120))
  physics.step()
}

test('with its own gravity, each ball moves as on a table with this gravity', () => {
  const { direction, between } = dice(1)
  for (let seed = 0; seed < 60; seed++) {
    const own = seed % 3 ? (direction().map((x) => x * between(0, 25)) as unknown as XYZ) : MOON
    const [one, other] = [room(seed, SLOPE, own), room(seed, own, undefined)]
    for (let step = 0; step < SECOND; step++) {
      for (const physics of [one, other]) play(physics, step)
      assert.deepEqual(seen(one), seen(other), `scene ${seed}, step ${step}`)
    }
  }
})

test('a ball without its own gravity follows the table at once, and one with it does not', () => {
  const physics = open([floor(-3000, -3000, 3000, 3000)], LEVEL, 3)
  const [follows, stays, given] = [
    physics.add(state([-100, 0, R])),
    physics.add({ ...state([0, 0, R]), gravity: LEVEL }),
    physics.add({ ...state([100, 0, R]), gravity: null }),
  ]
  assert.deepEqual(
    physics.balls.map(({ gravity }) => gravity),
    [null, LEVEL, null],
  )
  for (let step = 0; step < SECOND; step++) {
    physics.gravity = [Math.sin(step / 20), -1.11, -9.74]
    physics.step()
  }
  const y = (id: number): number => physics.balls.find((ball) => ball.id === id)!.y
  assert.equal(y(stays), 0)
  assert.ok(y(follows) < -300 && near(y(given), y(follows), 1e-9), `${y(follows)} and ${y(given)} mm`)
})

test('a change counts from the next step, and touches nothing else', () => {
  for (const at of [20, 100, 101]) {
    const [ball, table, idle] = [room(4, SLOPE, null), room(4, SLOPE, null), room(4, SLOPE, null)]
    for (let step = 0; step < SECOND; step++) {
      if (step === at) {
        for (const { id } of ball.balls) assert.equal(ball.change(id, { gravity: MOON }), true)
        table.gravity = MOON
        // What the table says anyway changes nothing.
        for (const { id } of idle.balls) idle.change(id, { gravity: SLOPE })
      }
      if (step === at + 60) {
        for (const { id } of ball.balls) ball.change(id, { gravity: null })
        for (const { id } of idle.balls) idle.change(id, { gravity: null })
        table.gravity = SLOPE
      }
      for (const physics of [ball, table, idle]) play(physics, step)
      assert.deepEqual(seen(ball), seen(table), `changed at ${at}, step ${step}`)
    }
    const plain = room(4, SLOPE, undefined)
    for (let step = 0; step < SECOND; step++) play(plain, step)
    assert.deepEqual(seen(idle), seen(plain))
  }
})

test('the size and the gravity change together, or not at all', () => {
  const physics = open([floor(), solid('low', { is: 'floor', z: 30, outline: [[-50, -50], [50, -50], [50, 50], [-50, 50]] })], LEVEL) // prettier-ignore
  const ball = physics.add(state([0, 0, R]))
  assert.equal(physics.change(ball, { radius: 30, gravity: MOON }), false)
  assert.equal(ballOf(physics).gravity, null)
  assert.equal(physics.change(ball, { radius: 10, gravity: MOON }), true)
  assert.deepEqual([ballOf(physics).radius, ballOf(physics).gravity], [10, MOON])
  assert.equal(physics.change(ball, { mass: 2 }), true)
  assert.deepEqual(ballOf(physics).gravity, MOON, 'another weight leaves it as it is')
})

test('a saved game holds it, also after JSON', () => {
  for (const own of [MOON, null, [0, 0, 0] as const]) {
    const game = room(3, SLOPE, own)
    for (let step = 0; step < 100; step++) play(game, step)
    const saved = JSON.parse(JSON.stringify(game.save())) as SavedWorld
    const other = room(3, SLOPE, own ? null : MOON)
    other.load(saved)
    assert.deepEqual(other.balls, game.balls)
    for (let step = 100; step < 300; step++) {
      for (const physics of [game, other]) play(physics, step)
      assert.deepEqual(seen(other), seen(game), `step ${step}`)
    }
  }
})

test('it stays with a ball that is placed, held, and let go, and a new ball in its place does not get it', () => {
  const physics = open([floor()], SLOPE, 1)
  const ball = physics.add({ ...state([0, 0, R]), gravity: MOON })
  physics.place(ball, state([50, 0, R]))
  physics.hold(ball, true)
  physics.step()
  assert.equal(physics.hold(ball, false), true)
  assert.deepEqual(ballOf(physics).gravity, MOON)
  physics.remove(ball)
  physics.add(state([0, 0, R]))
  physics.step()
  assert.equal(ballOf(physics).gravity, null)
  // Its place, because a ball on a floor shows the speed of the middle of the step.
  assert.ok(near(ballOf(physics).y, 500 * SLOPE[1] * STEP ** 2 * (5 / 7), 1e-6), `${ballOf(physics).y} mm`)
})

test('a force comes on top of it', () => {
  const [one, other] = [open([floor()], SLOPE), open([floor()], [0, 0, -4])]
  one.add({ ...state([0, 0, 40]), gravity: [0, 0, -4] })
  other.add(state([0, 0, 40]))
  for (const physics of [one, other]) physics.force = () => [0.5, 0, 0]
  let asked: XYZ | null = null
  one.force = ({ gravity }) => ((asked = gravity), [0.5, 0, 0])
  for (let step = 0; step < SECOND; step++) {
    for (const physics of [one, other]) physics.step()
    assert.deepEqual(seen(one), seen(other))
  }
  assert.deepEqual(asked, [0, 0, -4], 'the game sees it')
})

test('the arrow is copied, and a wrong one is refused', () => {
  const physics = open([floor()], SLOPE)
  const mine: [number, number, number] = [0, 0, -5]
  const ball = physics.add({ ...state([0, 0, R]), gravity: mine })
  mine[2] = 5
  assert.deepEqual(ballOf(physics).gravity, [0, 0, -5])
  for (const wrong of [[0, 0], [0, 0, NaN], [0, 0, Infinity], [0, 0, '1'], 9.81]) {
    const gravity = wrong as unknown as XYZ
    assert.throws(() => physics.change(ball, { gravity }), /Fix:/)
    assert.deepEqual(ballOf(physics).gravity, [0, 0, -5])
  }
  physics.remove(ball)
  assert.throws(() => physics.add({ ...state([0, 0, R]), gravity: [0, 0, NaN] }), /Fix:/)
})
