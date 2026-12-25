// Balls fly into hinges without a coil, or with one that is off, from ten thousand times lighter than a ball to heavier. Ball and hinge together never get energy from it. LONG=1 plays more games.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Motion, Shape, Solid, World, XY, XYZ } from '../src/index.ts'
import { createWorld } from '../src/index.ts'
import type { RunningWorld } from '../src/world/running-world.ts'
import { dice, energyOfAll, solid, STEP, wall } from './support.ts'

const GAMES = process.env['LONG'] ? 30_000 : 1500
/** This share of the energy at the start may come back: two balls that press on one gate overlap by some rounding, and are pushed apart. */
const ROOM = 1e-5
/**
 * A ball that jams between a gate and a wall loses nearly all of its speed, and sometimes gets a little of it back when they part. Of the
 * games 0 to 119,999, 3 got more than ROOM, the worst one 0.23%. In 0.11.0, it was 1 game, but that one got 58%.
 */
const GAMES_OVER = 1 / 10_000
const MOST_IN_A_GAME = 5e-3

function sceneOf(d: ReturnType<typeof dice>): World {
  const world = createWorld({ maxBalls: 2 })
  world.gravity = [0, 0, 0]
  const mass = d.pick([1, 1, 0.2, 5, 20])
  const long = 10 ** d.between(0.7, 2.2)
  const thick = d.pick([1, 2, 4, 20])
  const plate = (path: readonly XY[]): Shape => wall(path, thick / 2)
  const shapes = d.pick<() => Shape[]>([
    () => [plate([[0, 0], [long, 0]])], // prettier-ignore
    () => [plate([[0, 0], [long, 0]])], // prettier-ignore
    () => [plate([[-long, 0], [long, 0]])], // prettier-ignore
    () => [plate([[-long, 0], [long, 0]]), plate([[0, -long], [0, long]])], // prettier-ignore
    () => [plate([[long / 2, -long / 2], [long, 0], [long / 2, long / 2]])], // prettier-ignore
    () => [plate([[long, 0]])], // prettier-ignore
  ])()
  const motion: Extract<Motion, { is: 'hinge' }> = {
    is: 'hinge',
    at: [0, 0, 0],
    tipMass: 10 ** d.between(-4, 0.5) * mass,
    ...d.pick([{}, {}, { tipBrake: d.between(0.01, 1) }, { hang: d.between(0.01, 1), axis: [1, 0, 0] }]),
    ...d.pick([{}, {}, { stops: [0, d.between(20, 170)] }]),
  }
  if (!motion.axis && d.next() < 0.3) Object.assign(motion, { axis: d.direction() })
  const material = { bounce: d.pick([0, 0.5, 1]), grip: d.pick([0, 0.2, 0.8]) }
  world.put(solid('gate', shapes, { motion, ...material }) as Solid)
  // Sometimes the balls come back to it from a wall around it.
  const far = long + thick + 60
  if (d.next() < 0.5)
    world.put(
      solid(
        'ring',
        { is: 'arc', at: [0, 0], radius: far + 10, start: 0, sweep: 360, thick: 10, bottom: -200, top: 200 },
        material,
      ),
    )
  for (let i = d.pick([1, 1, 2]); i > 0; i--) {
    const from = d.between(0, 2 * Math.PI)
    const at: XYZ = [Math.cos(from) * (far - 30), Math.sin(from) * (far - 30), d.pick([13.5, d.between(-20, 60)])]
    const goal = d.between(-1, 1) * (long + 20)
    const speed = 10 ** d.between(-1, 1)
    const way: XY = [-at[0] - goal * Math.sin(from), -at[1] + goal * Math.cos(from)]
    const share = speed / Math.hypot(...way)
    const spin = d.pick<XYZ>([[0, 0, 0], [0, 0, d.between(-3000, 3000)]]) // prettier-ignore
    if (world.isFree(at, 13.5)) world.add({ at, velocity: [way[0] * share, way[1] * share, 0], spin, mass })
  }
  return world
}

test('balls get no energy from a hinge without a coil, however light it is', () => {
  const faults: string[] = []
  let met = 0
  for (let game = 0; game < GAMES; game++) {
    const world = sceneOf(dice(game))
    const start = energyOfAll(world)
    let last = start
    let most = 0
    let hits = 0
    for (let i = 0; i < 0.5 / STEP; i++) {
      world.step()
      hits += world.hits.filter(({ solid }) => solid === 'gate').length
      const now = energyOfAll(world)
      const more = (now - last) / start
      assert.ok(more < MOST_IN_A_GAME, `game ${game}, step ${i}: ${(more * 100).toFixed(3)}% more`)
      most = Math.max(most, more)
      last = Math.min(last, now)
    }
    if (most > ROOM) faults.push(`game ${game}: ${(most * 100).toFixed(3)}% more`)
    if (hits > 0) met++
  }
  assert.ok(faults.length <= GAMES * GAMES_OVER, `${faults.length} of ${GAMES} games: ${faults.slice(0, 5).join(', ')}`)
  assert.ok(met > GAMES * 0.6, `only ${met} of ${GAMES} games had a hit`)
})

/** With the energy of a coil that is off: it pushes back evenly, so it stores the way to its stop. In a tick, the hinge has the speed of its middle. */
function energyWithCoil(world: World): number {
  const { movers } = (world as RunningWorld)['solver']
  let sum = energyOfAll(world)
  for (const { speed, speedToCome, inverseInertia, position, pushOff } of movers)
    if (inverseInertia > 0) sum += (speedToCome * (2 * speed + speedToCome)) / inverseInertia / 2 - position * pushOff
  return sum
}

/** Up to 4 balls fly at a short, thick hinge at once, and a wall stands near it. So many touch two things in one moment. */
function crowdOf(d: ReturnType<typeof dice>, coil: boolean): World {
  const world = createWorld({ maxBalls: 4 })
  world.gravity = [0, 0, 0]
  const long = d.pick([10, 15, 25])
  const material = { bounce: d.pick([0, 0.3, 0.8]), grip: d.pick([0, 0, 0.3]) }
  const motion: Motion = {
    is: 'hinge',
    at: [0, 0, 0],
    tipMass: d.pick([0.002, 0.01, 0.05]),
    ...(coil && { stops: [-40, 40], tipSpeed: { up: d.pick([0.5, 2]) } }),
  }
  world.put(solid('gate', wall([[0, 0], [long, 0]], d.pick([2, 6, 9])), { motion, ...material })) // prettier-ignore
  const [angle, far] = [d.between(0, 2 * Math.PI), long + d.between(5, 33)]
  const [x, y] = [Math.cos(angle), Math.sin(angle)]
  world.put(solid('wall', wall([[x * far - y * 200, y * far + x * 200], [x * far + y * 200, y * far - x * 200]], 1), material)) // prettier-ignore
  for (let i = d.pick([1, 3, 4]); i > 0; i--) {
    const [from, way, speed] = [d.between(0, 2 * Math.PI), d.between(14, long + 40), d.between(0.3, 1.5)]
    const to = from + Math.PI + d.between(-0.4, 0.4)
    const at: XYZ = [way * Math.cos(from), way * Math.sin(from), 13.5]
    if (world.isFree(at, 13.5))
      world.add({ at, velocity: [speed * Math.cos(to), speed * Math.sin(to), 0], bounce: d.pick([0, 1]) })
  }
  return world
}

for (const coil of [false, true])
  test(`some balls at once get no energy from a hinge ${coil ? 'whose coil is off' : 'without a coil'}`, () => {
    // Balls that several things press at once overlap by some rounding, and are pushed apart. The most in 60,000 games of each kind was 0.2%.
    const room = 3e-3
    // In the last one, a flipper that turns 190 times a second comes to its stop below a ball that touches it beside its axis.
    for (const game of [...Array(3 * GAMES).keys(), 81_335]) {
      const world = crowdOf(dice(game), coil)
      const start = energyOfAll(world)
      let last = energyWithCoil(world)
      for (let step = 0; step < 0.25 / STEP; step++) {
        world.step()
        const now = energyWithCoil(world)
        assert.ok(now - last <= room * start, `game ${game}, step ${step}: ${(100 * (now - last)) / start}% more`)
        last = now
      }
    }
  })
