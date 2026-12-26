// A saved game goes on with the same bits in a new table.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Motion, Solid, World, XYZ } from '../src/index.ts'
import { play, small } from './small-game.ts'
import { open, post, R, run, sensor, SLOPE, solid, state, wall } from './support.ts'

/** One line for each step, with everything that a game can see. */
function linesOf(physics: World, from: number, to: number): string[] {
  const lines: string[] = []
  play(physics, from, to, () => lines.push(JSON.stringify([physics.balls, physics.hits])))
  return lines
}

test('a game saved at step 5,000 goes on with the same bits, also through JSON', () => {
  const first = small()
  linesOf(first, 0, 5000)
  const saved = JSON.parse(JSON.stringify(first.save()))
  const goesOn = linesOf(first, 5000, 7500)
  const second = small()
  second.load(saved)
  linesOf(second, 5000, 7500).forEach((line, i) => assert.equal(line, goesOn[i], `step ${5000 + i}`))
})

test('saving changes nothing', () => {
  const [first, second] = [small(), small()]
  for (let k = 0; k < 300; k += 10) {
    first.save()
    assert.deepEqual(linesOf(first, k, k + 10), linesOf(second, k, k + 10))
  }
})

const abc = [solid('a', post(-100, 0)), solid('b', post(0, 0)), solid('c', post(100, 0))]

test('a save fits a world with the same solids, whatever was removed before, and in any order', () => {
  const first = open(abc, SLOPE)
  first.add(state([0, 200, R]))
  first.remove('a')
  run(first, 10)
  const saved = JSON.parse(JSON.stringify(first.save()))
  const goOn = (world: World): unknown => {
    world.load(saved)
    world.remove('b')
    world.put(abc[0]!)
    return world.save()
  }
  const after: unknown[] = []
  for (const solids of [first.solids, first.solids.toReversed()]) {
    const second = open(solids)
    second.load(saved)
    assert.deepEqual(second.solids, first.solids, 'in the order of the save')
    assert.deepEqual(second.save(), saved)
    // The next solid gets the same place in the solver, too.
    after.push(goOn(second))
  }
  assert.deepEqual(after[1], after[0])
  assert.deepEqual(goOn(first), after[0])
})

test('the save after a load is the same to the last letter, also with solids in another order', () => {
  const eyes = ['x', 'y'].map((id) => sensor(id, post(0, 0)))
  const [first, second] = [open(eyes), open(eyes.toReversed())]
  second.load(first.save())
  const texts = [first, second].map((world) => {
    world.add(state([0, 0, R]))
    world.step()
    return JSON.stringify(world.save())
  })
  assert.equal(texts[1], texts[0])
})

test('a save fits the same solids with their fields in another order', () => {
  const backwards = <T>(value: T): T => {
    if (Array.isArray(value)) return value.map(backwards) as T
    if (typeof value !== 'object' || value === null) return value
    return Object.fromEntries(
      Object.entries(value)
        .reverse()
        .map(([name, inside]) => [name, backwards(inside)]),
    ) as T
  }
  const flipper = solid('flipper', post(0, 0), {
    motion: { is: 'hinge', at: [50, 0, 0], stops: [0, 40], tipSpeed: { up: 2, down: 1 } },
    bounce: { slow: 0.8, fast: 0.5 },
  })
  const saved = open([flipper]).save()
  const world = open([backwards(flipper)])
  world.load(saved)
  assert.deepEqual(world.save(), saved)
  // Points of a list have an order.
  const floor = (outline: XYZ[]): Solid => solid('flipper', { is: 'floor', outline })
  const points: XYZ[] = [
    [0, 0, 0],
    [100, 0, 0],
    [100, 100, 0],
    [0, 100, 0],
  ]
  assert.throws(() => open([floor(points.toReversed())]).load(open([floor(points)]).save()), { code: 'wrong-save' })
})

test('a save fits a solid whose direction was written with a few digits', () => {
  const half = Math.sqrt(0.5)
  for (const motion of [
    (way: XYZ): Motion => ({ is: 'slide', along: way }),
    (way: XYZ): Motion => ({ is: 'turn', at: [0, 0, 0], axis: way }),
    (way: XYZ): Motion => ({ is: 'hinge', at: [0, 0, 0], axis: way, stops: [0, 40] }),
  ]) {
    const door = (way: XYZ): Solid => solid('door', post(50, 0), { motion: motion(way) })
    const first = open([door([0.707, 0.707, 0])])
    first.add(state([0, 200, R]))
    first.step()
    for (const solids of [[door([0.707, 0.707, 0])], [door([half, half, 0])], first.solids as Solid[]])
      for (const options of [{}, { solidsMayDiffer: true }]) {
        const world = open(solids)
        world.load(first.save(), options)
        assert.deepEqual(world.save(), first.save())
      }
    assert.throws(() => open([door([1, 0, 0])]).load(first.save()), { code: 'wrong-save' })
  }
})

test('a save with a wrong box around something that moves lets no ball through it', () => {
  const first = open([solid('bar', wall([[-50, 100], [50, 100]]), { motion: { is: 'slide', along: [1, 0, 0] } })]) // prettier-ignore
  first.add(state([0, 60, 20], [0, 3, 0]))
  first.step()
  const saved = JSON.parse(JSON.stringify(first.save()))
  for (const box of [
    [1, 1, 2, 2],
    [-1e9, -1e9, -1e8, -1e8],
    [0, 0, 0, 0],
  ]) {
    saved.data.engine.movers[0].splice(-4, 4, ...box)
    const world = open(first.solids as Solid[])
    world.load(saved)
    assert.ok(run(world, 40).length > 0, `box ${box}`)
  }
})

test('a world with other solids refuses a save, and stays as it was', () => {
  const first = open(abc)
  first.add(state([0, 200, R]))
  const saved = first.save()
  const refuses = (solids: readonly Solid[], says: RegExp): void => {
    const world = open(solids)
    const before = world.save()
    assert.throws(() => world.load(saved), { code: 'wrong-save', message: says })
    assert.deepEqual(world.save(), before)
  }
  const [a, b, c] = abc as [Solid, Solid, Solid]
  refuses([a, b], /the solid c is not in this world\.\nFix:/)
  refuses([a, b, c, solid('d', post(0, 100))], /the solid d is new\.\nFix:/)
  // On the ball: without this error, the ball would be inside of it.
  refuses([a, solid('b', post(0, 200)), c], /the solid b is not as it was\.\nFix:/)
  refuses([a, { ...b, bounce: 0.51 }, c], /the solid b is not as/)
  refuses([a, { ...b, decide: () => 'pass' }, c], /the solid b is not as/)
})

test('a changed solid comes in with `put` after the save is loaded', () => {
  const first = open(abc)
  first.add(state([0, 200, R]))
  const text = JSON.stringify([first.solids, first.save()])
  const [solids, saved] = JSON.parse(text)
  const second = open(solids)
  second.load(saved)
  second.put(solid('b', post(0, 50)))
  assert.throws(() => second.put(solid('b', post(0, 200))), { code: 'place-taken' })
  assert.equal(second.balls.length, 1)
})

/** All lists and objects of a saved game. */
function insideOf(value: unknown): object[] {
  if (typeof value !== 'object' || value === null) return []
  return [value, ...Object.values(value).flatMap(insideOf)]
}

test('a saved game shares nothing with the running one', () => {
  const [first, second] = [small(), small()]
  linesOf(first, 0, 200)
  // Something in every list: a held and a named ball, a goal, and a press that waits for a later step.
  first.hold(first.balls[0]!.id, true)
  first.change(first.balls[1]!.id, { tag: 'blue' })
  first.aim('arm', first.moved('arm') + 1)
  first.power('left', true, 0.02)
  const saved = first.save()
  const before = new Set(insideOf(saved))
  assert.ok(!insideOf(first.save()).some((part) => before.has(part)), 'two saved games share a list or an object')

  // Frozen: whoever writes into it now gets an error.
  for (const part of before) Object.freeze(part)
  second.load(saved)
  for (const physics of [first, second]) {
    physics.change(physics.balls[1]!.id, { tag: 'green' })
    physics.power('right', true, 0.01)
    physics.remove(physics.balls[2]!.id)
    physics.add({ ...state([0, 800, R]), tag: 'new' })
    physics.hold(physics.balls[0]!.id, false)
  }
  assert.deepEqual(linesOf(second, 200, 500), linesOf(first, 200, 500))
})
