// Balls fly into hinges without a coil, from ten thousand times lighter than a ball to heavier. Ball and hinge together never get energy from it. LONG=1 plays more games.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Motion, Shape, Solid, World, XY, XYZ } from '../src/index.ts'
import { createWorld } from '../src/index.ts'
import type { RunningWorld } from '../src/world/running-world.ts'
import { dice, solid, STEP, wall } from './support.ts'

const GAMES = process.env['LONG'] ? 30_000 : 1500
/** This share of the energy at the start may come back: two balls that press on one gate overlap by some rounding, and are pushed apart. */
const ROOM = 1e-5

/** Of all balls and hinges, in J, from the numbers of the solver, because the hinges turn too. There is no gravity. */
function energyOfAll(world: World): number {
  const { balls, movers } = (world as RunningWorld)['solver']
  let sum = 0
  for (const { active, vx, vy, vz, wx, wy, wz, inverseMass, inverseInertia } of balls)
    if (active) sum += (vx ** 2 + vy ** 2 + vz ** 2) / inverseMass / 2 + (wx ** 2 + wy ** 2 + wz ** 2) / inverseInertia / 2
  for (const { speed, inverseInertia } of movers) if (inverseInertia > 0) sum += speed ** 2 / inverseInertia / 2
  return sum
}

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
    tipWeight: 10 ** d.between(-4, 0.5) * mass,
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
    let hits = 0
    for (let i = 0; i < 0.5 / STEP; i++) {
      world.step()
      hits += world.hits.filter(({ solid }) => solid === 'gate').length
      const now = energyOfAll(world)
      if (now > last + ROOM * start) {
        faults.push(`game ${game}, step ${i}: ${(((now - last) / start) * 100).toFixed(3)}% more`)
        break
      }
      last = Math.min(last, now)
    }
    if (hits > 0) met++
  }
  assert.deepEqual(faults.slice(0, 5), [], `${faults.length} of ${GAMES} games`)
  assert.ok(met > GAMES * 0.6, `only ${met} of ${GAMES} games had a hit`)
})
