// A bat and a carried bar push rows of crates with brakes, with balls between them: nothing gets into anything, nothing hangs, and nothing gets
// energy while the part stands still.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World, Solid } from '../src/index.ts'
import type { SolverWorld } from '../src/solver/world.ts'
import { box, LEVEL, MANY, pushed } from './pushed-shapes.ts'
import { dice, flipper, floor, open, R, solid, state, STEP, wall } from './support.ts'
import { WatchPushed } from './watch-pushed.ts'

/** Joule that lift a ball by 0.0001 mm. The solver is not more exact than that. */
const EXACT = 0.08 * 9.81 * 1e-7
const WITHIN = box(-140, -50, 240, 690)
/**
 * A known fault: a crate turns around at the border of its area and hits another crate in the same step. Then its brake gives a little energy
 * in place of taking some, here 0.00105 J. This scene is only in the long run.
 */
const KNOWN_FAULT = { seed: 92, step: 235, most: 0.0011 }

type Dice = ReturnType<typeof dice>

/** One to five crates above each other, with every weight and brake. Some of them touch. */
function rowOf(d: Dice, low: number): Solid[] {
  const x = d.between(25, 60)
  let y = low
  return Array.from({ length: d.pick([1, 2, 3, 5]) }, (_, i) => {
    const half = d.between(9, 20)
    const at = y + half + 5
    y = at + half + 5 + d.pick([0.01, 3])
    const more = { bounce: d.pick([0, 0.5, 1]), grip: d.pick([0, 0.3, 1]) }
    const options = { weight: d.pick([0.2, 1, 3, 10]), brake: d.pick([0.05, 0.3, 1]), within: WITHIN, more }
    return pushed(`crate${i}`, [x + d.between(-4, 4), at], box(-20, -half, 20, half), options)
  })
}

function room(d: Dice, part: Solid, low: number): { physics: World; watch: WatchPushed; crates: Solid[] } {
  const crates = rowOf(d, low)
  const sides = solid('sides', wall([...box(-150, -60, 250, 700), [-150, -60]], 5, 0, 60), { bounce: 0.6 })
  const solids = [floor(-200, -100, 300, 800), sides, part, ...crates]
  const physics = open(solids, LEVEL, 3)
  for (let i = 0, tries = 0; i < 3 && tries < 200; tries++) {
    const at = [d.between(-120, 220), d.between(60, 600), R] as const
    if (!physics.isFree(at, R)) continue
    physics.add(state(at, [d.between(-1, 1), d.between(-1, 1), 0]))
    i++
  }
  return { physics, watch: new WatchPushed(physics, solids), crates }
}

const worldOf = (physics: World): SolverWorld => (physics as unknown as { solver: SolverWorld }).solver

/** Joule of all that moves, and of the height of the balls. */
const energyIn = ({ balls }: SolverWorld): number =>
  balls.reduce((sum, { active, outline, mass, inverseInertia, vx, vy, vz, wx, wy, wz, z }) => {
    if (!active) return sum
    const turns = outline ? 0 : (wx * wx + wy * wy + wz * wz) / inverseInertia / 2 + mass * 9.81 * z
    return sum + (mass * (vx * vx + vy * vy + vz * vz)) / 2 + turns
  }, 0)

test('a bat that hits rows of crates with brakes', () => {
  let touches = 0
  for (let seed = 0; seed < 12 * MANY; seed++) {
    const { physics, watch } = room(dice(9000 + seed), flipper('bat', 0, 0, 1), 14)
    const world = worldOf(physics)
    const [bat] = world.movers
    for (let k = 0; k < 300; k++) {
      if (k % 48 === 0) physics.power('bat', k % 96 === 0)
      const [stood, before] = [bat!.atStop, energyIn(world)]
      assert.equal(watch.step(), undefined, `seed ${seed}, step ${k}`)
      const more = energyIn(world) - before
      if (seed === KNOWN_FAULT.seed && k === KNOWN_FAULT.step) {
        assert.ok(
          more > EXACT,
          'The known fault is gone.\nFix: delete KNOWN_FAULT, and its line under the known limits in the changelog.',
        )
        assert.ok(more < KNOWN_FAULT.most, `the known fault is larger: ${more} J`)
        continue
      }
      assert.ok(!stood || !bat!.atStop || bat!.speed !== 0 || more < EXACT, `seed ${seed}, step ${k}: ${more} J from nothing`)
      touches += physics.touches.filter((touch) => touch.solid === 'bat').length
    }
    assert.equal(watch.watch.strained + world.stepsGivenUp, 0, `seed ${seed}: too much work in a step`)
  }
  assert.ok(touches > 30, `${touches} touches`)
})

test('a carried bar that presses rows of crates with brakes against a wall', () => {
  let strained = 0
  let blocked = 0
  for (let seed = 0; seed < 5 * MANY; seed++) {
    const d = dice(9000 + seed)
    const speed = d.pick([0.3, 1, 3])
    // With 'letsGo', it goes through a squeezed crate after a quarter of a second. That has its own test in pushed-carried.slow.test.ts.
    const bar = solid('bar', wall([[-60, 0], [120, 0]], 5), { motion: { is: 'carried', at: [0, 0, 0], letsGo: false }, bounce: d.pick([0, 0.5]) }) // prettier-ignore
    const { physics, watch, crates } = room(d, bar, 6)
    const world = worldOf(physics)
    // Up against the wall, and a little back again, so that everything comes free.
    for (let k = 0; k < 720; k++) {
      const { at } = physics.where('bar')
      const y = k < 400 ? Math.min(600, at[1] + Math.max(speed, 0.5) * STEP * 1000) : Math.max(0, at[1] - (k < 440 ? 1 : 0))
      physics.carry('bar', { at: [0, y], angle: 0 })
      assert.equal(watch.step(), undefined, `seed ${seed}, step ${k}`)
    }
    strained += watch.watch.strained
    blocked += world.movers[0]!.timesBlocked
    assert.equal(world.stepsGivenUp, 0, `seed ${seed}`)
    for (const { id, motion } of crates) {
      const speeds = Math.hypot(...(physics.where(id).velocity as readonly [number, number]))
      assert.ok(motion?.is !== 'pushed' || motion.brake < 0.3 || speeds < 1e-6, `seed ${seed}: ${id} still has ${speeds} m/s`)
    }
  }
  assert.ok(blocked > 0, 'nothing was ever pressed against the wall')
  assert.ok(strained <= 5 * MANY, `${strained} steps were too busy`)
})
