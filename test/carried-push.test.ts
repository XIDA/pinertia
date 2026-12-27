// The limit of the push of carried solids: scenes in which it matters. Found by random search and then made small.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { World, XY } from '../src/index.ts'
import { floor, open, R, SLOPE, solid, state, STEP, wall } from './support.ts'

const gateOf = (path: readonly XY[]) => solid('gate', wall(path, 4), { motion: { is: 'slide', along: [0, 1, 0] } })
/** Moves the gate up the table with this speed, always from where it is. Returns how far it came, in mm. */
function pushUp(physics: World, speed: number, steps: number): number {
  const from = physics.moved('gate')
  for (let i = 0; i < steps; i++) {
    physics.aim('gate', physics.moved('gate') + speed * STEP * 1000)
    physics.step()
  }
  return physics.moved('gate') - from
}

test('a slow gate pushes one ball up the normal slope, 10 mm in a second', () => {
  const physics = open([floor(), gateOf([[-14, 0], [14, 0]])], SLOPE) // prettier-ignore
  physics.add(state([0, 4 + R + 0.01, R]))
  const way = pushUp(physics, 0.01, 240)
  assert.ok(way > 9, `it came ${way} mm far`)
})

test('a gate that a ball stopped goes on when the way is free again', () => {
  // The gate has a dent in which the ball lies, and pushes it up the normal slope against a post.
  const physics = open([floor(), gateOf([[-30, 12], [0, 0], [30, 12]]), solid('post', wall([[-20, 56], [20, 56]], 4))], SLOPE) // prettier-ignore
  physics.add(state([0, 4 + R + 3, R]))
  pushUp(physics, 0.1, 150)
  assert.ok(physics.blocked('gate'))
  physics.remove('post')
  const way = pushUp(physics, 0.1, 480)
  assert.ok(way > 150, `it came ${way} mm far in 2 s`)
})

for (const speed of [0.05, 0.1, 0.2]) {
  test(`a gate of ${speed} m/s goes on after the drop target that stopped its ball sinks`, () => {
    // Nothing unusual: a flat gate, one ball, a normal slope, and a drop target 40 mm in front of the ball.
    const target = solid('target', wall([[-15, 58], [15, 58]], 4)) // prettier-ignore
    const physics = open([floor(), gateOf([[-40, 0], [40, 0]]), target], SLOPE) // prettier-ignore
    physics.add(state([0, 4 + R + 0.01, R]))
    pushUp(physics, speed, Math.round(31.2 / speed))
    assert.ok(physics.blocked('gate'), 'the ball between gate and target stops the gate')
    physics.switch('target', false)
    const way = pushUp(physics, speed, 480)
    assert.ok(way > 1600 * speed, `it came ${way} mm far in 2 s`)
  })
}

/**
 * The most that a smooth part may give one ball at a wall, in speeds of the part, when the two lean to each other by this angle. It does
 * not soften the 4 for parallel sides, it corrects it. A ball without grip has only one way out of a closing wedge, along the wall, and
 * there it must keep ahead of the part. So every heavy real part drives it out with speed / sin(angle), which is 5.76 at 10 degrees. Exact
 * hits of one ball, worked out without this solver, give the same for each bounce up to 0.5 and each start, so 4 would fail real physics
 * below 14.5 degrees. A still narrower wedge would really shoot it faster, 29 times at 2 degrees, but there the part has to give way: it
 * gets no more than at 10 degrees. The 5% are for the speed at the start and the sinking in.
 */
function mostFromWedge(angle: number): number {
  const exact = (degrees: number): number => 1.05 / Math.sin((degrees * Math.PI) / 180)
  return Math.min(Math.max(4, exact(angle)), exact(10))
}

for (const angle of [2, 5, 7, 10, 15, 20]) {
  test(`a smooth bar that leans by ${angle} degrees shoots a ball at a wall no faster than geometry demands`, () => {
    const [dx, dy] = [60 * Math.cos((angle * Math.PI) / 180), 60 * Math.sin((angle * Math.PI) / 180)]
    const top = 2 * R + 30
    const smooth = solid('bar', wall([[-dx, top - dy], [dx, top + dy]], 4), { grip: 0, motion: { is: 'carried', at: [0, top, 0] } }) // prettier-ignore
    for (const speed of [0.1, 0.3, 1]) {
      for (const x of [-20, 0, 20]) {
        const physics = open([floor(), solid('wall', wall([[-400, -5], [400, -5]], 5, 0, 60)), smooth], [0, 0, -9.81], 1) // prettier-ignore
        physics.add(state([x, R + 0.5, R]))
        let fastest = 0
        for (let i = 1; i < top / (speed * STEP * 1000); i++) {
          physics.carry('bar', { at: [0, Math.max(0, physics.where('bar').at[1] - speed * STEP * 1000)], angle: 0 })
          physics.step()
          // Only near the bar: later it falls off the end of the floor.
          for (const { x: at, vx, vy, vz } of physics.balls)
            if (Math.abs(at) < 100) fastest = Math.max(fastest, Math.hypot(vx, vy, vz))
        }
        const most = mostFromWedge(angle) * speed
        assert.ok(fastest < most, `${fastest} m/s from ${speed} m/s with the ball at ${x}, and at most ${most} is right`)
      }
    }
  })
}

test('a target tells of its hit, also when a gate far away once squeezed this ball and is still stopped by another one', () => {
  const gate = solid('gate', wall([[-60, 0], [60, 0]], 4), { motion: { is: 'slide', along: [0, 1, 0] } }) // prettier-ignore
  const target = solid('target', wall([[-60, 600], [60, 600]], 4), { motion: { is: 'slide', along: [0, 1, 0] } }) // prettier-ignore
  const physics = open([floor(), gate, solid('post', wall([[-60, 40], [60, 40]], 4)), target], [0, 0, -9.81], 2) // prettier-ignore
  const ball = physics.add(state([-30, 4 + R + 0.01, R]))
  physics.add(state([30, 4 + R + 0.01, R]))
  pushUp(physics, 0.3, 200)
  assert.ok(physics.blocked('gate'))
  physics.place(ball, state([0, 604 + R + 0.005, R]))
  pushUp(physics, 0.3, 40)
  let hits = 0
  for (let i = 0; i < 20; i++) {
    physics.aim('target', physics.moved('target') + 1000 * STEP)
    pushUp(physics, 0.3, 1)
    hits += physics.hits.filter(({ solid: id }) => id === 'target').length
  }
  assert.ok(
    physics.balls.some(({ id, vy }) => id === ball && vy > 1),
    'the target hit the ball hard',
  )
  assert.equal(hits, 1)
})

for (const speed of [0.02, 0.05]) {
  test(`a gate of ${speed} m/s that pushes a ball along a rail, across the slope, goes on after a stop`, () => {
    // The slope takes nothing from the ball this way, but it presses the ball on the rail, and the gate must also overcome that friction.
    const gate = solid('gate', wall([[0, -17], [0, 60]], 4), { motion: { is: 'slide', along: [1, 0, 0] } }) // prettier-ignore
    const target = solid('target', wall([[45, -8], [45, 40]], 4)) // prettier-ignore
    const physics = open([floor(), gate, solid('rail', wall([[-50, -25], [450, -25]], 4)), target], SLOPE) // prettier-ignore
    physics.add(state([4 + R + 0.01, -21 + R + 0.01, R]))
    pushUp(physics, speed, Math.round(12 / (speed * STEP * 1000)) + 120)
    assert.ok(physics.blocked('gate'), 'the ball between gate and target stops the gate')
    physics.switch('target', false)
    const way = pushUp(physics, speed, 480)
    assert.ok(way > 1600 * speed, `it came ${way} mm far in 2 s`)
  })
}

test('a force sees no previous blocked flag, also without a load', () => {
  const w = open([floor(), gateOf([[-30, 12], [0, 0], [30, 12]]), solid('post', wall([[-20, 56], [20, 56]], 4))], SLOPE)
  w.add(state([0, 4 + R + 3, R]))
  pushUp(w, 0.1, 150)
  assert.ok(w.blocked('gate'))
  const saved = w.save()
  const seen: boolean[] = []
  w.force = () => {
    seen.push(w.blocked('gate'))
    return null
  }
  w.step()
  w.load(saved)
  w.step()
  assert.deepEqual(seen, [false, false])
})
