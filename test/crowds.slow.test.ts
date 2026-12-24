// Three to six balls jam while something moves: in a V, in a lane in front of a plunger, in the cradle of a flipper, and at a moving
// target. When the way opens, no hidden pressure may throw the balls: their energy may not grow. LONG=1 plays 300 jams of each kind.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World, Shape, Solid, XY } from '../src/index.ts'
import { dice, energyOf, flipper, open, R, SLOPE, solid, state, STEP, wall } from './support.ts'
import { MOST_STRAINED, Watch, watchFor } from '../src/testing/watch.ts'

const JAMS = process.env['LONG'] ? 300 : 12
type Dice = ReturnType<typeof dice>

interface Jam {
  readonly solids: readonly Solid[]
  /** The balls fall in here: middle, lowest place, and half of the width. */ readonly x: number
  readonly y: number
  readonly half: number
  /** What is taken away at the end. */ readonly gate: string
  /** Called at each step: moves and presses at random. */ readonly act: (physics: World, step: number, d: Dice) => void
}

const plate = (z: number): Shape => ({ is: 'floor', z, outline: [[-300, -900], [300, -900], [300, 700], [-300, 700]] }) // prettier-ignore
const line = (path: readonly XY[], r = 2): Shape => wall(path, r)
/** Moves a solid with a speed that changes at random, between two ends. */
function wander(id: string, low: number, high: number, most: number): Jam['act'] {
  let speed = 0
  return (physics, step, d) => {
    if (step % 12 === 0) speed = d.between(-most, most) * 1000 * STEP
    physics.aim(id, Math.min(high, Math.max(low, physics.moved(id) + speed)))
  }
}

const KINDS: Record<string, (d: Dice) => Jam> = {
  'in a V with a pusher': (d) => {
    const [a, b] = [d.between(0.35, 1.1), d.between(0.35, 1.1)]
    const sides = line([[-250 * Math.cos(a), 250 * Math.sin(a)], [0, 0], [250 * Math.cos(b), 250 * Math.sin(b)]]) // prettier-ignore
    const pusher = solid('pusher', line([[0, 0], [0, 1]], 6), { motion: { is: 'slide', along: [1, 0, 0] } }) // prettier-ignore
    const lifted = { ...pusher, shapes: [line([[0, 60], [0, 61]], 6)] } // prettier-ignore
    return { solids: [solid('gate', sides), lifted], x: 0, y: 95, half: 50, gate: 'gate', act: wander('pusher', -30, 30, 1.5) }
  },
  'in a lane with a plunger': (d) => {
    const half = d.pick([14.5, 20, 25.7, 27.2, 31])
    const sides = [-1, 1].map((side) =>
      solid(
        `side${side}`,
        line([
          [side * (half + 2), 0],
          [side * (half + 2), 650],
        ]),
      ),
    )
    const plunger = solid('plunger', line([[-half + 3, -30], [half - 3, -30]], 2), { motion: { is: 'slide', along: [0, 1, 0] } }) // prettier-ignore
    const gate = solid(
      'gate',
      line([
        [-half, 0],
        [half, 0],
      ]),
    )
    return {
      solids: [...sides, gate, plunger],
      x: 0,
      y: 2 + R + 1,
      half: half - R,
      gate: 'gate',
      act: wander('plunger', 0, 29, 1),
    }
  },
  'on a raised flipper': (d) => {
    const lane = solid('gate', line([[-180, 102], [-5, 7]], 5)) // prettier-ignore
    const bat = flipper('bat', 0, 0, 1, { tipWeight: d.pick([0.1, 0.2, 1]), tipSpeed: { up: d.between(4, 11), down: 3 } })
    const act: Jam['act'] = (physics, step, dd) => {
      if (step === 0) physics.power('bat', true)
      else if (step > 140 && step % 10 === 0 && dd.next() < 0.5) physics.power('bat', dd.next() < 0.5)
    }
    return { solids: [lane, bat], x: 0, y: 85, half: 40, gate: 'gate', act }
  },
  'at a moving target': (d) => {
    const gap = d.between(26, 56)
    const sides = [-1, 1].map((side) =>
      solid(
        `side${side}`,
        line([
          [side * 62, -100],
          [side * 62, 600],
        ]),
      ),
    )
    const fixed = solid('gate', [
      line([
        [-60, 50],
        [-gap / 2 - 2, 50],
      ]),
      line([
        [gap / 2 + 2, 50],
        [60, 50 + d.between(0, 20)],
      ]),
    ])
    const target = solid('target', line([[-gap / 2 + 4, 50], [gap / 2 - 4, 50]]), { motion: { is: 'slide', along: [0, 1, 0] } }) // prettier-ignore
    return { solids: [...sides, fixed, target], x: 0, y: 100, half: 45, gate: 'gate', act: wander('target', -20, 12, 3) }
  },
}

for (const [kind, make] of Object.entries(KINDS)) {
  test(`balls jam ${kind}`, () => {
    const faults: string[] = []
    for (let i = 0; i < JAMS; i++) {
      const d = dice(500 + i)
      const jam = make(d)
      const material = { grip: d.pick([0, 0.1, 0.3]), bounce: d.pick([0.2, 0.5, 0.8]) }
      // The glass is so low that balls cannot lie on each other.
      const solids = [...jam.solids.map((one) => ({ ...one, ...material })), solid('floor', plate(0)), solid('glass', plate(38))]
      const physics = open(solids, SLOPE, 6)
      const wanted = d.pick([3, 4, 5, 6])
      for (let k = 0; k < 400 && physics.balls.length < wanted; k++) {
        const [x, y] = [jam.x + d.between(-jam.half, jam.half), jam.y + d.between(0, 60 + k)]
        const isFree = physics.balls.every((ball) => Math.hypot(ball.x - x, ball.y - y) > 2 * R + 0.2)
        if (isFree && physics.room([x, y, R + 0.1], R) > 0.05)
          physics.add(state([x, y, R + 0.1], [d.between(-0.7, 0.7), d.between(-0.7, 0.7), 0]))
      }
      assert.ok(physics.balls.length >= 3, `jam ${i} has only ${physics.balls.length} balls`)
      const watch = new Watch(physics, solids)
      const fault = watchFor(watch, 3, (step) => jam.act(physics, step, d))
      if (fault) faults.push(`jam ${i}: ${fault}`)
      if (watch.strained > MOST_STRAINED) faults.push(`jam ${i}: the solver gave up ${watch.strained} times`)
      for (let k = 0; k < 240; k++) physics.step()
      physics.remove(jam.gate)
      const before = energyOf(physics)
      let most = before
      for (let k = 0; k < 240; k++) {
        physics.step()
        most = Math.max(most, energyOf(physics))
      }
      // 0.02 = one resting ball gets a speed of 0.2 m/s from nothing.
      if (most > before + 0.02)
        faults.push(`jam ${i}: energy from nothing, one ball would get ${Math.sqrt(2 * (most - before)).toFixed(2)} m/s`)
      physics.free()
    }
    assert.deepEqual(faults.slice(0, 6), [], `${faults.length} of ${JAMS} jams`)
  })
}
