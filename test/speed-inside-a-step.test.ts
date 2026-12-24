// A ball at rest gets its speed in the middle of a step, right in front of something thin. Each search for the next contact must count that speed.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { BallState, Hit, Mm, World, Sensor, Solid } from '../src/index.ts'
import { dice, happened, open, R, sensor, solid, state, STEP, STILL, wall } from './support.ts'
import { Watch, watchFor } from '../src/testing/watch.ts'

const SHOTS = 40
const Z = 20
const STEPS = 12
type Dice = ReturnType<typeof dice>

/** Everything that pushes the resting ball at (0, 0) to the right. */
interface Pusher {
  readonly balls?: readonly BallState[]
  readonly solids?: readonly (Solid | Sensor)[]
  readonly before?: (physics: World, step: number) => void
}
const upright = (x: Mm, r: Mm): Solid['shapes'][number] => wall([[x, -150], [x, 150]], r, 0, 60) // prettier-ignore
/** The way of a ball in a part of the next step, so that it arrives at any moment of it. */
const wayIn = (d: Dice, speed: number): Mm => d.next() * speed * 1000 * STEP

const PUSHERS: Readonly<Record<string, (d: Dice, speed: number) => Pusher>> = {
  'another ball': (d, speed) => ({ balls: [state([-2 * R - 0.001 - wayIn(d, speed), 0, Z], [speed, 0, 0])] }),
  'a ball through a ball': (d, speed) => ({
    balls: [state([-4 * R - 0.02 - wayIn(d, speed), 0, Z], [speed, 0, 0]), state([-2 * R - 0.01, 0, Z])],
  }),
  'a ball from a slingshot': (d, speed) => {
    const x = -2 * R - 0.01 - 0.7 * wayIn(d, speed)
    const kicker = solid('kicker', upright(x - R - 1.001 - 0.3 * wayIn(d, 3), 1), { decide: () => speed })
    return { balls: [state([x, 0, Z], [-3, 0, 0])], solids: [kicker] }
  },
  'a flipper': (d) => {
    const x = -R - 9 - d.pick([0.01, 0.5, 5])
    const bat = wall([[x, 55], [x, -17]], 9, 5, 30) // prettier-ignore
    // It stops before the rail. A bat that squeezes the ball there also gives it a last push after it has left (`letGo`), and `Watch` cannot see why it turns.
    const motion = { is: 'hinge', at: [x, 55, 0], axis: [0, 0, 1], stops: [0, 25], tipSpeed: { up: 12, down: 4 }, tipWeight: 0.2 } as const // prettier-ignore
    const after = d.next() * STEP
    return { solids: [solid('bat', bat, { motion })], before: (physics, step) => step === 0 && physics.power('bat', true, after) }
  },
  'a wall that the game moves': (_, speed) => {
    const ram = solid('ram', wall([[-R - 1.001, -20], [-R - 1.001, 20]], 1, 0, 60), { motion: { is: 'slide', along: [1, 0, 0] } }) // prettier-ignore
    return {
      solids: [ram],
      before: (physics, step) => step === 0 && physics.aim('ram', Math.min(speed, 11) * 1000 * STEP),
    }
  },
}

const closedFromRight = ({ away }: Hit): 'pass' | 'bounce' => (away[0] < 0 ? 'pass' : 'bounce')
/** What stands with its near side at x, right in front of the ball. */
const THINGS: Readonly<Record<string, (x: Mm) => readonly (Solid | Sensor)[]>> = {
  'a thin wall': (x) => [solid('thing', upright(x + 1, 1))],
  'a bumper': (x) => [solid('thing', upright(x + 1, 1), { decide: () => 7 })],
  'a wall that can move': (x) => [solid('thing', upright(x + 1, 1), { motion: { is: 'slide', along: [1, 0, 0] } })],
  'a thin sensor': (x) => [sensor('thing', upright(x - R + 1.02, 1))],
  'a gate with a rail behind it': (x) => [
    solid('thing', upright(x + 1, 1), { decide: closedFromRight }),
    solid('rail', upright(x + 2 + 2 * R + 3.3, 3), { bounce: 0.8 }),
  ],
}

for (const [who, pusher] of Object.entries(PUSHERS)) {
  test(`a resting ball that gets its speed from ${who} misses nothing`, () => {
    const d = dice(7)
    for (const [what, thing] of Object.entries(THINGS)) {
      for (let shot = 0; shot < SHOTS; shot++) {
        const [speed, room] = [d.between(1, 24), d.pick([0.001, 0.02, 0.1, 0.5, 2, 8])]
        const { balls = [], solids = [], before } = pusher(d, speed)
        const all = [...solids, ...thing(R + room)]
        const physics = open(all, STILL, 3)
        const ball = physics.add(state([0, 0, Z]))
        for (const other of balls) physics.add(other)
        const hits: ReturnType<typeof happened>[number][] = []
        const name = `${what}, shot ${shot}, ${speed.toFixed(1)} m/s, room ${room}`
        const fault = watchFor(new Watch(physics, all), STEPS * STEP, (step) => {
          hits.push(...happened(physics))
          before?.(physics, step)
        })
        hits.push(...happened(physics))
        assert.equal(fault, undefined, name)
        const met = hits.filter((hit) => hit.ball === ball && hit.solid === 'thing')
        assert.ok(met.length > 0, `${name}: nothing was met`)
        if (what.startsWith('a gate')) assert.ok(met[0]!.what === 'pass', `${name}: the open gate did not let it through`)
      }
    }
  })
}
