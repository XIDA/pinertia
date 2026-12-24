// Tests that a pushed solid never comes to stand over a ball that the game holds, and that every other solid still may.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Solid } from '../src/index.ts'
import { box, LEVEL, pushed } from './pushed-shapes.ts'
import { floor, isPut, open, post, R, solid, state } from './support.ts'

const crate = pushed('it', [0, 0], box(-20, -20, 20, 20))
const fixed = solid('it', post(0, 0))
const sliding = solid('it', post(0, 0), { motion: { is: 'slide', along: [1, 0, 0] } })
const ground = floor(-1000, -1000, 1000, 1000)

/** Is it on after each of the two ways to bring it into the game? */
function over(it: Solid, isHeld: boolean): { put: boolean; switch: boolean } {
  const physics = open([ground], LEVEL, 1)
  const ball = physics.add(state([5, 0, R]))
  if (isHeld) physics.hold(ball, true)
  const put = isPut(physics, it)
  const other = open([ground, it], LEVEL, 1)
  other.switch('it', false)
  const second = other.add(state([5, 0, R]))
  if (isHeld) other.hold(second, true)
  return { put, switch: other.switch('it', true) }
}

test('a pushed solid is not put or switched on over a held ball', () => {
  assert.deepEqual(over(crate, true), { put: false, switch: false })
  assert.deepEqual(over(crate, false), { put: false, switch: false })
})

test('every other solid is, because a held ball is let go only when there is room', () => {
  for (const it of [fixed, sliding]) {
    assert.deepEqual(over(it, true), { put: true, switch: true })
    assert.deepEqual(over(it, false), { put: false, switch: false })
  }
})
