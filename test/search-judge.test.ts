// Does the solver look again wherever something has changed? Small games that are hard for a search that remembers, and random ones, before the judge.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld, type Solid, type World, type XY } from '../src/index.ts'
import { MANY } from './pushed-shapes.ts'
import { randomGame } from './random-game.ts'
import { judgeSearch } from './search-judge.ts'
import { open, sensor, solid, state, STILL, wall } from './support.ts'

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

test('a sensor that slides has nothing to hit', () => {
  const eye = sensor('eye', wall([[5, -50], [5, 50]]), { motion: { is: 'slide', along: [1, 0, 0] } }) // prettier-ignore
  const world = table([eye], [[300, 0, 0], [400, 0, 0]]) // prettier-ignore
  for (let i = 0; i < 3; i++) step(world)
})

/** The judged world and another one get the same calls, so this also shows that the judge changes no bit. */
for (let seed = 1; seed <= 6 * MANY; seed++)
  test(`random game ${seed}: the solver forgets nothing`, () => {
    const worlds = [createWorld(), createWorld()]
    const faults = judgeSearch(worlds[0]!)
    randomGame(seed, worlds)
    assert.deepEqual(faults, [])
  })
