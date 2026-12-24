// What could the judge not see? Each case is a broken solver that is played back, and the judge must find the fault.
// Beside each stands a sound one that looks nearly the same. A judge that never failed proves nothing.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Solid } from '../src/index.ts'
import { changeWatched } from './change-watched.ts'
import { type Played, played } from './played.ts'
import { flipper, floor, R, solid, wall } from './support.ts'

const thin = solid('thin', wall([[-100, 0], [100, 0]], 0.5)) // prettier-ignore
const judge = (solids: readonly Solid[], ...steps: Played[]): string | undefined => played(solids, ...steps).watch.step()

test('a thin wall in a step in which the solver gave up', () => {
  assert.match(judge([thin], { balls: { 1: [0, -16, R] } }, { balls: { 1: [0, 16, R] }, strained: true })!, /ball 1 is .* inside of thin/) // prettier-ignore
  assert.equal(judge([thin], { balls: { 1: [0, -16, R] } }, { balls: { 1: [0, -16, R] }, strained: true }), undefined)
})

test('a flipper that swings, and a ball that goes through it instead of around its tip', () => {
  const bat = flipper('bat', 0, 0, 1)
  assert.match(judge([bat], { balls: { 1: [40, 10, R] }, q: -25 }, { balls: { 1: [40, -24, R] }, q: 0 })!, /inside of bat/)
  // The same way beside the tip, and a ball that the flipper takes along.
  assert.equal(judge([bat], { balls: { 1: [110, 10, R] }, q: -25 }, { balls: { 1: [110, -24, R] }, q: 0 }), undefined)
  assert.equal(judge([bat], { balls: { 1: [40, 10, R] }, q: -25 }, { balls: { 1: [36, 28, R] }, q: 0 }), undefined)
})

test('a part that waits for a ball, and the ball gets behind it', () => {
  const press: Solid = { ...thin, motion: { is: 'slide', along: [0, 1, 0] } }
  // It moves only in the first half of the step.
  const via = (y: number) => [{ share: 0.5, balls: { 1: [0, y, R] as const }, q: 3 }]
  assert.match(judge([press], { balls: { 1: [0, 15, R] } }, { via: via(17), balls: { 1: [0, -13, R] }, q: 3 })!, /inside of thin/)
  assert.equal(judge([press], { balls: { 1: [0, 15, R] } }, { via: via(17), balls: { 1: [0, 18, R] }, q: 3 }), undefined)
})

test('two balls that fly through each other in one step', () => {
  const start: Played = { balls: { 1: [-20, 0, R], 2: [20, 0, R] } }
  assert.match(judge([], start, { balls: { 1: [20, 0, R], 2: [-20, 0, R] } })!, /ball 2 is .* inside of ball 1/)
  // They bounce, or they fly past each other.
  const via = [{ share: 0.5, balls: { 1: [-R, 0, R], 2: [R, 0, R] } }] as const
  assert.equal(judge([], start, { via, balls: { 1: [-30, 0, R], 2: [30, 0, R] } }), undefined)
  assert.equal(judge([], { balls: { 1: [-20, 0, R], 2: [20, 28, R] } }, { balls: { 1: [20, 0, R], 2: [-20, 28, R] } }), undefined)
})

test('two balls that fly through each other while a third one is close', () => {
  const start: Played = { balls: { 1: [-20, 0, R], 2: [20, 0, R], 3: [0, 40, R] } }
  assert.match(judge([], start, { balls: { 1: [20, 0, R], 2: [-20, 0, R], 3: [0, 40, R] } })!, /ball 2 is .* inside of ball 1/)
})

test('a ball that jumps while it grows, between two steps', () => {
  const upper: Solid = {
    ...floor(),
    id: 'upper',
    shapes: floor().shapes.map((shape) => ({ ...shape, z: 30 })) as Solid['shapes'],
  }
  const solids = [floor(), upper]
  const grow = (z: number, radius: number): string | undefined =>
    changeWatched(
      played(solids, { balls: { 1: [0, 0, R] } }, { balls: { 1: [0, 0, z, radius] } }).physics,
      solids,
      1,
      { radius },
      0.01,
    )
  assert.equal(grow(71, 41), 'ball 1 went through upper')
  assert.equal(grow(14, 14.5), 'ball 1 is 0.5000 mm inside of floor')
  assert.equal(grow(14.5, 14.5), undefined)
})

test('a ball that is gone', () => {
  assert.equal(judge([thin], { balls: { 1: [0, 50, R], 2: [0, 90, R] } }, { balls: { 1: [0, 50, R] } }), 'ball 2 is gone')
})

test('a ball that passed a gate, left it by a hair, and comes back through it', () => {
  const back = (room: number): string | undefined => {
    const via = [
      { share: 0.2, balls: { 1: [0, -R - 0.5, R] as const } },
      { share: 0.6, balls: { 1: [0, R + 0.5 + room, R] as const } },
    ]
    const hits = [{ solid: 'thin', passed: true, after: 0.2 / 240 }]
    const rail = solid('rail', wall([[-100, 2 * R + 0.5 + room + 5], [100, 2 * R + 0.5 + room + 5]], 5)) // prettier-ignore
    return judge([thin, rail], { balls: { 1: [0, -16, R] } }, { via, hits, balls: { 1: [0, -16, R] } })
  }
  assert.match(back(0.15)!, /inside of thin/)
  // Here it never left the gate, so it may go back.
  assert.equal(back(0.07), undefined)
})

test('a ball that comes out of nothing inside of a step, behind a wall', () => {
  const other = [100, 100, R] as const
  const via = [{ share: 0.5, balls: { 1: other, 2: [0, -16, R] as const }, velocity: [0, 0, 0] as const }]
  const start: Played = { balls: { 1: other } }
  assert.equal(judge([thin], start, { via, balls: { 1: other, 2: [0, 16, R] } }), 'ball 2 came out of nothing inside of a step')
  // Also when another ball turns before that, so that somebody looks for the new one beside it.
  const turning = [
    { share: 0.2, balls: { 1: [100, 101, R] as const } },
    { share: 0.4, balls: { 1: [101, 101, R] as const } },
  ]
  assert.match(judge([thin], start, { via: turning, balls: { 1: [101, 101, R], 2: [0, 16, R] } })!, /ball 2 came out of nothing/)
  // Between two steps, balls may come.
  assert.equal(judge([thin], { balls: { 1: other, 2: [0, 16, R] } }, { balls: { 1: other, 2: [0, 16, R] } }), undefined)
})

test('a ball that turns above a flipper without a touch', () => {
  const bat = flipper('bat', 0, 0, 1)
  const rest = -25
  /** So far along the bat at rest, and so far above it. */
  const above = (along: number, gap: number): readonly [number, number, number] => {
    const [cos, sin] = [Math.cos((rest * Math.PI) / 180), Math.sin((rest * Math.PI) / 180)]
    const across = 9 + R + gap
    return [along * cos - across * sin, along * sin + across * cos, R]
  }
  // It flies along the bat, and turns away in the middle of the step.
  const turn = (gap: number, before: number): string | undefined => {
    const via = [{ share: 0.5, balls: { 1: above(41, gap) }, q: rest }]
    return judge([bat], { balls: { 1: above(40, gap) }, q: before }, { via, balls: { 1: above(41, gap + 3) }, q: rest })
  }
  // It lies on a bat that reaches its stop now. Not on one that stands there, and not so far away.
  assert.equal(turn(0.08, rest + 0.05), undefined)
  assert.match(turn(0.08, rest)!, /turned at .* where nothing is/)
  assert.match(turn(0.15, rest + 0.05)!, /turned at .* where nothing is/)
})

test('a solver that tells a wrong way, and so hides that the ball went through the end of a wall', () => {
  const start: Played = { balls: { 1: [90, -20, R] } }
  const end = { balls: { 1: [90, 20, R] } } as const
  const around = { share: 0.5, balls: { 1: [135, 0, R] } } as const
  // Around the end, but nothing is there that turns a ball.
  assert.match(judge([thin], start, { ...end, via: [around] })!, /turned at 135.00, 0.00, 13.50, where nothing is/)
  // Around the end, but faster than its own speed.
  assert.match(judge([thin], start, { ...end, via: [{ ...around, velocity: [0, 7680, 0] }] })!, /ball 1 jumped/)
  // It says that the ball never moved, or that it began or came back from somewhere else.
  assert.match(judge([thin], start, { ...end, told: { 1: [90, -20, R] } })!, /ball 1 jumped 40.00 mm/)
  assert.match(judge([thin], start, { ...end, via: [{ share: 0, balls: { 1: [90, 20, R] } }] })!, /ball 1 jumped 40.00 mm/)
  // Its time runs back.
  const back = [0.6, 0.4].map((share) => ({ share, balls: { 1: [90, -20, R] as const } }))
  assert.match(judge([thin], start, { balls: { 1: [90, -20, R] }, via: back })!, /the time of ball 1 runs/)
  // The same turn is true when a post stands there.
  const post = solid('post', wall([[135 + R + 5, 0]])) // prettier-ignore
  assert.equal(judge([thin, post], start, { ...end, via: [around] }), undefined)
})
