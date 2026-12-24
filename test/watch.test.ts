// The judge itself, without any solver: a ball is led along a written way, and the judge must say what was wrong with it.
import assert from 'node:assert/strict'
import test from 'node:test'
import { played } from './played.ts'
import { R, solid, STEP, wall } from './support.ts'

const FLAP_AT = 200
/** Half of the flap is 1.5 mm thick, and the rail stands 40 mm behind it. */
const solids = [
  solid('flap', wall([[100, FLAP_AT], [300, FLAP_AT]], 1.5)), // prettier-ignore
  solid('rail', wall([[100, 245], [300, 245]])), // prettier-ignore
]
/** Middle of a ball that touches the flap from below, from above, and the rail. */
const [BELOW, ABOVE, AT_RAIL] = [FLAP_AT - 1.5 - R, FLAP_AT + 1.5 + R, 240 - R]

/** A place on the way of one step. The ball flies straight between them. */
type Stop = readonly [y: number, share?: number, touches?: 'flap' | 'rail', passed?: boolean]

/** The ball starts at the first place. Each further list is one step, and its last place is where the ball is then. */
function judge(start: number, ...steps: readonly (readonly Stop[])[]): (string | undefined)[] {
  const ball = (y: number) => ({ 1: [200, y, R] as const })
  const { watch } = played(
    solids,
    { balls: ball(start) },
    ...steps.map((stops) => ({
      balls: ball(stops.at(-1)![0]),
      via: stops.slice(0, -1).map(([y, share = 1]) => ({ share, balls: ball(y) })),
      hits: stops.flatMap(([, share = 1, name, passed = false]) => (name ? [{ solid: name, at: share * STEP, passed }] : [])),
    })),
  )
  return steps.map(() => watch.step())
}
const PASS: Stop = [BELOW, 0.1, 'flap', true]
const RAIL: Stop = [AT_RAIL, 0.5, 'rail']
/** Which of the steps had a ball in the closed flap. */
const faults = (told: readonly (string | undefined)[]): (boolean | string)[] =>
  told.map((fault) => (fault ? /^ball 1 is .* mm inside of flap$/.test(fault) || fault : false))

test('a ball may go through a flap that lets it pass, and come back to it', () => {
  assert.deepEqual(faults(judge(175, [PASS, [205]], [[218]], [RAIL, [217]])), [false, false, false])
  assert.deepEqual(faults(judge(175, [PASS, RAIL, [ABOVE, 0.9, 'flap'], [217]])), [false])
})

test('a ball that has passed may not come back through the closed side in the same step', () => {
  assert.deepEqual(faults(judge(175, [PASS, RAIL, [170]])), [true])
})

test('also not when it was still in the flap at the end of the step before', () => {
  assert.deepEqual(faults(judge(175, [PASS, [205]], [RAIL, [170]])), [false, true])
})

test('also not when it ends in the middle of the flap', () => {
  assert.deepEqual(faults(judge(175, [PASS, RAIL, [FLAP_AT + 5]])), [true])
})

test('a flap that lets it pass again on its way back is no fault', () => {
  assert.deepEqual(faults(judge(175, [PASS, RAIL, [ABOVE, 0.8, 'flap', true], [170]])), [false])
  assert.deepEqual(faults(judge(175, [PASS, RAIL, [ABOVE, 0.8, 'flap', true], [205]], [[170]])), [false, false])
})

test('a ball that turns around inside of the flap was let in, so it may leave on the side that it came from', () => {
  assert.deepEqual(faults(judge(175, [PASS, [205]], [[170]])), [false, false])
})
