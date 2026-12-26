// Fast balls that touch others bounce before they are solved together: how much energy a pile keeps, that it never gets some, and that there is an end.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld, type World, type World2D } from '../src/index.ts'
import { bounceInTurn } from '../src/solver/bounce-in-turn.ts'
import type { Ball, SolverWorld } from '../src/solver/world.ts'
import { ballsOf, cup, energyIn, fill, make, solverOf } from './crowd-scenes.ts'
import { Twins } from './twin-worlds.ts'
import { springs, type Moving, type Tray } from './springs.ts'
import { dice, energyOfAll, flipper, floor, open, R, solid, state, STEP, wall } from './support.ts'

const wayOf = ({ vx, vy, vz, wx, wy, wz }: Ball): number[] => [vx, vy, vz, wx, wy, wz]
function setWay(ball: Ball, way: readonly number[]): void {
  ;[ball.vx, ball.vy, ball.vz, ball.wx, ball.wy, ball.wz] = way as [number, number, number, number, number, number]
}
/** A 2D world has the engine of a 3D world inside. */
const engineOf = (world: World2D): World => (world as unknown as { world: World }).world
const waysOf = (world: World): string => JSON.stringify(ballsOf(world).map(wayOf))

test('a shot into a pile keeps half of the energy that stiff springs keep', () => {
  // Without friction and with walls that give back nearly all, nearly nothing but the bounce of two balls takes energy.
  const width = 172
  const kept = { own: 0, springs: 0 }
  for (let seed = 1; seed < 7; seed++) {
    const world = make(false)
    world.gravity = [0, -9.81, 0]
    world.ballGrip = 0
    world.put(solid('cup', wall([[0, 6000], [0, 0], [width, 0], [width, 6000]], 5, -40, 40), { bounce: 0.99, grip: 0 })) // prettier-ignore
    fill(world, 24, width, seed)
    for (let i = 0; i < 720; i++) world.step()
    const top = Math.max(...world.balls.map(({ y }) => y))
    world.add({ at: [dice(seed).between(50, width - 50), top + 45, 0], velocity: [0.3, -10, 0], radius: R, mass: 1 })
    const read = (): Moving[] => ballsOf(world).map(({ x, y, vx, vy, wz }) => ({ x, y, vx, vy, spin: wz }))
    const truth = read()
    const tray: Tray = { radius: R / 1000, left: 0.005, right: width / 1000 - 0.005, bottom: 0.005, gravity: 9.81, bounce: 0.92, wallBounce: 0.99, friction: 0, wallFriction: 0 } // prettier-ignore
    for (let i = 0; i < 4; i++) world.step()
    springs(truth, tray, 4 * STEP)
    const speeds = (balls: readonly Moving[]): number => balls.reduce((sum, { vx, vy }) => sum + (vx * vx + vy * vy) / 2, 0)
    kept.own += speeds(read()) / 50 / 6
    kept.springs += speeds(truth) / 50 / 6
  }
  const share = kept.own / kept.springs
  // Hits in turn take a little more than touching at the same time. With a joint solve that takes it all, it was a quarter.
  assert.ok(share > 0.45 && share < 1, `${kept.own.toFixed(3)} of the shot are left, with springs ${kept.springs.toFixed(3)}`)
})

/** A pile that lies, of balls of different mass, with materials from dull to perfect. */
function lying(seed: number): World {
  const d = dice(seed)
  const balls = d.pick([2, 3, 6, 12, 30])
  const width = 5 + 34 * Math.ceil(Math.sqrt(balls))
  const world = make(false)
  world.gravity = [0, -9.81, 0]
  world.ballBounce = d.pick([0, 0.5, 0.92, 1])
  world.ballGrip = d.pick([0, 0.15, 1])
  world.put(solid('cup', wall([[0, 900], [0, 0], [width, 0], [width, 900]], 5, -40, 40), { bounce: d.pick([0, 0.5, 1]), grip: d.pick([0, 0.2, 1]) })) // prettier-ignore
  fill(world, balls, width, seed, () => d.pick([0.08, 0.02, 0.3]))
  for (let i = 0; i < 300; i++) world.step()
  return world
}

test('bounces in turn never add energy, do not depend on the order of the list, and have an end', () => {
  let changed = 0
  for (let seed = 1; seed < 40; seed++) {
    const d = dice(seed + 500)
    const world = lying(seed)
    const solver: SolverWorld = solverOf(world)
    let hits = 0
    solver.onBallHit = () => hits++
    // The speed that a ball holds inside of a step has no more or less of its pull then, see correctionNow().
    for (const ball of ballsOf(world)) ball.ax = ball.ay = ball.az = 0
    for (let round = 0; round < 10; round++) {
      for (const ball of ballsOf(world))
        setWay(ball, d.next() < 0.3 ? [d.between(-9, 9), d.between(-9, 9), 0, 0, 0, d.between(-80, 80)] : [0, 0, 0, 0, 0, 0])
      const ways = ballsOf(world).map(wayOf)
      const before = energyOfAll(world)
      hits = 0
      bounceInTurn(solver, solver.contacts)
      const after = energyOfAll(world)
      const end = waysOf(world)
      if (after !== before) changed++
      assert.ok(after <= before * (1 + 1e-12), `pile ${seed}: ${before} J became ${after}`)
      assert.ok(hits <= 8 * solver.contacts.length, `${hits} hits at ${solver.contacts.length} contacts`)
      ballsOf(world).forEach((ball, i) => setWay(ball, ways[i]!))
      const mixed = solver.contacts.map((contact) => ({ contact, at: d.next() })).sort((a, b) => a.at - b.at)
      bounceInTurn(solver, mixed.map(({ contact }) => contact)) // prettier-ignore
      assert.equal(waysOf(world), end, `pile ${seed} with its contacts in another order`)
    }
  }
  assert.ok(changed > 200, `${changed} had something to bounce`)
})

test('in a full box, only a kick gives energy, and each one only its own', () => {
  let kicks = 0
  let passes = 0
  for (let seed = 1; seed < 40; seed++) {
    const d = dice(seed)
    const world = createWorld({ maxBalls: 12 })
    world.gravity = [0, 0, 0]
    world.ballBounce = d.pick([0.5, 0.92, 1])
    world.ballGrip = d.pick([0, 0.15, 1])
    const out = d.between(1, 3)
    let given = 0
    const [width, height] = [4.5 * 2 * R, 2 * R * (1 + Math.sqrt(3))]
    const side = (id: string, from: readonly [number, number], to: readonly [number, number]): void =>
      world.put(
        solid(id, wall([from, to], 5, -40, 40), {
          bounce: d.pick([0, 0.5, 1]),
          grip: d.pick([0, 0.2, 1]),
          ...(id === 'right' && {
            // Not all that a squeezed ball meets is in `hits`, so the solid counts.
            decide: ({ speed }) => {
              if (speed < 0.05) return 'bounce'
              if (d.next() < 0.1) {
                passes++
                return 'pass'
              }
              kicks++
              given += (0.3 * out * out) / 2
              return out
            },
          }),
        }),
      )
    side('left', [-5, -200], [-5, height + 200])
    side('right', [width + 5, -200], [width + 5, height + 200])
    side('low', [-200, -5], [width + 200, -5])
    side('high', [-200, height + 5], [width + 200, height + 5])
    for (let i = 0; i < 12; i++) {
      const row = Math.floor(i / 4)
      const isFast = d.next() < 0.4
      world.add({
        at: [R + 2 * R * (i % 4) + (row % 2) * R, R + row * R * Math.sqrt(3), 0],
        radius: R,
        mass: d.pick([0.08, 0.02, 0.3]),
        velocity: isFast ? [d.between(-8, 8), d.between(-8, 8), 0] : [0, 0, 0],
        spin: isFast ? [0, 0, d.between(-4000, 4000)] : [0, 0, 0],
      })
    }
    const first = energyOfAll(world)
    let before = first
    for (let i = 0; i < 60; i++) {
      given = 0
      world.step()
      const after = energyOfAll(world)
      assert.ok(after <= before + given + 1e-7 * first, `box ${seed}, step ${i}: ${before} J became ${after}, given ${given}`)
      before = after
    }
  }
  assert.ok(kicks > 100 && passes > 5, `${kicks} kicks, ${passes} passes`)
})

test('a row between two walls does not throw a hit to and fro for ever', () => {
  const world = make(false)
  world.gravity = [0, 0, 0]
  world.ballBounce = 1
  const [balls, bounce] = [8, { bounce: 1, grip: 0 }]
  world.put(solid('left', wall([[-5, -100], [-5, 100]], 5, -40, 40), bounce)) // prettier-ignore
  world.put(solid('right', wall([[2 * R * balls + 5, -100], [2 * R * balls + 5, 100]], 5, -40, 40), bounce)) // prettier-ignore
  for (let i = 0; i < balls; i++) world.add({ at: [R + 2 * R * i, 0, 0], radius: R, mass: 1 })
  world.push(world.balls[3]!.id, [10, 0, 0])
  const before = energyIn(world)
  const solver = solverOf(world)
  for (let i = 0; i < 24; i++) {
    const { events } = solver
    world.step()
    assert.ok(solver.events - events < 100, `${solver.events - events} events in step ${i}`)
    assert.ok(energyIn(world) <= before * (1 + 1e-9))
  }
})

test('a shot into a pile and its mirror picture stay a mirror picture', () => {
  for (let seed = 1; seed < 5; seed++) {
    const shotAt = (side: 1 | -1): World => {
      const world = make(false)
      const d = dice(seed)
      world.gravity = [0, -9.81, 0]
      world.put(solid('cup', wall([[-105, 6000], [-105, 0], [105, 0], [105, 6000]], 5, -40, 40), { bounce: 0.3 })) // prettier-ignore
      for (let i = 0; i < 18; i++)
        world.add({ at: [side * (31 * ((i % 6) - 2.5) + d.between(-1, 1)), 20 + 31 * Math.floor(i / 6), 0], radius: R, mass: 1 })
      world.add({ at: [side * d.between(-60, 60), 160, 0], velocity: [side * 0.3, -10, 0], radius: R, mass: 1 })
      return world
    }
    const [one, two] = [shotAt(1), shotAt(-1)]
    for (let i = 0; i < 16; i++) {
      one.step()
      two.step()
    }
    one.balls.forEach(({ x, y }, i) => {
      const other = two.balls[i]!
      assert.ok(Math.hypot(x + other.x, y - other.y) < 1e-3, `ball ${i} of shot ${seed}: ${x}, ${y} and ${other.x}, ${other.y}`)
    })
  }
})

test('balls that lie in a corner, or on each other on a held flipper, get no speed', () => {
  const corner = cup(false, 66)
  for (const at of [[18.5, 18.5, 0], [45, 26, 0], [19, 50, 0]] as const) corner.add({ at, radius: R, mass: 1 }) // prettier-ignore
  const cradle = open([solid('lane', wall([[-200, 190], [-90, 100]], 5, 0, 40)), flipper('bat', -85, 95, 1)], [0, -1.11, -9.74], 3) // prettier-ignore
  cradle.put(floor())
  cradle.power('bat', true)
  for (let i = 0; i < 60; i++) cradle.step()
  cradle.add(state([-95, 135, R]))
  cradle.add(state([-120, 170, R]))
  for (const [name, world] of [
    ['corner', corner],
    ['cradle', cradle],
  ] as const) {
    for (let i = 0; i < 960; i++) world.step()
    let fastest = 0
    let told = 0
    for (let i = 0; i < 480; i++) {
      world.step()
      told += world.ballHits.length + world.hits.length
      for (const { vx, vy } of world.balls) fastest = Math.max(fastest, Math.hypot(vx, vy))
    }
    assert.ok(fastest < 0.01 && told === 0, `${name}: ${fastest} m/s and ${told} hits`)
  }
})

for (const [view, gravity, speed] of [
  ['from the side', [0, -9.81], -10],
  ['from above, down a slope', [0, -1.11], -6],
  ['from above, without gravity', [0, 0], -4],
] as const)
  test(`a shot into balls that touch in 2D, ${view}: the digits of 3D, no energy from nothing, and nothing felt on another layer`, () => {
    const start = (layers: readonly number[]): Twins => {
      const twins = new Twins(gravity)
      twins.put({ id: 'cup', shapes: [{ is: 'wall', path: [[-5, 900], [-5, -5], [113, -5], [113, 900]], thick: 10 }], bounce: 0.5, grip: 0.2 }) // prettier-ignore
      for (const layer of layers)
        for (let i = 0; i < 16; i++) twins.add({ at: [R + 2 * R * (i % 4), R + 2 * R * Math.floor(i / 4)], layer })
      return twins
    }
    const [both, alone] = [start([0, 1]), start([0])]
    let hits = 0
    for (let step = 0; step < 90; step++) {
      if (step === 30) {
        for (const layer of [0, 1]) both.add({ at: [40, 200], layer, velocity: [0.3, speed] })
        alone.add({ at: [40, 200], velocity: [0.3, speed] })
      }
      const world = engineOf(both.flat)
      const before = energyIn(world)
      for (const one of [both, alone]) {
        one.flat.step()
        one.hand.step()
      }
      hits += both.flat.ballHits.length
      both.compare(`step ${step}`)
      // The rounds of a solve end at some point, so a pile that settles can get some millionths of a joule.
      assert.ok(energyIn(world) <= before + 1e-4, `step ${step}: ${before} J became ${energyIn(world)}`)
      const seen = ({ flat }: Twins): unknown =>
        flat.balls.filter(({ layer }) => layer === 0).map(({ x, y, vx, vy, spin }) => [x, y, vx, vy, spin])
      assert.deepEqual(seen(both), seen(alone), `step ${step}`)
    }
    assert.ok(hits > 15, `${hits} hits`)
  })
