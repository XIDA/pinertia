// The judge and a `force` of the game: a press cuts the step in two, and in the second piece gravity and the force work again.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { XYZ } from '../src/index.ts'
import { flipper, floor, open, R, SLOPE, state, STEP } from './support.ts'
import { Watch } from '../src/testing/watch.ts'

const solids = [floor(), flipper('bat', 0, 0, 1)]
/** Against the slope, about as strong as most of gravity, in m/s². */
const PUSH: XYZ = [0, 8.86, 0]

/** A ball flies far from everything, and in the step the flipper gets a press after this share. */
function judge(share: number, force: () => XYZ | null): string | undefined {
  const physics = open(solids, SLOPE)
  physics.add(state([300, 600, R + 5], [-0.6, 0.5, 0]))
  physics.force = force
  const watch = new Watch(physics)
  physics.power('bat', true, share * STEP)
  return watch.step()
}

test('a force that the game gives a ball is a reason to turn, wherever a press cuts the step', () => {
  for (const share of [0.03, 0.17, 0.5, 0.9])
    assert.equal(
      judge(share, () => PUSH),
      undefined,
    )
})

test('nobody is asked for the force on a ball that the game holds, also not by the judge', () => {
  const physics = open([floor()], SLOPE)
  physics.add(state([0, 0, R]))
  physics.hold(1, true)
  physics.force = () => assert.fail('it was asked')
  assert.equal(new Watch(physics).step(), undefined)
})

test('a push of the same size that the game did not give is a fault', () => {
  let asked = 0
  // The judge asks first, and hears nothing. The solver gets the push.
  assert.match(
    judge(0.03, () => (asked++ ? PUSH : null))!,
    /ball 1 turned at .*, where nothing is/,
  )
})
