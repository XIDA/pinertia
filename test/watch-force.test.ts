// The judge and a `force` of the game: a press cuts the step in two, and in the second piece gravity and the force work again.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Ball2D, World, World2D, XY, XYZ } from '../src/index.ts'
import { flipper, floor, open, R, SLOPE, state, STEP } from './support.ts'
import { createWorld } from '../src/index.ts'
import { Watch } from '../src/testing/watch.ts'

const solids = [floor(), flipper('bat', 0, 0, 1)]
/** Against the slope, about as strong as most of gravity, in m/s². */
const PUSH: XYZ = [0, 8.86, 0]

/** A ball flies far from everything, and in the step the flipper gets a press after this share. */
function judge(share: number, force: () => XYZ | null): string | undefined {
  const physics = open(solids, SLOPE)
  physics.add(state([300, 600, R + 5], [-0.6, 0.5, 0]))
  physics.force = force
  const watch = new Watch(physics)
  physics.power('bat', true, share * STEP)
  return watch.step()
}

test('a force that the game gives a ball is a reason to turn, wherever a press cuts the step', () => {
  for (const share of [0.03, 0.17, 0.5, 0.9])
    assert.equal(
      judge(share, () => PUSH),
      undefined,
    )
})

test('nobody is asked for the force on a ball that the game holds, also not by the judge', () => {
  const physics = open([floor()], SLOPE)
  physics.add(state([0, 0, R]))
  physics.hold(1, true)
  physics.force = () => assert.fail('it was asked')
  assert.equal(new Watch(physics).step(), undefined)
})

test('a push of the same size that the game did not give is a fault', () => {
  let asked = 0
  // The judge asks first, and hears nothing. The solver gets the push.
  assert.match(
    judge(0.03, () => (asked++ ? PUSH : null))!,
    /ball 1 turned at .*, where nothing is/,
  )
})

test('a game may answer with the same list for each ball, and only change its numbers', () => {
  // The first ball is pushed and gets energy, and nothing pushes the last one: with its zeros, the judge would find no reason.
  const pushOf = (id: number): number => (id === 1 ? 20 : 0)
  const space = open([floor()], [0, 0, 0], 2)
  for (const x of [-60, 60]) space.add({ at: [x, 0, 100], velocity: [0, 1, 0] })
  const list: [number, number, number] = [0, 0, 0]
  space.force = ({ id }): XYZ => {
    list[1] = pushOf(id)
    return list
  }
  const flat = createWorld({ is2D: true, gravity: [0, 0] })
  for (const x of [-60, 60]) flat.add({ at: [x, 0], velocity: [0, 1] })
  const pair: [number, number] = [0, 0]
  flat.force = ({ id }: Ball2D): XY => {
    pair[1] = pushOf(id)
    return pair
  }
  for (const world of [space, flat] as (World | World2D)[]) {
    const watch = new Watch(world)
    for (let i = 0; i < 20; i++) assert.equal(watch.step(), undefined)
    assert.ok(world.ball(1)!.vy > 2 && world.ball(2)!.vy === 1, 'only the first one is pushed')
  }
})

test('the judge leaves a wrong answer to the world, which says how to repair it', () => {
  for (const answer of [5, [1, 2], 'up', undefined]) {
    const physics = open([floor()], SLOPE)
    physics.add(state([0, 0, 100]))
    physics.force = () => answer as never
    assert.throws(() => new Watch(physics).step(), { code: 'bad-answer' })
  }
})
