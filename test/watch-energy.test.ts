// The judge (watch.ts) tells a ball that gets energy from nothing. And it says nothing if a moving solid, a kick, another ball, or the game itself gave it.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld, type Solid, type World } from '../src/index.ts'
import { insideStep } from '../src/testing/inside-step.ts'
import { Watch } from '../src/testing/watch.ts'
import type { RunningWorld } from '../src/world/running-world.ts'
import { floor, open, R, SLOPE, solid, wall } from './support.ts'

const bar = solid('bar', wall([[-100, 0], [100, 0]], 10)) // prettier-ignore
/** The ball lies on it, at rest. */
const START = { at: [0, R + 10, R] } as const

/** The first fault in half a second. `before` is what the game does before a step, and `wrong` what the solver does wrong in it. */
function play(solids: readonly Solid[], before: (world: World, step: number) => void, wrong = (_: World, _step: number) => {}) {
  const world = open([floor(), ...solids], SLOPE, 2)
  world.add(START)
  let step = 0
  const watch = new Watch(world, {
    inside: (one) => {
      const moments = insideStep(one)
      wrong(one, step)
      return moments
    },
  })
  for (; step < 120; step++) {
    before(world, step)
    const fault = watch.step()
    if (fault) return fault
  }
  return undefined
}
const nothing = (): void => {}

test('a solver that throws a resting ball up is told, and one that does not is right', () => {
  const thrown = (speed: number) =>
    play([bar], nothing, (world, step) => {
      if (step === 60) (world as RunningWorld)['solver'].balls[0]!.vy += speed
    })
  assert.match(thrown(0.2)!, /^ball 1 got 0\.0\d+ J\/kg of energy from nothing$/)
  assert.equal(thrown(0), undefined)
})

test('it also tells one that is thrown up, or that spins faster, in a 2D world', () => {
  const thrown = (up: number, spin: number): string | undefined => {
    const world = createWorld({ gravity: [0, -9.81] })
    world.put({ id: 'bar', shapes: [{ is: 'wall', path: [[-100, 0], [100, 0]], thick: 20 }], bounce: 0.5, grip: 0.2 }) // prettier-ignore
    world.add({ at: [0, R + 10], velocity: [0, 0] })
    let step = 0
    const watch = new Watch(world, {
      inside: (one) => {
        const moments = insideStep(one)
        const ball = (one as unknown as { world: RunningWorld }).world['solver'].balls[0]!
        if (step === 60) ball.vy += up
        if (step === 60) ball.wz += spin
        return moments
      },
    })
    for (; step < 120; step++) {
      const fault = watch.step()
      if (fault) return fault
    }
    return undefined
  }
  assert.match(thrown(0.2, 0)!, /^ball 1 got 0\.0\d+ J\/kg of energy from nothing$/)
  assert.match(thrown(0, 20)!, /^ball 1 got 0\.0\d+ J\/kg of energy from nothing$/)
  assert.equal(thrown(0, 0), undefined)
})

test('a ball that slowly creeps up is told', () => {
  const fault = play([bar], nothing, (world) => {
    ;(world as RunningWorld)['solver'].balls[0]!.vy = 0.02
  })
  assert.match(fault!, /from nothing$/)
})

const kicker = { ...bar, id: 'kicker', kick: { speed: 2, above: 0.05 } } as Solid
const REASONS: Record<string, readonly [solids: readonly Solid[], act: (world: World, step: number) => void]> = {
  'a push': [[bar], (world, step) => step === 60 && world.push(1, [0, 1, 0])],
  'a force': [[bar], (world) => (world.force = () => [0, 3, 0])],
  'a place': [[bar], (world, step) => step === 60 && world.place(1, { at: [0, 90, R] })],
  'another gravity': [[bar], (world, step) => step === 60 && (world.gravity = [0, 2, -9.8])],
  'its own gravity': [[bar], (world, step) => step === 60 && world.change(1, { gravity: [0, 2, -9.8] })],
  'a solid that moves': [
    [{ ...bar, motion: { is: 'carried', at: [0, 0, 0] } }],
    (world, step) => world.carry('bar', { at: [0, step / 4], angle: 0 }),
  ],
  'another ball': [[bar], (world, step) => step === 60 && world.add({ at: [40, R + 10, R], velocity: [-2, 0, 0] })],
  'a kick': [[kicker], (world, step) => step === 60 && world.place(1, { at: [0, 30, R], velocity: [0, -0.5, 0] })],
}
for (const [reason, [solids, act]] of Object.entries(REASONS))
  test(`energy from ${reason} is no fault`, () => {
    let fastest = 0
    const fault = play(solids, (world, step) => {
      act(world, step)
      fastest = Math.max(fastest, ...world.balls.map(({ vx, vy }) => Math.hypot(vx, vy)))
    })
    assert.equal(fault, undefined)
    assert.ok(fastest > 0.05, `it does get some: ${fastest} m/s`)
  })
