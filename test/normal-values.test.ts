// A field that is left out has the value that the documents name.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Motion } from '../src/index.ts'
import { flipper, open, SLOPE, state } from './support.ts'

type Hinge = Extract<Motion, { is: 'hinge' }>

/** All that a ball and a flipper do in some presses. */
function play(more: Partial<Hinge>): string {
  const { motion, ...bat } = flipper('bat', 0, 0, 1)
  const { tipWeight: _weight, tipSpeed: _speed, ...plain } = motion as Hinge
  const physics = open([{ ...bat, motion: { ...plain, ...more } }], SLOPE)
  physics.add(state([60, 40, 20], [0, -1, 0]))
  const seen: unknown[] = []
  for (let step = 0; step < 100; step++) {
    if (step % 40 === 0) physics.power('bat', step % 80 === 0)
    physics.step()
    seen.push(physics.moved('bat'), physics.balls)
  }
  return JSON.stringify(seen)
}

test('a flipper without `tipWeight` and `down` has 0.2 and half of `up`', () => {
  const plain = play({ tipSpeed: { up: 8 } })
  assert.equal(plain, play({ tipSpeed: { up: 8, down: 4 }, tipWeight: 0.2 }))
  assert.notEqual(plain, play({ tipSpeed: { up: 8, down: 3 } }))
  assert.notEqual(plain, play({ tipSpeed: { up: 8 }, tipWeight: 0.3 }))
})
