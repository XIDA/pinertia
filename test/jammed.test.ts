// A cross that turns jams a ball at a round wall. No answer exists then: each round of the joint solve pushes as hard as the last one.
// The leap of the joint solve may not go far along that way, or a slow cross throws the balls up.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World, Shape, XYZ } from '../src/index.ts'
import { dice, floor, open, R, solid, state, STEP, wall } from './support.ts'

const MANY = process.env['LONG'] ? 10 : 1
/** In one step, a solid gives a ball at most its own speed and the bounce, which is less than 2 times. The rest is for wedges. */
const MOST_GAIN = 2.5
/**
 * Sometimes a room jams so that the joint solve ends far from an answer, and a ball gets more. Of the rooms 0 to 19,999, 39 got over MOST_GAIN, the
 * worst one with 4.3 times. In 0.11.0, it was 31 rooms, and 4.0 times.
 */
const ROOMS_OVER = 1 / 100
const MOST_IN_A_ROOM = 5
/** Here a leap without a limit gives a ball more than 10,000 times the speed of the cross. That happens in 1 of 200 rooms, and in none of the first 460. */
const WILD_ROOMS = [905, 1041, 2107]
const GRAVITY: XYZ = [0, -1.2, -9.7]

interface Room {
  readonly room: number
  readonly arm: number
  readonly thick: number
  readonly grip: number
  readonly bounce: number
}

function openRoom({ room, arm, thick, grip, bounce }: Room): World {
  const cross: Shape[] = [
    wall([[-arm, 0], [arm, 0]], thick, 0, 60), // prettier-ignore
    wall([[0, -arm], [0, arm]], thick, 0, 60), // prettier-ignore
  ]
  const ring: Shape = { is: 'arc', at: [0, 0], radius: room, start: 0, sweep: 360, thick: 12, bottom: 0, top: 60 }
  const solids = [
    { ...floor(), bounce: 0, grip: 0.2 },
    solid('room', ring, { bounce, grip }),
    solid('cross', cross, { bounce, grip, motion: { is: 'turn', at: [0, 0, 0] } }),
  ]
  return open(solids, GRAVITY, 3)
}

/** Turns the cross for some steps. Returns the most speed that a ball got in one step, as a share of the speed of the tips. */
function mostGain(physics: World, { arm, thick }: Room, steps: number, turnAt: (step: number) => number): number {
  const speeds = (): number[] => physics.balls.map(({ vx, vy, vz }) => Math.hypot(vx, vy, vz))
  let before = speeds()
  let most = 0
  for (let k = 0; k < steps; k++) {
    const turn = turnAt(k)
    physics.aim('cross', physics.moved('cross') + turn * STEP)
    physics.step()
    const now = speeds()
    const tip = ((Math.abs(turn) * Math.PI) / 180) * (arm + thick) * 0.001
    most = Math.max(most, ...now.map((speed, i) => (speed - before[i]!) / tip))
    before = now
  }
  return most
}

test('a cross that jams a ball at a round wall does not shoot it away', () => {
  const room: Room = { room: 103.5, arm: 69.5, thick: 5.3, grip: 0.6, bounce: 0.3 }
  const physics = openRoom(room)
  for (let k = 0; k < 5; k++) {
    physics.aim('cross', k * -9)
    physics.step()
  }
  const start = physics.save()
  const d = dice(84)
  let worst = 0
  for (let k = 0; k < 200 * MANY; k++) {
    physics.load(start)
    const at: XYZ = [-53.5 + d.between(-3, 3), 61.5 + d.between(-3, 3), R]
    if (!physics.isFree(at, R)) continue
    physics.add(state(at, [0.58 + d.between(-0.3, 0.3), 0.29 + d.between(-0.3, 0.3), 0]))
    worst = Math.max(
      worst,
      mostGain(physics, room, 12, () => -800),
    )
  }
  assert.ok(worst < MOST_GAIN, `a ball got ${worst.toFixed(1)} times the speed of the cross`)
})

test('a cross that stirs a room of balls gives none of them more than its own speed and the bounce', () => {
  const over: string[] = []
  const rooms = [...Array(25 * MANY).keys(), ...WILD_ROOMS]
  for (const k of rooms) {
    const d = dice(k)
    const inside = d.between(74, 104)
    const thick = d.between(1, 6)
    const room: Room = {
      room: inside + 6,
      arm: inside - 2 * R - d.between(-2, 6),
      thick,
      grip: d.pick([0.6, 1]),
      bounce: d.pick([0.3, 0.6, 0.9]),
    }
    const physics = openRoom(room)
    for (let ball = 0; ball < 3; ball++) {
      const [angle, far] = [d.between(0, 2 * Math.PI), inside - R - d.between(0.01, 30)]
      const at: XYZ = [far * Math.cos(angle), far * Math.sin(angle), R]
      if (physics.isFree(at, R)) physics.add(state(at, [d.between(-1, 1), d.between(-1, 1), 0]))
    }
    const fast = d.pick([800, 4000])
    let turn = fast
    const gain = mostGain(physics, room, 400, (step) => (step % 90 ? turn : (turn = fast * d.pick([-1, 1, 0.3]))))
    const say = `room ${k}: a ball got ${gain.toFixed(1)} times the speed of the cross`
    assert.ok(gain < MOST_IN_A_ROOM, say)
    if (gain >= MOST_GAIN) over.push(say)
  }
  assert.ok(over.length <= rooms.length * ROOMS_OVER, over.join('\n'))
})
