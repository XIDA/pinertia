// Ramps: up and back, through a bend, over a bridge with balls below it, off the open edge of an upper floor, and hard shots at every edge.
// LONG=1 fires 1,000 shots for each case.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { BallState, World, Ball, Shape, Solid, XY, XYZ } from '../src/index.ts'
import { dice, energyOf, flipper, floor, open, R, SLOPE, solid, state, STEP, wall } from './support.ts'
import { Watch } from '../src/testing/watch.ts'

const SHOTS = process.env['LONG'] ? 1000 : 40
type Dice = ReturnType<typeof dice>

const HIGH = 70
const WIDE = 50
/** Up, around a half circle, and back down on the other side. */
const BEND = Array.from({ length: 13 }, (_, i): XYZ => {
  const angle = (i / 12) * Math.PI
  return [-60 - 60 * Math.cos(angle), 560 + 60 * Math.sin(angle), HIGH]
})
const road = (path: readonly XYZ[], side = 25): Shape => ({ is: 'road', path, width: WIDE, side })
const LOOP: Shape = road([[-120, 260, 0], [-120, 450, HIGH], ...BEND, [0, 450, HIGH], [0, 200, 20]]) // prettier-ignore
/** Crosses over the loop. */
const BRIDGE: Shape = road([[120, 300, 0], [120, 420, 60], [120, 500, 120], [-240, 500, 120]]) // prettier-ignore
const UPPER: XY[] = [[170, 500], [290, 500], [290, 700], [170, 700]] // prettier-ignore

const FRAME: XY[] = [[-300, -50], [-300, 800], [300, 800], [300, -50]] // prettier-ignore
const TABLE: Solid[] = [
  floor(-400, -300, 400, 900),
  solid('frame', wall(FRAME, 5, -10, 400)),
  solid('loop', LOOP),
  solid('bridge', BRIDGE),
  solid('upper', { is: 'floor', z: 60, outline: UPPER }),
  flipper('left', -90, 60, 1),
  flipper('right', 90, 60, -1),
]

interface Shot {
  readonly balls: readonly BallState[]
  readonly seconds: number
  /** What must be true at the end. */
  readonly end?: (ball: Ball) => boolean
  readonly press?: boolean
}
const flat = (speed: number, angle: number): XYZ => [Math.cos(angle) * speed, Math.sin(angle) * speed, 0]
const UP = Math.PI / 2

const CASES: Record<string, (d: Dice) => Shot> = {
  'a slow ball goes up and rolls back out': (d) => ({
    balls: [state([-120 + d.between(-9, 9), 235, R], [d.between(-0.1, 0.1), d.between(0.4, 1.15), 0])],
    seconds: 3,
    end: ({ y }) => y < 235,
  }),
  'a fast ball goes through the whole loop': (d) => ({
    balls: [state([-120 + d.between(-8, 8), 235, R], flat(d.between(2.6, 7), UP + d.between(-0.05, 0.05)))],
    // One that hits the bridge from below goes slowly around the bend, and needs more than 2 seconds.
    seconds: 3,
    end: ({ x, y }) => x > -60 || y < 260,
  }),
  'shots from the flippers at both mouths': (d) => {
    const from: XYZ = [d.between(-80, 80), 130, R]
    const [x, y] = d.pick([[-120, 260], [120, 300]] as const) // prettier-ignore
    return {
      balls: [state(from, flat(d.between(0.5, 14), Math.atan2(y - from[1], x + d.between(-40, 40) - from[0])))],
      seconds: 0.4,
    }
  },
  'a ball rolls off the upper floor and lands': (d) => ({
    balls: [
      state([d.between(190, 265), d.between(502, 540), 60 + R], flat(0.15 + 3 * d.next() ** 2, -UP + d.between(-0.6, 0.6))),
    ],
    seconds: 1,
    end: ({ y, z }) => z < 16 || y > 450,
  }),
  'a ball flies off the end of the bridge': (d) => ({
    balls: [
      state(
        [d.between(-180, -150), 500 + d.between(-9, 9), 120 + R],
        flat(0.3 + 5 * d.next() ** 2, Math.PI + d.between(-0.1, 0.1)),
      ),
    ],
    seconds: 0.7,
  }),
  'balls on the bridge, on the loop, and below both': (d) => ({
    balls: [
      state([d.between(-60, -20), 500 + d.between(-5, 5), 120.01 + R], flat(d.between(0.3, 3), d.pick([0, Math.PI]))),
      state([d.between(-5, 5), d.between(455, 480), HIGH + 0.01 + R], flat(d.between(0.3, 2), d.pick([UP, -UP]))),
      state([d.between(-60, 60), d.between(460, 530), R], flat(d.between(0.3, 3), d.between(0, 7))),
    ],
    seconds: 0.5,
  }),
  'balls wait in the mouth and one hits them': (d) => {
    const row = [0, 1, 2].map((i) => state([-120 + (i % 2 ? 9 : -9), 215 - i * 24, R]))
    const angle = UP + d.between(-0.5, 0.5)
    return {
      balls: [...row, state([-120 - Math.cos(angle) * 60, 165 - Math.sin(angle) * 60, R], flat(d.between(3, 14), angle))],
      seconds: 0.4,
    }
  },
  'hard shots at edges and joints from all sides': (d) => {
    const path = (d.pick([LOOP, BRIDGE]) as Extract<Shape, { path: readonly XYZ[] }>).path
    const i = d.pick(path.slice(1).map((_, k) => k))
    const [a, b, share] = [path[i]!, path[i + 1]!, d.pick([0, 0.01, d.next()])]
    const goal = a.map((from, k) => from + (b[k]! - from) * share + d.between(-26, 26)) as unknown as XYZ
    const [way, far] = [d.direction(), d.between(45, 110)]
    return {
      balls: [state(goal.map((to, k) => to - way[k]! * far) as unknown as XYZ, way.map((x) => x * 14.9) as unknown as XYZ)],
      seconds: 0.05,
    }
  },
  'a flipper shoots at the ramps': (d) => ({
    balls: [state([d.pick([-1, 1]) * d.between(20, 70), 84, R], [0, d.between(-1, 0), 0])],
    seconds: 1,
    press: true,
  }),
}

for (const [name, make] of Object.entries(CASES)) {
  test(`${name}`, () => {
    const d = dice(Object.keys(CASES).indexOf(name) + 60)
    const physics = open(TABLE, SLOPE, 4)
    const faults: string[] = []
    let count = 0
    for (let i = 0; i < SHOTS; i++) {
      const shot = make(d)
      while (physics.balls.length > 0) physics.remove(physics.balls[0]!.id)
      for (const id of ['left', 'right']) physics.power(id, false)
      for (let k = 0; shot.press && k < 60; k++) physics.step()
      if (!shot.balls.every(({ at }) => physics.room(at, R) >= 0)) continue
      const fault = fire(physics, shot, d)
      if (fault) faults.push(`shot ${i}: ${fault}`)
      count++
    }
    assert.deepEqual(faults.slice(0, 6), [], `${faults.length} of ${count} shots`)
    assert.ok(count > SHOTS * 0.3, `only ${count} shots`)
  })
}

function fire(physics: World, shot: Shot, d: Dice): string | undefined {
  for (const ball of shot.balls) physics.add(ball)
  const watch = new Watch(physics)
  const energyAtStart = energyOf(physics)
  const pressAt = Math.floor(d.between(0, 12))
  for (let k = 0; k < shot.seconds / STEP; k++) {
    if (shot.press && k === pressAt) for (const id of ['left', 'right']) physics.power(id, true, d.between(0, 0.999) * STEP)
    const fault = watch.step()
    if (fault) return `step ${k}: ${fault}`
    if (physics.strained) return `step ${k}: the solver gave up`
    // Nothing here kicks a ball, so all balls together may never get faster.
    if (!shot.press && energyOf(physics) > energyAtStart + 0.005) return `step ${k}: energy from nothing`
  }
  const wrong = shot.end && physics.balls.find((ball) => !shot.end!(ball))
  return wrong ? `it ends at ${wrong.x.toFixed(0)}, ${wrong.y.toFixed(0)}, ${wrong.z.toFixed(0)}` : undefined
}
