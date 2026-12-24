// Where two bends of a road meet, both could say that a ball is not on them, by rounding or because it lies a little deep. Then it falls through the floor.
// So here balls start exactly there. LONG=1 plays many more.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { RoadPiece, Shape, XYZ } from '../src/index.ts'
import { insideStep } from '../src/testing/inside-step.ts'
import { ballOf, dice, open, R, solid, state } from './support.ts'

const TRIES = process.env['LONG'] ? 6000 : 500
const RADIANS = Math.PI / 180
const DOWN: XYZ = [0, 0, -9.81]
/** The engine lets a ball rest up to 0.01 mm deep, and moving on may add a step of its search. */
const DEEPEST = 0.0105

const bends = (count: number, all: number, radius: number): RoadPiece[] =>
  Array.from({ length: count }, () => ({ up: all / count, radius }))

/** How far below 0 is the room between the ball and a circle, whose middle is at the origin of `far` and `high`? */
const depth = (far: number, high: number, room: number): number => Math.hypot(far, high) - room

test('a ball that starts exactly at a joint of two bends, or a hair deep, rolls on and never through', () => {
  let crossed = 0
  for (let seed = 1; seed <= TRIES; seed++) {
    const d = dice(seed)
    const radius = d.pick([80, 100, 150, 200, d.between(40, 400)])
    const [count, all, slope] = [d.pick([2, 3, 4, 6, 9, 12]), d.pick([90, 180, 330]), d.pick([-90, 0, d.between(-180, 180)])]
    const angle = d.pick([0, 90, d.between(-180, 180)])
    const road: Shape = { is: 'road', at: [0, 0, 0], angle, slope, width: 60, side: 0, pieces: bends(count, all, radius) }
    const physics = open([solid('road', road, { bounce: 0.3, grip: d.pick([0, 0.3]) })], d.pick([[0, 0, 0], DOWN]))
    const [ahead, beside] = [Math.cos(angle * RADIANS), Math.sin(angle * RADIANS)]
    const [middle, height] = [-Math.sin(slope * RADIANS) * radius, Math.cos(slope * RADIANS) * radius]
    const joint = 1 + Math.floor(d.next() * (count - 1))
    const place = (slope + ((joint - d.pick([0, d.next()])) * all) / count) * RADIANS
    const room = radius - R
    const reach = room + d.pick([0, 0, -1e-6, d.next() * 0.0099])
    const far = middle + Math.sin(place) * reach
    const v = d.pick([1, -1]) * d.pick([d.between(0.1, 2), d.between(2, 20), d.between(20, 160)])
    const along = v * Math.cos(place)
    const at: XYZ = [far * ahead, far * beside, height - Math.cos(place) * reach]
    // A narrow bend is over it.
    if (!physics.isFree(at, R)) continue
    physics.add(state(at, [along * ahead, along * beside, v * Math.sin(place)]))
    let isIn = true
    for (let step = 0; step < 4; step++)
      for (const { balls } of insideStep(physics)) {
        const [x, y, z] = balls.get(1)!
        const deep = depth(x * ahead + y * beside - middle, z - height, room)
        const turned = (((Math.atan2(x * ahead + y * beside - middle, height - z) / RADIANS - slope) % 360) + 360) % 360
        // Once it is beyond an end, it flies away.
        isIn &&= turned > 0.01 && turned < all - 0.01
        if (!isIn) break
        assert.ok(deep < DEEPEST, `game ${seed}, step ${step}: ${deep} mm in the floor at ${v} m/s`)
        if (step === 3) crossed++
      }
  }
  assert.ok(crossed > TRIES, `only ${crossed} moments`)
})

test('a ball swings in a half pipe of 12 bends as long as in one of a single bend', () => {
  const [one, twelve] = [1, 12].map((count) => {
    const road: Shape = { is: 'road', at: [0, 0, 200], angle: 90, slope: -90, width: 60, side: 0, pieces: bends(count, 180, 200) }
    const physics = open([solid('pipe', road, { bounce: 0.5, grip: 0 })], DOWN)
    physics.add(state([0, 200, R + 1e-9], [0, 0.7, 0]))
    let highest = 0
    for (let step = 0; step < 2400; step++) {
      physics.step()
      if (step > 2000) highest = Math.max(highest, ballOf(physics).z - R)
    }
    return highest
  }) as [number, number]
  assert.ok(one > 20, `${one}`)
  assert.ok(Math.abs(twelve - one) < 0.3, `${twelve} mm instead of ${one}`)
})

test('a ball slides fast over many joints, and none of them is a hit', () => {
  for (const [count, radius] of [
    [3, 80],
    [8, 150],
    [12, 200],
    [24, 300],
    [36, 150],
  ] as const) {
    const road: Shape = { is: 'road', at: [0, 0, 0], angle: 90, width: 60, side: 0, pieces: bends(count, 360, radius) }
    const physics = open([solid('drum', road, { bounce: 0.5, grip: 0 })])
    physics.add(state([0, 0, R], [0, 40, 0]))
    for (let step = 0; step < 480; step++) {
      physics.step()
      for (const { speed } of physics.hits) assert.ok(speed < 1e-9, `${count} bends, step ${step}: a hit with ${speed} m/s`)
    }
  }
})

test('a sliding tube of 8 bends that is hardly wider than its ball does not press it into its wall', () => {
  const [radius, room] = [16.7, 0.05]
  // It is moved fast, or it stands still, and then the ball rests in it for long.
  for (const [seed, way, steps] of [
    [0, 2, 240],
    [1, 2, 240],
    [0, 0, 600],
  ] as const) {
    const road: Shape = { is: 'road', at: [0, 0, 0], angle: 90, width: 100, side: 0, pieces: bends(8, 360, radius) }
    const physics = open([solid('tube', road, { bounce: 0.5, grip: 0.3, motion: { is: 'slide', along: [0, 0, 1] } })], [0, -1.11, -9.75]) // prettier-ignore
    physics.add({ at: [0, 0, radius], radius: radius - room, velocity: [0, 1 + seed, 0] })
    for (let step = 0; step < steps; step++) {
      if (way > 0) physics.aim('tube', physics.moved('tube') + way * Math.sin((step * (seed + 1)) / 20))
      physics.step()
      const deep = depth(ballOf(physics).y, ballOf(physics).z - radius - physics.moved('tube'), room)
      assert.ok(deep < DEEPEST, `game ${seed}, step ${step}: ${deep} mm in the wall`)
    }
  }
})
