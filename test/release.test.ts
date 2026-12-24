// Something presses balls against a wall and then goes back. Nothing pulls and nothing springs, so the balls must stay where they are.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { XYZ } from '../src/index.ts'
import { floor, open, R, solid, state, STEP, STILL, wall } from './support.ts'

/** Faster than this, a ball was pulled along or thrown, in m/s. */
const STAYS = 0.3
const FACE = 5

interface Squeeze {
  readonly balls: number
  /** The row of balls is not quite straight, in degrees. */ readonly lean: number
  /** mm in each step. */ readonly press: number
  readonly back: number
  readonly gravity: XYZ
  readonly grip: number
}

/** The highest speed of a ball after the solid starts to go back. */
function release({ balls, lean, press, back, gravity, grip }: Squeeze): number {
  const upright = wall([[0, -200], [0, 200]], FACE, -50, 90) // prettier-ignore
  const rad = (lean * Math.PI) / 180
  const places = Array.from({ length: balls }, (_, i): XYZ => [-FACE - R - 0.01 - i * (2 * R * Math.cos(rad) + 0.01), i % 2 ? 2 * R * Math.sin(rad) : 0, R]) // prettier-ignore
  const ram = wall([[places.at(-1)![0] - R - FACE - 0.01, -200], [places.at(-1)![0] - R - FACE - 0.01, 200]], FACE, -50, 90) // prettier-ignore
  const physics = open(
    [floor(), solid('wall', upright, { grip }), solid('ram', ram, { grip, motion: { is: 'slide', along: [1, 0, 0] } })],
    gravity,
    balls,
  )
  for (const at of places) physics.add(state(at))
  const move = (way: number): number => {
    physics.aim('ram', physics.moved('ram') + way)
    physics.step()
    return Math.max(...physics.balls.map(({ vx, vy }) => Math.hypot(vx, vy)))
  }
  for (let k = 0; k < 30; k++) move(press)
  const before = Math.max(...physics.balls.map(({ vx, vy }) => Math.hypot(vx, vy)))
  let fastest = 0
  for (let k = 0; k < 0.3 / STEP; k++) fastest = Math.max(fastest, move(-back))
  physics.free()
  return before > STAYS ? 0 : fastest
}

test('a solid that goes back after a squeeze does not pull the balls along', () => {
  const faults: string[] = []
  for (const balls of [1, 2, 3, 4])
    for (const lean of [0, 6, 28])
      for (const press of [0.003, 0.3, 17])
        for (const back of [0.01, 1, 20])
          for (const [gravity, grip] of [
            [STILL, 0],
            [[0, 0, -9.81], 0.2],
          ] as const) {
            // prettier-ignore
            const speed = release({ balls, lean, press, back, gravity, grip })
            if (speed > STAYS)
              faults.push(`${balls} balls, lean ${lean}, press ${press}, back ${back}, grip ${grip}: ${speed.toFixed(1)} m/s`)
          }
  assert.deepEqual(faults.slice(0, 5), [], `${faults.length} squeezes`)
})

/** The turning gate starts wide open and stands beside a wall. A ball between them is held only if both have enough grip. */
interface Gate {
  readonly from: number
  readonly bounce: number
  readonly grip: number
  /** Degrees in each step. */ readonly close: number
  readonly back: number
  /** Steps that the gate presses in vain. */ readonly wait: number
  readonly gravity: XYZ
}

/** How much faster the ball gets while the gate goes back, in m/s. Undefined: the ball slipped away before. */
function openGate({ from, bounce, grip, close, back, wait, gravity }: Gate): number | undefined {
  const motion = { is: 'turn', at: [-60, -65, 0] } as const
  const physics = open(
    [
      floor(),
      solid('wall', wall([[-43, -55], [43, 55]], 2, 0, 50), { bounce, grip }), // prettier-ignore
      solid('gate', wall([[-60, -65], [-173, 0]], 2, 0, 50), { bounce, grip, motion }), // prettier-ignore
    ],
    gravity,
  )
  physics.add(state([-27 + from * 0.62, 4 + from * 0.79, R + 0.01]))
  // Each step makes new balls, so the ball must be looked up each time.
  const speed = (): number => Math.hypot(physics.balls[0]!.vx, physics.balls[0]!.vy)
  const turn = (degrees: number): void => {
    physics.aim('gate', physics.moved('gate') + degrees)
    physics.step()
  }
  let waited = 0
  for (let k = 0; k * close < 90 && waited < wait; k++) {
    turn(-close)
    if (physics.blocked('gate')) waited++
  }
  const before = speed()
  let fastest = before
  for (let k = 0; k < 8; k++) {
    turn(back)
    fastest = Math.max(fastest, speed())
  }
  physics.free()
  return waited === wait ? fastest - before : undefined
}

test('a gate that turns back after it pressed a ball against a wall gives it no speed', () => {
  const faults: string[] = []
  let pressed = 0
  for (const from of [-15, 0, 15])
    for (const [bounce, grip] of [
      [0.2, 0.1],
      [0.5, 0.2],
      [0.5, 0.5],
    ] as const)
      // prettier-ignore
      for (const close of [0.6, 1.4])
        for (const back of [0.2, 1, 3.6, 5])
          for (const wait of [1, 3, 8, 20])
            for (const gravity of [[0, 0, -9.81], [0.74, 0.6, -9.76]] as const) { // prettier-ignore
              const gate = { from, bounce, grip, close, back, wait, gravity }
              const more = openGate(gate)
              if (more === undefined) continue
              pressed++
              if (more > 0.15) faults.push(`${JSON.stringify(gate)}: ${more.toFixed(2)} m/s`)
            }
  assert.ok(pressed > 100, `the gate held the ball only ${pressed} times`)
  assert.deepEqual(faults.slice(0, 5), [], `${faults.length} of ${pressed} gates`)
})
