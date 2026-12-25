// Does the solver look again wherever something has changed? Small games that are hard for a search that remembers, and random ones, before the judge.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { RunningWorld } from '../src/world/running-world.ts'
import type { SolverWorld } from '../src/solver/world.ts'
import { createWorld, type Solid, type World, type XY, type XYZ } from '../src/index.ts'
import { MANY } from './pushed-shapes.ts'
import { randomGame } from './random-game.ts'
import { judgeSearch } from './search-judge.ts'
import { flipper, open, sensor, solid, state, STILL, wall } from './support.ts'

/** Walls that take nothing from the speed of a ball. */
const plain = (id: string, path: readonly XY[], more: Partial<Solid> = {}): Solid =>
  solid(id, wall(path, 5, -20, 40), { bounce: 1, grip: 0, ...more })

/** Balls at [x, y], with their speed along x. Without gravity. */
function table(solids: Parameters<typeof open>[0], balls: readonly [x: number, y: number, vx: number][]): World {
  const world = open(solids, STILL, 4)
  for (const [x, y, vx] of balls) world.add(state([x, y, 0], [vx, 0, 0]))
  return world
}

function step(world: World): void {
  const faults = judgeSearch(world)
  world.step()
  assert.deepEqual(faults, [])
}

const near = (real: number, right: number): void => assert.ok(Math.abs(real - right) < 1e-6, `${real} in place of ${right}`)

test('a ball that has passed the first wall of a gate meets the second one, also in the middle of a step with many motor ticks', () => {
  let asked = 0
  const paths = [0, 60].map((x) => wall([[x, -50], [x, 50]], 5, -20, 40)) // prettier-ignore
  const gate = solid('gate', paths, { bounce: 1, grip: 0, decide: () => (++asked === 1 ? 'pass' : 'bounce') })
  const motion = { is: 'hinge', at: [500, 500, 0], stops: [-25, 25], tipSpeed: { up: 9, down: 3 }, tipMass: 0.3 } as const
  const world = table([gate, plain('far', [[500, 500], [570, 500]], { motion })], [[-19, 0, 20]]) // prettier-ignore
  world.power('far', true)
  step(world)
  assert.equal(asked, 2)
  assert.equal(world.balls[0]!.vx, -20)
})

test('a load moves no ball, also after an error in the middle of a step', () => {
  let isWrong = false
  const decide = (): 'bounce' => {
    if (isWrong) throw new Error('the game itself is wrong')
    return 'bounce'
  }
  const world = table([plain('one', [[0, -20], [0, 20]], { decide })], [[-60, 0, 4]]) // prettier-ignore
  world.step()
  world.load(world.save())
  near(world.balls[0]!.x, -60 + 4000 / 240)
  world.place(1, state([-20.5, 0, 0], [4, 0, 0]))
  const saved = world.save()
  isWrong = true
  assert.throws(() => world.step(), /the game itself/)
  world.load(saved)
  assert.equal(world.balls[0]!.x, -20.5)
})

test('a step without a ball', () => step(table([], [])))

test('a hit that changes the order from left to right hides no third ball', () => {
  const kicker = plain('kicker', [[1.5, 80], [1.5, 120]], { kick: 70 }) // prettier-ignore
  const world = table([kicker], [[0, 0, 48], [60, 0, 36], [62, 100, 0], [32, 100, -4]]) // prettier-ignore
  step(world)
  // The last one comes back from the kicker, and gives its speed to the third.
  near(world.balls[2]!.vx, 67.2)
  near(world.balls[3]!.vx, 2.8)
})

test('a step of another world inside of `decide` hides no wall', () => {
  const other = table([], [[0, 0, 0], [100, 0, 0]]) // prettier-ignore
  const decide = (): 'bounce' => {
    other.step()
    return 'bounce'
  }
  const walls = [plain('one', [[0, -20], [0, 20]], { decide }), plain('two', [[0, 80], [0, 120]])] // prettier-ignore
  const world = table(walls, [[20.5, 0, -4], [28.5, 100, -16]]) // prettier-ignore
  step(world)
  assert.deepEqual(world.balls.map(({ vx }) => vx), [4, 16]) // prettier-ignore
})

test('of three hits at the same moment, the first ball is asked first', () => {
  const asked: number[] = []
  const decide: Solid['decide'] = (_, { id }) => {
    asked.push(id)
    return 'bounce'
  }
  const world = table(
    [
      plain('slide', [[0, -30], [0, 70]], { decide, motion: { is: 'slide', along: [1, 0, 0] } }), // prettier-ignore
      plain('two', [[0, 285], [0, 315]], { decide }), // prettier-ignore
      plain('three', [[0, 85], [0, 115]], { decide }), // prettier-ignore
    ],
    [[28.5, 0, -4], [28.5, 300, -4], [28.5, 100, -4]], // prettier-ignore
  )
  step(world)
  assert.deepEqual(asked, [1, 2, 3])
})

test('a ball looks only at the movers beside it, and lists them again only after one of them gets another box', () => {
  const slide = { motion: { is: 'slide', along: [1, 0, 0] } } as const
  const eye = sensor('eye', wall([[5, -50], [5, 50]]), slide) // prettier-ignore
  const bars = [0, 1, 2, 3].map((i) => plain(`bar${i}`, [[300, 500 * i], [400, 500 * i]], slide)) // prettier-ignore
  const world = table([eye, ...bars], [[300, 520, 0], [0, 0, 0]]) // prettier-ignore
  const { solver } = world as RunningWorld as unknown as { solver: SolverWorld }
  const lists = (): number[][] => solver.balls.slice(0, 2).map(({ nearMovers }) => [...nearMovers])
  for (let i = 0; i < 3; i++) step(world)
  // A sensor stops nothing. It is mover 0.
  assert.deepEqual(lists(), [[2], []])
  assert.equal(solver.boxesOfMovers, bars.length)
  // A small way stays in the box.
  world.aim('bar1', -10)
  step(world)
  assert.equal(solver.boxesOfMovers, bars.length)
  for (let i = 0; i < 20; i++) {
    world.aim('bar1', world.moved('bar1') - 15)
    step(world)
  }
  assert.ok(solver.boxesOfMovers < bars.length + 15, `${solver.boxesOfMovers} boxes`)
  assert.deepEqual(lists(), [[], []])
})

test('a mover that only turns keeps its box, but not after a jump or a load', () => {
  const lift = plain('lift', [[270, 0], [330, 0]], { motion: { is: 'carried', at: [300, 0, 0] } }) // prettier-ignore
  const world = table([lift], [[-60, 30, 0]]) // prettier-ignore
  const { solver } = world as RunningWorld as unknown as { solver: SolverWorld }
  for (let i = 0; i < 3; i++) step(world)
  assert.equal(solver.boxesOfMovers, 1)
  const before = world.save()
  world.switch('lift', false)
  world.jump('lift', { at: [-60, 0], angle: 0 })
  world.switch('lift', true)
  world.place(1, state([-60, 30, 0], [0, -20, 0]))
  for (let i = 0; i < 2; i++) step(world)
  near(world.balls[0]!.vy, 20)
  const after = world.save()
  world.load(before)
  step(world)
  // Here is nothing, and there it is again.
  world.place(1, state([-60, 30, 0], [0, -20, 0]))
  for (let i = 0; i < 2; i++) step(world)
  near(world.balls[0]!.vy, -20)
  world.load(after)
  world.place(1, state([-60, 30, 0], [0, -20, 0]))
  for (let i = 0; i < 2; i++) step(world)
  near(world.balls[0]!.vy, 20)
})

test('a solid that jumps in each step gets no new box for a small way', () => {
  const lift = plain('lift', [[-30, 0], [30, 0]], { motion: { is: 'carried', at: [0, 0, 0] } }) // prettier-ignore
  const world = table([lift], [[0, 60, -5]]) // prettier-ignore
  const { solver } = world as RunningWorld as unknown as { solver: SolverWorld }
  for (let i = 0; i < 20; i++) {
    world.switch('lift', false)
    world.jump('lift', { at: [i % 2 ? 20 : 0, 0], angle: 0 })
    world.switch('lift', true)
    step(world)
  }
  assert.equal(solver.boxesOfMovers, 1)
})

test('the height of a hinge does not make its box larger, and a lean one is as wide as its parts can reach', () => {
  const boxOf = (top: number, axis: XYZ): readonly number[] => {
    const world = open()
    const path = [[0, 0], [60, 0]] as const // prettier-ignore
    world.put(solid('hinge', wall(path, 5, 0, top), { motion: { is: 'hinge', at: [0, 0, 0], axis, tipBrake: 0.1 } }))
    const { midX, midY, halfX, halfY } = (world as RunningWorld as unknown as { solver: SolverWorld }).solver.movers[0]!
    return [midX, midY, halfX, halfY].map((value) => Math.round(value * 1000))
  }
  assert.deepEqual(boxOf(100, [0, 0, 1]), [0, 0, 65, 65])
  assert.deepEqual(boxOf(100_000, [0, 0, 1]), [0, 0, 65, 65])
  // Around the x axis, 50 mm high: from -5 to 65 along the axis, and 50 mm around it.
  assert.deepEqual(boxOf(50, [1, 0, 0]), [30, 0, 35, 50])
})

test('something that goes far in one step hits the ball on its way, in each direction', () => {
  for (const [x, y] of [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ] as const) {
    const bar = plain('bar', [[0, 0]], { motion: { is: 'carried', at: [0, 0, 0] } }) // prettier-ignore
    const world = table([bar], [[62 * x, 62 * y, 0]])
    // The first step gives it a box with some room around the place where it rests.
    step(world)
    world.carry('bar', { at: [49 * x, 49 * y], angle: 0 })
    step(world)
    const [ball] = world.balls
    assert.ok(ball!.vx * x + ball!.vy * y > 10, `${x}, ${y}: the ball flies with ${ball!.vx}, ${ball!.vy}`)
  }
})

test('a jammed ball that was put somewhere else sees the movers there', () => {
  const press = plain('press', [[300, -40], [300, 40]], { motion: { is: 'slide', along: [-1, 0, 0] } }) // prettier-ignore
  const world = table([press, flipper('bat', 300, 200, -1)], [[-300, 0, 0]])
  /** Something has jammed it before it could look for the first time in this step. */
  const jamAt = (x: number, y: number): void => {
    world.place(1, state([x, y, 15]))
    const [ball] = (world as RunningWorld as unknown as { solver: SolverWorld }).solver.balls
    ball!.justPlaced = false
    Object.defineProperty(ball, 'held', { get: () => true, set: () => {}, configurable: true })
  }
  step(world)
  jamAt(270, 0)
  world.aim('press', 20)
  world.step()
  near(world.moved('press'), 11.5)
  // The flipper gets faster at each motor tick, and touches it when it lies 22.5 mm beside the ball, 60 mm from its axis.
  jamAt(240, 200)
  world.power('bat', true)
  for (let i = 0; i < 24; i++) world.step()
  const angle = (-Math.asin(22.5 / 60) * 180) / Math.PI
  assert.ok(Math.abs(world.moved('bat') - angle) < 0.01, `the flipper is at ${world.moved('bat')} and not at ${angle}`)
})

/** The judged world and another one get the same calls, so this also shows that the judge changes no bit. */
for (let seed = 1; seed <= 6 * MANY; seed++)
  test(`random game ${seed}: the solver forgets nothing`, () => {
    const worlds = [createWorld(), createWorld()]
    const faults = judgeSearch(worlds[0]!)
    randomGame(seed, worlds)
    assert.deepEqual(faults, [])
  })
