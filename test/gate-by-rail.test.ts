// One-way gates close to a rail: a fast ball goes through the open side, meets the rail, and comes back in the same step.
// The closed side must hold it then. LONG=1 plays more shots.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Shape, Solid } from '../src/index.ts'
import { dice, floor, open, R, SLOPE, solid, state, STEP, STILL, wall } from './support.ts'
import { Watch, watchFor } from '../src/testing/watch.ts'

/** Shots for each free width between gate and rail, in steps of 1 mm. */
const SHOTS = process.env['LONG'] ? 600 : 12
const [NARROW, WIDE] = [28, 60]

/** A wall across the way, or a wide arc that bends toward the ball. Its surface below lies at `y`. */
const across = (y: number, r: number, isArc: boolean): Shape =>
  isArc
    ? { is: 'arc', at: [0, y + r + 900], radius: 900, start: 240, sweep: 60, thick: 2 * r, bottom: 0, top: 60 }
    : wall([[-450, y + r], [450, y + r]], r, 0, 60) // prettier-ignore

/** Returns what went wrong with one ball, and whether the ball went through the gate. */
function shoot(width: number, seed: number): { passed: boolean; fault: string | undefined } {
  const d = dice(seed)
  const [thick, bounce, grip] = [d.pick([0.5, 1.5, 4]), d.pick([0.2, 0.6, 0.95]), d.pick([0, 0.1, 0.5])]
  const isArc = d.next() < 0.3
  const gate: Solid = solid('gate', across(0, thick, isArc), { bounce: d.pick([0, 0.2, 0.8]), grip, decide: ({ away }) => (away[1] < 0 ? 'pass' : 'bounce') }) // prettier-ignore
  const solids = [floor(-900, -900, 900, 900), gate, solid('rail', across(2 * thick + width, 5, isArc), { bounce, grip })]
  const physics = open(solids, d.pick([STILL, SLOPE]))
  const [speed, lean] = [d.between(1, 10), d.pick([0, d.between(-0.9, 0.9)])]
  // At most the way of one step at this speed. So the gate is met at every moment of a step.
  const before = R + d.between(0.01, speed * 1000 * STEP)
  const velocity = [Math.sin(lean) * speed, Math.cos(lean) * speed, 0] as const
  physics.add(state([0, -before, R + 0.001], velocity, [d.between(-3000, 3000), d.between(-3000, 3000), 0]))
  let passed = false
  const watch = new Watch(physics, solids)
  const fault = watchFor(watch, 0.1, () => (passed ||= physics.hits.some((hit) => hit.passed && hit.solid === 'gate')))
  physics.free()
  return { passed, fault }
}

test('a ball never comes back through the closed side of a gate, however near the rail is', () => {
  let [shots, passed] = [0, 0]
  const faults: string[] = []
  for (let width = NARROW; width <= WIDE; width++) {
    for (let i = 0; i < SHOTS; i++) {
      const seed = width * 100_003 + i
      const shot = shoot(width, seed)
      shots++
      if (shot.passed) passed++
      if (shot.fault) faults.push(`width ${width}, seed ${seed}: ${shot.fault}`)
    }
  }
  assert.ok(passed > shots * 0.95, `only ${passed} of ${shots} balls went through the open side`)
  assert.deepEqual(faults.slice(0, 5), [], `${faults.length} of ${shots} shots`)
})
