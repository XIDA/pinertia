// The filled shape 'block' of solids that balls push: what is refused, and where a ball has room beside one.
// The judge of the distances is `reference`, which shares no code with the engine.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Motion, Shape, Sensor, Solid, XY, XYZ } from '../src/index.ts'
import { box, pushed, randomOutline, round } from './pushed-shapes.ts'
import { reference } from '../src/testing/reference.ts'
import { dice, near, open, post, R, run, solid, state } from './support.ts'
import { RunningWorld } from '../src/world/running-world.ts'

const square = box(-20, -20, 20, 20)
const good = pushed('it', [0, 0], square)
const drawn = (fields: object): Solid => ({ ...good, shapes: [{ ...good.shapes[0]!, ...fields } as Shape] })
const moves = (fields: object): Solid => ({ ...good, motion: { ...good.motion!, ...fields } as Motion })

test('corners on a slanted side are no dent, although rounding puts them beside it', () => {
  const d = dice(3)
  const between = (a: XY, b: XY, share: number): XY => [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share]
  for (let i = 0; i < 300; i++) {
    const aside = d.pick([0, 700])
    const plain = round(d.pick([3, 4, 7]), d.pick([20, 300, 5000]), d.between(0, 6)).map(([x, y]): XY => [x + aside, y])
    const more = plain.flatMap((a, k): XY[] => [a, ...[0.25, 0.5, 0.9].map((share) => between(a, plain[(k + 1) % plain.length]!, share))]) // prettier-ignore
    const shape = (corners: readonly XY[]): Shape => ({ is: 'block', corners, round: 1, top: 40 })
    const make = (corners: readonly XY[]): (Solid | Sensor)[] => [
      { id: 'eye', sensor: true, shapes: [shape(corners)] },
      solid('ground', { is: 'floor', z: 0, outline: corners }),
      { ...good, id: 'crate', shapes: [shape(corners)], motion: { is: 'pushed', at: [0, 0, 0], mass: 1, brake: 0, within: box(-9999, -9999, 9999, 9999) } }, // prettier-ignore
    ]
    for (const [k, one] of make(more).entries()) {
      const [seen, exact] = [open([one]), open([make(plain)[k]!])]
      for (const at of [
        [0, 0, 60],
        [900, 100, 20],
        [-30, 400, 41],
      ] as const)
        // Nobody meets a sensor, so there is room without end.
        assert.ok(one.sensor || near(seen.room(at, 1), exact.room(at, 1), 1e-6), `${i}, ${one.id}`)
    }
  }
  // A real one is still told, also a small one.
  const bent = [[0, 0], [500, 0.001], [1000, 0], [500, 900]] as const // prettier-ignore
  assert.throws(
    () => open([{ id: 'eye', sensor: true, shapes: [{ is: 'block', corners: bent, round: 1, top: 40 }] }]),
    /has a dent/,
  )
})

const WRONG: Record<string, readonly [Solid | Sensor, RegExp]> = {
  'a dent': [drawn({ corners: [[-20, -20], [20, -20], [0, 0], [20, 20], [-20, 20]] }), /has a dent.\nFix: leave out the corner in the dent/], // prettier-ignore
  'corners that cross': [drawn({ corners: [0, 2, 4, 1, 3].map((i) => round(5, 30)[i]!) }), /crosses itself/],
  'corners on one line': [drawn({ corners: [[-20, 0], [0, 0], [20, 0]] }), /back on itself|no area/], // prettier-ignore
  'no corners': [drawn({ corners: [] }), /"corners" of "block" is an empty list.\nFix: give at least one/],
  'the same corner twice': [drawn({ corners: [[0, 0], [0, 0]] }), /same place/], // prettier-ignore
  'a corner without rounding': [drawn({ round: 0 }), /round of the block is 0.\nFix: use more than 0/],
  'no height': [drawn({ bottom: 40 }), /ends at height/],
  'a number that is none': [drawn({ round: NaN }), /"round" of "block" holds/],
  'an unknown field': [drawn({ hight: 3 }), /hight/],
  'a wall as its shape': [{ ...good, shapes: [post(0, 0)] }, /exactly one shape, a block/],
  'two blocks': [{ ...good, shapes: [good.shapes[0]!, good.shapes[0]!] }, /exactly one shape, a block/],
  'a block that stands still': [solid('it', good.shapes[0]!), /only for the motion 'pushed'/],
  'a sensor': [{ id: 'it', sensor: true, shapes: good.shapes, motion: good.motion! }, /a sensor cannot be pushed/],
  'no weight': [moves({ mass: 0 }), /use more than 0/],
  'a weight that is no number': [moves({ mass: NaN }), /Fix:/],
  'a weight without end': [moves({ mass: Infinity }), /Fix:/],
  'a brake that drives': [moves({ brake: -1 }), /brake is -1/],
  'a brake in m/s²': [moves({ brake: 1.5 }), /brake is 1.5[\s\S]*share of its weight/],
  'a brake for rolling balls': [{ ...good, brake: 0.1 }, /motion\.brake/],
  'no area': [moves({ within: undefined }), /within/],
  'an area with a dent': [moves({ within: [...box(-100, -100, 100, 100), [-50, 0]] }), /`within` has a dent/],
  'a start outside of its area': [moves({ within: box(-24, -100, 100, 100) }), /-20, .* outside of `within`/],
}

test('a wrong pushed solid stops with its name and a repair', () => {
  const physics = open()
  for (const [name, [wrong, says]] of Object.entries(WRONG)) {
    assert.throws(() => physics.put(wrong), /^PinertiaError: it: [^\n]+\.\nFix: .+\.$/, name)
    assert.throws(() => physics.put(wrong), says, name)
  }
  assert.equal(physics.room([0, 0, 20], 1), Infinity, 'nothing of it is on the table')
  physics.put(drawn({}))
})

test('a table has no fixed number of pushed solids, and a removed one gives its place back', () => {
  const physics = open()
  if (!(physics instanceof RunningWorld)) throw new Error('This is no world of this engine.')
  for (let i = 0; i < 60; i++) physics.put(pushed(`p${i}`, [(i % 10) * 60 - 300, Math.floor(i / 10) * 60], [[0, 0]], { r: 20 })) // prettier-ignore
  const { length } = physics['solver'].balls
  physics.remove('p3')
  physics.put(pushed('last', [0, 500], square))
  assert.equal(physics['solver'].balls.length, length)
  physics.push('last', [1, 0, 0])
  physics.step()
  assert.ok(physics.where('last').at[0] > 4)
})

test('nothing starts inside of a pushed solid', () => {
  const physics = open([post(0, 0), post(200, 0)].map((shape, i) => solid(`post${i}`, shape)))
  assert.throws(() => physics.put(pushed('it', [20, 0], square)), /^PinertiaError: it: it starts inside of post0\.\nFix: /)
  assert.throws(() => physics.put(pushed('it', [0, 0], round(6, 60))), /inside of post0/, 'a post in its middle')
  physics.put(pushed('it', [100, 0], square))
  assert.throws(() => physics.put(pushed('other', [140, 10], square)), /^PinertiaError: other: it starts inside of it\./)
  assert.throws(() => physics.put(solid('new', post(100, 0))), /inside of/)
  assert.throws(() => physics.put(solid('post1', post(120, 0))), /inside of/, 'a new version of an old one')
  assert.ok(near(physics.room([200, 0, 20], 1), -6, 0.01), 'the old version is still there')
  const id = physics.add(state([300, 0, 20]))
  assert.throws(
    () => physics.put(pushed('on the ball', [310, 0], square)),
    /^PinertiaError: on the ball: ball 1 is in its place\./,
  )
  assert.throws(() => physics.place(id, state([100, 0, 20])), /Fix:/)
})

test('a ball has room beside a pushed solid exactly as the judge says', () => {
  const d = dice(2026)
  let inside = 0
  for (let i = 0; i < 400; i++) {
    const at: XY = [d.between(-50, 50), d.between(-50, 50)]
    const outline = randomOutline(d)
    const it = pushed('it', at, outline.corners, { r: outline.r, from: d.pick([0, 15]), to: 40 })
    const physics = open([it])
    if (i % 2) {
      // Also where it is after a push.
      physics.push('it', [d.between(-3, 3), d.between(-3, 3), 0])
      run(physics, 10)
    }
    const { at: now } = physics.where('it')
    const judge = reference(it.shapes[0]!)
    for (let k = 0; k < 25; k++) {
      const point: XYZ = [now[0] + d.between(-90, 90), now[1] + d.between(-90, 90), d.between(-20, 80)]
      const room = judge([point[0] - now[0] + at[0], point[1] - now[1] + at[1], point[2]]) - R
      assert.ok(near(physics.room(point, R), room, 1e-6), `${i}: ${physics.room(point, R)} and not ${room}`)
      if (Math.abs(room) > 0.02) assert.equal(physics.isFree(point, R), room > 0)
      if (room < 0) inside++
    }
  }
  assert.ok(inside > 500)
})

test('a pushed solid jumps only while it is off, comes back only into a free place, and never outside of its area', () => {
  const physics = open([solid('post', post(200, 0)), pushed('it', [0, 0], square, { within: box(-100, -100, 300, 100) })])
  const id = physics.add(state([100, 0, 20]))
  assert.throws(() => physics.jump('it', { at: [50, 0], angle: 0 }), /switch it off first/)
  physics.push('it', [1, 0, 0])
  assert.equal(physics.switch('it', false), true)
  assert.equal(physics.isFree([0, 0, 20], R), true)
  assert.throws(() => physics.jump('it', { at: [50, 0], angle: 10 }), /angle 0/)
  assert.throws(() => physics.jump('it', { at: [0, 90], angle: 0 }), /outside of `within`/)
  physics.jump('it', { at: [100, 0], angle: 0 })
  assert.equal(physics.switch('it', true), false, 'a ball is there')
  physics.jump('it', { at: [190, 0], angle: 0 })
  assert.equal(physics.switch('it', true), false, 'a post is there')
  physics.jump('it', { at: [270, 50], angle: 0 })
  assert.equal(physics.switch('it', true), true)
  run(physics, 5)
  assert.deepEqual(physics.where('it').at, [270, 50], 'it forgot its speed')
  assert.equal(physics.isFree([270, 50, 20], R), false)
  physics.switch('post', false)
  physics.switch('it', false)
  physics.jump('it', { at: [200, 0], angle: 0 })
  physics.switch('it', true)
  assert.equal(physics.switch('post', true), false, 'the pushed solid is in its place')
  physics.place(id, state([0, 0, 20]))
})

test('a pushed solid has a lid and an underside: a ball lies on it, and hits it from below', () => {
  const crate: Solid = { id: 'crate', shapes: [{ is: 'block', corners: box(-60, -60, 60, 60), round: 2, bottom: 40, top: 70 }], motion: { is: 'pushed', at: [0, 0, 0], mass: 5, brake: 0.5, within: box(-300, -300, 300, 300) }, bounce: 0.5, grip: 0.2 } // prettier-ignore
  const world = open([crate], [0, 0, -9.81], 2)
  assert.deepEqual(world.ahead([0, 0, 200], [0, 0, -400], R)!.place, [0, 0, 70])
  assert.deepEqual(world.ahead([0, 0, 0], [0, 0, 400], R)!.place, [0, 0, 40])
  const above = world.add({ at: [0, 0, 150] })
  for (let i = 0; i < 480; i++) world.step()
  assert.ok(Math.abs(world.ball(above)!.z - 70 - R) < 0.02, `it lies at ${world.ball(above)!.z}`)
  const below = world.add({ at: [30, 0, 10], velocity: [0, 0, 5] })
  const away: number[] = []
  for (let i = 0; i < 24; i++) {
    world.step()
    for (const hit of world.hits) if (hit.ball === below) away.push(hit.away[2])
    assert.ok(world.ball(below)!.z <= 40 - R + 0.02)
  }
  assert.deepEqual(away, [-1])
})
