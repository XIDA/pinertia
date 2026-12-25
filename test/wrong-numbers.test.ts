// Each value of the interface that is a place, a speed, a direction, or a pull, with a wrong count of numbers or with something that is no list of numbers:
// it is told, in a world of each kind, and nothing has changed after it. In a 2D world, no error speaks of a height.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createWorld, PinertiaError } from '../src/index.ts'
import type { World, World2D } from '../src/index.ts'

/** Both kinds take the same calls, so that a test can go through both. Each value is given as it comes. */
type Any = Omit<World, 'is2D'> & Omit<World2D, 'is2D'> & { readonly is2D: boolean }
type Call = (world: Any, value: never) => unknown

const stuff = { bounce: 0.5, grip: 0.2 }
const height = (world: Any): object => (world.is2D ? {} : { bottom: -20, top: 20 })
/** A place by its two numbers in a world of its kind. */
const at = (world: Any, x: number, y: number): never => (world.is2D ? [x, y] : [x, y, 0]) as never
const wall = (world: Any, path: unknown): object => ({ is: 'wall', path, thick: 4, ...height(world) })
const put = (world: Any, fields: object): void =>
  world.put({ id: 'new', shapes: [wall(world, [[300, 300], [320, 300]])], ...stuff, ...fields } as never) // prettier-ignore
const block = (world: Any, corners: unknown): object => ({ is: 'block', corners, round: 1, ...height(world) })
const square = (x: number, y: number, r: number): number[][] => [[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r]] // prettier-ignore

/** With a third number in a 3D world. The good value is what `ok` makes of two numbers. */
const VECTORS: Record<string, Call> = {
  'the gravity of the world': (world, value) => (world.gravity = value),
  'at of add': (world, value) => world.add({ at: value }),
  'velocity of add': (world, value) => world.add({ at: at(world, 100, 100), velocity: value }),
  'gravity of add': (world, value) => world.add({ at: at(world, 100, 100), gravity: value }),
  'at of place': (world, value) => world.place(1, { at: value }),
  'velocity of place': (world, value) => world.place(1, { at: at(world, 100, 100), velocity: value }),
  'gravity of change': (world, value) => world.change(1, { gravity: value }),
  'the push of a ball': (world, value) => world.push(1, value),
  'the push of a crate': (world, value) => world.push('crate', value),
  'the pull of a crate': (world, value) => world.pull('crate', value),
  'the place of isFree': (world, value) => world.isFree(value, 5),
  'the place of room': (world, value) => world.room(value, 5),
  'the start of ahead': (world, value) => world.ahead(value, at(world, 100, 100), 5),
  'the way of ahead': (world, value) => world.ahead(at(world, 100, 100), value, 5),
  'the place of fit': (world, value) => world.fit(value, 5),
  'at of a hinge': (world, value) => put(world, { motion: { is: 'hinge', at: value, stops: [0, 9] } }),
  'at of a turn': (world, value) => put(world, { motion: { is: 'turn', at: value } }),
  'at of a carried solid': (world, value) => put(world, { motion: { is: 'carried', at: value } }),
  'along of a slide': (world, value) => put(world, { motion: { is: 'slide', along: value } }),
  'at of a pushed solid': (world, value) =>
    put(world, { shapes: [block(world, square(300, 300, 9))], motion: { is: 'pushed', at: value, mass: 1, within: square(300, 300, 900), ...(!world.is2D && { brake: 0 }) } }), // prettier-ignore
  'at of a turning sensor': (world, value) => world.put({ id: 'eye', sensor: true, shapes: [wall(world, [[300, 300]])], motion: { is: 'turn', at: value } } as never), // prettier-ignore
}
/** With two numbers in both kinds. */
const PAIRS: Record<string, Call> = {
  'a point of a wall': (world, value) => put(world, { shapes: [wall(world, [[300, 300], value])] }),
  'at of an arc': (world, value) => put(world, { shapes: [{ is: 'arc', at: value, radius: 9, start: 0, sweep: 90, thick: 1, ...height(world) }] }), // prettier-ignore
  'a corner of a block': (world, value) =>
    put(world, { shapes: [block(world, [[300, 400], [330, 400], value])], motion: { is: 'pushed', at: at(world, 310, 400), mass: 1, within: square(300, 400, 900), ...(!world.is2D && { brake: 0 }) } }), // prettier-ignore
  'a corner of within': (world, value) =>
    put(world, { shapes: [block(world, square(300, 300, 9))], motion: { is: 'pushed', at: at(world, 300, 300), mass: 1, within: [[-900, -900], [900, -900], [900, 900], value], ...(!world.is2D && { brake: 0 }) } }), // prettier-ignore
  'at of carry': (world, value) => world.carry('cart', { at: value, angle: 0 }),
  'velocity of carry': (world, value) => world.carry('cart', { at: [0, 200], angle: 0, velocity: value } as never),
  'at of jump': (world, value) => world.jump('off', { at: value, angle: 0 }),
  'velocity of jump': (world, value) => world.jump('off', { at: [0, 400], angle: 0, velocity: value } as never),
  'the stops of a hinge': (world, value) => put(world, { motion: { is: 'hinge', at: at(world, 300, 300), stops: value } }),
}

function open(is2D: boolean): Any {
  const world = (is2D ? createWorld({ is2D }) : createWorld({ gravity: [0, 0, 0] })) as Any
  const cart = (id: string, y: number): void =>
    put(world, { id, shapes: [wall(world, [[0, y]])], motion: { is: 'carried', at: at(world, 0, y) } })
  put(world, { id: 'post', shapes: [wall(world, [[-100, 0]])] })
  cart('cart', 200)
  cart('off', 400)
  world.switch('off', false)
  put(world, { id: 'crate', shapes: [block(world, square(0, -100, 9))], motion: { is: 'pushed', at: at(world, 0, -100), mass: 1, within: square(0, 0, 900), ...(!is2D && { brake: 0 }) } }) // prettier-ignore
  world.add({ at: at(world, 0, 0) })
  return world
}

/** A direction must be 1 long, and stops must be two. */
const OTHER: Record<string, readonly number[]> = {
  'along of a slide': [0, 1, 0],
  'at of a pushed solid': [300, 300, 0],
  'a corner of within': [-900, 900],
  'at of carry': [2, 201],
}
const good = (name: string, count: number): number[] => (OTHER[name] ?? [320, 330, 0]).slice(0, count)
const wrongOnes = (right: number[]): readonly unknown[] => [
  right.slice(0, -1),
  [...right, 0],
  [...right, undefined],
  [...right, 5, 6],
  [],
  [NaN, ...right.slice(1)],
  [...right.slice(0, -1), Infinity],
  [...right.slice(0, -1), null],
  [...right.slice(0, -1), `${right.at(-1)}`],
  Object.assign([], { length: right.length }),
  null,
  0,
  5,
  '',
  '1,2',
  true,
  new Float32Array(right),
  { x: right[0], y: right[1], z: right[2] },
]

/** What a 2D world does not have, so nobody there shall read of it as a repair. */
const HEIGHT = /\b(bottom|top|three|floor|road|axis|hang|z)\b/

const isTold = (is2D: boolean, code: string) =>
  function (error: unknown): true {
    assert.ok(error instanceof PinertiaError, `${error}`)
    assert.equal(error.code, code, error.message)
    if (is2D) assert.doesNotMatch(error.message, HEIGHT)
    return true
  }

for (const is2D of [true, false])
  test(`a wrong count of numbers is told at each value of a ${is2D ? '2D' : '3D'} world, and changes nothing`, () => {
    const world = open(is2D)
    const state = (): unknown => [world.save(), world.solids, world.gravity]
    const before = state()
    for (const [names, count] of [
      [VECTORS, is2D ? 2 : 3],
      [PAIRS, 2],
    ] as const)
      // prettier-ignore
      for (const [name, call] of Object.entries(names)) {
        const right = good(name, count)
        for (const wrong of wrongOnes(right)) {
          // Without its gravity, a ball follows the world.
          if (wrong === null && /^gravity of/.test(name)) continue
          const said = `${name}: ${JSON.stringify(wrong)} ${Object.prototype.toString.call(wrong)}`
          assert.throws(() => call(world, wrong as never), isTold(is2D, 'bad-input'), said)
          assert.deepEqual(state(), before, said)
        }
        const other = open(is2D)
        call(other, right as never)
      }
  })

for (const is2D of [true, false])
  test(`a wrong answer of \`force\` and \`decide\` stops a step of a ${is2D ? '2D' : '3D'} world`, () => {
    const right = is2D ? [1, 2] : [1, 2, 0]
    for (const wrong of [...wrongOnes(right).filter((one) => one !== null), undefined]) {
      const world = open(is2D)
      world.force = () => wrong as never
      assert.throws(() => world.step(), isTold(is2D, 'bad-answer'), JSON.stringify(wrong))
      assert.throws(() => world.step(), { code: 'unfinished-step' })
    }
    for (const wrong of [NaN, Infinity, -1, null, undefined, 'no', [1], {}, true]) {
      const world = open(is2D)
      put(world, { id: 'gate', shapes: [wall(world, [[25, -50], [25, 50]])], decide: () => wrong }) // prettier-ignore
      world.push(1, (is2D ? [9, 0] : [9, 0, 0]) as never)
      assert.throws(() => { for (let i = 0; i < 9; i++) world.step() }, isTold(is2D, 'bad-answer'), JSON.stringify(wrong)) // prettier-ignore
    }
  })

test('one number in place of three is wrong for a spin in 3D, and three in place of one in 2D', () => {
  for (const [is2D, wrong] of [
    [true, [[0, 0, 5], [5], null, '5', NaN, Infinity, {}, true, new Float32Array(1)]],
    [false, [5, null, [5], [0, 5], '5', [0, 0, NaN], [0, 0, 5, 0], {}]],
  ] as const) {
    const world = open(is2D)
    const before = world.save()
    for (const spin of wrong)
      for (const call of [
        () => world.add({ at: at(world, 100, 100), spin: spin as never }),
        () => world.place(1, { at: at(world, 100, 100), spin: spin as never }),
      ])
        assert.throws(call, isTold(is2D, 'bad-input'), JSON.stringify(spin))
    assert.deepEqual(world.save(), before)
  }
})

test('a 3D world names the 2D one where somebody gave two numbers, and only there', () => {
  const world = open(false)
  const says = (call: () => unknown): string => {
    try {
      call()
    } catch (error) {
      return (error as Error).message
    }
    return ''
  }
  const wayOut = /createWorld\({ is2D: true }\)/
  for (const [name, call] of Object.entries(VECTORS)) {
    assert.match(says(() => call(world, [1, 0] as never)), wayOut, name) // prettier-ignore
    for (const wrong of [[1], [1, NaN, 0], [1, 2, 3, 4], 5, null])
      assert.doesNotMatch(says(() => call(world, wrong as never)), wayOut, `${name}: ${JSON.stringify(wrong)}`) // prettier-ignore
  }
  assert.match(says(() => put(world, { shapes: [{ is: 'wall', path: [[300, 300]], thick: 5 }] })), wayOut) // prettier-ignore
  assert.match(
    says(() => put(world, { layer: 1 })),
    wayOut,
  )
  for (const call of [() => world.add({ at: at(world, 100, 100), layer: 1 }), () => world.change(1, { layer: 1 })])
    assert.match(says(call), wayOut)
})
