// Wrong input stops before anything changes, with the name of the solid and a way to repair it. Limits are errors, not surprises.
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  type BallSize,
  type BallState,
  type LoadOptions,
  type NewBall,
  type OwnValues,
  type Sensor,
  type Shape,
  type Solid,
  type World,
  type WorldOptions,
  type XY,
  type XYZ,
  createWorld,
} from '../src/index.ts'
import type { SolverWorld } from '../src/solver/world.ts'
import { box, pushed } from './pushed-shapes.ts'
import { ballOf, flipper, open, post, R, run, solid, state, STILL, wall } from './support.ts'

const it = solid('it', post(50, 50))
const shape = (fields: object): Solid => solid('it', fields as Shape)
const road = (path: readonly unknown[], fields: object = {}): Solid => shape({ is: 'road', path, width: 50, side: 10, ...fields })
const flat = (...outline: readonly unknown[]): Solid => shape({ is: 'floor', z: 0, outline })
const arc = (fields: object): Solid =>
  shape({ is: 'arc', at: [0, 0], radius: 50, start: 0, sweep: 90, thick: 10, bottom: 0, top: 40, ...fields })
const bat = (fields: object): Solid => flipper('it', 0, 0, 1, fields)
const change = (fields: object): Solid => ({ ...it, ...fields }) as Solid

const eye = (fields: object): Sensor => ({ id: 'it', sensor: true, shapes: it.shapes, ...fields })

const WRONG: Record<string, Solid | Sensor> = {
  'unknown field of a solid': change({ bouncy: 1 }),
  'unknown field of a shape': shape({ ...post(0, 0), hight: 3 }),
  'unknown shape': shape({ is: 'cube' }),
  'unknown motion': change({ motion: { is: 'fly' } }),
  'unknown field of a motion': change({ motion: { is: 'turn', at: STILL, speed: 3 } }),
  'missing bounce': change({ bounce: undefined }),
  'grip that is not finite': change({ grip: NaN }),
  'bounce over 1': change({ bounce: 1.1 }),
  'rubber without its fast share': change({ bounce: { slow: 0.8 } }),
  'rubber with an unknown field': change({ bounce: { slow: 0.8, fast: 0.5, floor: 0.1 } }),
  'rubber with a share over 1': change({ bounce: { slow: 1.1, fast: 0.5 } }),
  'rubber with text': change({ bounce: { slow: '0.8', fast: 0.5 } }),
  'rubber that gives back more of a fast hit': change({ bounce: { slow: 0.5, fast: 0.6 } }),
  'rubber that falls below a fifth': change({ bounce: { slow: 0.8, fast: 0.15 } }),
  'rubber as a list': change({ bounce: [0.8, 0.5] }),
  'no bounce at all': change({ bounce: null }),
  'yes in place of a grip': change({ grip: true }),
  'a list in place of a thickness': shape({ ...post(0, 0), thick: [10] }),
  'an object in place of a path': shape({ ...post(0, 0), path: {} }),
  'an object in place of an outline': shape({ is: 'floor', z: 0, outline: {} }),
  'an object in place of the path of a road': road({} as never),
  'a number in place of the stops': bat({ stops: 25 as never }),
  'stops that are no numbers': bat({ stops: [true, 25] as never }),
  'a number in place of a coil': bat({ tipSpeed: 8 as never }),
  'a number as its tag': change({ tag: 5 }),
  'a number in place of decide': change({ decide: 5 }),
  'one in place of true': change({ motion: { is: 'carried', at: STILL, letsGo: 1 } }),
  'kick below 0': change({ kick: -1 }),
  'kick that is no number': change({ kick: '2' }),
  'kick without a number': change({ kick: NaN }),
  'kick without its speed': change({ kick: { above: 0.1 } }),
  'kick above less than 0': change({ kick: { speed: 2, above: -1 } }),
  'kick with an unknown field': change({ kick: { speed: 2, above: 0, from: 1 } }),
  'kick and decide': change({ kick: 2, decide: () => 'bounce' }),
  'no shapes': change({ shapes: [] }),
  'floor with a dent': flat([0, 0], [100, 0], [50, 20], [100, 100], [0, 100]),
  'floor that crosses itself': flat([0, 0], [100, 100], [100, 0], [0, 100]),
  'floor without an area': flat([0, 0], [50, 0], [100, 0]),
  'floor with two points': flat([0, 0], [50, 0]),
  'road that folds in a bend': road([[0, 0, 0], [100, 0, 0], [105, 5, 0], [100, 10, 0], [0, 10, 0]]), // prettier-ignore
  'road that turns back': road([[0, 0, 0], [300, 0, 0], [0, 20, 0]]), // prettier-ignore
  'road with the same point twice': road([[0, 0, 0], [0, 0, 0], [100, 0, 0]]), // prettier-ignore
  'road straight up': road([[0, 0, 0], [100, 0, 0], [100, 0, 90]]), // prettier-ignore
  'road with one point': road([[0, 0, 0]]),
  'road without heights': road([[0, 0], [100, 0]]), // prettier-ignore
  'road without width': road([[0, 0, 0], [100, 0, 0]], { width: 0 }), // prettier-ignore
  'wall upside down': shape(wall([[0, 0]], 4, 40, 0)),
  'wall without thickness': shape(wall([[0, 0]], 0)),
  'wall without points': shape(wall([])),
  'wall with text in a point': shape({ ...wall([]), path: [['5', 0]] }),
  'radius as text': arc({ radius: '50' }),
  'thin end of 0': shape({ ...wall([[0, 0], [50, 0]]), thickEnd: 0 }), // prettier-ignore
  'arc thicker than its radius': arc({ thick: 120 }),
  'arc over a full circle': arc({ sweep: 400 }),
  'arc without a sweep': arc({ sweep: 0 }),
  'both stops the same': bat({ stops: [5, 5] }),
  'stops of which one is no number': bat({ stops: [{}, 90] as never }),
  'stops that are too far to calculate with': bat({ stops: [0, 1e12] }),
  'flipper that weighs too little to divide by it': bat({ tipMass: Number.MIN_VALUE }),
  'pushed solid that weighs too little to divide by it': pushed('it', [50, 50], box(-10, -10, 10, 10), { mass: Number.MIN_VALUE }), // prettier-ignore
  'wall too far away to calculate with': shape(wall([[1e200, 0]])),
  'road too far away to calculate with': road([[0, 0, 0], [100, 0, 1e12]]), // prettier-ignore
  'flipper without stops': bat({ stops: undefined as never }),
  'flipper with a brake': bat({ tipBrake: 0.1 }),
  'spinner with too strong a brake': bat({ tipSpeed: undefined as never, tipBrake: 1.5 }),
  'spinner that hangs too strongly': bat({ tipSpeed: undefined as never, axis: [1, 0, 0], hang: 1.5 }),
  'spinner that hangs on an upright axis': bat({ tipSpeed: undefined as never, hang: 0.5 }),
  'flipper that hangs': bat({ axis: [1, 0, 0], hang: 0.5 }),
  'flipper without weight': bat({ tipMass: 0 }),
  'flipper that is too fast': bat({ tipSpeed: { up: 13 } }),
  'flipper that falls too fast': bat({ tipSpeed: { up: 5, down: 13 } }),
  'flipper with half of a coil': bat({ tipSpeed: { down: 3 } as never }),
  'axis that is too long': change({ motion: { is: 'turn', at: STILL, axis: [0, 0, 2] } }),
  'no coil, said with false': bat({ tipSpeed: false as never }),
  'no motion, said with false': change({ motion: false }),
  'a list in place of a motion': change({ motion: [] }),
  'way that is too long': change({ motion: { is: 'slide', along: [1, 1, 0] } }),
  'sensor without an inside': eye({ shapes: flat([0, 0], [100, 0], [0, 100]).shapes }),
  'sensor that is a hinge': eye({ motion: bat({}).motion }),
  'sensor that is carried': eye({ motion: { is: 'carried', at: STILL } }),
  'sensor that decides': eye({ decide: () => 'pass' }),
  'sensor that kicks': eye({ kick: 1 }),
  'sensor with a bounce': eye({ bounce: 0 }),
  'ground that moves': eye({ brake: 0.1, shapes: flat([0, 0], [100, 0], [0, 100]).shapes, motion: { is: 'turn', at: STILL } }), // prettier-ignore
}

test('a wrong solid stops with its name and a repair', () => {
  const physics = open()
  for (const [name, wrong] of Object.entries(WRONG)) {
    // A field with a wrong name would hide what is really wrong.
    if (!/unknown field|^sensor (that|with)/.test(name))
      assert.throws(
        () => physics.put(wrong),
        ({ message }: Error) => !message.includes('has no field'),
        name,
      )
    assert.throws(() => physics.put(wrong), /^PinertiaError: it: [^\n]+\.\nFix: .+\.$/, name)
  }
  assert.throws(() => physics.put(change({ id: '' })), /no id[\s\S]*Fix:/)
  assert.equal(physics.room(STILL, 1), Infinity, 'nothing of it is there')
})

test('rubber that is just inside of its limits is taken', () => {
  const physics = open()
  for (let slow = 0; slow <= 100; slow++)
    for (const fast of [slow / 500, slow / 100])
      physics.put(change({ id: `${slow} ${fast}`, bounce: { slow: slow / 100, fast } }))
})

test('the repair of rubber that gives back too little is taken', () => {
  for (const slow of [0.501, 0.5, 0.3337, 0.9999, 1, 0.0123]) {
    const least = Number(/here ([\d.]+\d)/.exec(fixOf(() => open().put(change({ bounce: { slow, fast: slow / 10 } }))))![1])
    open().put(change({ bounce: { slow, fast: least } }))
    assert.ok(least < slow / 5 + 0.0011, `${least} is much more than a fifth of ${slow}`)
  }
})

test('a wrong call stops with a repair', () => {
  const arm = solid('arm', wall([[200, 0], [300, 0]]), { motion: { is: 'turn', at: [200, 0, 0] } }) // prettier-ignore
  const lift = solid('lift', post(-200, 0), { motion: { is: 'carried', at: [-200, 0, 0] } })
  const physics = open([it, arm, lift, flipper('bat', 0, 300, 1)])
  const id = physics.add(state([0, 0, 20]))
  const calls: Record<string, () => unknown> = {
    'unknown solid': () => physics.switch('nobody', true),
    'coil on a wall': () => physics.power('it', true),
    'press in the past': () => physics.power('it', true, -1),
    'aim at a wall': () => physics.aim('it', 1),
    'aim that is too fast': () => physics.aim('arm', 90),
    'aim at nothing': () => physics.aim('arm', NaN),
    'moved of a wall': () => physics.moved('it'),
    'one ball too many': () => physics.add(state([100, 0, 20])),
    'place that is not a number': () => physics.place(id, state([0, NaN, 0])),
    'place inside of a solid': () => physics.place(id, state([50, 50, 20])),
    'speed that is not a number': () => physics.place(id, state(STILL, [NaN, 0, 0])),
    'place too far away to calculate with': () => physics.place(id, state([1e200, 0, 0])),
    'mass too small to divide by it': () => physics.change(id, { mass: Number.MIN_VALUE }),
    'push without an end': () => physics.push(id, [Infinity, 0, 0]),
    'unknown field of a ball': () => physics.place(id, { ...state(STILL), sound: 1 } as never),
    'another size for a ball that only moves': () => physics.place(id, { ...state(STILL), radius: 5 } as never),
    'a number as the tag of a ball': () => physics.change(id, { tag: 5 as never }),
    'a number as the tag of a new ball': () => physics.add({ ...state(STILL), tag: 5 as never }),
    'text as the radius of a new ball': () => physics.add({ ...state(STILL), radius: '5' as never }),
    'yes as the grip of a ball': () => physics.change(id, { grip: true as never }),
    'text for two balls': () => (physics.ballGrip = '0.5' as never),
    'a force that is no function': () => (physics.force = false as never),
    'a force that is left out': () => (physics.force = undefined as never),
    'press after a text': () => physics.power('bat', true, '0.1' as never),
    'room for no number': () => physics.room([0, 0, 50], false as never),
    'free place for a text': () => physics.isFree([0, 0, 50], '2' as never),
    'nothing to change': () => physics.change(id, undefined as never),
    'way of a ball without an end': () => physics.ahead([-60, 0, 15], [80, 0, 0], Infinity),
    'fit without an end': () => physics.fit([0, 0, 50], Infinity),
    'number in place of a change': () => physics.change(id, 20 as never),
    'list in place of a change': () => physics.change(id, [20] as never),
    'number in place of a ball': () => physics.add(20 as never),
    'list in place of a ball': () => physics.add([0, 0, 90] as never),
    'nothing in place of the options of a load': () => physics.load(physics.save(), null as never),
    'nothing in place of the options of a world': () => createWorld(null as never),
    'unknown field of a pose': () => physics.carry('lift', { at: [-200, 0], angle: 0, angl: 90 } as never),
    'no pose': () => physics.carry('lift', null as never),
    'pose without an angle': () => physics.carry('lift', { at: [-200, 0] } as never),
    'place in space in place of a pose': () => physics.carry('lift', { at: [-200, 0, 0], angle: 0 } as never),
    'unknown option of a load': () => physics.load(physics.save(), { solidMayDiffer: true } as never),
    'option of a load as a text': () => physics.load(physics.save(), { solidsMayDiffer: 'false' as never }),
    'text as the number of balls': () => createWorld({ maxBalls: '3' as never }),
    'unknown option of a world': () => createWorld({ maxBall: 1 } as never),
    'gravity that is not a number': () => (physics.gravity = [0, NaN, 0]),
    'unknown ball': () => physics.remove(77),
    'coil that is neither on nor off': () => physics.power('bat', 'false' as never),
    'switch without a word': () => physics.switch('it', undefined as never),
    'hold that is neither on nor off': () => physics.hold(id, 1 as never),
    'nothing to put': () => physics.put(undefined as never),
    'nothing to add': () => physics.add(undefined as never),
    'free place that is not a number': () => physics.isFree([NaN, 0, 0], 5),
    'free place for no size': () => physics.isFree([0, 0, 50], undefined as never),
    'free place for less than nothing': () => physics.isFree([50, 50, 20], -50),
    'free place without an unknown ball': () => physics.isFree([0, 0, 50], 5, 77),
    'room at no place': () => physics.room([0, NaN, 0], 5),
    'room for less than nothing': () => physics.room(STILL, -1),
    'fit from no size': () => physics.fit(STILL, 5, NaN),
    'fit without an unknown solid': () => physics.fit(STILL, 5, 5, ['nobody']),
    'saved game of another behavior': () => physics.load({ ...physics.save(), behavior: 0 }),
    'saved game of another format': () => physics.load({ ...physics.save(), format: 1 }),
    'no saved game': () => physics.load(null as never),
    'saved game without its data': () => physics.load({ ...physics.save(), data: null }),
    'saved game with a part missing': () =>
      physics.load({ ...physics.save(), data: { ...(physics.save().data as object), waits: undefined } }),
  }
  for (const [name, call] of Object.entries(calls)) assert.throws(call, /^PinertiaError: [^\n]+\.\nFix: .+\.$/, name)
  assert.throws(() => physics.add({ ...state(STILL), radius: 0 }), /radius[\s\S]*Fix:/)
  // One that is too large needs another repair than 0.
  assert.throws(
    () => physics.add({ ...state(STILL), radius: 2e9 }),
    /A new ball: the radius is 2000000000\.\nFix: use more than 0, up to 1e9 mm/,
  )
  assert.throws(() => physics.room(STILL, 2e9), /Fix: use 0 or more, up to 1e9 mm/)
  // "It is 0.5, use a share from 0 to 1" would not say what is wrong.
  assert.throws(calls['text for two balls']!, /it is the text "0\.5"/)
  assert.throws(calls['free place for a text']!, /the radius is the text "2"/)
  // A radius in meters is the usual mistake with units.
  assert.throws(() => physics.add({ ...state(STILL), radius: 0.0135 }), /radius is 0.0135 mm[\s\S]*Fix: use at least 0.5/)
  assert.throws(() => createWorld({ maxBalls: 0 }), /Fix:/)
  createWorld({ maxBalls: Infinity })
  assert.throws(() => physics.add({ ...state(STILL), bouncy: 1 } as never), /Fix: use only at, velocity, .*bounce, grip, ignores/)
  assert.deepEqual([ballOf(physics).x, physics.gravity[1]], [0, 0], 'nothing has changed')
})

test('what plain JavaScript would swallow without a word is an error', () => {
  const physics = open()
  const wrong = physics as unknown as Record<string, unknown> & { step: (seconds: number) => void }
  assert.throws(() => wrong.step(1 / 60), /^PinertiaError: step: it got 0.01[^\n]+\nFix: call `step\(\)` 240 times/)
  assert.throws(() => (wrong['ballbounce'] = 0.9), /^TypeError: Cannot add property ballbounce/)
  assert.throws(() => ((physics.gravity as unknown as number[])[1] = -5), TypeError)
  assert.deepEqual(physics.gravity, STILL)
  assert.equal(physics.gravity, physics.gravity, 'it is the same list, so it makes no garbage')
  const saved = physics.save()
  physics.gravity = [0, -5, 0]
  assert.deepEqual(physics.gravity, [0, -5, 0])
  physics.load(saved)
  assert.deepEqual(physics.gravity, STILL)
})

test('an answer of decide that is no speed stops with the name of the solid', () => {
  // The last ones can only come from plain JavaScript.
  for (const answer of [Infinity, 1e200, -1, NaN, true, false, '3', '', [], [2]] as number[]) {
    const physics = open([solid('it', post(0, 0), { decide: () => answer })])
    physics.add(state([30, 0, 20], [-5, 0, 0]))
    assert.throws(() => run(physics, 5), /^PinertiaError: it: decide answered[^\n]+\nFix: .+$/)
  }
})

test('refused and replaced solids use up no places', () => {
  const physics = open()
  const id = physics.add(state([0, 0, 20]))
  /** How many rows a saved game has. */
  const size = (): number => JSON.stringify(physics.save()).split('[').length
  const turnOver = (count: number): void => {
    for (let i = 0; i < count; i++) {
      assert.throws(
        () => physics.put(solid('on a ball', post(0, 0))),
        /^PinertiaError: on a ball: ball 1 is in its place\.\nFix: /,
      )
      assert.throws(() => physics.put(solid('wrong', post(100, 0), { grip: NaN })))
      physics.put(solid('fixed', post(100 + (i % 7), 0)))
      physics.put(solid('slides', post(200 + (i % 7), 0), { motion: { is: 'slide', along: [0, 1, 0] } }))
      if (i % 100 === 0) physics.step()
    }
  }
  turnOver(8)
  const before = size()
  turnOver(1400)
  assert.equal(size(), before)
  physics.place(id, state([50, 0, 20], [5, 0, 0]))
  assert.equal(run(physics, 12)[0]?.solid, 'fixed')
})

test('a world with very many solids works, and there is no limit', () => {
  const physics: World = open()
  const [mostSolids, mostHinges] = [2500, 40]
  for (let i = 0; i < mostHinges; i++) physics.put(flipper(`flipper${i}`, i * 100, 0, 1, { stops: [-i, i + 1] }))
  const places = Array.from(
    { length: mostSolids - mostHinges },
    (_, i) => [(i % 40) * 50, 200 + Math.floor(i / 40) * 50] as const,
  )
  places.forEach(([x, y], i) => physics.put(solid(`post${i}`, post(x, y, 4), { decide: () => 'bounce' })))
  for (let i = 0; i < mostHinges; i++) physics.power(`flipper${i}`, i % 2 === 0)
  run(physics, 40)
  for (let i = 0; i < mostHinges; i++) assert.ok(Math.abs(physics.moved(`flipper${i}`) - (i % 2 ? -i : i + 1)) < 1e-9)
  const id = physics.add(state([-500, 0, 20]))
  for (const [i, [x, y]] of places.entries()) {
    if (i % 20 > 0) continue
    physics.place(id, state([x - 20, y, 20], [3, 0, 0]))
    physics.step()
    assert.equal(physics.hits[0]?.solid, `post${i}`)
  }
})

test('a number that is broken inside of the solver stops the game, with the ball or part and what it met', () => {
  // No input can do this, so the test reaches inside.
  const inside = (physics: World) => (physics as unknown as { solver: SolverWorld }).solver
  const physics = open([solid('post', post(0, 0)), flipper('bat', 200, 0, 1)])
  physics.add(state([30, 0, R], [-3, 0, 0]))
  inside(physics).onMoved = () => {
    if (inside(physics).balls[0]!.vx > 0) inside(physics).balls[0]!.vx = NaN
  }
  assert.throws(() => run(physics, 5), /^PinertiaError: Ball 1: .*not a number.*post[^]*Fix:/)

  const other = open([flipper('bat', 200, 0, 1)])
  inside(other).movers[0]!.speed = NaN
  assert.throws(() => run(other, 1), /^PinertiaError: bat: .*not a number[^]*Fix:/)
})

test('a saved game with a missing number is refused, and the running game stays as it is', () => {
  const physics = open([])
  physics.add(state([30, 0, R], [-3, 0, 0]))
  const before = physics.save()
  const saved = JSON.parse(JSON.stringify(physics.save()).replace('-3', 'null'))
  assert.throws(() => physics.load(saved), /^PinertiaError: This saved game: "vx" of ball 1 [^]*Fix:/)
  assert.deepEqual(physics.save(), before)
})

/** All fields of each type. The compiler refuses a list that misses one or has one too many. */
const fieldsOf = <T extends object>(all: Record<keyof Required<T>, true>): string[] => Object.keys(all).sort()

test('an error about a wrong name lists all names that the types have', () => {
  const physics = open([it])
  const ball = physics.add(state([0, 0, 90]))
  const named = (call: () => unknown): string[] => {
    try {
      call()
    } catch (error) {
      return /use only (.*)\./
        .exec((error as Error).message)![1]!
        .split(', ')
        .sort()
    }
    return []
  }
  const wrong = { nonsense: 1 } as never
  const own = { tag: true, gravity: true, bounce: true, grip: true, ignores: true } as const
  const state_ = { at: true, velocity: true, spin: true } as const
  const size = { radius: true, mass: true } as const
  const solidFields = { motion: true, brake: true, spinBrake: true, sensor: true, tag: true, id: true, shapes: true } as const
  const cases: [() => unknown, string[]][] = [
    [() => physics.add(wrong), fieldsOf<NewBall>({ ...state_, ...size, ...own })],
    [() => physics.place(ball, wrong), fieldsOf<BallState>(state_)],
    [() => physics.change(ball, wrong), fieldsOf<BallSize & OwnValues>({ ...size, ...own })],
    [() => physics.put({ ...it, ...(wrong as object) }), fieldsOf<Solid>({ ...solidFields, bounce: true, grip: true, kick: true, decide: true })],
    [() => physics.put({ ...eye({}), ...(wrong as object) }), fieldsOf<Sensor>(solidFields)],
    [() => physics.load(physics.save(), wrong), fieldsOf<LoadOptions>({ solidsMayDiffer: true })],
    [() => createWorld(wrong), fieldsOf<WorldOptions>({ maxBalls: true, gravity: true, is2D: true, crowds: true })],
  ] // prettier-ignore
  for (const [call, fields] of cases) assert.deepEqual(named(call), fields)
})

test('a brake where a hinge has none stops with the fields that it has', () => {
  const gate = bat({ tipSpeed: undefined as never })
  assert.throws(
    () => open().put({ ...gate, motion: { ...gate.motion, brake: 0.1 } as never }),
    /no field "brake"[^]*Fix: use only is, at, [^]*tipBrake/,
  )
})

test('a ball that the world gave, a save as text, and a text as a list say how to give them', () => {
  const world = open([], STILL, 2)
  const id = world.add({ at: [0, 0, 0] })
  const ball = world.ball(id)!
  for (const call of [
    () => world.place(id, ball as never),
    () => world.add(ball as never),
    () => world.place(id, { x: 1, y: 2 } as never),
  ])
    assert.throws(call, /Fix: give { at: \[x, y, z\], velocity/)
  assert.throws(() => world.load(JSON.stringify(world.save()) as never), /it is a text[^]*Fix: load\(JSON.parse\(text\)\)/)
  assert.throws(() => world.fit([0, 0, 0], 5, 5, 'gate' as never), /`except` is not a list[^]*Fix: give a list/)
})

test('an error of a wrong call names the right one', () => {
  const physics = open([change({ id: 'disc', motion: { is: 'turn', at: STILL } }), flipper('bat', 300, 0, 1)])
  assert.throws(() => physics.where('disc'), /Fix: ask `moved`/)
  assert.throws(() => physics.aim('bat', 5), /Fix: [^]*`power` for 'hinge'/)
  assert.throws(() => physics.place('disc' as never, { at: STILL }), /Ball disc: [^]*Fix: [^]*`jump`/)
})

test('what looks like a call of a 2D world, or gives an object for a number, is told how to do it', () => {
  const world = open([])
  const id = world.add(state([0, 0, 20]))
  const layer = { layer: 1 } as never
  const no3D = /3D world has no layers\.\nFix: use only numbers, or open a 2D world with `createWorld\({ is2D: true }\)`\./
  assert.throws(() => world.isFree([0, 0, 20], 5, layer), no3D)
  assert.throws(() => world.room([0, 0, 20], 5, layer), no3D)
  assert.throws(() => world.ahead([0, 0, 90], [1, 0, 0], 5, layer), no3D)
  assert.throws(() => world.fit([0, 0, 90], 5, layer), no3D)
  assert.throws(
    () => world.push(world.ball(id) as never, STILL),
    /its id is an object\.\nFix: use the number that `add` returned\./,
  )
  const gravity =
    (pull: unknown): (() => World) =>
    () =>
      createWorld({ gravity: pull as XYZ })
  const isTwo = /give a list \[x, y, z\], each up to 1e77, or open a 2D world with/
  assert.throws(gravity({ x: 0, y: -9.81 }), isTwo)
  assert.throws(gravity(new Float32Array([0, -9.81])), isTwo)
  for (const pull of [{ x: 0, y: 0, z: -9.81 }, new Float32Array(3), [1], -9.81, null, '0,1', {}])
    assert.throws(gravity(pull), /give a list \[x, y, z\], each up to 1e77\.$/)
  const flatGravity = { x: 0, y: -9.81 } as unknown as [number, number]
  assert.throws(
    () => createWorld({ is2D: true, gravity: flatGravity }),
    /give a list \[x, y\], each up to 1e77: this world is 2D/,
  )
})

test('a block that stands still in 3D is told all that a block may be', () => {
  const block = { is: 'block', corners: box(0, 0, 20, 20), round: 1, top: 30 } as const
  assert.throws(() => open([solid('it', block)]), /only for the motion 'pushed' and for a sensor/)
  open([]).put({ id: 'it', sensor: true, shapes: [block] })
})

/** What an error says to do. */
const fixOf = (call: () => unknown): string => {
  try {
    call()
  } catch (error) {
    return (error as Error).message.split('\nFix: ')[1]!
  }
  return assert.fail('it was no error')
}

test('who follows a repair is not refused again', () => {
  // The largest way of a step, in three digits: also where its last one would be rounded up.
  for (const length of [74, 75, 76, 77, 78, 79, 300, 1234, 9]) {
    const bar = wall([[0, 0], [length, 0]], 10) // prettier-ignore
    const world = open([
      solid('disc', bar, { motion: { is: 'turn', at: [0, 0, 0] } }),
      solid('cart', bar, { motion: { is: 'carried', at: [0, 0, 0] } }),
      solid('door', bar, { motion: { is: 'slide', along: [1, 0, 0] } }),
    ])
    const disc = Number(/at most ([\d.]+) degrees/.exec(fixOf(() => world.aim('disc', 5000)))![1])
    world.aim('disc', disc)
    assert.throws(() => world.aim('disc', disc * 1.02), { code: 'too-fast' }, 'and it is not much less than it could be')
    const [, way, turn] = /step ([\d.]+) mm without a turn, or ([\d.]+) degrees/.exec(fixOf(() => world.carry('cart', { at: [9000, 0], angle: 0 })))! // prettier-ignore
    world.carry('cart', { at: [0, 0], angle: Number(turn) })
    world.carry('cart', { at: [Number(way), 0], angle: 0 })
    const slide = /at most ([\d.]+) mm/.exec(fixOf(() => world.aim('door', 500)))![1]
    assert.equal(slide, '50')
    world.aim('door', 50)
  }
  const along = (way: readonly number[]) => () => createWorld({ is2D: way.length === 2 } as WorldOptions).put({ id: 'it', shapes: [{ is: 'wall', path: [[0, 0]], thick: 9, ...(way.length === 3 && { top: 9 }) }], motion: { is: 'slide', along: way }, bounce: 1, grip: 0 } as never) // prettier-ignore
  for (const way of [[0, 0], [0, 0, 0]]) assert.match(fixOf(along(way)), /give .*direction/) // prettier-ignore
  for (const way of [[3, 4], [3, 4, 0]]) assert.match(fixOf(along(way)), /divide it by its length/) // prettier-ignore
})

test('a layer in a pose is told as what it is, in both kinds of world', () => {
  for (const is2D of [true, false]) {
    const world = createWorld({ is2D } as WorldOptions)
    const zero = (is2D ? [0, 0] : [0, 0, 0]) as never
    world.put({ id: 'bat', shapes: [{ is: 'wall', path: [[0, 0]], thick: 9, ...(!is2D && { top: 9 }) }], motion: { is: 'carried', at: zero }, bounce: 1, grip: 0 } as never) // prettier-ignore
    world.switch('bat', false)
    for (const call of ['carry', 'jump'] as const) {
      const fix = fixOf(() => world[call]('bat', { at: [5, 0], angle: 0, layer: 1 } as never))
      assert.match(fix, /leave it out/)
      assert.doesNotMatch(fix, /open a 2D world/)
    }
  }
})

test('undefined is the same as a field that is left out', () => {
  const none = { velocity: undefined, spin: undefined, radius: undefined, mass: undefined, tag: undefined, gravity: undefined, bounce: undefined, grip: undefined, ignores: undefined } // prettier-ignore
  const saves = [{}, none].map((more) => {
    const physics = open([it, flipper('bat', 0, 300, 1)], STILL, 9)
    const first = physics.add({ at: [0, 0, 20], ...more } as NewBall)
    const second = physics.add({ at: [0, 100, 20], ...more } as NewBall)
    physics.change(first, more as OwnValues)
    physics.place(second, { at: [0, 120, 20], ...more } as BallState)
    physics.load(physics.save(), more && { solidsMayDiffer: undefined as never })
    run(physics, 5)
    return physics.save()
  })
  assert.deepEqual(saves[0], saves[1])
})

test('`where` gives what `carry` and `jump` take', () => {
  const physics = open([solid('lift', post(0, 0), { motion: { is: 'carried', at: STILL } })])
  physics.carry('lift', physics.where('lift'))
  physics.switch('lift', false)
  physics.jump('lift', physics.where('lift'))
  assert.deepEqual(physics.where('lift').at, [0, 0])
})

test('a solid that finds no room leaves nothing behind that a later hit could show', () => {
  const half = (id: string, from: XY, to: XY, bounce: number): Solid => solid(id, wall([from, to], 3), { bounce, grip: 0 })
  const crate = pushed('crate', [0, 0], box(-5, -5, 5, 5))
  const crank = solid('crank', post(0, 0), { motion: { is: 'turn', at: STILL } })
  const cases: [Solid[], Solid][] = [
    [[solid('fixed', post(0, 0))], crate],
    [[crate], solid('new', post(0, 0))],
    [[crate], crank],
    [[crate], pushed('other', [0, 0], box(-5, -5, 5, 5))],
    [[crate, solid('new', post(300, 0))], solid('new', post(0, 0))],
  ]
  for (const [there, late] of cases) {
    const games = [false, true].map((isTried) => {
      const physics = open(there, STILL, 3)
      physics.remove(physics.add(state([-100, 0, 20])))
      if (isTried) assert.throws(() => physics.put(late), { code: 'place-taken' })
      const start = physics.save()
      // The ball meets both halves at their joint, at the same moment. The number of a part decides which one it hears.
      for (const one of [half('a', [100, -20], [100, 0], 0.5), half('b', [100, 0], [100, 20], 1)]) physics.put(one)
      physics.add(state([150, 0, 20], [-2, 0, 0]))
      run(physics, 60)
      return { start, end: physics.save() }
    })
    assert.deepEqual(games[1], games[0], `${late.id} beside ${there.map(({ id }) => id).join(', ')}`)
  }
})

test('`carry` and `jump` take a plain place without a long check, and refuse all others', () => {
  const physics = open([solid('lift', post(0, 0), { motion: { is: 'carried', at: STILL } })])
  const wrong: Record<string, unknown> = {
    'an angle that no copy would have': Object.defineProperty({ at: [1, 0] }, 'angle', { value: 0 }),
    'a place that no copy would have': Object.defineProperty({ angle: 0 }, 'at', { value: [1, 0] }),
    'the same with one field more': Object.defineProperty({ at: [1, 0], layer: 1 }, 'angle', { value: 0 }),
    'fields of another object': Object.create({ at: [1, 0], angle: 0 }),
    'one field more': { at: [1, 0], angle: 0, layer: 1 },
    'one wrong name': { at: [1, 0], turn: 0 },
    'no angle': { at: [1, 0] },
    'one number': { at: [1], angle: 0 },
    'three numbers': { at: [1, 0, 0], angle: 0 },
    'a text as x': { at: ['1', 0], angle: 0 },
    'a text as y': { at: [1, '0'], angle: 0 },
    'a text as the angle': { at: [1, 0], angle: '0' },
    'a hole in place of y': { at: Object.assign(Array(2), [1]), angle: 0 },
    'x without an end': { at: [Infinity, 0], angle: 0 },
    'y that is no number': { at: [1, NaN], angle: 0 },
    'too many turns': { at: [1, 0], angle: 1e12 },
    'an object in place of a list': { at: { 0: 1, 1: 0, length: 2 }, angle: 0 },
  }
  for (const on of [true, false]) {
    physics.switch('lift', on)
    const move = (to: unknown): void => physics[on ? 'carry' : 'jump']('lift', to as never)
    const before = physics.save()
    for (const [name, to] of Object.entries(wrong)) assert.throws(() => move(to), { code: 'bad-input' }, name)
    assert.deepEqual(physics.save(), before)
    move({ at: [1, 0], angle: 0 })
    move(Object.assign(Object.create(null), { at: [2, 0], angle: 0 }))
    physics.step()
    assert.deepEqual(physics.where('lift').at, [2, 0])
  }
})

test('a field that comes from a class is refused, because a copy would lose it without a word', () => {
  const physics = open([it])
  const id = physics.add({ at: [0, 0, 20] })
  /** An object of a class that gives these by `get`, with all others as own fields. */
  const byClass = <T extends object>(own: T, more: object): T =>
    Object.assign(Object.create(Object.defineProperties({}, Object.fromEntries(Object.entries(more).map(([name, value]) => [name, { get: () => value }])))), own) // prettier-ignore
  const wrong: Record<string, () => unknown> = {
    'the speed of a new ball': () => physics.add(byClass({ at: [0, 90, 20] as XYZ }, { velocity: [1, 0, 0] })),
    'the size of a new ball': () => physics.add(byClass({ at: [0, 90, 20] as XYZ }, { radius: 10 })),
    'the gravity of a ball': () => physics.change(id, byClass({ mass: 2 }, { gravity: [0, 0, 0] })),
    'the mass of a ball': () => physics.change(id, byClass({ radius: 10 }, { mass: 2 })),
    'the spin of a ball': () => physics.place(id, byClass({ at: [0, 90, 20] as XYZ }, { spin: [1, 0, 0] })),
    'the kick of a solid': () => physics.put(byClass({ ...it, id: 'new' }, { kick: 2 })),
    'the bottom of a wall': () => physics.put({ ...it, id: 'new', shapes: [byClass(post(0, 300), { thickEnd: 3 })] }),
    'the stops of a hinge': () =>
      physics.put({ ...it, id: 'new', motion: byClass({ is: 'hinge', at: STILL }, { stops: [0, 9] }) }),
  }
  const before = physics.save()
  for (const [name, call] of Object.entries(wrong)) assert.throws(call, /comes from its class[^]*Fix: give a plain object/, name)
  assert.deepEqual(physics.save(), before)
  // But a class may have a method of its own, and what this engine does not know.
  physics.put(byClass({ ...it, id: 'new' }, { decide: () => 'stop', color: 'red' }))
})

test('an answer that is missing stops the step, and is no bounce', () => {
  const wrong = change({ decide: () => undefined })
  const physics = open([wrong])
  physics.add(state([50, 90, 20], [0, -3, 0]))
  assert.throws(() => run(physics, 30), /it: decide answered undefined/)
})

test('an error about a radius that is too large names the limit', () => {
  const physics = open([], STILL, 3)
  const id = physics.add(state(STILL))
  const calls: Record<string, () => unknown> = {
    add: () => physics.add({ at: [100, 0, 0], radius: 2e9 }),
    change: () => physics.change(id, { radius: 2e9 }),
    isFree: () => physics.isFree([0, 0, 0], 2e9),
    room: () => physics.room([0, 0, 0], 2e9),
    ahead: () => physics.ahead([0, 0, 0], [1, 0, 0], 2e9),
    fit: () => physics.fit([0, 0, 0], 2e9),
  }
  for (const [name, call] of Object.entries(calls))
    assert.throws(call, /the radius is 2000000000[^]*Fix: use .*up to 1e9 mm/, name)
})

test('an error names all fields that are missing, and no other one', () => {
  const physics = open()
  const shapes = [post(0, 0)]
  const cases: [unknown, RegExp][] = [
    [{ id: 'post', shapes }, /"solid" needs bounce, grip\.\nFix: add bounce, grip\./],
    [{ id: 'post', shapes, bounce: 0 }, /"solid" needs grip\.\nFix: add grip\./],
    [solid('post', { is: 'arc', at: [0, 0], top: 9 } as never), /"arc" needs radius, start, sweep, thick\./],
  ]
  for (const [given, message] of cases) assert.throws(() => physics.put(given as never), message)
})
