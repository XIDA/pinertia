// One number of a solid or of a call is anything at all. It is refused before something changes, or the game can go on with it, and be saved.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createWorld, type NewBall, type Sensor, type Solid, type World } from '../src/index.ts'
import { copyWith, placesIn } from './broken-saves.ts'
import { box, pushed } from './pushed-shapes.ts'
import { dice, flipper, floor, open, post, R, sensor, SLOPE, solid, wall } from './support.ts'

const TRIES = process.env['LONG'] ? 10_000 : 1_000
const ANY: readonly ((right: number) => unknown)[] = [
  ...[0, -1, 5e-324, 1e-310, 1e-200, 1e-100, 1e-12, 1e9, 1e12, 1e20, 1e70, 1e100, 1e160, 1e200, 1.7e308, NaN, Infinity].map(
    (value) => () => value,
  ),
  ...[null, '1', true, {}, [], undefined].map((value) => () => value),
  (right) => -right,
  (right) => right * 2,
  (right) => right / 2,
]

const bar = wall([[0, 0], [60, 0]]) // prettier-ignore
const solids = (): (Solid | Sensor)[] => [
  flipper('it', 0, 0, 1),
  solid('it', bar, { bounce: { slow: 0.8, fast: 0.5 }, kick: { speed: 2, above: 0.1 } }),
  solid('it', bar, { motion: { is: 'slide', along: [0, 1, 0] } }),
  solid('it', bar, { motion: { is: 'turn', at: [0, 0, 0], axis: [0, 0, 1] } }),
  solid('it', bar, { motion: { is: 'carried', at: [30, 0, 0] } }),
  solid('it', bar, { motion: { is: 'hinge', at: [30, 0, 0], axis: [1, 0, 0], tipBrake: 0.1, hang: 0.4, tipWeight: 0.2 } }),
  solid('it', bar, { motion: { is: 'hinge', at: [30, 0, 0], tipBrake: 0.1, stops: [-30, 30] } }),
  pushed('it', [30, 0], box(-10, -10, 10, 10), { r: 2, brake: 0.05, within: box(-100, -100, 100, 100) }),
  solid('it', { is: 'arc', at: [30, 0], radius: 30, start: 10, sweep: 120, thick: 6, bottom: 0, top: 40 }),
  solid('it', { is: 'road', path: [[-20, 0, 1], [60, 0, 10], [90, 30, 30]], width: 40, side: 10 }),
  solid('it', { is: 'road', at: [-20, 0, 1], angle: 0, slope: 5, width: 40, side: 10, pieces: [{ go: 40 }, { up: 30, radius: 80, shift: 2 }, { go: 20, width: 30 }] }),
  solid('it', { is: 'floor', outline: [[-30, -30, 1], [50, -30, 1], [50, 30, 20], [-30, 30, 20]] }, { brake: 0.1, spinBrake: 0.1 }),
  sensor('it', post(30, 0, 20)),
  sensor('it', { is: 'floor', z: 0, outline: [[-30, -30], [50, -30], [50, 30], [-30, 30]] }, { brake: 0.2 }),
] // prettier-ignore

const numbersIn = (value: unknown): number[] =>
  placesIn(value).flatMap(([holder, key], i) => (typeof holder[key] === 'number' ? [i] : []))

/** A long arm must turn slowly, and says so. */
function aimBy(world: World, by: number): void {
  try {
    world.aim('it', world.moved('it') + by)
  } catch (error) {
    if ((error as { code?: string }).code !== 'too-fast') throw error
  }
}

/** A quarter of a second in which all that can move moves, and then the save must be one that this world takes. */
function playOn(world: World, motion?: Solid['motion']): void {
  for (let step = 0; step < 60; step++) {
    if (motion?.is === 'hinge' && motion.tipSpeed && step === 20) world.power('it', true)
    if (motion?.is === 'turn') aimBy(world, 1)
    if (motion?.is === 'slide') aimBy(world, 0.2)
    if (motion?.is === 'pushed') world.pull('it', [1, 0, 0])
    world.step()
  }
  for (const ball of world.balls) assert.ok(Object.values(ball).every((value) => typeof value !== 'number' || Number.isFinite(value))) // prettier-ignore
  world.load(world.save())
}

test('a solid with any number is refused as a whole, or it is one that can be played with', () => {
  const d = dice(3)
  let taken = 0
  for (let i = 0; i < TRIES; i++) {
    const right = d.pick(solids())
    const { data, name } = copyWith(right, d.pick(numbersIn(right)), (one) => d.pick(ANY)(one as number))
    const world = open([floor()], SLOPE, 9)
    const about = `${right.motion?.is ?? ''} ${right.shapes[0]!.is} ${name}`
    try {
      world.put(data as Solid)
    } catch (error) {
      const { code } = error as { code?: string }
      // A pushed solid that is larger or lower than before is in the floor.
      assert.ok(code === 'bad-input' || (code === 'place-taken' && right.motion?.is === 'pushed'), `${about}: ${error}`)
      assert.equal(world.solids.length, 1)
      continue
    }
    taken++
    for (const [x, y, vx, vy] of [
      [30, 90, 0, -2],
      [30, -90, 0, 2],
      [-90, 0, 2, 0],
      [130, 5, -1, 0],
    ] as const)
      // prettier-ignore
      if (world.isFree([x, y, 60], R)) world.add({ at: [x, y, 60], velocity: [vx, vy, 0] })
    assert.doesNotThrow(() => playOn(world, right.motion), about)
  }
  assert.ok(taken > TRIES / 4 && taken < TRIES * 0.75, `${taken} taken`)
})

test('a call with any number is refused, or the game can go on after it', () => {
  const ball: NewBall = { at: [0, 100, 20], velocity: [1, 2, 0], spin: [10, 20, 30], radius: 12, mass: 2, gravity: [0, -1, -9], bounce: 0.9, grip: 0.5 } // prettier-ignore
  const { at, velocity, spin, radius, mass } = ball
  const calls: readonly [name: string, given: unknown, call: (world: World, given: never) => unknown][] = [
    ['add', ball, (world, given) => world.add(given)],
    ['place', { at, velocity, spin }, (world, given) => world.place(1, given)],
    ['change', { radius, mass, gravity: ball.gravity }, (world, given) => world.change(1, given)],
    ['push', [1, 2, 0], (world, given) => world.push(1, given)],
    ['gravity', [0, -1, -9], (world, given) => (world.gravity = given)],
    ['pull', [1, 2, 0], (world, given) => world.pull('crate', given)],
    ['carry', { at: [300, 0], angle: 0.1 }, (world, given) => world.carry('lift', given)],
    ['jump', { at: [300, 0], angle: 5 }, (world, given) => (world.switch('lift', false), world.jump('lift', given), world.switch('lift', true))], // prettier-ignore
    ['power', [0.01], (world, [after]: readonly [number]) => world.power('bat', true, after)],
    ['isFree', { at: [0, 0, 50], radius: 10 }, (world, one: { at: never; radius: never }) => world.isFree(one.at, one.radius)],
    ['room', { at: [0, 0, 50], radius: 10 }, (world, one: { at: never; radius: never }) => world.room(one.at, one.radius)],
    ['fit', { at: [0, 0, 50], radius: 10 }, (world, one: { at: never; radius: never }) => world.fit(one.at, one.radius)],
    ['ahead', { at: [0, 0, 50], by: [90, 0, 0] }, (world, one: { at: never; by: never }) => world.ahead(one.at, one.by, 9)],
  ]
  const d = dice(4)
  let taken = 0
  for (let i = 0; i < TRIES; i++) {
    const world = createWorld()
    world.gravity = SLOPE
    for (const one of [
      floor(),
      flipper('bat', -200, 0, 1),
      solid('lift', wall([[280, 0], [320, 0]]), { motion: { is: 'carried', at: [300, 0, 0] } }), // prettier-ignore
      pushed('crate', [0, 300], box(-10, -10, 10, 10), { r: 2, brake: 0.05 }),
    ])
      world.put(one)
    world.add({ at: [-150, 40, R], velocity: [0, -1, 0] })
    const [name, right, call] = d.pick(calls)
    const wrong = copyWith(right, d.pick(numbersIn(right)), (one) => d.pick(ANY)(one as number))
    const about = `${name} ${wrong.name}`
    const before = world.save()
    try {
      call(world, wrong.data as never)
    } catch (error) {
      const { code } = error as { code?: string }
      assert.ok(['bad-input', 'too-fast', 'place-taken'].includes(code!), `${about}: ${(error as Error).stack}`)
      if (name !== 'jump') assert.deepEqual(world.save(), before, about)
      continue
    }
    taken++
    try {
      playOn(world)
    } catch (error) {
      // Only the step knows which pull is too much, see pushed.test.ts.
      assert.ok(name === 'pull' && /pulled so hard/.test(`${error}`), `${about}: ${(error as Error).stack}`)
    }
  }
  assert.ok(taken > TRIES / 4 && taken < TRIES * 0.75, `${taken} taken`)
})
