// `Stuck` finds a ball that stays where it is, and leaves the others alone.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { World } from '../src/index.ts'
import { Stuck, type StuckOptions, Watch } from '../src/testing.ts'
import { floor, open, R, SLOPE, solid, state, wall } from './support.ts'

/** What it says about one ball in these seconds, and after how many of them. */
function lookFor(world: World, seconds: number, options?: StuckOptions): [string, number] | undefined {
  const stuck = new Stuck(world, options)
  for (let step = 1; step <= seconds * 240; step++) {
    world.step()
    const fault = stuck.look()
    if (fault) return [fault, step / 240]
  }
  return undefined
}
/** A ball rolls down between two walls that come together. */
const wedge = (): World => {
  const world = open(
    [
      floor(),
      solid(
        'wedge',
        wall([
          [-60, 200],
          [0, 0],
          [60, 200],
        ]),
      ),
    ],
    SLOPE,
  )
  world.add(state([0, 180, R]))
  return world
}

test('a ball in a corner is stuck, and the text says where, for how long, and at what', () => {
  const [fault, seconds] = lookFor(wedge(), 20)!
  assert.match(fault, /^ball 1 has been at -?0\.0, \d+\.\d, 13\.5 for 10\.0 s, and touches floor, wedge$/)
  assert.ok(seconds > 10 && seconds < 12, `after ${seconds} s`)
  assert.ok(lookFor(wedge(), 5, { seconds: 2 }))
})

test('a judge says so if it gets no world, or an option that it does not know', () => {
  const world = open()
  for (const Judge of [Stuck, Watch] as (new (...given: unknown[]) => unknown)[]) {
    for (const given of [[], [null], [{}], [world, null], [world, 5], [world, { mayrest: true }], [world, { deeep: 1 }]])
      assert.throws(
        () => new Judge(...given),
        /^PinertiaError: (Stuck|Watch): [^]*Fix: /,
        `${Judge.name}: ${JSON.stringify(given[1])}`,
      )
    new Judge(world, {})
  }
  assert.throws(() => new Stuck(world, { seconds: NaN }), /"seconds" is NaN[^]*Fix: /)
  assert.throws(() => new Watch(world, { deep: NaN }), /"deep" is NaN[^]*Fix: /)
})

test('a ball that may rest, is held, or goes slowly is not stuck', () => {
  assert.equal(lookFor(wedge(), 20, { mayRest: ({ y }) => y < 100 }), undefined)
  const held = wedge()
  held.hold(1, true)
  assert.equal(lookFor(held, 20), undefined)
  const slow = open([floor()], [0, 0, -9.81])
  slow.add(state([0, 0, R], [0.0015, 0, 0], [0, 6.366, 0]))
  assert.equal(lookFor(slow, 20), undefined)
})

test('a ball that a slide only shakes is stuck, and one that rides on a lift is not', () => {
  const play = (goal: (time: number, now: number) => number): [string | undefined, number] => {
    const plate = solid('plate', { is: 'floor', z: 0, outline: [[-60, -60], [60, -60], [60, 60], [-60, 60]] }, { motion: { is: 'slide', along: [0, 0, 1] } }) // prettier-ignore
    const world = open([plate], [0, 0, -9.81])
    world.add(state([0, 0, R]))
    const [stuck, watch] = [new Stuck(world, { seconds: 2 }), new Watch(world)]
    let fast = 0
    for (let step = 0; step < 4 * 240; step++) {
      world.aim('plate', goal(step / 240, world.moved('plate')))
      assert.equal(watch.step(), undefined)
      fast = Math.max(fast, Math.abs(world.balls[0]!.vz))
      const fault = stuck.look()
      if (fault) return [fault, fast]
    }
    return [undefined, fast]
  }
  // It starts at once again and again, and each time that is a hit.
  const [fault, fast] = play((time) => (Math.floor(time * 10) % 2 ? 1 : 0))
  assert.match(fault!, /^ball 1 has been at /)
  assert.ok(fast > 0.2, `it hops with ${fast} m/s`)
  assert.equal(play((time) => 10 * time)[0], undefined)
})

test('the time begins again when the ball had moved, and a ball that is gone is forgotten', () => {
  const world = wedge()
  const stuck = new Stuck(world, { seconds: 1 })
  const waits = (steps: number): string | undefined => {
    let fault: string | undefined
    for (let i = 0; i < steps; i++) {
      world.step()
      fault ??= stuck.look()
    }
    return fault
  }
  const rest = 1000
  waits(rest)
  world.place(1, state([0, 180, R]))
  assert.equal(waits(200), undefined)
  world.remove(1)
  assert.equal(waits(500), undefined)
})
