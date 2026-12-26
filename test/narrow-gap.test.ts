// A ball comes into a gap that is some thousandths of a millimeter narrower than itself, or a little wider or narrower than that. Nobody gives it energy
// there, so it stays, or goes through, but it is never thrown out. Also not if a second ball leans on it, or if one side can move. LONG=1 plays many more gaps.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Solid, XYZ } from '../src/index.ts'
import type { RunningWorld } from '../src/world/running-world.ts'
import { dice, flipper, floor, isPut, open, R, SLOPE, solid, STEP, wall } from './support.ts'

const GAPS = process.env['LONG'] ? 5000 : 500
/**
 * So much energy may come back, in J/kg: 0.2 mm of height. A ball that was pressed into the gap comes back out of the walls slowly, along the wedge: up to
 * 0.5 mm up the table. The most in 10,000 gaps was 0.0014. A throw had up to 0.01.
 */
const ROOM = 2e-3

type Dice = ReturnType<typeof dice>
const materialOf = (d: Dice) => ({ bounce: d.pick([0, 0.3, 0.6]), grip: d.pick([0, 0.2, 0.8]) })

/** Of all balls together, for a ball of 1 kg. */
function energyOf(world: RunningWorld): number {
  let sum = 0
  for (const { y, z, vx, vy, vz, wx, wy, wz, radius, owed } of world['solver'].balls) {
    sum += (vx * vx + vy * vy + vz * vz) / 2 + owed * (vy * SLOPE[1] + vz * SLOPE[2])
    sum += 0.2 * radius * radius * (wx * wx + wy * wy + wz * wz) - SLOPE[1] * y - SLOPE[2] * z
  }
  return sum
}

/** What can move and stands still at the right side of the gap: its left edge is at `x`. */
const MOVING: Record<string, (x: number) => Solid> = {
  'a drop target': (x) => solid('right', wall([[x + 4, 90], [x + 4, -90]], 4), { motion: { is: 'slide', along: [0, 0, 1] } }), // prettier-ignore
  // It swings away to the right, and nothing brings it back.
  'a gate': (x) => solid('right', wall([[x + 4, 60], [x + 4, 0]], 4), { motion: { is: 'hinge', at: [x + 4, 60, 0], stops: [0, -60] } }), // prettier-ignore
  'the pivot of a flipper': (x) => flipper('right', x + 9, 0, 1),
  'the tip of a flipper': (x) => flipper('right', x + 9 + 72 * Math.cos(REST), 72 * Math.sin(REST), -1),
  'the tip of a raised flipper': (x) => flipper('right', x + 9 + 72 * Math.cos(REST), -72 * Math.sin(REST), -1),
}
const REST = (25 * Math.PI) / 180

/** The round end of a wall, and across from it another one, a straight wall, or something that can move. Tells the first fault. */
function play(seed: number, count: number, moving?: string): string | undefined {
  const d = dice(seed)
  const world = open([{ ...floor(-900, -900, 900, 900), ...materialOf(d) }], SLOPE, 2)
  const narrower = 10 ** d.between(-4, -0.5)
  const half = R - narrower / 2
  const thick = d.pick([2, 8, 20])
  const put = (id: string, x: number, path: [number, number], wide: number): boolean =>
    isPut(world, solid(id, { is: 'wall', path: [[x, 0], [x + path[0], path[1]]], thick: wide, bottom: 0, top: 50 }, materialOf(d))) // prettier-ignore
  put('left', -half - thick / 2, [-60, d.between(-60, 60)], thick)
  if (moving) world.put({ ...MOVING[moving]!(half), ...materialOf(d) })
  else if (d.next() < 0.5) put('right', half + thick / 2, [60, d.between(-60, 60)], thick)
  else put('right', half + 4, [0, 90], 8)
  const isRaised = moving === 'the tip of a raised flipper'
  if (isRaised) world.power('right', true)
  for (let i = 0; isRaised && i < 0.5 / STEP; i++) world.step()
  const start = d.pick([0, d.between(0, 0.3), d.between(0, 2)])
  const at: XYZ = [d.between(-0.3, 0), d.between(6, 40), R]
  if (!world.isFree(at, R)) return undefined
  const id = world.add({ at, velocity: [0, -start, 0] })
  const above: XYZ = [d.between(-9, 9), at[1] + 30, R]
  if (count > 1) {
    if (!world.isFree(above, R)) return undefined
    world.add({ at: above })
  }
  let least = Infinity
  for (let i = 0; i < 5 / STEP; i++) {
    world.step()
    if (world.ball(id)!.y < -R) return undefined
    const energy = energyOf(world as RunningWorld)
    // The first hit pushes a raised flipper back, and its coil gives that back to the ball.
    if (isRaised && i < 0.5 / STEP) continue
    least = Math.min(least, energy)
    if (energy > least + ROOM)
      return `gap ${seed}, ${narrower.toFixed(4)} mm narrower: ${(energy - least).toExponential(1)} J/kg in step ${i}`
  }
  return undefined
}

for (const count of [1, 2])
  test(`a gap that is a hair narrower than a ball never throws it out, with ${count} there`, () => {
    const faults: string[] = []
    for (let seed = 0; seed < GAPS; seed++) faults.push(...[play(seed, count)].filter((fault) => fault !== undefined))
    assert.deepEqual(faults.slice(0, 5), [], `${faults.length} of ${GAPS} gaps`)
  })

for (const moving of Object.keys(MOVING))
  test(`the same between a wall and ${moving}`, () => {
    const faults: string[] = []
    for (let seed = 0; seed < GAPS; seed++) faults.push(...[play(seed, 1, moving)].filter((fault) => fault !== undefined))
    assert.deepEqual(faults.slice(0, 5), [], `${faults.length} of ${GAPS} gaps`)
  })
