// A pile that lies still must be cheap, however uneven its balls are. Counted, not timed.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld, type World, type XY } from '../src/index.ts'
import type { RunningWorld } from '../src/world/running-world.ts'
import type { SolverWorld } from '../src/solver/world.ts'
import { dice, solid, wall } from './support.ts'

const cup = (half: number) =>
  solid('cup', wall([[-half, 3000], [-half, 0], [half, 0], [half, 3000]] as XY[], 4, -60, 60), { bounce: 0.5, grip: 0.2 }) // prettier-ignore
const solverOf = (world: World): SolverWorld => (world as RunningWorld as unknown as { solver: SolverWorld }).solver
const add = (world: World, x: number, y: number, radius: number): number =>
  world.add({ at: [x, y, 0], radius, mass: (radius / 13.5) ** 3 })

function run(world: World, seconds: number): void {
  for (let i = 0; i < seconds * 240; i++) world.step()
}

/** Among them are 41 and 43, in which a pile once cost 100 in each step for ever, and 29, which does so again if that fault comes back. */
const [FIRST, SCENES] = [24, process.env['LONG'] ? 390 : 30]
/**
 * Events and solves in each step of a pile that lies, on average over the scenes. Each scene alone is chance: most are from 1 to 15, and one in 390, not among
 * the first 30, stays at 60 because a ball jumps between the others for ever. Measured: 2.6 in 390 scenes, before and
 * after fast balls began to bounce in the middle of a pile, and in the first 30 of them 2.6 before and 3.1 after. With the fault that held a wedged pile in each step
 * after 24 solves for nothing, 4.2.
 */
const MOST_WORK = 3.6

test('28 balls of very different sizes cost little when they lie', () => {
  let sum = 0
  for (let seed = FIRST; seed < FIRST + SCENES; seed++) {
    const d = dice(seed)
    const world = createWorld()
    world.gravity = [0, -9.81, 0]
    const big = d.between(25, 60)
    const half = big * d.between(1.2, 2.2)
    world.put(cup(half))
    let y = 60
    for (let i = 0; i < 28; i++) {
      const radius = d.between(0, 1) < 0.75 ? d.between(4, 10) : big * d.between(0.4, 1)
      y += radius
      add(world, d.between(-1, 1) * Math.max(0, half - radius - 8), y, radius)
      y += radius + 1
    }
    run(world, 5)
    const solver = solverOf(world)
    const before = solver.events + solver.jointSolves
    run(world, 1)
    sum += (solver.events + solver.jointSolves - before) / 240
  }
  assert.ok(sum / SCENES < MOST_WORK, `${sum / SCENES} events and solves in each step`)
})

/** How far a press goes in 3 s into a heap of 18 balls, in mm. */
function press(seed: number): number {
  const d = dice(seed)
  const world = createWorld()
  world.gravity = [0, -9.81, 0]
  world.put(cup(150))
  world.put(solid('press', wall([[-160, 2], [-160, 1500]], 4, -60, 60), { motion: { is: 'slide', along: [1, 0, 0] } })) // prettier-ignore
  for (let i = 0; i < 18; i++) add(world, d.between(-100, 120), 25 + i * 42, d.pick([13.5, d.between(5, 20)]))
  run(world, 2)
  for (let i = 0; i < 700; i++) {
    world.aim('press', Math.min(260, world.moved('press') + 1))
    world.step()
  }
  return world.moved('press')
}

// Any change of the last bits makes another heap, and one alone stops the press anywhere from 20 to 221 mm. The mean of ten was 144 to 176 mm, in 24 tries.
// Without its solves, a heap would be held in each step, and the press would stop at 96 mm.
test('a press goes on through heaps that were held', () => {
  const ways = Array.from({ length: 10 }, (_, seed) => press(seed))
  const mean = ways.reduce((sum, way) => sum + way) / ways.length
  assert.ok(mean > 130, `it went ${mean} mm, in the mean of ${ways.map(Math.round)}`)
})
