// A ball comes into a gap that is some thousandths of a millimeter narrower than itself, or a little wider or narrower than that. Nobody gives it energy
// there, so it stays, or goes through, but it is never thrown out. Also not if a second ball leans on it. LONG=1 plays many more gaps.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { XYZ } from '../src/index.ts'
import type { RunningWorld } from '../src/world/running-world.ts'
import { dice, floor, isPut, open, R, SLOPE, solid, STEP } from './support.ts'

const GAPS = process.env['LONG'] ? 5000 : 500
/** So much energy may come back, in J/kg: a tenth of a millimeter of height. A ball that was pressed into the gap comes back out of the walls slowly. */
const ROOM = 1e-3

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

/** The round end of a wall, and across from it another one or a straight wall. Tells the first fault. */
function play(seed: number, count: number): string | undefined {
  const d = dice(seed)
  const world = open([{ ...floor(-900, -900, 900, 900), ...materialOf(d) }], SLOPE, 2)
  const narrower = 10 ** d.between(-4, -0.5)
  const half = R - narrower / 2
  const thick = d.pick([2, 8, 20])
  const put = (id: string, x: number, path: [number, number], wide: number): boolean =>
    isPut(world, solid(id, { is: 'wall', path: [[x, 0], [x + path[0], path[1]]], thick: wide, bottom: 0, top: 50 }, materialOf(d))) // prettier-ignore
  put('left', -half - thick / 2, [-60, d.between(-60, 60)], thick)
  if (d.next() < 0.5) put('right', half + thick / 2, [60, d.between(-60, 60)], thick)
  else put('right', half + 4, [0, 90], 8)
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
