// The own bounce and grip of a ball: it moves as if all solids had these shares less, and all other balls keep theirs.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { OwnValues, World, SavedWorld, Solid, XYZ } from '../src/index.ts'
import { shareAt, lossOf } from '../src/base/rubber.ts'
import { box, LEVEL, pushed } from './pushed-shapes.ts'
import { ballOf, dice, flipper, floor, near, open, post, R, SLOPE, solid, state, STEP, STILL, wall } from './support.ts'

const SECOND = Math.round(1 / STEP)

/** All that a game can see of the balls, without the values themselves. */
const seen = ({ balls, hits, ballHits }: World): unknown => ({
  balls: balls.map(({ bounce: _, grip: __, ...ball }) => ball),
  hits,
  ballHits,
})

/** Balls among posts, a flipper, and a pusher. `solids` changes the solids, `own` the balls. */
function room(seed: number, own: OwnValues, bounce = 1, grip = 1): World {
  const { between } = dice(seed)
  const pusher = solid('pusher', wall([[-150, -40], [150, -40]], 5), { motion: { is: 'slide', along: [0, 1, 0] } }) // prettier-ignore
  const solids: Solid[] = [
    { ...floor(), spinBrake: 0.002, brake: seed % 3 ? 0 : 0.01 },
    solid('room', wall([[-160, -60], [160, -60], [160, 300], [-160, 300], [-160, -60]], 5, 0, 200), { bounce: 0.6 }), // prettier-ignore
    solid('corner', wall([[-160, 40], [-60, -60]], 5), { bounce: 0.3, grip: 0.5 }), // prettier-ignore
    solid('post', post(between(-60, 60), between(120, 170), 10), { bounce: 0.8 }),
    flipper('bat', -60, 60, 1),
    pusher,
  ]
  const physics = open(
    solids.map((one) => ({ ...one, bounce: (one.bounce as number) * bounce, grip: one.grip * grip })),
    SLOPE,
    5,
  )
  physics.ballBounce *= bounce * bounce
  physics.ballFriction *= grip * grip
  for (let i = 0; i <= seed % 5; i++) {
    const at: XYZ = [-120 + i * 55, 250 - (i % 2) * 30, R + between(0, 40)]
    physics.add({ ...state(at, [between(-2, 2), between(-2, 2), 0], [between(-900, 900), 0, between(-900, 900)]), ...own })
  }
  return physics
}

function play(physics: World, step: number): void {
  physics.power('bat', step % 90 < 30)
  // A held ball is a fixed thing for the others, but it keeps its values.
  const first = physics.balls[0]!
  if (step % 80 === 40) physics.hold(first.id, !first.held)
  // A held ball can stop the pusher. Then it may not try to catch up in one step.
  physics.aim('pusher', Math.min(60 - 60 * Math.cos((step * Math.PI) / 120), physics.q('pusher') + 40))
  physics.step()
}

test('balls with these shares move as normal ones do on a table where all solids have them, to the last bit', () => {
  const { pick } = dice(1)
  for (let seed = 0; seed < 60; seed++) {
    const [bounce, grip] = [pick([0, 0.3, 0.7, 1]), pick([0, 0.2, 0.5, 1])]
    const [own, table] = [room(seed, { bounce, grip }), room(seed, {}, bounce, grip)]
    for (let step = 0; step < SECOND; step++) {
      for (const physics of [own, table]) play(physics, step)
      assert.deepEqual(seen(own), seen(table), `scene ${seed}, bounce ${bounce}, grip ${grip}, step ${step}`)
    }
  }
})

test('the same for a solid that balls push', () => {
  const { pick, between } = dice(2)
  let hits = 0
  for (let seed = 0; seed < 60; seed++) {
    const own = { bounce: pick([0, 0.3, 0.7]), grip: pick([0, 0.2, 0.5]) }
    const places = [1, 2, 3].map((i) => state([-90 - i * 60, between(-20, 20), R], [between(1, 6), 0, 0], [0, 900, 300]))
    const openWith = (bounce: number, grip: number, more: OwnValues): World => {
      const crate = pushed('crate', [0, 0], box(-20, -30, 20, 30), {
        weight: 3,
        brake: 0.2,
        within: box(-9000, -9000, 9000, 9000),
      })
      const solids = [floor(-9000, -9000, 9000, 9000), crate].map((one) => ({ ...one, bounce: 0.9 * bounce, grip: 0.6 * grip }))
      const physics = open(solids, LEVEL, 3)
      physics.ballBounce *= bounce * bounce
      physics.ballFriction *= grip * grip
      for (const place of places) physics.add({ ...place, ...more })
      return physics
    }
    const [balls, table] = [openWith(1, 1, own), openWith(own.bounce, own.grip, {})]
    for (let step = 0; step < SECOND / 2; step++) {
      for (const physics of [balls, table]) physics.step()
      const [got, want] = [balls, table].map((physics) => [seen(physics), physics.where('crate')])
      assert.deepEqual(got, want, `scene ${seed}, ${JSON.stringify(own)}, step ${step}`)
      hits += balls.hits.filter(({ solid: id }) => id === 'crate').length
    }
  }
  assert.ok(hits > 60, `only ${hits} hits`)
})

test('each ball keeps its own, and two balls multiply theirs', () => {
  const physics = open([solid('wall', wall([[100, -500], [100, 500]]), { bounce: 0.8, grip: 0 })], STILL, 3) // prettier-ignore
  const speeds: readonly OwnValues[] = [{}, { bounce: 0.5 }, { bounce: 0 }]
  const balls = speeds.map((own, i) => physics.add({ ...state([0, i * 60, 20], [2, 0, 0]), ...own }))
  for (let step = 0; step < SECOND / 8; step++) physics.step()
  const vx = balls.map((id) => physics.balls.find((ball) => ball.id === id)!.vx)
  for (const [i, wanted] of [-1.6, -0.8, 0].entries()) assert.ok(near(vx[i]!, wanted, 1e-9), `${vx}`)

  const pair = open([], STILL, 2)
  pair.ballBounce = 0.9
  pair.add({ ...state([0, 0, 20], [2, 0, 0]), bounce: 0.5 })
  pair.add({ ...state([60, 0, 20]), bounce: 0.8 })
  for (let step = 0; step < SECOND / 8; step++) pair.step()
  const [first, second] = pair.balls
  assert.ok(near(second!.vx - first!.vx, 2 * 0.9 * 0.5 * 0.8, 1e-9), `${second!.vx - first!.vx} m/s apart`)
})

test('it is a share of rubber at each speed, and never of the answer of `decide`', () => {
  const bounce = { slow: 0.9, fast: 0.4 }
  for (const speed of [0.5, 2, 6, 12]) {
    for (const [more, wanted] of [
      [{ bounce }, 0.6 * shareAt(bounce.slow, lossOf(bounce), speed) * speed],
      [{ bounce, decide: () => 3 }, 3],
    ] as const) {
      const physics = open([solid('wall', wall([[100, -500], [100, 500]]), more)], STILL) // prettier-ignore
      physics.add({ ...state([0, 0, 20], [speed, 0, 0]), bounce: 0.6 })
      for (let step = 0; step < SECOND && !physics.hits.length; step++) physics.step()
      assert.ok(near(-ballOf(physics).vx, wanted, 1e-9), `${speed} m/s: ${ballOf(physics).vx}, not ${wanted}`)
    }
  }
})

test('a ball without grip slides: it never rolls, and neither a brake nor a spin brake reaches it', () => {
  const physics = open([{ ...floor(), grip: 0.8, brake: 0.05, spinBrake: 0.05 }], SLOPE, 2)
  const ice = physics.add({ ...state([0, 0, R], STILL, [0, 0, 360]), grip: 0 })
  const steel = physics.add(state([100, 0, R], STILL, [0, 0, 360]))
  for (let step = 0; step < SECOND; step++) physics.step()
  const [a, b] = [ice, steel].map((id) => physics.balls.find((ball) => ball.id === id)!)
  assert.ok(near(a!.vy, SLOPE[1], 1e-9) && a!.sx === 0 && a!.sz === 360, JSON.stringify(a))
  assert.ok(Math.abs(b!.vy) < 0.8 && b!.sx > 0 && b!.sz < 300, JSON.stringify(b))
})

test('it changes during play and holds through save, place, hold, and another size, but not in a new ball', () => {
  const [changed, always] = [room(4, {}), room(4, { bounce: 0.5, grip: 0.4 })]
  for (const { id } of changed.balls) assert.equal(changed.change(id, { bounce: 0.5, grip: 0.4 }), true)
  for (let step = 0; step < 100; step++) for (const physics of [changed, always]) play(physics, step)
  const loaded = room(4, { grip: 0 })
  loaded.load(JSON.parse(JSON.stringify(changed.save())) as SavedWorld)
  for (let step = 100; step < 300; step++) {
    for (const physics of [changed, always, loaded]) play(physics, step)
    assert.deepEqual([changed.balls, changed.hits], [always.balls, always.hits], `step ${step}`)
    assert.deepEqual(loaded.balls, always.balls)
  }
  const physics = open([floor()], SLOPE, 1)
  const ball = physics.add({ ...state([0, 0, R]), bounce: 0.5, grip: 0.4 })
  physics.place(ball, state([50, 0, R]))
  physics.hold(ball, true)
  physics.step()
  physics.hold(ball, false)
  physics.change(ball, { radius: 10 })
  assert.deepEqual([ballOf(physics).bounce, ballOf(physics).grip], [0.5, 0.4])
  physics.change(ball, { grip: 1 })
  assert.deepEqual([ballOf(physics).bounce, ballOf(physics).grip], [0.5, 1], 'what is not given stays')
  physics.take(ball)
  physics.add(state([0, 0, R]))
  assert.deepEqual([ballOf(physics).bounce, ballOf(physics).grip], [1, 1])
})

test('wrong values are refused', () => {
  const physics = open([floor()], SLOPE, 1)
  const ball = physics.add({ ...state([0, 0, R]), bounce: 1, grip: 1 })
  for (const wrong of [{ bounce: 1.1 }, { bounce: -0.1 }, { grip: NaN }, { grip: 2 }, { bounce: { slow: 0.5, fast: 0.4 } }])
    assert.throws(() => physics.change(ball, wrong as OwnValues), /Fix:/)
  assert.deepEqual([ballOf(physics).bounce, ballOf(physics).grip], [1, 1])
})
