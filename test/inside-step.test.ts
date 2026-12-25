// `insideStep`: the way that it tells is the way of the balls and of the moving solids, and it changes nothing.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World, XYZ } from '../src/index.ts'
import { insideStep, type MomentInStep } from '../src/testing/inside-step.ts'
import { reference, seenFrom } from '../src/testing/reference.ts'
import { flipper, open, post, R, solid, state, STEP, STILL } from './support.ts'

const near = (a: number, b: number, most = 1e-6): void => assert.ok(Math.abs(a - b) <= most, `${a} is not ${b}`)
const placeOf = (moment: MomentInStep, ball: number): XYZ => moment.balls.get(ball)!
const apart = (a: XYZ, b: XYZ): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

test('a ball that turns at another ball: the moment of the hit is there, but `hits` does not name it', () => {
  const physics = open([], STILL, 2)
  const fast = physics.add(state([0, 0, R], [20, 0, 0]))
  const other = physics.add(state([60, 10, R]))
  const moments = insideStep(physics)
  assert.deepEqual(physics.hits, [])
  const closest = Math.min(...moments.map((moment) => apart(placeOf(moment, fast), placeOf(moment, other))))
  near(closest, 2 * R)
  // A judge that only knows the start and the end sees another way.
  const [start, end] = [placeOf(moments[0]!, fast), placeOf(moments.at(-1)!, fast)]
  assert.ok(Math.abs(start[1] - end[1]) > 5)
})

test('the first moment is the start, the last one is what the world shows, and the times go up', () => {
  const physics = open([solid('post', post(40, 3))], STILL, 1)
  const ball = physics.add(state([0, 0, R], [15, 0, 0]))
  const moments = insideStep(physics)
  assert.deepEqual(placeOf(moments[0]!, ball), [0, 0, R])
  const { x, y, z } = physics.balls[0]!
  assert.deepEqual(placeOf(moments.at(-1)!, ball), [x, y, z])
  near(moments.at(-1)!.after, STEP, 1e-12)
  for (const [i, { after: at }] of moments.slice(1).entries()) assert.ok(at >= moments[i]!.after)
  const [hit] = physics.hits
  assert.ok(moments.some((moment) => Math.abs(moment.after - hit!.after) < 1e-12))
})

test('a flipper that is pressed in the middle of a step hits a ball: along the whole way, the ball only touches it', () => {
  const bat = flipper('bat', 0, 0, 1)
  const physics = open([bat], [0, -1.11, 0], 1)
  const ball = physics.add(state([60, -2, R + 5], [0, -5, 0]))
  physics.power('bat', true, STEP / 3)
  const own = bat.shapes.map(reference)
  const room = (at: XYZ, q: number): number => Math.min(...own.map((gap) => gap(seenFrom(bat.motion, at, q)))) - R
  let least = Infinity
  let pressed = false
  for (let k = 0; k < 24; k++) {
    const moments = insideStep(physics)
    if (k === 0) pressed = moments.some(({ after: at }) => Math.abs(at - STEP / 3) < 1e-9)
    for (const [i, to] of moments.slice(1).entries()) {
      const from = moments[i]!
      for (let share = 0; share <= 1; share += 1 / 64) {
        const [a, b] = [placeOf(from, ball), placeOf(to, ball)]
        const at = a.map((x, axis) => x + (b[axis]! - x) * share) as unknown as XYZ
        least = Math.min(least, room(at, from.q.get('bat')! + (to.q.get('bat')! - from.q.get('bat')!) * share))
      }
    }
  }
  assert.ok(pressed)
  assert.ok(least > -0.01 && least < 0.01, `room ${least}`)
})

test('looking inside changes nothing', () => {
  const play = (step: (physics: World) => unknown): unknown => {
    const physics = open([flipper('bat', 0, 0, 1), solid('post', post(60, 60))], [0, -1.11, 0], 3)
    for (const [x, y] of [[60, 40], [30, 45], [66, 95]] as const) physics.add(state([x, y, R + 5], [0, -4, 0])) // prettier-ignore
    for (let k = 0; k < 480; k++) {
      if (k % 60 === 0) physics.power('bat', k % 120 === 0, STEP / 4)
      step(physics)
    }
    return JSON.stringify(physics.save())
  }
  assert.equal(
    play(insideStep),
    play((physics) => physics.step()),
  )
})

test('a strange world is refused, not answered with half of the truth', () => {
  assert.throws(
    () => insideStep({ step: () => undefined } as unknown as World),
    /no world of this engine, but perhaps an object around one[^]*Fix: give what `createWorld` returned/,
  )
})
