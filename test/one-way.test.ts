// A solid that lets a ball through is there again as soon as the ball has left it, also in the middle of a step.
// A fast ball can go through a gate, meet a rail behind it, and come back to the closed side, all in one step.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Hit, World, Shape, Solid } from '../src/index.ts'
import { ballOf, dice, open, R, runToHit, solid, state, STEP, STILL, wall } from './support.ts'

const TRIES = process.env['LONG'] ? 20_000 : 400
/** Balls may be this deep in a wall. */
const DEEPEST = 0.011
const ring = (radius: number, r: number): Shape => ({ is: 'arc', at: [0, 0], radius, start: 0, sweep: 360, thick: 2 * r, bottom: 0, top: 40 })
/** Lets a ball through upward, and is a wall from above. */
const upward = ({ away }: Hit): 'pass' | 'bounce' => (away[1] < 0 ? 'pass' : 'bounce')
const inward = ({ away, place: [x, y] }: Hit): 'pass' | 'bounce' => (away[0] * x + away[1] * y > 0 ? 'pass' : 'bounce')
const flap = (r = 1.5): Solid => solid('flap', wall([[-100, 200], [100, 200]], r), { decide: upward }) // prettier-ignore

function wait(physics: World, seconds: number, each: () => void): void {
  for (let i = 0; i < seconds / STEP; i++) {
    physics.step()
    each()
  }
}

test('a ball that comes back in the same step finds the gate closed', () => {
  const d = dice(11)
  for (let i = 0; i < TRIES; i++) {
    const speed = i === 0 ? 3 : d.between(0.5, 24.8)
    const r = d.between(0.5, 4)
    // From a little more room than a ball to much more.
    const behind = 200 + r + 2 * R + (i % 2 ? d.between(0.2, 3) : d.between(1, 40)) + 5
    const slope = d.pick([0, 0, d.between(-10, 10)])
    const rail = solid('rail', wall([[-100, behind + Math.max(0, -slope)], [100, behind + Math.max(0, slope)]]), { bounce: d.between(0.3, 0.95) }) // prettier-ignore
    const physics = open([flap(r), rail])
    physics.add(state([d.between(-20, 20), i === 0 ? 177.5 : 180 - d.between(0, 1) * speed * 5, R], [d.between(-0.1, 0.1) * speed, speed, 0])) // prettier-ignore
    let passes = 0
    wait(physics, 0.1, () => {
      passes += physics.hits.filter(({ passed }) => passed).length
      const { x, y } = ballOf(physics)
      if (passes && Math.abs(x) < 90)
        assert.ok(y > 200 - R - r, `case ${i}, ${speed.toFixed(1)} m/s: back at y = ${y.toFixed(2)}`)
    })
    assert.equal(passes, 1, `case ${i}`)
    physics.free()
  }
})

test('a ball that enters a ring can never leave it, however fast it is', () => {
  const d = dice(12)
  for (let i = 0; i < TRIES; i++) {
    const [r, speed] = [d.between(0.5, 4), d.between(0.5, 24.8)]
    // The ball fits in with a little more or much more room.
    const radius = R + r + (i % 2 ? d.between(0.2, 5) : d.between(1, 50))
    const physics = open([solid('ring', ring(radius, r), { decide: inward, bounce: d.between(0.2, 0.9) })])
    const [turn, beside] = [d.between(0, 2 * Math.PI), d.between(-1, 1) * (radius - r - R - 0.15)]
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)]
    const far = radius + r + R + d.between(1, 100)
    physics.add(state([-far * cos - beside * sin, -far * sin + beside * cos, R], [speed * cos, speed * sin, 0]))
    let isIn = false
    wait(physics, 0.1 + 0.3 / speed, () => {
      const { x, y } = ballOf(physics)
      const room = radius - r - R - Math.hypot(x, y)
      if (isIn)
        assert.ok(room > -DEEPEST, `case ${i}, ${speed.toFixed(1)} m/s, radius ${radius.toFixed(1)}: ${-room} mm in the ring`)
      if (room > -0.001) isIn = true
    })
    // A ball has left a solid when it is 0.1 mm away for 0.1 mm of its way. It flies near enough to the middle for that.
    assert.ok(isIn, `case ${i}: it never came in`)
    physics.free()
  }
})

test('every bar of a solid asks again, also when a ball crosses all of them in one step', () => {
  const bars = [0, 30, 60, 90].map((y) => wall([[-50, y], [50, y]], 0.5)) // prettier-ignore
  for (const speed of [1, 5, 25]) {
    const physics = open([solid('bars', bars, { decide: () => 'pass' })])
    physics.add(state([0, -20, R], [0, speed, 0]))
    const places: number[] = []
    wait(physics, 0.16 / speed, () => places.push(...physics.hits.map(({ place }) => Math.round(place[1] * 10) / 10)))
    assert.deepEqual(places, [-0.5, 29.5, 59.5, 89.5], `${speed} m/s`)
    physics.free()
  }
})

test('a gate that moves is there again as soon as it has passed the ball', () => {
  // The gate slides over the ball, and then a wall throws the ball back at it.
  const motion = { is: 'slide', along: [0, 1, 0] } as const
  for (const speed of [2, 8]) {
    const gate = solid('gate', wall([[-60, 0], [60, 0]], 1), { motion, decide: ({ away }) => (away[1] > 0 ? 'pass' : 'bounce') }) // prettier-ignore
    const physics = open([gate, solid('rail', wall([[-60, -20], [60, -20]], 1))]) // prettier-ignore
    physics.add(state([0, 16, R], [0, -3, 0]))
    const perStep = speed * 1000 * STEP
    let above = false
    for (let i = 0; i < 40; i++) {
      if (physics.moved('gate') < 40) physics.aim('gate', Math.min(40, physics.moved('gate') + perStep))
      physics.step()
      above ||= physics.moved('gate') > ballOf(physics).y + R + 1
      if (above) assert.ok(ballOf(physics).y < physics.moved('gate') - R - 1 + DEEPEST, `${speed} m/s, step ${i}`)
    }
    assert.ok(above && physics.hits.length === 0)
    physics.free()
  }
})

test('a ball without gravity that lies inside of a gate stays free', () => {
  const physics = open([flap()], STILL)
  const id = physics.add(state([0, 200 - 1.5 - R - 2, R], [0, 1, 0]))
  runToHit(physics)
  physics.push(id, [0, -ballOf(physics).vy, 0])
  const { y } = ballOf(physics)
  wait(physics, 0.5, () => assert.equal(physics.hits.length, 0))
  assert.equal(ballOf(physics).y, y)
})
