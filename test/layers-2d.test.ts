// The layers of a 2D world, and what it takes, refuses, and saves.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createWorld, PinertiaError, slope } from '../src/index.ts'
import type { Hit2D, Layer, NewBall2D, SavedWorld, Sensor2D, Shape2D, Solid2D, World2D, XY } from '../src/index.ts'
import { box } from './pushed-shapes.ts'
import { near, R } from './support.ts'

const stuff = { bounce: 1, grip: 0 }
const wall = (path: readonly XY[], thick = 10): Shape2D => ({ is: 'wall', path, thick })
const block = (corners: readonly XY[]): Shape2D => ({ is: 'block', corners, round: 1 })
type More = Partial<Omit<Solid2D, 'id' | 'shapes'>>
const solid = (id: string, shape: Shape2D, more: More = {}): Solid2D => ({ id, shapes: [shape], ...stuff, ...more })
const post = (id: string, x: number, more: More = {}): Solid2D => solid(id, wall([[x, 0]]), more)
const open = (solids: readonly (Solid2D | Sensor2D)[] = []): World2D => {
  const world = createWorld({ is2D: true })
  for (const one of solids) world.put(one)
  return world
}
const run = (world: World2D, steps: number): string[] => {
  const found: string[] = []
  for (let i = 0; i < steps; i++) {
    world.step()
    for (const { solid: id } of world.hits) found.push(id)
    for (const { what, solid: id } of world.crossings) found.push(`${what} ${id}`)
  }
  return found
}
const crate = (layer?: Layer): Solid2D =>
  solid('crate', block(box(40, -10, 60, 10)), { motion: { is: 'pushed', at: [50, 0], mass: 1, within: box(-500, -500, 500, 500) }, ...(layer !== undefined && { layer }) }) // prettier-ignore

test('a ball meets what is on its layer, and goes over and under all else', () => {
  const on = (layer: Layer, of?: Solid2D['layer']): boolean => {
    const world = open([post('it', 50, of === undefined ? {} : { layer: of })])
    world.add({ at: [0, 0], velocity: [2, 0], layer })
    return run(world, 60).includes('it')
  }
  for (const layer of [-99, -1, 0, 1, 42, 99]) {
    assert.ok(on(layer), 'all layers')
    assert.ok(on(layer, layer) && on(layer, [layer]))
    assert.equal(on(layer, layer === 99 ? 98 : layer + 1), false)
    assert.equal(on(layer, [-50, 50]), false)
    assert.ok(on(layer, [layer, layer === 99 ? 7 : layer + 1, -20]))
  }
})

test('balls and pushed solids meet only on one layer, and a pushed one on all layers meets all', () => {
  for (const layer of [0, 1, 99]) {
    const world = open([crate(1)])
    world.add({ at: [0, 0], velocity: [2, 0], layer })
    world.add({ at: [150, 0], layer: 1 })
    assert.equal(run(world, 60).includes('crate'), layer === 1)
    assert.equal(world.where('crate').at[0] > 50, layer === 1)
    const all = open([crate()])
    all.add({ at: [0, 0], velocity: [2, 0], layer })
    assert.ok(run(all, 60).includes('crate'))
  }
  const balls = open()
  balls.add({ at: [0, 0], velocity: [2, 0] })
  balls.add({ at: [60, 0], layer: 1 })
  run(balls, 60)
  assert.deepEqual([balls.ball(2)!.x, balls.ballHits.length], [60, 0])
})

test('`room` and `isFree` measure one layer, that of the ball or the one that is named', () => {
  const world = open([post('bridge', 0, { layer: 1 }), post('low', 100, { layer: [0, 2] })])
  assert.equal(world.room([0, 0], 1, { layer: 1 }), -6)
  assert.equal(world.room([0, 0], 1), 94)
  assert.equal(world.room([0, 0], 1, { layer: 3 }), Infinity)
  assert.equal(open([post('bridge', 0, { layer: 1 })]).room([0, 0], 5), Infinity)
  assert.equal(open([solid('big', wall([[0, 0]], 6_000_000))]).room([0, 0], 0), -3_000_000, 'no end of a wall shows')
  const ball = world.add({ at: [0, 0], ignores: ['ghost'] })
  const ghost = world.add({ at: [0, 50], layer: 1, tag: 'ghost' })
  world.add({ at: [50, 50], layer: 1 })
  assert.equal(world.room([0, 0], 1, ghost), -6)
  assert.equal(world.isFree([0, 50], 13.5), true)
  assert.equal(world.isFree([0, 50], 13.5, { layer: 1 }), false, 'nobody asks, and the ghost is there')
  assert.equal(world.isFree([0, 50], 13.5, { layer: 1, ball }), true, 'it goes through the ghost')
  assert.equal(world.isFree([50, 50], 13.5, { layer: 1, ball }), false)
  assert.equal(world.isFree([0, 50], 13.5, { ball: ghost }), true, 'its own place')
  assert.deepEqual([world.isFree([0, 0], 13.5, {}), world.isFree([0, 0], 13.5, { layer: 0, ball })], [false, true])
  for (const ask of [
    () => world.isFree([0, 0], 5, world.ball(ball) as never),
    () => world.room([0, 0], 5, world.balls[0] as never),
    () => world.ahead([0, 0], [1, 0], 5, world.balls[0] as never),
    () => world.fit([0, 0], 5, { layer: 1, ball } as never),
  ])
    assert.throws(ask, { code: 'bad-input', message: /has no field/ })
  assert.throws(() => world.isFree([0, 0], 5, { ball: 77 }), { code: 'unknown-id' })
  assert.throws(() => world.isFree([0, 0], 5, null as never), { code: 'bad-input' })
  for (const layer of [0.5, 100, -100, NaN, '1', [1], null])
    assert.throws(() => world.room([0, 0], 5, { layer: layer as never }), { code: 'bad-input' }, `${layer}`)
})

test('`ahead` and `fit` look on one layer, too', () => {
  const world = open([post('bridge', 100, { layer: 1 }), post('low', 200, { layer: 0 })])
  const ball = world.add({ at: [0, 0], radius: 5, layer: 1 })
  const from: XY = [0, 0]
  const by: XY = [900, 0]
  assert.equal(world.ahead(from, by, 5, ball)!.solid, 'bridge')
  assert.equal(world.ahead(from, by, 5)!.solid, 'low')
  assert.equal(world.ahead(from, by, 5, { layer: -7 }), null)
  assert.equal(world.ahead([-50, 0], by, 5, { layer: 1 })!.ball, ball)
  assert.equal(world.ahead([-50, 0], by, 5, { layer: 1, ball })!.solid, 'bridge')
  const { at, place, away } = world.ahead(from, by, 5, ball)!
  assert.deepEqual([at.length, place.length, away.length], [2, 2, 2])
  assert.ok(near(at[0], 90, 1e-6) && near(place[0], 95, 1e-6) && away[0] === -1)
  assert.throws(() => world.ahead([2e9, 0], [1, 0], 5, { layer: 99 }), /1,000 km/)
  assert.ok(world.ahead([-9e8, 0], [9.9e8, 0], 5, { layer: 1, ball }), 'a layer is no way')

  // It grew beside the bridge, where it touches it. Only there, it has to go aside.
  assert.deepEqual(world.fit([85, 0], 20, 10), [85, 0])
  const aside = world.fit([85, 0], 20, { layer: 1, from: 10 })!
  assert.ok(near(aside[0], 75, 0.02), `${aside}`)
  assert.equal(world.fit([85, 0], 20, { layer: 1 }), null)
  assert.deepEqual(world.fit([85, 0], 20, { layer: 1, from: 10 }, ['bridge']), [85, 0])
  assert.deepEqual(world.fit([85, 0], 20, undefined, []), [85, 0])
  assert.throws(() => world.fit([85, 0], 20, { from: 0 }), { code: 'bad-input' })
})

test('`place` keeps the layer of a ball, and `add` begins on layer 0', () => {
  const world = open([post('low', 50, { layer: 0 })])
  const ball = world.add({ at: [0, 0] })
  assert.equal(world.ball(ball)!.layer, 0)
  world.place(ball, { at: [0, 0], layer: 3 })
  assert.equal(world.ball(ball)!.layer, 3)
  world.place(ball, { at: [50, 0] })
  assert.equal(world.ball(ball)!.layer, 3)
  assert.throws(() => world.place(ball, { at: [50, 0], layer: 0 }), { code: 'place-taken', message: /at 50, 0, because low/ })
  assert.throws(() => world.add({ at: [50, 0] }), { code: 'place-taken' })
  assert.equal(world.ball(ball)!.layer, 3)
  assert.equal(Object.is(world.ball(world.add({ at: [0, 0], layer: -0 }))!.layer, 0), true, 'no -0')
})

test('another layer changes no digit of a ball, and it goes on as if it always was there', () => {
  // With places that a way through mm would round.
  const make = (layer: Layer): [World2D, number] => {
    const world = open([solid('room', wall([[-200, -200], [200, -200], [200, 200], [-200, 200], [-200, -200]]), { grip: 0.7, bounce: 0.8 })]) // prettier-ignore
    world.gravity = [0.3, -9.81]
    const ball = world.add({ at: [0.1, 0.2], velocity: [1.1, 2.3], spin: 777, layer })
    return [world, ball]
  }
  for (const other of [1, -1, 99, -99]) {
    const [[goes, one], [stays, two]] = [make(0), make(0)]
    for (let i = 0; i < 300; i++) {
      goes.step()
      stays.step()
      // Not at the wall, where the touch begins again.
      const isThere = i % 7 === 3 && goes.room([goes.ball(one)!.x, goes.ball(one)!.y], 13.5) > 20
      if (isThere) assert.equal(goes.change(one, { layer: goes.ball(one)!.layer === 0 ? other : 0 }), true)
      const { layer: _, ...rest } = goes.ball(one)!
      const { layer: __, ...same } = stays.ball(two)!
      assert.deepEqual(rest, same, `layer ${other}, step ${i}`)
    }
  }
})

test('`change` looks at everything first, and then does all of it or nothing', () => {
  const world = open([
    post('post', 0, { layer: 1 }),
    solid(
      'rail',
      wall([
        [100, -50],
        [100, 50],
      ]),
      { layer: 2 },
    ),
  ])
  const ball = world.add({ at: [0, 0], radius: 5 })
  const all = (): unknown => world.save()
  const refused = (to: Parameters<World2D['change']>[1], why: string): void => {
    const before = all()
    assert.equal(world.change(ball, to), false, why)
    assert.deepEqual(all(), before, why)
  }
  refused({ layer: 1 }, 'a post is there')
  refused({ layer: 1, radius: 2, tag: 'x', mass: 3 }, 'a post is there, also for a smaller one')
  assert.throws(() => world.change(ball, { layer: 100, radius: 2 }), { code: 'bad-input' })
  assert.throws(() => world.change(ball, { layer: 2, radius: 0.1 }), { code: 'bad-input' })
  assert.equal(world.ball(ball)!.layer, 0)

  // Beside the rail there is room for the final radius alone, and a larger one goes aside.
  world.place(ball, { at: [88, 0] })
  assert.equal(world.change(ball, { layer: 2, radius: 20 }), true)
  assert.ok(near(world.ball(ball)!.x, 75, 0.02), `${world.ball(ball)!.x}`)
  world.change(ball, { layer: 0, radius: 40 })
  refused({ layer: 2 }, 'too large for this place')
  assert.equal(world.change(ball, { layer: 2, radius: 20 }), true, 'small enough when it is there')

  // Tags and `ignores` count as they will be.
  const blue = world.add({ at: [75, 0], layer: 0, tag: 'blue', radius: 5 })
  refused({ layer: 0 }, 'the blue one is there')
  assert.equal(world.change(ball, { layer: 0, ignores: ['blue'] }), true)
  assert.equal(world.change(ball, { layer: 2 }), true)
  refused({ layer: 0, ignores: [] }, 'it would no longer ignore the blue one')
  assert.equal(world.change(blue, { ignores: ['red'] }), true)
  assert.equal(world.change(ball, { layer: 0, ignores: [], tag: 'red' }), true, 'the blue one ignores it now')
})

test('a held ball changes its layer and stays held, and `change` in `decide` and `force` is told', () => {
  const world = open([post('post', 0, { layer: 1 })])
  const ball = world.add({ at: [0, 0] })
  world.hold(ball, true)
  assert.equal(world.change(ball, { layer: 1 }), false)
  assert.equal(world.change(ball, { layer: 2 }), true)
  assert.deepEqual([world.ball(ball)!.held, world.ball(ball)!.layer], [true, 2])
  world.hold(ball, false)
  for (const layer of [1, 2, 3]) {
    const one = open([post('post', 0, { layer: 1 })])
    const id = one.add({ at: [0, 0], layer: 5 })
    one.force = () => (one.change(id, { layer }), null)
    assert.throws(() => one.step(), { code: 'change-in-step' }, `layer ${layer}`)
  }
})

test('a sensor on both layers tells nothing of a change, and another one tells it in the next step', () => {
  const zone = (id: string, layer?: Solid2D['layer']): Sensor2D => ({ id, sensor: true, shapes: [block(box(-90, -90, 90, 90))], ...(layer !== undefined && { layer }) }) // prettier-ignore
  const world = open([zone('all'), zone('both', [0, 1]), zone('low', 0), zone('high', 1), zone('apart', [0, 5])])
  const ball = world.add({ at: [0, 0], velocity: [0.1, 0] })
  assert.deepEqual(run(world, 1).sort(), ['enter all', 'enter apart', 'enter both', 'enter low'])
  world.change(ball, { layer: 1 })
  assert.deepEqual(run(world, 1).sort(), ['enter high', 'leave apart', 'leave low'])
  assert.deepEqual(run(world, 5), [])
  world.change(ball, { layer: 0 })
  world.change(ball, { layer: 5 })
  assert.deepEqual(run(world, 1).sort(), ['enter apart', 'leave both', 'leave high'])
})

test('what let a ball pass lets it pass on another layer, too, if it is there', () => {
  let asked = 0
  const gate = solid('gate', block(box(-100, -100, 100, 100)), { layer: [0, 1], decide: () => (asked++, 'pass') })
  const world = open([gate])
  const ball = world.add({ at: [-150, 0], velocity: [1, 0] })
  assert.deepEqual(run(world, 24), ['pass gate'])
  assert.equal(world.change(ball, { layer: 1 }), true)
  assert.deepEqual(run(world, 12), [])
  assert.equal(world.change(ball, { layer: 7 }), true)
  run(world, 1)
  assert.equal(world.change(ball, { layer: 0 }), false, 'it has left the gate there')
  assert.equal(asked, 1)
})

test('`world.solids` gives what the game gave, and makes the same world again', () => {
  const decide = ({ away }: Hit2D): 'pass' | 'bounce' => (away[0] > 0 ? 'pass' : 'bounce')
  const given: (Solid2D | Sensor2D)[] = [
    post('all', 0),
    post('two', 100, { layer: [1, 0] }),
    post('gate', 200, { layer: 3, decide }),
    crate(1),
    solid('door', block([[300, 0], [400, 0], [400, 50], [350, 20], [300, 50]]), { motion: { is: 'slide', along: [0.6, 0.8] } }), // prettier-ignore
    solid('bat', wall([[0, 300], [80, 300]]), { motion: { is: 'hinge', at: [0, 300], stops: [-20, 20], tipSpeed: { up: 5 } }, brake: 0.1 }), // prettier-ignore
    {
      id: 'eye',
      sensor: true,
      shapes: [
        wall([
          [0, 500],
          [90, 500],
        ]),
      ],
      layer: [0, 1, 5],
    },
  ]
  // In the save, a crate has its place, so a brake of a hinge is the only thing to leave out.
  const { brake: _, ...bat } = given[5] as Solid2D
  given[5] = bat
  const world = open(given)
  assert.deepEqual(world.solids, given)
  assert.equal(world.solids, world.solids)
  for (const one of world.solids) for (const value of [one, one.shapes, one.shapes[0], one.layer].filter((x) => typeof x === 'object')) assert.ok(Object.isFrozen(value)) // prettier-ignore
  const again = open()
  for (const one of world.solids) again.put(one)
  assert.deepEqual(again.save(), world.save())
  assert.deepEqual(open([post('it', 0, { layer: [0, 1] })]).save(), open([post('it', 0, { layer: [1, 0] })]).save())
  // Its own copy: the game may use its lists again.
  const list = [1, 2]
  const own = open([post('it', 0, { layer: list })])
  list[0] = 7
  assert.deepEqual(own.solids[0]!.layer, [1, 2])
  own.remove('it')
  assert.deepEqual(own.solids, [])
})

test('`decide` may be a method of a class, and is asked as such, also when the solid is put again', () => {
  class Gate implements Solid2D {
    readonly id = 'gate'
    readonly shapes = [wall([[50, -50], [50, 50]])] // prettier-ignore
    readonly bounce = 0
    readonly grip = 0
    readonly tag = 'mine'
    decide(this: Solid2D, hit: Hit2D, ball: { readonly layer: Layer; readonly spin: number }): 'pass' | 'bounce' {
      assert.deepEqual([this.id, this.tag, hit.place.length, hit.away.length, ball.layer], ['gate', 'mine', 2, 2, 0])
      return 'pass'
    }
  }
  const world = open([new Gate()])
  const again = open(world.solids)
  for (const one of [world, again]) {
    one.add({ at: [0, 0], velocity: [3, 0] })
    assert.deepEqual(run(one, 30), ['pass gate'])
  }
})

test('a field that comes from a class is refused in 2D, too, because a copy would lose it without a word', () => {
  const world = open([post('it', 0)])
  const id = world.add({ at: [90, 0] })
  /** An object of a class that gives this by `get`, with all others as own fields. */
  const byClass = <T extends object>(own: T, name: string, value: unknown): T =>
    Object.assign(Object.create(Object.defineProperty({}, name, { get: () => value })) as T, own)
  const wrong: Record<string, () => unknown> = {
    'the speed of a new ball': () => world.add(byClass({ at: [0, 90] as XY }, 'velocity', [1, 0])),
    'the layer of a new ball': () => world.add(byClass({ at: [0, 90] as XY }, 'layer', 1)),
    'the gravity of a new ball': () => world.add(byClass({ at: [0, 90] as XY }, 'gravity', [0, 0])),
    'the layer of a ball': () => world.change(id, byClass({ mass: 2 }, 'layer', 1)),
    'the tags that a ball ignores': () => world.change(id, byClass({ mass: 2 }, 'ignores', ['x'])),
    'the spin of a ball': () => world.place(id, byClass({ at: [0, 90] as XY }, 'spin', 9)),
    'the layer of a solid': () => world.put(byClass(post('new', 300), 'layer', 1)),
    'the kick of a solid': () => world.put(byClass(post('new', 300), 'kick', 1)),
    'the end of a wall': () => world.put(solid('new', byClass(wall([[300, 0]]), 'thickEnd', 3))),
    'the stops of a hinge': () =>
      world.put(post('new', 300, { motion: byClass({ is: 'hinge', at: [300, 0] }, 'stops', [0, 9]) })),
    'the layer of a question': () => world.room([0, 200], 5, byClass({}, 'layer', 1)),
  }
  const before = world.save()
  for (const [name, call] of Object.entries(wrong)) assert.throws(call, /comes from its class[^]*Fix: give a plain object/, name)
  assert.deepEqual(world.save(), before)
})

test('in `decide`, a game may keep something in its solid and its ball, in both kinds of world', () => {
  for (const world of [createWorld(), createWorld({ is2D: true })]) {
    const v = (x: number, y: number): never => (world.is2D ? [x, y] : [x, y, 0]) as never
    const notes: unknown[] = []
    const gate = {
      id: 'gate',
      shapes: [{ is: 'wall', path: [[0, 0]], thick: 10, ...(!world.is2D && { bottom: -20, top: 20 }) }],
      ...stuff,
      count: undefined as number | undefined,
      decide(ball: object, at: object) {
        this.count = (this.count ?? 0) + 1
        Object.assign(ball, { points: 5 })
        Object.assign(at, { seen: true })
        notes.push(this.count)
        return 'bounce'
      },
    }
    world.put(gate as never)
    world.put({ ...gate, id: 'other', shapes: [{ ...gate.shapes[0]!, path: [[100, 0]] }], decide: undefined } as never)
    world.add({ at: v(50, 0), velocity: v(3, 0), radius: 13.5 })
    for (let i = 0; i < 120; i++) world.step()
    assert.ok(notes.length >= 2, `${notes.length}`)
    assert.deepEqual(notes, notes.map((_, i) => i + 1)) // prettier-ignore
    assert.ok(Object.isFrozen(world.solids[0]) && Object.isFrozen(world.balls[0]), 'what the world shows stays as it is')
  }
})

test('a wrong `layer` has its own error', () => {
  const says = (more: object, what: RegExp): void =>
    assert.throws(() => open([post('it', 0, more as More)]), { code: 'bad-input', message: what }, JSON.stringify(more))
  says({ layer: [] }, /its layers are \[\]/)
  says({ layer: [1, 1] }, /its layers are \[1,1\]/)
  says({ layer: [0, -0] }, /its layers are/)
  for (const layer of [100, -100, 0.5, NaN, null, true, '1', {}, [0, 100], [undefined], [[1]]]) says({ layer }, /layer/)
  const inside = { ...wall([[0, 0]]), layer: 1 } as unknown as Shape2D // prettier-ignore
  assert.throws(() => open([solid('it', inside)]), /belongs to the whole solid/)
  for (const one of [null, 5, 'wall', undefined]) assert.throws(() => open([{ ...post('it', 0), shapes: [one as never] }]), { code: 'bad-input' }) // prettier-ignore
  const { motion } = crate()
  assert.throws(() => open([{ ...crate(), motion: motion!, layer: [0] }]), /list of layers.*one `layer`/s)
})

test('brakes: a rolling ball has one, and a pushed solid has none', () => {
  const far = (brake: number): number => {
    const world = createWorld({ gravity: [0, -9.81] })
    world.put(solid('ground', wall([[-500, 0], [5000, 0]]), { bounce: 0, grip: 0.5, ...(brake > 0 && { brake }) })) // prettier-ignore
    const ball = world.add({ at: [0, 18.5], velocity: [1, 0] })
    for (let i = 0; i < 240; i++) world.step()
    return world.ball(ball)!.x
  }
  assert.ok(far(0.05) < far(0) - 100, `${far(0.05)} of ${far(0)}`)
  const pushed = crate()
  const motion = pushed.motion as Extract<Solid2D['motion'], { is: 'pushed' }>
  open([{ ...pushed, motion: { ...motion, brake: 0 } }])
  open([{ ...pushed, brake: 0 }])
  for (const wrong of [
    { ...pushed, motion: { ...motion, brake: 0.1 } },
    { ...pushed, brake: 0.1 },
  ])
    assert.throws(() => open([wrong as Solid2D]), { code: 'bad-input', message: /Fix: slow it with `pull`/ })
  for (const wrong of [
    post('it', 0, { spinBrake: 0.1 } as never),
    { id: 'eye', sensor: true, shapes: [wall([[0, 0]])], brake: 0 },
    { id: 'eye', sensor: true, shapes: [wall([[0, 0]])], spinBrake: 0.5 },
  ])
    // prettier-ignore
    assert.throws(() => open([wrong as Solid2D]), { code: 'bad-input', message: /has no field "(spinBrake|brake)"/ })
  open([solid('flap', wall([[0, 0], [50, 0]]), { motion: { is: 'hinge', at: [0, 0], tipBrake: 0.1 } })]) // prettier-ignore
})

/** A game in the middle, with a ball on each of three layers, one held, a pull that waits, and a crate. */
function middle(): World2D {
  const world = open([
    crate(1),
    solid('room', wall([[-300, -300], [300, -300], [300, 300], [-300, 300], [-300, -300]]), { grip: 0.5 }), // prettier-ignore
    solid('bridge', wall([[-300, 100], [300, 100]]), { layer: [1, 2] }), // prettier-ignore
  ])
  world.gravity = [0.1, -3]
  world.add({ at: [0, 0], velocity: [1, 2], layer: 1, gravity: [1, 1] })
  world.add({ at: [-100, 0], velocity: [1, 2], spin: 900 })
  world.hold(world.add({ at: [-200, 0], layer: -99 }), true)
  for (let i = 0; i < 50; i++) world.step()
  world.pull('crate', [1, 2])
  return world
}
const copyOf = (saved: SavedWorld): SavedWorld => JSON.parse(JSON.stringify(saved)) as SavedWorld

test('a save goes on with the same digits, and only into a world of its own kind', () => {
  const world = middle()
  const saved = copyOf(world.save())
  assert.equal(saved.is2D, true)
  const other = createWorld({ gravity: [5, 5] })
  for (const one of world.solids) other.put(one)
  other.load(saved)
  assert.deepEqual(other.gravity, [0.1, -3])
  for (let i = 0; i < 200; i++) {
    world.step()
    other.step()
    assert.deepEqual([other.balls, other.hits, other.pushedHits, other.where('crate')], [world.balls, world.hits, world.pushedHits, world.where('crate')]) // prettier-ignore
  }
  // A solid that came in another order stands where it stood in the save, also if the game has read the list before.
  const mixed = createWorld({ gravity: [0, 0] })
  for (const one of [...world.solids].reverse()) mixed.put(one)
  assert.deepEqual(mixed.solids.map(({ id }) => id), world.solids.map(({ id }) => id).reverse()) // prettier-ignore
  mixed.load(saved)
  assert.deepEqual(mixed.solids, world.solids)
  const three = createWorld()
  assert.equal('is2D' in three.save(), false)
  assert.throws(() => three.load(saved), { code: 'wrong-save', message: /from a 2D world, and this one is 3D/ })
  assert.throws(() => open().load(three.save()), { code: 'wrong-save', message: /from a 3D world, and this one is 2D/ })
  for (const format of ['4', '5', '6', 3, 4, 5, null]) assert.throws(() => world.load({ ...saved, format: format as never }), { code: 'wrong-save' }) // prettier-ignore
  for (const format of ['4', '5', '6'])
    assert.throws(() => world.load({ ...saved, format: format as never }), new RegExp(`its format is the text "${format}", and this is format 6`))
  for (const is2D of ['false', 'true', 1, 0, null, false])
    for (const [one, save] of [[world, saved], [three, three.save()]] as const) assert.throws(() => one.load({ ...save, is2D: is2D as never }), { code: 'wrong-save', message: /its `is2D` is / }) // prettier-ignore
})

test('a save with a height that is no layer, or with a motion out of the plane, is refused, also into a changed table', () => {
  const world = middle()
  const before = world.save()
  type Rows = { world: unknown[]; balls: unknown[][] }
  const good = copyOf(before)
  const other = createWorld({ gravity: [5, 5] })
  for (const one of world.solids) other.put(one.id === 'room' ? ({ ...one, bounce: 0.1 } as Solid2D) : one)
  other.load(good, { solidsMayDiffer: true })
  const empty = other.save()

  // Each number that is 0 in all of them is changed, one after the other. In 2D, each one of a height is among them.
  const rows = (good.data as { engine: Rows }).engine
  const names = { vz: 7, wx: 8, wy: 9 }
  const ball = (field: number, value: number) => (engine: Rows, place: number): void => void (engine.balls[place]![field] = value) // prettier-ignore
  const wrong: Record<string, (engine: Rows, place: number) => void> = {
    ...Object.fromEntries(Object.entries(names).map(([name, field]) => [name, ball(field, 0.5)])),
    'a height between two layers': ball(4, 12),
    'a layer that is none': ball(4, 1e7 * 100),
    'its own gravity': ball(20, 1),
  }
  for (const [name, change] of Object.entries(wrong))
    for (let place = 0; place < rows.balls.length; place++) {
      const save = copyOf(good)
      change((save.data as { engine: Rows }).engine, place)
      assert.throws(() => world.load(save), { code: 'wrong-save' }, `${name}, place ${place}`)
      assert.throws(() => other.load(save, { solidsMayDiffer: true }), { code: 'wrong-save' }, `${name}, place ${place}, changed table`) // prettier-ignore
    }
  const save = copyOf(good)
  const { world: numbers } = (save.data as { engine: Rows }).engine
  const down = numbers.indexOf(-3) + 1
  assert.equal(numbers[down], 0)
  numbers[down] = -9.81
  assert.throws(() => world.load(save), { code: 'wrong-save' }, 'gravity')
  assert.deepEqual([world.save(), other.save()], [before, empty], 'nothing has changed')
})

test('a list of balls that a game takes apart is whole again, and every pair is its own', () => {
  const world = middle()
  const list = world.balls as unknown as unknown[]
  list.pop()
  list.length = 0
  assert.equal(world.balls.length, 3)
  assert.equal(world.balls, world.balls)
  assert.equal(world.balls[0], world.ball(world.balls[0]!.id))
  assert.ok(Object.isFrozen(world.balls[0]) && Object.isFrozen(world.ball(1)!.gravity) && Object.isFrozen(world.gravity))
  assert.ok(Object.isFrozen(world.where('crate').at) && Object.isFrozen(world.where('crate').velocity))
  assert.equal(world.gravity, world.gravity)
  assert.throws(() => (world.gravity = slope(6.5) as never), PinertiaError)
  assert.throws(() => ((world as unknown as { ballbounce: number }).ballbounce = 0.5), TypeError)
  const place = world.fit([0, 0], 1) as unknown as number[]
  place[0]! += 5
  assert.deepEqual(world.fit([0, 0], 1), [0, 0])
})

test('the radius of a ball has a limit, everywhere the same', () => {
  const world = open()
  const ball = world.add({ at: [0, 0] })
  for (const call of [
    () => world.add({ at: [0, 0], radius: 1.1e9, layer: 4 }),
    () => world.change(ball, { radius: 1.1e9 }),
    () => world.isFree([0, 0], 1.1e9),
    () => world.room([0, 0], 1.1e9),
    () => world.ahead([0, 0], [1, 0], 1.1e9),
    () => world.fit([0, 0], 1.1e9),
    () => world.fit([0, 0], 1, 1.1e9),
  ])
    assert.throws(call, { code: 'bad-input' })
  // The largest ones on two layers beside each other never meet.
  const huge = open([post('it', 0, { layer: 1 })])
  huge.add({ at: [0, 0], radius: 1e9 })
  huge.add({ at: [0, 0], radius: 1e9, layer: -1 })
  assert.equal(huge.isFree([0, 0], 1e9, { layer: 0, ball: 1 }), true)
  assert.deepEqual(run(huge, 5), [])
})

test('`force` is a call of the world, as in 3D', () => {
  for (const world of [createWorld(), createWorld({ is2D: true })] as readonly World2D[]) {
    world.add({ at: world.is2D ? [0, 0] : ([0, 0, 0] as never) })
    const met: unknown[] = []
    world.force = function (this: unknown) {
      met.push(this)
      return null
    }
    world.step()
    assert.ok(met.length > 0 && met.every((one) => one === world))
  }
})

test('a list in the place of a number is told as a list', () => {
  const world = open()
  assert.throws(() => world.add({ at: [0, 0], layer: [1] as never }), /its layer is a list/)
  assert.throws(() => world.add({ at: [0, 0], mass: [1] as never }), /is a list/)
})

test('a ball that changes its layer goes on along everything that is on both layers', () => {
  const own = { bounce: 0.5, grip: 0.3 }
  const ring: Shape2D = { is: 'arc', at: [0, 0], radius: 120, start: 0, sweep: 360, thick: 10 }
  const hinge = { is: 'hinge', at: [0, 0], stops: [-30, 40], tipSpeed: { up: 5 } } as const
  const crate: Shape2D = { is: 'block', corners: box(-20, 3, 20, 33), round: 2 } // prettier-ignore
  const ground: Solid2D = { id: 'ground', shapes: [{ is: 'wall', path: [[-300, -10], [300, -10]], thick: 20 }], ...own } // prettier-ignore
  const scenes: Record<string, { solids: Solid2D[]; ball: NewBall2D; each?: (world: World2D, step: number) => void }> = {
    'a bend': { solids: [{ id: 'bend', shapes: [ring], ...own }], ball: { at: [0, R - 115], velocity: [3, 0], spin: -12_732 } },
    'a bend with a kick': { solids: [{ id: 'bend', shapes: [ring], ...own, kick: 2 }], ball: { at: [0, R - 115], velocity: [5, 0], spin: -21_220 } },
    'a flipper': {
      solids: [{ id: 'bat', shapes: [{ is: 'wall', path: [[0, 0], [80, 0]], thick: 16 }], motion: hinge, ...own }],
      ball: { at: [50 * Math.cos(-Math.PI / 6) + (8 + R) / 2, 50 * Math.sin(-Math.PI / 6) + (8 + R) * Math.cos(-Math.PI / 6)] },
      each: (world, step) => world.power('bat', step > 30 && step < 60),
    },
    'a crate': {
      solids: [ground, { id: 'crate', shapes: [crate], motion: { is: 'pushed', at: [0, 18], mass: 1, within: box(-200, -5, 200, 200) }, ...own }],
      ball: { at: [-22 - R, R], velocity: [0.5, 0] },
      each: (world) => world.pull('crate', [-1, 0]),
    },
    'a press': {
      solids: [ground, { id: 'press', shapes: [{ is: 'wall', path: [[-40, 60], [40, 60]], thick: 10 }], motion: { is: 'slide', along: [0, -1] }, ...own }],
      ball: { at: [0, R] },
      each: (world, step) => world.aim('press', step < 60 ? step / 2 : 60 - step / 2),
    },
  } // prettier-ignore
  const wrong: string[] = []
  for (const [name, { solids, ball, each }] of Object.entries(scenes))
    for (const layer of [undefined, [0, 1], [0, 3]] as const) {
      const play = (to: number): string[] => {
        const world = createWorld({ gravity: name.startsWith('a bend') ? [0, 0] : [0, -9.81] })
        for (const solid of solids)
          world.put(solid.motion?.is === 'pushed' || layer === undefined ? solid : ({ ...solid, layer } as Solid2D))
        const id = world.add(ball)
        return Array.from({ length: 120 }, (_, step) => {
          each?.(world, step)
          world.step()
          const { x, y, vx, vy, spin, layer: on } = world.ball(id)!
          assert.ok(world.change(id, { layer: on === 0 ? to : 0 }), `${name}: step ${step}`)
          return JSON.stringify([x, y, vx, vy, spin, world.hits, world.pushedHits, world.strained?.ball])
        })
      }
      const [stays, changes] = [play(0), play(layer?.[1] ?? 1)]
      const other = changes.findIndex((step, i) => step !== stays[i])
      if (other >= 0) wrong.push(`${name} on the layers ${layer ?? 'all'}, step ${other}: ${changes[other]}, not ${stays[other]}`)
    }
  assert.deepEqual(wrong, [])
})
