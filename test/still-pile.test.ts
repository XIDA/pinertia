// A pile that lies still must be cheap, however uneven its balls are. Counted, not timed.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld, type World, type XY } from '../src/index.ts'
import type { RunningWorld } from '../src/world/running-world.ts'
import type { SolverWorld } from '../src/solver/world.ts'
import { dice, solid, wall } from './support.ts'

/** The first twelve have four that stay held if the engine is wrong. */
const HEAPS = process.env['LONG'] ? 120 : 12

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

/** 28 balls of very different sizes fall into a cup. */
function uneven(seed: number): World {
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
  return world
}

test('28 balls of very different sizes cost little when they lie', () => {
  let sum = 0
  for (let seed = FIRST; seed < FIRST + SCENES; seed++) {
    const world = uneven(seed)
    run(world, 5)
    const solver = solverOf(world)
    const before = solver.events + solver.jointSolves
    run(world, 1)
    sum += (solver.events + solver.jointSolves - before) / 240
  }
  assert.ok(sum / SCENES < MOST_WORK, `${sum / SCENES} events and solves in each step`)
})

/** Its contacts belong to the balls beside it from then on. Solved around it at the same moment, nothing was there to solve: "group is not iterable". */
test('a ball that is held in the middle of a hit, because it has too many of them, is not solved any more', () => {
  for (const seed of [86, 276]) {
    const world = uneven(seed)
    run(world, 0.3)
    assert.ok(solverOf(world).holds > 0, 'nothing was held, so this shows nothing')
  }
})

/** A press and a lid close on 21 uneven balls. For how many steps in a row does the engine hold a ball? */
function longestHold(seed: number): number {
  const d = dice(seed)
  const world = createWorld()
  world.gravity = [0, -9.81, 0]
  world.put(cup(150))
  world.put(solid('press', wall([[-160, 2], [-160, 2900]], 4, -60, 60), { motion: { is: 'slide', along: [1, 0, 0] } })) // prettier-ignore
  let y = 25
  for (let i = 0; i < 21; i++) {
    const radius = d.next() < 0.75 ? d.between(4, 10) : d.between(15, 30)
    y += radius
    add(world, d.between(-1, 1) * (142 - radius), y, radius)
    y += radius + 1
  }
  world.put(solid('lid', wall([[-144, y + 10], [144, y + 10]], 4, -60, 60), { motion: { is: 'slide', along: [0, 1, 0] } })) // prettier-ignore
  run(world, 1.5)
  let row = 0
  let longest = 0
  for (let i = 0; i < 300; i++) {
    world.aim('press', Math.min(240, world.moved('press') + 2))
    world.aim('lid', Math.max(30 - y, world.moved('lid') - 1))
    world.step()
    row = solverOf(world).balls.some(({ held }) => held) ? row + 1 : 0
    longest = Math.max(longest, row)
  }
  return longest
}

// A pile that was held in the last step may be held again early, but only after a solve, and not if something moves it. If solveNow() in step.ts holds it
// before the solve, 1 of 12 such heaps stays held for 112 to 283 steps, and the press stands still. If it does so after the solve, 1 of the first twelve
// does. Without these faults, none of 120 did for more than 36.
/** Heaps further on that a fault held: 86 for 123 steps, when the solver gave up overlaps under the press, too. */
const HELD_ONCE = [86]

test('a heap under a press does not stay held', () => {
  const rows = [...Array.from({ length: HEAPS }, (_, i) => 25 + i), ...HELD_ONCE].map(longestHold)
  assert.ok(Math.max(...rows) < 70, `steps in a row: ${rows}`)
})
