// Every name of the interface in a 2D world: nothing that comes out has a third number, a z, or a height, and nothing that is refused speaks of one.
// The lists know all names. TypeScript stops here when an interface gets a new one, so that somebody decides what it is in 2D.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createWorld, PinertiaError } from '../src/index.ts'
import type {
  Ahead2D,
  Ball,
  Ball2D,
  BallHit2D,
  Crossing2D,
  Hit2D,
  Motion2D,
  PoseNow,
  PushedHit2D,
  Sensor2D,
  Shape2D,
  Solid2D,
  World,
  World2D,
  XY,
} from '../src/index.ts'
import { box } from './pushed-shapes.ts'

type Names<T> = Record<keyof Required<T>, true>
const HIT: Names<Hit2D> = { what: true, ball: true, solid: true, after: true, speed: true, place: true, away: true }
const CROSSING: Names<Crossing2D> = { ball: true, solid: true, after: true, what: true, speed: true, place: true, away: true }
const PUSHED: Names<PushedHit2D> = {
  what: true,
  solid: true,
  other: true,
  otherTag: true,
  after: true,
  speed: true,
  place: true,
  away: true,
}
const BALLS: Names<BallHit2D> = { what: true, ball: true, other: true, after: true, speed: true, place: true, away: true }
const AHEAD: Names<Ahead2D> = { solid: true, ball: true, share: true, at: true, place: true, away: true }
const POSE: Names<PoseNow> = { at: true, angle: true, velocity: true }
const BALL: Names<Ball2D> = { id: true, tag: true, x: true, y: true, layer: true, vx: true, vy: true, spin: true, radius: true, mass: true, held: true, gravity: true, bounce: true, grip: true, ignores: true } // prettier-ignore
/** What only a ball with heights has. */
const MISSING: Record<Exclude<keyof Ball, keyof Ball2D>, true> = { z: true, vz: true, sx: true, sy: true, sz: true }

/** Is a pair where 3D has three numbers? Goes through everything that is in it. */
function look(value: unknown, where: string, names?: object): void {
  if (Array.isArray(value)) {
    if (value.length > 0 && value.every((x) => typeof x === 'number'))
      assert.equal(value.length, 2, `${where}: ${JSON.stringify(value)}`)
    value.forEach((one, i) => look(one, `${where}[${i}]`))
  } else if (value !== null && typeof value === 'object') {
    if (names) assert.deepEqual(Object.keys(value).sort(), Object.keys(names).sort(), where)
    for (const name of [...Object.keys(MISSING), 'top', 'bottom', 'axis', 'hang'])
      assert.equal(name in value, false, `${where}.${name}`)
    for (const [name, one] of Object.entries(value)) if (name !== 'layer' && name !== 'stops') look(one, `${where}.${name}`)
  }
}

const stuff = { bounce: 0.8, grip: 0.3 }
const wall = (...path: XY[]): Shape2D => ({ is: 'wall', path, thick: 8 })
const block = (x: number, y: number): Shape2D => ({ is: 'block', corners: box(x - 15, y - 10, x + 15, y + 10), round: 2 })
/** Everything that a 2D world has, in one table. */
function table(): World2D {
  const world = createWorld({ gravity: [0.5, -2] })
  const solids: (Solid2D | Sensor2D)[] = [
    { id: 'room', shapes: [wall([-200, -200], [200, -200], [200, 200], [-200, 200], [-200, -200])], ...stuff },
    { id: 'gate', shapes: [wall([-200, 90], [200, 90])], ...stuff, decide: (hit, ball) => (look(hit, 'decide', HIT), look(ball, 'decide', BALL), 'pass') }, // prettier-ignore
    { id: 'arc', shapes: [{ is: 'arc', at: [100, 100], radius: 40, start: 0, sweep: 90, thick: 5 }], ...stuff, layer: [0, 1] },
    { id: 'zone', sensor: true, shapes: [block(0, 0)], motion: { is: 'slide', along: [0, 1] }, layer: 0 },
    { id: 'crate', shapes: [block(60, 0)], ...stuff, motion: { is: 'pushed', at: [60, 0], mass: 0.5, within: box(-190, -190, 190, 190) } }, // prettier-ignore
    { id: 'cart', shapes: [wall([-60, -60])], ...stuff, motion: { is: 'carried', at: [-60, -60] } },
    { id: 'bat', shapes: [wall([0, -150], [50, -150])], ...stuff, motion: { is: 'hinge', at: [0, -150], stops: [0, 40], tipSpeed: { up: 5 } } }, // prettier-ignore
    { id: 'disc', shapes: [wall([150, -150])], ...stuff, motion: { is: 'turn', at: [150, -140] } },
  ]
  for (const solid of solids) world.put(solid)
  for (let i = 0; i < 6; i++) world.add({ at: [i * 40 - 120, 150 - i * 6], velocity: [4, -5], spin: 500, gravity: i ? null : [1, 1] }) // prettier-ignore
  return world
}

test('every member of a 2D world answers without a height, and none is unknown', () => {
  const world = table()
  world.force = (ball) => (look(ball, 'force', BALL), ball.id === 2 ? [0.1, 0] : null)
  const met = new Set<string>()
  const all = (name: string, list: readonly object[], names: object): void =>
    list.forEach((one) => (met.add(name), look(one, name, names)))
  const calls: Record<keyof World2D, () => void> = {
    is2D: () => assert.equal(world.is2D, true),
    balls: () => all('balls', world.balls, BALL),
    solids: () => look(world.solids, 'solids'),
    hits: () => all('hits', world.hits, HIT),
    crossings: () => all('crossings', world.crossings, CROSSING),
    pushedHits: () => all('pushedHits', world.pushedHits, PUSHED),
    ballHits: () => all('ballHits', world.ballHits, BALLS),
    events: () => look(world.events, 'events'),
    freed: () => all('freed', world.freed, { ball: true, solid: true }),
    strained: () => world.strained && all('strained', [world.strained], { ball: true, at: true }),
    gravity: () => look(world.gravity, 'gravity'),
    force: () => assert.equal(typeof world.force, 'function'),
    ballBounce: () => (world.ballBounce = world.ballBounce),
    drag: () => (world.drag = 0.1),
    ballGrip: () => (world.ballGrip = world.ballGrip),
    put: () => world.put({ id: 'new', shapes: [wall([-150, -150])], ...stuff, layer: 5 }),
    remove: () => world.remove('new'),
    switch: () => assert.equal(world.switch('arc', false) && world.switch('arc', true), true),
    isOn: () => assert.equal(world.isOn('bat'), true),
    aim: () => (world.aim('zone', world.moved('zone') + 0.1), world.aim('disc', world.moved('disc') + 1)),
    carry: () => world.carry('cart', { ...world.where('cart'), angle: 1 }),
    where: () => all('where', [world.where('cart'), world.where('crate')], POSE),
    pull: () => world.pull('crate', [3, 0]),
    jump: () => {
      const { at, angle } = world.where('cart')
      if (world.switch('cart', false)) world.jump('cart', { at, angle })
      world.switch('cart', true)
    },
    power: () => world.power('bat', !world.isPowered('bat'), 0.001),
    isPowered: () => assert.equal(typeof world.isPowered('bat'), 'boolean'),
    moved: () => assert.equal(typeof world.moved('bat'), 'number'),
    blocked: () => assert.equal(typeof world.blocked('bat'), 'boolean'),
    ball: () => look(world.ball(1), 'ball', BALL),
    add: () => void (world.isFree([0, 180], 3, { layer: 9 }) && world.add({ at: [0, 180], radius: 3, layer: 9 })),
    place: () => void (world.isFree([0, 170], 13.5, 1) && world.place(1, { at: [0, 170], velocity: [1, -3], spin: 1 })),
    push: () => (world.push(2, [0, 0.1]), world.push('crate', [0.1, 0])),
    change: () => assert.equal(typeof world.change(3, { mass: 1.5 }), 'boolean'),
    hold: () => assert.equal(typeof world.hold(4, !world.ball(4)!.held), 'boolean'),
    isFree: () => assert.equal(typeof world.isFree([0, 0], 5, 1), 'boolean'),
    room: () => assert.equal(typeof world.room([0, 0], 5), 'number'),
    ahead: () => all('ahead', [world.ahead([-150, 50], [300, 1], 5, 1)!], AHEAD),
    fit: () => look(world.fit([-150, 0], 5), 'fit'),
    touching: () => assert.ok(Array.isArray(world.touching(1))),
    wake: () => world.wake(),
    step: () => world.step(),
    save: () => assert.equal(world.save().is2D, true),
    load: () => world.load(world.save()),
  }
  for (let step = 0; step < 400; step++)
    for (const [name, call] of Object.entries(calls)) if (!/^(jump|put|remove|load|place)$/.test(name) || step % 50 === 25) call() // prettier-ignore
  for (const name of ['balls', 'hits', 'crossings', 'pushedHits', 'ballHits', 'where', 'ahead']) assert.ok(met.has(name), name)

  // At run, too: all members of the class of each kind, and nothing private among the names that a game could take for one.
  const members = (one: object): string[] => Object.getOwnPropertyNames(Object.getPrototypeOf(one)).sort()
  const known = Object.keys(calls)
  const inside = members(world).filter((name) => !known.includes(name))
  assert.deepEqual(inside, ['asked', 'ballIn3D', 'constructor', 'layerOf'])
  const three: Names<World> = calls as never
  for (const name of Object.keys(three)) assert.ok(name in createWorld(), name)
})

/** What a 2D world does not have, so nobody there shall read of it. */
const HEIGHT = /\b(bottom|top|three|floor|road|ramp|axis|hang|height|z)\b/

test('an axis, and what hangs, is told to go, and not to become a layer', () => {
  const world = createWorld({ is2D: true })
  for (const more of [{ axis: [1, 0] }, { axis: [1, 0, 0] }, { hang: 0.5 }])
    assert.throws(
      () => world.put({ id: 'it', shapes: [wall([0, 0])], ...stuff, motion: { is: 'hinge', at: [0, 0], ...more } } as never),
      /Fix: leave it out: in 2D, everything turns around the axis that points out of the picture\./,
    )
})

test('no refusal of a 2D world speaks of a height, except to say that there is none', () => {
  const world = table()
  const shape =
    (more: object): (() => void) =>
    () =>
      world.put({ id: 'it', shapes: [more as Shape2D], ...stuff })
  const moves = (motion: object, more: object = {}): (() => void) => () => world.put({ id: 'it', shapes: [wall([0, 180])], ...stuff, motion: motion as Motion2D, ...more }) // prettier-ignore
  const eye = (more: object): (() => void) => () => world.put({ id: 'it', sensor: true, shapes: [wall([0, 180])], ...more } as Sensor2D) // prettier-ignore
  const post = { is: 'wall', path: [[0, 180]], thick: 5 }
  const pushed = { is: 'pushed', at: [0, 150], mass: 1, within: box(-190, -190, 190, 190) }
  const crate = { shapes: [block(0, 150)] }
  const calls: (() => unknown)[] = [
    // What needs a height, and unknown names.
    ...[{ top: 40 }, { bottom: 0 }, { bottom: 0, top: 0 }, { hight: 3 }, { thick: 0 }, { thick: '5' }, { path: [] }, { path: 5 }, { thickEnd: -1 }].map((more) => shape({ ...post, ...more })), // prettier-ignore
    ...['floor', 'road', 'cube', 5, null, undefined].map((is) => shape({ is })),
    shape({ is: 'floor', z: 0, outline: box(0, 0, 9, 9) }),
    shape({ is: 'road', path: [[0, 0, 0], [9, 0, 9]], width: 40, side: 5 }), // prettier-ignore
    shape({ is: 'arc', at: [0, 0], radius: 5, start: 0, sweep: 0, thick: 1 }),
    shape({ is: 'arc', at: [0, 0], radius: 5, start: 0, sweep: 90, thick: 1, top: 9 }),
    shape({ is: 'arc', at: [0, 0], radius: 5, start: 0, sweep: 90 }),
    shape({ is: 'block', corners: box(0, 0, 9, 9), round: 1, top: 9 }),
    shape({ is: 'block', corners: box(0, 0, 9, 9) }),
    moves({ is: 'turn', at: [0, 0], axis: [0, 0, 1] }),
    moves({ is: 'hinge', at: [0, 0], axis: [0, 1, 0] }),
    moves({ is: 'hinge', at: [0, 0], hang: 0.5 }),
    moves({ is: 'hinge', at: [0, 0], stops: [5, 5] }),
    moves({ is: 'hinge', at: [0, 0], tipSpeed: { up: 5 } }),
    moves({ is: 'hinge', at: [0, 0], stops: [0, 9], tipSpeed: { up: 500 } }),
    moves({ is: 'hinge', at: [0, 0], brake: 0.1 }),
    moves({ is: 'slide', along: [0, 0] }),
    moves({ is: 'slide', along: [1, 1] }),
    moves({ is: 'slide' }),
    moves({ is: 'fly' }),
    moves(5 as never),
    moves({ is: 'carried', at: [0, 0] }, { brake: 0.1 }),
    moves({ is: 'carried', at: [0, 0] }, crate),
    moves({ is: 'turn', at: [0, 0] }, crate),
    moves({ is: 'hinge', at: [0, 0] }, { ...crate, brake: 0.5 }),
    moves(pushed),
    moves({ ...pushed, brake: 0.1 }, crate),
    moves({ ...pushed, mass: 0 }, crate),
    moves({ ...pushed, weight: 1 }, crate),
    moves({ ...pushed, within: box(0, 0, 5, 5) }, crate),
    moves({ ...pushed, within: undefined }, crate),
    moves(pushed, { ...crate, spinBrake: 0.1 }),
    moves(pushed, { ...crate, brake: 0.1 }),
    moves(pushed, { shapes: [block(0, 150), block(0, 160)] }),
    moves(pushed, { shapes: [{ is: 'block', corners: [[0, 30], [18, -24], [-29, 9], [29, 9], [-18, -24]], round: 1 }] }), // prettier-ignore
    moves(pushed, { shapes: [{ is: 'block', corners: [[0, 0], [50, 0], [50, 50], [40, 10], [0, 50]], round: 1 }] }), // prettier-ignore
    eye({ brake: 0.1 }),
    eye({ brake: 0 }),
    eye({ spinBrake: 0.1 }),
    eye({ bounce: 1 }),
    eye({ motion: { is: 'hinge', at: [0, 0] } }),
    eye({ motion: { is: 'carried', at: [0, 0] } }),
    eye({ motion: pushed, ...crate }),
    eye({ shapes: [{ is: 'floor', z: 0, outline: box(0, 0, 9, 9) }] }),
    eye({ shapes: [{ is: 'block', corners: [[0, 0], [50, 0], [50, 50], [40, 10], [0, 50]], round: 1 }] }), // prettier-ignore
    ...[{ id: '' }, { shapes: [] }, { shapes: undefined }, { bounce: 2 }, { grip: undefined }, { spinBrake: 0 }, { z: 1 }, { layer: 'up' }, { kick: 3, decide: () => 'pass' }, { decide: 5 }].map((more) => () => world.put({ id: 'it', shapes: [wall([0, 180])], ...stuff, ...more } as never)), // prettier-ignore
    () => world.put(null as never),
    () => world.put({ id: 'it', shapes: [wall([world.ball(1)!.x, world.ball(1)!.y])], ...stuff }),
    // Balls.
    ...[{ z: 5 }, { vz: 1 }, { sx: 1 }, { sz: 1 }, { x: 1 }, { spin: [0, 0, 1] }, { radius: 0.001 }, { radius: -1 }, { mass: 0 }, { layer: 0.5 }, { bounce: 2 }, { ignores: 'a' }, { at: undefined }].map((more) => () => world.add({ at: [0, 180], ...more } as never)), // prettier-ignore
    () => world.add(world.ball(1) as never),
    () => world.add(5 as never),
    () => world.place(1, world.ball(1) as never),
    () => world.place(1, {} as never),
    () => world.place(1, { at: [200, 0] }),
    () => world.place(99, { at: [0, 0] }),
    () => world.change(1, { z: 5 } as never),
    () => world.change(1, 5 as never),
    () => world.change(1, { at: [0, 0] } as never),
    // Calls that fit another solid.
    () => world.aim('bat', 5),
    () => world.aim('disc', 5000),
    () => world.carry('crate', { at: [0, 0], angle: 0 }),
    () => world.carry('cart', { at: [9000, 0], angle: 0 }),
    () => world.where('disc'),
    () => world.pull('cart', [0, 0]),
    () => world.push('cart', [0, 0]),
    () => world.jump('cart', { at: [0, 0], angle: 0 }),
    () => world.jump('crate', { at: [0, 0], angle: 5 }),
    () => world.power('disc', true),
    () => world.room([0, 0], -1),
    () => world.ahead([0, 0], [1, 0], 0),
    () => world.fit([0, 0], 5, 5, 'gate' as never),
    () => world.fit([0, 0], 5, { radius: 5 } as never),
    () => world.load(null as never),
    () => world.load({} as never),
    () => (world.force = 5 as never),
    () => (world.ballBounce = 5),
    () => (world.drag = -1),
    () => (world.step as (much: number) => void)(0.1),
  ]
  const before = [world.save(), world.solids]
  const texts = new Set<string>()
  const spoke: string[] = []
  for (const [i, call] of calls.entries()) {
    assert.throws(call, (error) => {
      assert.ok(error instanceof PinertiaError, `call ${i}, ${call}: ${error}`)
      const [what, fix] = error.message.split('\nFix: ') as [string, string]
      // The name of a wrong field is told as it is. One sentence says that there are no heights, and one that no other axis is there.
      const said = `${what.replace(/"[^"]*"/g, '')} ${fix.replace(/a 2D world has no heights|everything turns around the axis that points out of the picture/, '')}`
      if (HEIGHT.test(said)) spoke.push(error.message)
      texts.add(error.message)
      return true
    })
    assert.deepEqual([world.save(), world.solids], before, `call ${i} changed something`)
  }
  assert.deepEqual(spoke, [])
  assert.ok(texts.size > 60)
})
