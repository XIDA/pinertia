// A hinge with a `brake`: how long it turns, what it holds when it rests, and that it never gives anything back. And one without stops. LONG=1 plays more games.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Motion, Solid, World, XYZ } from '../src/index.ts'
import { Watch } from '../src/testing.ts'
import { BALL_KG } from '../src/world/movement.ts'
import type { RunningWorld } from '../src/world/running-world.ts'
import { dice, energyOf, floor, flipper, near, open, post, R, run, SLOPE, solid, state, STEP, STILL, wall } from './support.ts'

type Hinge = Extract<Motion, { is: 'hinge' }>
const EARTH = 9.81
/** The far end of its plate, in mm. */
const FAR_END = 40

const GAMES = process.env['LONG'] ? 400 : 30

/** An upright plate that turns around a post in its middle, so also a ball on a floor turns it. */
const spinner = (motion: Partial<Hinge>, more: Partial<Solid> = {}): Solid =>
  solid('spinner', wall([[1 - FAR_END, 0], [FAR_END - 1, 0]], 1), { motion: { is: 'hinge', at: [0, 0, 0], ...motion }, ...more }) // prettier-ignore
/** The speed of its far end for each step, in m/s. */
const speeds = (world: World, steps: number, before?: (step: number) => void): number[] =>
  Array.from({ length: steps }, (_, step) => {
    const was = world.moved('spinner')
    before?.(step)
    world.step()
    return ((((world.moved('spinner') - was) * Math.PI) / 180) * FAR_END) / 1000 / STEP
  })

/** A ball hits its plate and is taken away. */
function hitOnce(world: World, speed = 2): void {
  const ball = world.add(state([25, 30, R], [0, -speed, 0]))
  while (world.hits.length === 0) world.step()
  world.remove(ball)
  world.step()
}

test('its far end loses `brake` x 9.81 m/s in each second, whatever its weight and the gravity are, and then it rests', () => {
  for (const brake of [0.05, 0.2, 1])
    for (const tipWeight of [0.05, 0.2, 3])
      for (const gravity of [[0, 0, 0], SLOPE] as XYZ[]) {
        const world = open([spinner({ brake, tipWeight })], gravity)
        hitOnce(world, 1)
        const [first, ...others] = speeds(world, 2 + Math.ceil(2.5 / (brake * EARTH * STEP)))
        const lost = brake * EARTH * STEP
        others.forEach((speed, i) => {
          const wanted = -Math.max(0, -first! - (i + 1) * lost)
          assert.ok(near(speed, wanted, 1e-9), `brake ${brake}, step ${i}: ${speed} instead of ${wanted} m/s`)
        })
        assert.ok(first! < -0.15 && others.at(-1) === 0, `it began with ${first} m/s`)
        // The way of an even loss of speed. Each step has its speed after the push, so it can be shorter by one step.
        const way = others.reduce((sum, speed) => sum - speed * STEP, 0)
        const wanted = first! ** 2 / 2 / (brake * EARTH)
        assert.ok(way <= wanted + 1e-9 && way >= wanted + first! * STEP, `brake ${brake}: ${way} instead of ${wanted} m`)
        const rest = world.moved('spinner')
        speeds(world, 100)
        assert.equal(world.moved('spinner'), rest)
      }
})

test('the exact moment of a press does not change how long it turns', () => {
  const ways = [false, true].map((isPressed) => {
    const world = open([spinner({ brake: 0.1 }), flipper('bat', 300, 0, 1)])
    hitOnce(world, 1)
    const seen = speeds(world, 600, (step) => {
      if (isPressed) world.power('bat', step % 3 === 0, ((step * 0.37) % 1) * STEP)
    })
    assert.equal(seen.at(-1), 0)
    return world.moved('spinner')
  })
  assert.ok(near(ways[0]!, ways[1]!, 3), ways.join(' and '))
})

test('without stops, it turns both ways, round and round, and without a brake for ever', () => {
  for (const side of [1, -1]) {
    const world = open([spinner({})])
    world.add(state([25 * side, 30, R], [0, -2, 0]))
    while (world.hits.length === 0) world.step()
    world.step()
    world.remove(world.balls[0]!.id)
    const seen = speeds(world, 2400)
    assert.ok(seen.every((speed) => near(speed, seen[0]!, 1e-9)) && seen[0]! * side < -0.3, `${seen[0]}`)
    assert.ok(world.moved('spinner') * side < -3600, `${world.moved('spinner')} degrees`)
  }
})

test('between two stops, a gate with a brake rests on its way, and also at a stop', () => {
  for (const [brake, isOnWay] of [
    [1, true],
    [0.02, false],
  ] as const) {
    // It opens away from the ball, and its axis counts the other way.
    const world = open([spinner({ stops: [0, -80], brake })])
    hitOnce(world, 0.3)
    speeds(world, 1200)
    const rest = world.moved('spinner')
    assert.ok(isOnWay ? rest < -1 && rest > -79 : near(rest, -80, 1e-9), `${rest} degrees`)
    speeds(world, 100)
    assert.equal(world.moved('spinner'), rest)
  }
})

test('at rest, it holds a ball that leans on its far end with up to `brake` x `tipWeight` of its weight, and gives way to more', () => {
  const near39: XYZ = [FAR_END - 1, 1 + R, R]
  for (const brake of [0.1, 0.5])
    for (const tipWeight of [0.2, 1])
      for (const share of [0.5, 0.97, 1.03, 2])
        for (const withFloor of [false, true])
          for (const withFlipper of [false, true]) {
            const most = (brake * tipWeight * EARTH * FAR_END) / (FAR_END - 1)
            const pull = share * most
            const solids = [spinner({ brake, tipWeight }, { grip: 0 }), flipper('bat', 300, 0, 1)]
            const world = open(withFloor ? [{ ...floor(), grip: 0 }, ...solids] : solids, [0, -pull, withFloor ? -EARTH : 0])
            world.add(state(near39))
            const seen = speeds(world, 12, (step) => withFlipper && world.power('bat', step % 8 < 4, 0.001))
            const text = `brake ${brake}, weight ${tipWeight}, share ${share}, floor ${withFloor}, flipper ${withFlipper}`
            const tip = seen.at(-1)!
            if (share < 1) assert.ok(Math.abs(tip) < 1e-6 && Math.abs(world.moved('spinner')) < 1e-4, `${text}: ${tip} m/s`)
            else {
              // The ball and the plate get faster together by what is left of the push.
              const wanted = ((pull - most) / (1 + tipWeight)) * 12 * STEP
              assert.ok(near(-tip, wanted, 0.1 * wanted), `${text}: ${-tip} instead of ${wanted} m/s`)
            }
          }
})

test('friction turns a disc at rest only if it is stronger than the brake', () => {
  const turned = (brake: number): number => {
    const disc = solid('spinner', { is: 'floor', z: 0, outline: [[-60, -60], [60, -60], [60, 60], [-60, 60]] }, { grip: 0.2, motion: { is: 'hinge', at: [0, 0, 0], brake, tipWeight: 0.5 } }) // prettier-ignore
    const world = open([disc], [0, 0, -EARTH])
    world.add(state([50, -10, R], [0, 0.3, 0]))
    speeds(world, 20)
    return world.moved('spinner')
  }
  assert.ok(turned(0.02) > 0.1, `${turned(0.02)} degrees`)
  assert.equal(turned(0.9), 0)
})

test('no hit and no brake gives energy, and no ball gets into its plate', () => {
  for (let seed = 0; seed < GAMES; seed++) {
    const d = dice(seed)
    const [brake, tipWeight] = [d.pick([0.03, 0.2, 1]), d.pick([0.05, 0.2, 2])]
    const plate = spinner({ brake, tipWeight, ...(d.next() < 0.3 && { stops: [0, d.pick([-70, 70])] as const }) }, { bounce: d.pick([0, 0.5, 1]), grip: d.pick([0, 0.2, 1]) }) // prettier-ignore
    const solids = [solid('room', wall([[-90, -90], [90, -90], [90, 90], [-90, 90], [-90, -90]], 5, 0, 60)), plate, solid('post', post(0, 60))] // prettier-ignore
    // Without gravity, the energy of the balls and the plate is exact.
    const world = open(solids, STILL, 3)
    for (const [x, y] of [[-50, 40], [50, 40], [0, -50]] as const) world.add(state([x, y, R], [d.between(-3, 3), d.between(-3, 3), 0])) // prettier-ignore
    const watch = new Watch(world, solids)
    let most = Infinity
    for (let step = 0; step < 480; step++) {
      assert.equal(watch.step(), undefined, `seed ${seed}, step ${step}`)
      const { speed, inverseInertia } = (world as RunningWorld)['solver'].movers[0]!
      const energy = energyOf(world, STILL) + (speed * speed) / inverseInertia / 2 / BALL_KG
      assert.ok(energy <= most + 1e-6, `seed ${seed}, step ${step}: ${energy} after ${most} J for each kg`)
      most = energy
    }
  }
})

test('a game goes on with the same bits after a save, while it turns and while it rests', () => {
  for (const steps of [20, 400]) {
    const make = (): World => open([floor(), spinner({ brake: 0.2 })], SLOPE, 2)
    const world = make()
    world.add(state([25, 60, R], [0, -2, 0]))
    speeds(world, steps)
    const other = make()
    other.load(JSON.parse(JSON.stringify(world.save())))
    for (const one of [world, other]) one.add(state([-20, 200, R], [0, -1, 0]))
    assert.deepEqual(run(world, 480), run(other, 480))
    assert.deepEqual([world.moved('spinner'), world.balls], [other.moved('spinner'), other.balls])
  }
})

test('a coil and a brake, a coil without stops, or a brake above 1 is an error that says what to do', () => {
  assert.throws(() => open([spinner({ stops: [0, 40], tipSpeed: { up: 5 }, brake: 0.1 })]), /it has a coil and a `brake`[^]*Fix: leave out `brake`/) // prettier-ignore
  assert.throws(() => open([spinner({ tipSpeed: { up: 5 } })]), /its two stops are the same or missing[^]*Fix:/)
  for (const brake of [-0.1, 1.1]) assert.throws(() => open([spinner({ brake })]), /brake is[^]*Fix: use 0 to 1/)
  open([spinner({ stops: [0, 40], tipSpeed: { up: 5 }, brake: 0 })])
})
