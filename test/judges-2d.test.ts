// The judges of `pinertia/testing` in a 2D world: they get and tell places with two numbers, and compare only what shares a layer.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createWorld } from '../src/index.ts'
import type { Ball2D, Solid, Solid2D, World, World2D, XY } from '../src/index.ts'
import { gapTo, insideStep, Stuck, Watch, type MomentInStep2D, type StuckOptions, type WatchOptions } from '../src/testing.ts'
import { outsideOf } from '../src/testing/watch-bounds.ts'
import { near } from './support.ts'

const post = (id: string, at: XY, thick = 10, layer?: Solid2D['layer']): Solid2D => ({
  id,
  shapes: [{ is: 'wall', path: [at], thick }],
  bounce: 0.5,
  grip: 0.2,
  ...(layer !== undefined && { layer }),
})
const open = (solids: readonly Solid2D[] = [], gravity: XY = [0, 0]): World2D => {
  const world = createWorld({ gravity })
  for (const solid of solids) world.put(solid)
  return world
}

test('`gapTo` measures a 2D solid in all its motions, and refuses a point with a wrong count of numbers', () => {
  assert.equal(gapTo(post('it', [3, 4]))([3, 4]), -5)
  assert.equal(gapTo(post('it', [0, 0], 6_000_000))([0, 0]), -3_000_000)
  assert.equal(gapTo(post('it', [0, 0], 10, 2))([15, 0]), 10, 'layers are for who asks')
  const missing = { ...post('it', [0, 0]), shapes: [{ is: 'wall', path: [[0, 0]], thick: 10, bottom: undefined, top: undefined }] } as const // prettier-ignore
  assert.equal(gapTo(missing)([15, 0]), 10, 'a height that is undefined counts as missing')
  const seen = open([missing])
  seen.add({ at: [0, 30], velocity: [0, -1] })
  const judge = new Watch(seen)
  for (let i = 0; i < 9; i++) assert.equal(judge.step(), undefined)
  const block: Solid2D = { ...post('it', [0, 0]), shapes: [{ is: 'block', corners: [[0, 0], [90, 0], [90, 30], [30, 30], [30, 90], [0, 90]], round: 2 }] } // prettier-ignore
  assert.ok(near(gapTo(block)([10, 10]), -12, 1e-9))
  assert.ok(near(gapTo(block)([50, 50]), 18, 1e-9), 'in its dent')
  const arc: Solid2D = { ...block, shapes: [{ is: 'arc', at: [0, 0], radius: 50, start: 0, sweep: 90, thick: 4 }] }
  assert.ok(near(gapTo(arc)([0, 0]), 48, 1e-9))
  const line: Solid2D = { ...block, shapes: [{ is: 'wall', path: [[0, 0], [40, 0]], thick: 4 }] } // prettier-ignore
  assert.ok(near(gapTo({ ...line, motion: { is: 'hinge', at: [0, 0], stops: [0, 90] } })([0, 50], 90), 8, 1e-9))
  assert.ok(near(gapTo({ ...line, motion: { is: 'turn', at: [40, 0] } })([40, 10], 90), 8, 1e-9))
  assert.ok(near(gapTo({ ...line, motion: { is: 'slide', along: [0, 1] } })([20, 30], 20), 8, 1e-9))
  assert.ok(near(gapTo({ ...line, motion: { is: 'carried', at: [0, 0] } })([100, 110], 90, [100, 100]), -2, 1e-9))
  const eye = gapTo({ id: 'eye', sensor: true, shapes: line.shapes })
  assert.ok(near(eye([20, 0]), -2, 1e-6))
  // @ts-expect-error: three numbers.
  assert.throws(() => eye([20, 0, 0]), { code: 'bad-input', message: /of 2 normal numbers/ })
  for (const wrong of [[20], [], null, 0, { x: 1, y: 2 }, new Float32Array(2)]) assert.throws(() => eye(wrong as never), { code: 'bad-input' }) // prettier-ignore
  for (const wrong of [[NaN, 0], [0, Infinity], ['5', 0]]) assert.throws(() => eye(wrong as never), { code: 'bad-input' }) // prettier-ignore
  // The point comes after the solid, and not beside it, and a shape alone has no motion.
  for (const wrong of [[50, 0], post('it', [0, 0]).shapes[0], null, undefined, 'it']) assert.throws(() => gapTo(wrong as never), { code: 'bad-input', message: /gapTo\(solid\)\(\[50, 0\]\)/ }) // prettier-ignore
  const wall = gapTo({ ...post('it', [0, 0]), layer: undefined as never, shapes: [{ is: 'wall', path: [[0, 0]], thick: 10, top: 40 }] } as never) // prettier-ignore
  assert.throws(() => wall([20, 0] as never), { code: 'bad-input', message: /of 3 normal numbers/ })
})

test('`insideStep` does the step of the world, and its places have two numbers', () => {
  const make = (): World2D => {
    const world = open([
      post('post', [50, 0]),
      { ...post('cart', [0, 200]), motion: { is: 'carried', at: [0, 200] } },
      { ...post('door', [0, 300]), motion: { is: 'slide', along: [1, 0] } },
    ])
    world.add({ at: [28, 0], velocity: [4, 0], spin: 500, layer: 7 })
    world.hold(world.add({ at: [0, 0], layer: -3 }), true)
    world.carry('cart', { at: [2, 200], angle: 3 })
    world.aim('door', 1.5)
    return world
  }
  const [world, plain] = [make(), make()]
  const moments: readonly MomentInStep2D[] = insideStep(world)
  plain.step()
  assert.deepEqual([world.balls, world.hits, world.save()], [plain.balls, plain.hits, plain.save()])
  assert.ok(moments.length > 2, 'the hit is a moment')
  for (const { balls, velocities, middles, speeds } of moments)
    for (const pair of [balls, velocities, middles!, speeds!].flatMap((all) => [...all.values()])) assert.equal(pair.length, 2)
  const last = moments.at(-1)!
  const { x, y } = world.ball(1)!
  assert.deepEqual(last.balls.get(1), [x, y])
  assert.deepEqual(moments[1]!.velocities.get(1), [4000, 0])
  assert.deepEqual(last.velocities.get(2), [0, 0])
  assert.equal(last.q.get('door'), 1.5)
  assert.deepEqual(last.middles!.get('cart'), world.where('cart').at)
  assert.throws(() => insideStep({ ...world } as unknown as World2D), { code: 'bad-input', message: /around one/ })
})

test('`Watch` finds what a wrong solver does, on the right layer alone', () => {
  const start = (layer: number): World2D => {
    const world = open()
    world.add({ at: [0, 0], velocity: [1, 0], layer })
    return world
  }
  const judge = (
    world: World2D,
    options: WatchOptions<World2D> = {},
    before = (_step: number): unknown => undefined,
  ): string | undefined => {
    const watch = new Watch(world, options)
    for (let i = 0; i < 60; i++) {
      before(i)
      const fault = watch.step()
      if (fault) return fault
    }
    return undefined
  }
  // A post that only the judge knows.
  assert.match(judge(start(0), { solids: [post('ghost', [60, 0])] })!, /^ball 1 is .* mm inside of ghost$/)
  assert.match(judge(start(4), { solids: [post('ghost', [60, 0], 10, [2, 4])] })!, /inside of ghost/)
  assert.equal(judge(start(4), { solids: [post('ghost', [60, 0], 10, [2, 3])] }), undefined)
  assert.equal(judge(start(4), { solids: [post('ghost', [0, 0], 10, 0)] }), undefined)
  // A way that bends where nothing is, told without a height.
  const world = start(9)
  const inside = (given: World2D): readonly MomentInStep2D[] => {
    assert.equal(given, world, 'it gets the world of the game')
    return insideStep(given)
  }
  const pushAt = (when: number) => (step: number) => step === when && world.push(1, [0, 3])
  assert.equal(judge(world, { inside }, pushAt(20)), undefined, 'a push of the game comes between two steps')
  const wrong = (given: World2D): readonly MomentInStep2D[] => {
    const moments = insideStep(given)
    if (given.ball(1)!.x > 50 && given.ball(1)!.vy === 0) given.push(1, [0, 3])
    return moments
  }
  assert.match(judge(start(9), { inside: wrong })!, /^ball 1 got 4\.5 J\/kg of energy from nothing$/, 'one in a step is a fault')
  const crooked = start(9)
  crooked.force = ({ x, layer }: Ball2D) => (assert.equal(layer, 9), x > 50 && x < 55 ? [0, 9] : null)
  const honest = judge(crooked)
  assert.equal(honest, undefined, 'the judge asks `force`, too')
  const lies = (given: World2D): readonly MomentInStep2D[] =>
    insideStep(given).map((one, i, all) => (i === 0 ? one : { ...one, balls: new Map([[1, [one.balls.get(1)![0], i / all.length] as const]]) })) // prettier-ignore
  assert.match(judge(start(0), { inside: lies })!, /^ball 1 jumped/)
})

test('`Watch` sees balls of one layer in each other, and those on two layers not', () => {
  const world = open([post('post', [0, 100])])
  const [one, two] = [world.add({ at: [0, 0] }), world.add({ at: [0, 0], layer: 1 })]
  const watch = new Watch(world)
  assert.equal(watch.step(), undefined)
  assert.equal(world.change(two, { layer: 0 }), false)
  // They may pass each other. Then one goes away to its layer, and comes back when nobody ignores anybody.
  assert.equal(world.change(two, { layer: 0, ignores: [''] }), true)
  assert.equal(watch.step(), undefined)
  assert.equal(world.change(two, { layer: 1, ignores: [] }), true)
  assert.equal(watch.step(), undefined)
  assert.equal(world.change(two, { layer: 0 }), false)
  assert.equal(world.balls.length, 2)
  world.place(two, { at: [0, 60] })
  world.push(two, [0, 5])
  for (let i = 0; i < 40; i++) assert.equal(watch.step(), undefined)
  assert.ok(watch.deepest <= 0.0105 && one === 1)
})

test('`Stuck` counts for each layer, and tells the layer and no height', () => {
  const world = open()
  const ball = world.add({ at: [1, 2], layer: 5 })
  const options: StuckOptions<World2D> = { seconds: 0.5, mayRest: ({ layer, x }) => layer === 5 && x > 100 }
  const stuck = new Stuck(world, options)
  const look = (steps: number): string | undefined => {
    for (let i = 0; i < steps; i++) {
      world.step()
      const found = stuck.look()
      if (found) return found
    }
    return undefined
  }
  assert.equal(look(100), undefined)
  world.change(ball, { layer: 0 })
  assert.equal(look(100), undefined, 'on another layer it starts again')
  assert.equal(look(100), `ball 1 has been at 1.0, 2.0 for 0.5 s, and touches no solid`)
  world.change(ball, { layer: -5 })
  assert.equal(look(200), `ball 1 has been at 1.0, 2.0 on layer -5 for 0.5 s, and touches no solid`)
  world.place(ball, { at: [101, 0], layer: 5 })
  assert.equal(look(300), undefined)
})

test('the types take a world of each kind without a cast', () => {
  const [two, three]: [World2D, World] = [open(), createWorld()]
  const [watch, old]: [Watch<World2D>, Watch] = [new Watch(two), new Watch(three)]
  const [stuck, before]: [Stuck<World2D>, Stuck] = [new Stuck(two), new Stuck(three)]
  assert.deepEqual([watch.step(), old.step(), stuck.look(), before.look()], [undefined, undefined, undefined, undefined])
  // @ts-expect-error: a 2D solid has no height for a 3D world.
  new Watch(three, { solids: [post('it', [0, 0])] })
  // @ts-expect-error: a ball of a 2D world has no height.
  new Stuck(two, { mayRest: ({ z }) => z > 0 })
})

test('for the judge, an upright flipper reaches no farther if it is higher, and as far as its thicker end', () => {
  const bat = (top: number, more = {}): Solid => ({ id: 'bat', shapes: [{ is: 'wall', path: [[0, 0], [70, 0]], thick: 10, thickEnd: 30, bottom: -top, top }], motion: { is: 'hinge', at: [0, 0, 0], ...more }, bounce: 0.5, grip: 0.2 }) // prettier-ignore
  for (const top of [40, 1e9]) assert.equal(outsideOf(bat(top))([100, 0, 0]), 100 - 70 - 15)
  // One that leans may bring its height to the side.
  assert.ok(outsideOf(bat(40, { axis: [1, 0, 0] }))([100, 0, 0]) < 100 - 70 - 15)
})
