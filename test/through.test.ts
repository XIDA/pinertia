// A small run of `npm run bench:shots`, whose numbers the documents quote. And the count of that bench finds a ball that does go through.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { XY, XYZ } from '../src/index.ts'
import type { MomentInStep } from '../src/testing.ts'
import { Count, PRESSES, presses, R, shots, spreadOf, STEP } from '../bench/through.ts'

/** Deeper than this is a fault, in mm. The watch of the other tests has the same limit. */
const DEEP = 0.0105

test('no fast ball goes through a thin wall', () => {
  const { after, along, untrue, missed, deepest } = shots(500)
  assert.deepEqual({ after, along, untrue, missed }, { after: 0, along: 0, untrue: 0, missed: 0 })
  assert.ok(deepest < DEEP, `${deepest} mm deep`)
})

for (const kind of PRESSES)
  test(`no ball goes through a flipper that is pressed at any moment: ${kind}`, () => {
    // 67 presses, 0.5 ms apart: over 8 steps, and nearly never at the same part of one.
    const { after, along, untrue, deepest, angles } = presses(kind, 67, 0.0005)
    assert.deepEqual({ after, along, untrue }, { after: 0, along: 0, untrue: 0 })
    assert.ok(deepest < DEEP, `${deepest} mm deep`)
    if (kind === 'resting') assert.ok(spreadOf(angles) < 0.1, `the same shot differs by ${spreadOf(angles)} degrees`)
  })

test('the count finds balls that go through a wall or a flipper', () => {
  const room = shots(100, true)
  assert.ok(room.after > 20 && room.along >= room.after, `${room.after} after a step, ${room.along} inside of one`)
  const falling = presses('falling', 3, 0.0005, true)
  assert.ok(falling.after >= 3 && falling.along === 3, `${falling.after} after a step, ${falling.along} inside of one`)
})

/** One step along these places, as an engine would tell it, past a wall that stands on x = 0. The ball was shot with `shot` mm per second. */
function told(
  places: readonly XY[],
  { end = places.at(-1)!, turn = 0, shot, lie = 1 }: { end?: XY; turn?: number; shot?: number; lie?: number } = {},
) {
  const count = new Count([[[0, -100], [0, 100]]], 2) // prettier-ignore
  const time = STEP / (places.length - 1)
  const speeds = places.map(([x], i): XYZ => [i ? ((x - places[i - 1]![0]) / time) * lie : 0, 0, 0])
  count.begin((shot ?? speeds[1]![0]) / 1000, 0)
  const trail = places.map((place, i): MomentInStep => ({
    after: i * time,
    balls: new Map([[1, [...place, R]]]),
    velocities: new Map([[1, speeds[i]!]]),
    q: new Map(),
  }))
  count.step([...places[0]!, 0], [...end, turn], trail, false)
  return { along: count.along, untrue: count.untrue }
}

test('the count finds a ball that goes through a wall and comes back in the same step', () => {
  const touching = 2 + R
  assert.deepEqual(told([[60, 0], [touching, 0], [60, 0]]), { along: 0, untrue: 0 }) // prettier-ignore
  assert.equal(told([[60, 0], [-60, 0], [60, 0]]).along, 1) // prettier-ignore
})

test('the count finds a way that cannot be true', () => {
  const honest: readonly XY[] = [[60, 0], [40, 0]] // prettier-ignore
  assert.equal(told(honest).untrue, 0)
  assert.equal(told(honest, { end: [39, 0] }).untrue, 1, 'it ends where the ball is not')
  assert.equal(told(honest, { turn: 1 }).untrue, 1, 'it ends with another angle')
  assert.equal(told(honest, { shot: -1000 }).untrue, 1, 'the ball was shot with another speed')
  assert.equal(told(honest, { lie: 1.01 }).untrue, 1, 'the speed does not fit the way')
  assert.equal(told([[60, 0], [40, 0], [60, 0]]).untrue, 1, 'the ball turns where nothing is') // prettier-ignore
})
