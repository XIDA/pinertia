// A step looks only at the moving solids that are awake. Each game here is played twice, and in the second world no solid ever sleeps: every bit of
// the two must be the same.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createWorld, type Sensor, type Solid, type World, type XY, type XYZ } from '../src/index.ts'
import { wakeMover } from '../src/solver/near-movers.ts'
import type { SolverWorld } from '../src/solver/world.ts'
import type { RunningWorld } from '../src/world/running-world.ts'
import { LEVEL, MANY, pushed } from './pushed-shapes.ts'
import { randomGame } from './random-game.ts'
import { forgottenMovers, judgeSearch } from './search-judge.ts'
import { flipper, floor, open, R, sensor, solid, state, wall } from './support.ts'

const solverOf = (world: World): SolverWorld => (world as RunningWorld as unknown as { solver: SolverWorld }).solver

/** What was blocked in the last step gets one more look, so this keeps all of them awake for the next one. */
function wakeAll(world: World): void {
  const solver = solverOf(world)
  solver.movers.forEach((mover, id) => {
    wakeMover(solver, id)
    mover.timesBlocked = 1
  })
}

const savesOf = (worlds: readonly World[]): string[] => worlds.map((world) => JSON.stringify(world.save()))

/** `act` does the same in both worlds before each step. Returns the first one, and how many movers slept in each step. */
function twins(
  solids: readonly (Solid | Sensor)[],
  balls: readonly (readonly [at: XYZ, velocity?: XYZ])[],
  steps: number,
  act: (world: World, step: number) => void,
): { world: World; asleep: number[] } {
  const worlds = [0, 1].map(() => {
    const world = open(solids, LEVEL, 8)
    for (const [at, velocity] of balls) world.add(state(at, velocity))
    return world
  })
  const world = worlds[0]!
  const faults = judgeSearch(world)
  const asleep: number[] = []
  for (let i = 0; i < steps; i++) {
    worlds.forEach((one) => act(one, i))
    wakeAll(worlds[1]!)
    worlds.forEach((one) => one.step())
    assert.deepEqual([...faults, ...forgottenMovers(solverOf(world))], [], `step ${i}`)
    const [slept, woken] = savesOf(worlds)
    assert.equal(slept, woken, `step ${i}: a solid that slept changed the game`)
    asleep.push(solverOf(world).movers.length - solverOf(world).awake.length)
  }
  assert.ok(Math.max(...asleep) > 0, 'nothing ever slept, so this shows nothing')
  return { world, asleep }
}

const bar = (id: string, x: number, y: number, more: Partial<Solid> = {}): Solid =>
  solid(id, wall([[x - 30, y], [x + 30, y]], 5), { motion: { is: 'carried', at: [x, y, 0] }, ...more }) // prettier-ignore
/** Something that sleeps in each game. */
const rock = bar('rock', 400, 400)
const move = (world: World, id: string, [x, y]: XY, turn = 0): void => {
  const { at, angle } = world.where(id)
  world.carry(id, { at: [at[0] + x, at[1] + y], angle: angle + turn })
}

test('a flipper at rest that gets power, also in the middle of a step in which something else is carried', () => {
  const { world } = twins([floor(), flipper('bat', 0, 0, 1), bar('bar', 40, 90), rock], [[[40, 30, R]]], 200, (one, i) => {
    if (i % 50 === 20) one.power('bat', i % 100 === 20, 0.0013)
    if (i % 50 > 15 && i % 50 < 30) move(one, 'bar', [0, i < 100 ? -0.5 : 0.5], 1)
  })
  assert.ok(Math.hypot(world.balls[0]!.x - 40, world.balls[0]!.y - 30) > 1, 'the flipper hit the ball')
})

test('a hinge without a coil that a ball pushes, and one that swings back by its weight', () => {
  const plate = (id: string, y: number, hang?: number): Solid =>
    solid(id, wall([[-30, y], [30, y]], 3, 5, 50), { motion: { is: 'hinge', at: [0, y, 50], axis: [1, 0, 0], tipMass: 0.2, tipBrake: 0.01, ...(hang && { hang }) } }) // prettier-ignore
  const { world } = twins([floor(), plate('plain', 60), plate('weight', 200, 0.8), rock], [[[0, 0, R], [0, 1.5, 0]], [[0, 140, R], [0, 1, 0]]], 400, (one, i) => {
    if (i === 200) one.place(1, state([0, 0, R], [0, 1, 0]))
  }) // prettier-ignore
  assert.ok(Math.abs(world.moved('plain')) + Math.abs(world.moved('weight')) > 1, 'a ball pushed one of them')
})

test('pushed solids beside one that stands, goes, and stands again', () => {
  const crates = [0, 1, 2].map((i) => pushed(`crate${i}`, [-30 + 30 * i, 30], [[-8, -8], [8, -8], [8, 8], [-8, 8]], { brake: 0.05 })) // prettier-ignore
  const { world } = twins([floor(), bar('bar', 0, 0), rock, ...crates], [[[0, 100, R]]], 300, (one, i) => {
    if (i % 100 > 40 && i % 100 < 70) move(one, 'bar', [0, 0.8])
    if (i === 90) one.push('crate1', [0, -0.5, 0])
  })
  assert.ok(world.where('crate0').at[1] > 60, 'the bar pushed them')
})

test('a jump to a ball that rests, in small and in large ways', () => {
  const { world } = twins([floor(), bar('bar', 0, -100), rock], [[[0, 0, R]]], 240, (one, i) => {
    if (i % 60 !== 30) return
    one.switch('bar', false)
    one.jump('bar', { at: [0, [-18.5, -100, 18.6, 40][Math.floor(i / 60)]!], angle: 3 * (i - 30) })
    // The jump comes in one step, and the solid in the next one.
    one.switch('bar', true)
    if (i > 100) move(one, 'bar', [0, -2])
  })
  assert.ok(Math.abs(world.balls[0]!.y) > 1e-4, 'the bar met the ball')
})

test('a load between a jump and the way after it, into the same world and into a new one', () => {
  const solids = [floor(), bar('bar', 0, -100), bar('other', 0, 60), flipper('bat', 100, 0, 1), rock]
  let saved: ReturnType<World['save']> | undefined
  const loads = (one: World, i: number): void => {
    if (i % 40 === 5) one.power('bat', i % 80 === 5)
    if (i > 10 && i < 80) move(one, 'other', [0, -0.4])
    if (i % 60 !== 30) return
    one.switch('bar', false)
    one.jump('bar', { at: [0, i === 30 ? -25 : -60], angle: 0 })
    move(one, 'other', [0.5, 0])
    saved = one.save()
    for (let k = 0; k < 5; k++) one.step()
    one.load(JSON.parse(JSON.stringify(saved)) as typeof saved)
    one.switch('bar', true)
  }
  const { world } = twins(solids, [[[0, 0, R]], [[140, 40, R]]], 200, loads)
  // Another world, which has already moved its solids, goes on in the same way.
  const other = open(solids, LEVEL, 8)
  for (let i = 0; i < 9; i++) {
    move(other, 'rock', [3, 0], 2)
    other.step()
  }
  // In the save, the bar that sleeps in the other world has a speed.
  move(world, 'bar', [1, 0], 1)
  world.step()
  other.load(world.save())
  for (let i = 0; i < 30; i++) {
    for (const one of [world, other]) {
      if (i > 5) move(one, 'other', [0, -0.3])
      one.step()
    }
    assert.deepEqual(other.save(), world.save())
    assert.deepEqual(forgottenMovers(solverOf(other)), [])
  }
})

test('a solid that is removed while it moves, and another one that is put in its place', () => {
  const { world } = twins([floor(), bar('bar', 0, -60), bar('other', 0, 60), rock], [[[0, 0, R]]], 240, (one, i) => {
    if (i % 80 < 40 && i < 130) move(one, 'bar', [0, 0.9])
    if (i % 80 === 40) one.remove('bar')
    if (i % 80 === 50) one.put(i < 100 ? bar('bar', 0, -60) : flipper('bar', -40, -60, 1))
    if (i === 130) one.remove('other')
    if (i === 135 || i === 215) one.power('bar', true)
    if (i === 60) one.remove('rock')
    if (i === 62) one.put(rock)
  })
  assert.ok(world.moved('bar') > 0, 'the flipper in the place of the bar goes up')
})

test('a solid that is blocked by a ball, is free again, and sleeps', () => {
  let blocked = 0
  const { world, asleep } = twins([floor(), solid('end', wall([[-80, 60], [80, 60]])), bar('bar', 0, 0), rock], [[[0, 35, R]]], 300, (one, i) => {
    if (i < 100) move(one, 'bar', [0, 0.4])
    else if (i < 150) move(one, 'bar', [0, -0.4])
    if (one.blocked('bar')) blocked++
  }) // prettier-ignore
  assert.ok(blocked > 20, `it was blocked ${blocked} times`)
  assert.equal(world.blocked('bar'), false)
  assert.equal(asleep.at(-1), 2, 'both solids sleep in the end')
})

test('a solid that was stopped comes back to its full speed also while it stands', () => {
  const { world, asleep } = twins([floor(), bar('bar', 0, 0), rock], [[[0, 28, R]]], 60, (one, i) => {
    // As after a push that was too hard. It goes to a ball that is near, or it would be fast again at once.
    if (i === 10) solverOf(one).movers[0]!.slowed = 0
    if (i <= 10 || i === 13 || i > 40) move(one, 'bar', [0, 0.5])
  })
  assert.equal(solverOf(world).movers[0]!.slowed, 1)
  assert.equal(asleep[30], 2)
})

test('a solid that is refused leaves nothing awake behind', () => {
  const crate = pushed('crate', [0, 0], [[-8, -8], [8, -8], [8, 8], [-8, 8]]) // prettier-ignore
  for (const others of [[], [bar('other', 200, 0)]]) {
    const world = open([floor(), crate, ...others], LEVEL, 8)
    const before = [...solverOf(world).awake]
    for (const one of [bar('bar', 0, 0), flipper('bat', -30, 0, 1)]) {
      assert.throws(() => world.put(one), /it starts inside of crate/)
      assert.deepEqual(forgottenMovers(solverOf(world)), [])
      assert.deepEqual(solverOf(world).awake, before)
    }
    world.step()
  }
})

test('a load into a world that had more solids a moment ago', () => {
  const solids = [floor(), bar('bar', 0, 0)]
  const saved = open(solids, LEVEL, 8).save()
  const world = open(solids, LEVEL, 8)
  for (const id of ['one', 'two']) world.put(bar(id, 200, id === 'one' ? 0 : 100))
  for (const id of ['one', 'two']) world.remove(id)
  world.load(saved)
  world.step()
  assert.deepEqual(solverOf(world).awake, [])
})

test('a load in which the solids have other numbers than here', () => {
  const bats = [flipper('one', -200, 0, 1), flipper('two', 100, 0, -1)]
  const [world, other] = [open([floor(), ...bats], LEVEL, 8), open([floor(), ...bats], LEVEL, 8)]
  // The number that was free last is taken first.
  for (const { id } of bats) other.remove(id)
  for (const bat of bats) other.put(bat)
  other.power('one', true)
  other.step()
  assert.equal(solverOf(other).awake[0], solverOf(other).movers[0])
  world.load(other.save())
  assert.deepEqual(forgottenMovers(solverOf(world)), [])
  for (const one of [world, other]) for (let i = 0; i < 30; i++) one.step()
  assert.deepEqual(world.save(), other.save())
})

test('a gate and a turning solid that the game aims, and leaves alone, and a ball that changes its size beside them', () => {
  const gate = solid('gate', wall([[-30, 40], [30, 40]]), { motion: { is: 'slide', along: [0, 1, 0] } }) // prettier-ignore
  const wheel = solid('wheel', wall([[60, 0], [100, 0]]), { motion: { is: 'turn', at: [80, 0, 0] } }) // prettier-ignore
  const eye = sensor('eye', wall([[-60, 0], [-20, 0]]), { motion: { is: 'slide', along: [1, 0, 0] } }) // prettier-ignore
  const { world } = twins([floor(), gate, wheel, eye, rock], [[[0, 0, R]], [[80, 30, R]]], 300, (one, i) => {
    if (i % 60 > 20 && i % 60 < 40) for (const id of ['gate', 'wheel', 'eye']) one.aim(id, one.moved(id) + (i < 100 ? -0.7 : 0.7))
    if (i % 90 === 10) one.change(1, { radius: i < 100 ? 10 : 14 })
    if (i === 150) one.hold(1, true)
    if (i === 200) one.hold(1, false)
  })
  assert.ok(world.balls.some(({ x, y }) => Math.hypot(x - 80, y - 30) > 0.1 && Math.hypot(x, y) > 0.1))
})

for (let seed = 1; seed <= 12 * MANY; seed++)
  test(`random game ${700 + seed}: solids that sleep change no bit`, () => {
    const worlds = [createWorld(), createWorld()]
    randomGame(700 + seed, worlds, () => {
      const [slept, woken] = savesOf(worlds)
      assert.equal(slept, woken)
      assert.deepEqual(forgottenMovers(solverOf(worlds[0]!)), [])
      wakeAll(worlds[1]!)
    })
  })

test('a call that comes in each step makes no list of the names of the fields again', ({ mock }) => {
  const world = open([bar('bar', 0, 0)], LEVEL, 1)
  const split = mock.method(String.prototype, 'split')
  move(world, 'bar', [1, 0], 1)
  world.add(state([90, 90, R]))
  assert.equal(split.mock.callCount(), 0)
})
