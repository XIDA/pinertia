// A ball that rolls along a curved wall follows it in small hops. While it also touches the table, a road, or a second curve, the game still hears no hit
// that is none, and the ball keeps its speed. A real hit on the way is heard with its real speed.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { BallState, Motion, Shape, Solid, World, XYZ } from '../src/index.ts'
import { forgetHops, rememberHop } from '../src/solver/hops.ts'
import { Ball } from '../src/solver/world.ts'
import { Watch } from '../src/testing/watch.ts'
import { ballOf, floor, open, R, solid, STEP } from './support.ts'

const DEGREES = 180 / Math.PI
const LEVEL: XYZ = [0, 0, -9.81]
type Arc = Extract<Shape, { is: 'arc' }>

const arc = (radius: number, more: Partial<Arc> = {}): Arc => ({
  is: 'arc',
  at: [0, 0],
  radius,
  start: 0,
  sweep: 180,
  thick: 6,
  bottom: 0,
  top: 60,
  ...more,
})
/** The straight wall that goes on into the arc without a kink. */
const lead = (radius: number, more: { bottom?: number; top?: number } = {}): Shape => ({ is: 'wall', path: [[radius, 0], [radius, -200]], thick: 6, bottom: 0, top: 60, ...more }) // prettier-ignore
const rolling = (v: number, grip: number): XYZ => [grip ? ((-v * 1000) / R) * DEGREES : 0, 0, 0]
/** It lies at the straight wall, and comes into the arc. */
const start = (radius: number, v: number, grip: number): BallState => ({
  at: [radius - 3 - R, -20, R],
  velocity: [0, v, 0],
  spin: rolling(v, grip),
})

/** Until the ball is beyond 160 degrees, or `most` seconds. Returns the speeds of all hits that are not of the table, and the speed of the ball. */
function ride(physics: World, move?: (seconds: number) => void, most = 1): { hits: number[]; speed: number } {
  const hits: number[] = []
  const watch = new Watch(physics)
  for (let i = 1; i * STEP < most; i++) {
    move?.(i * STEP)
    assert.equal(watch.step(), undefined, `step ${i}`)
    hits.push(...physics.hits.filter((hit) => hit.solid !== 'floor').map((hit) => hit.speed))
    const { x, y } = ballOf(physics)
    if (x < 0 && Math.atan2(Math.max(y, 0), x) * DEGREES > 160) break
  }
  const { vx, vy, vz } = ballOf(physics)
  return { hits, speed: Math.hypot(vx, vy, vz) }
}

function world(solids: readonly Solid[], ball: BallState, gravity = LEVEL): World {
  const physics = open(solids, gravity)
  physics.add(ball)
  return physics
}

const TURNS: Motion = { is: 'turn', at: [0, 0, 0], axis: [0, 0, 1] }
const SLIDES: Motion = { is: 'slide', along: [0, 0, 1] }

for (const [radius, v] of [
  [250, 4],
  [120, 3],
  [60, 6],
] as const)
  // prettier-ignore
  for (const grip of [0, 0.2])
    test(`a ball with ${v} m/s along an arc of ${radius} mm on a table with grip ${grip} hits nothing`, () => {
      const more = { grip, bounce: 0.5 }
      const table = { ...floor(), grip }
      const both = [arc(radius), lead(radius)]
      const ball = start(radius, v, grip)
      const [across, way] = [Math.cos(0.05), Math.sin(0.05)]
      const far = radius - 3 - R - 0.001
      const inIt = { ...ball, at: [far * across, far * way, R], velocity: [-v * way, v * across, 0] } as const
      const disc: Shape = {
        is: 'floor',
        z: 20,
        outline: [0, 1, 2, 3, 4, 5].map((i) => [Math.cos((i * Math.PI) / 3) * radius * 1.3, Math.sin((i * Math.PI) / 3) * radius * 1.3]),
      }
      const cases: [string, Solid[], BallState, ((physics: World, seconds: number) => void)?][] = [
        ['wall and arc', [table, solid('lead', lead(radius), more), solid('arc', arc(radius), more)], ball],
        ['one solid', [table, solid('arc', both, more)], ball],
        ['turns', [table, solid('arc', arc(radius, { sweep: 200, start: -10 }), { ...more, motion: TURNS })], inIt, (w, t) => w.aim('arc', 20 * t)],
        ['slides', [table, solid('arc', both, { ...more, motion: SLIDES })], ball, (w, t) => w.aim('arc', -5 * t)],
        [
          'disc with a rim',
          [table, solid('arc', [disc, arc(radius, { bottom: 20, top: 90, sweep: 359 })], { ...more, motion: TURNS })],
          { ...inIt, at: [far * across, far * way, 20 + R] },
          (w, t) => w.aim('arc', 20 * t),
        ],
      ] // prettier-ignore
      for (const [name, solids, state, move] of cases) {
        const physics = world(solids, state)
        const { hits, speed } = ride(physics, move && ((seconds) => move(physics, seconds)))
        assert.deepEqual(hits, [], name)
        if (grip === 0) assert.ok(Math.abs(speed / v - 1) < 0.003, `${name}: ${speed} of ${v} m/s are left`)
      }
    })

/** The same with the solids in another order. Returns where the ball is in the end. */
function inBothOrders(solids: readonly Solid[], ball: BallState, gravity = LEVEL): void {
  const [one, other] = [solids, [...solids].reverse()].map((list) => {
    const physics = world(list, ball, gravity)
    assert.deepEqual(ride(physics, undefined, 0.05).hits, [])
    return ballOf(physics)
  })
  assert.ok(Math.hypot(one!.x - other!.x, one!.y - other!.y, one!.z - other!.z) < 0.01, 'the order of the solids changes nothing')
}

test('a ball that follows two curves at once hits none of them, whichever comes first', () => {
  const more = { grip: 0, bounce: 0.5 }
  const ball = start(120, 4, 0)
  const table = { ...floor(), grip: 0 }
  const bowl: Shape = {
    is: 'road',
    at: [80, -100, 0],
    angle: 90,
    width: 300,
    side: 0,
    pieces: [{ go: 100 }, { up: 60, radius: 200 }],
  }
  inBothOrders([solid('bowl', bowl, more), solid('arc', [arc(120, { top: 200, sweep: 80 }), lead(120)], more)], ball)
  const low = [arc(120, { top: R }), lead(120, { top: R })]
  const high = [arc(120, { bottom: R }), lead(120, { bottom: R })]
  inBothOrders([table, solid('low', low, more), solid('high', high, more)], ball)
  const wide = [arc(120, { sweep: 60 }), lead(120)]
  const narrow = arc(60, { at: [30, 30 * Math.sqrt(3)], start: 60, sweep: 120 })
  inBothOrders([table, solid('wide', wide, more), solid('narrow', narrow, more)], ball)
})

test('a ball that a loop also presses on its side wall hits nothing', () => {
  const loop: Shape = {
    is: 'road',
    at: [0, -50, 0],
    angle: 90,
    width: 60,
    side: 25,
    pieces: [{ go: 50 }, { up: 170, radius: 120 }],
  }
  for (const v of [3, 6]) inBothOrders([solid('loop', loop, { grip: 0, bounce: 0.5 })], { ...start(120, v, 0), at: [30 - R - 0.01, -20, R] }, [2, 0, -9.81]) // prettier-ignore
})

test('a ball hits nothing in a bent channel that is hardly wider, and keeps its speed', () => {
  for (const [radius, v] of [
    [60, 5.4],
    [86, 6],
    [220, 6.2],
  ] as const)
    for (const room of [0.01, 0.03, 0.1])
      for (const table of [[], [{ ...floor(), grip: 0 }]]) {
        const inner = radius - 6 - 2 * R - room
        const channel = [radius, inner].map((r) => solid(`r${r}`, [arc(r), lead(r)], { grip: 0, bounce: 0.8 }))
        const { hits, speed } = ride(world([...table, ...channel], start(radius, v, 0), table.length ? LEVEL : [0, 0, 0]))
        assert.deepEqual(hits, [], `${radius} mm with ${room} mm of room`)
        assert.ok(Math.abs(speed / v - 1) < 0.01, `${speed} of ${v} m/s are left`)
      }
})

test('a ball rubs only on the outer wall of a bent channel, on which it presses', () => {
  for (const [radius, v] of [
    [60, 5.4],
    [220, 2],
  ] as const) {
    // A little inside of the arcs. It begins without spin, so it slides until it rolls along the outer wall.
    const far = radius - 3 - R - 0.0005
    const ball = { at: [far, 0.01, 0], velocity: [0, v, 0] } as const
    const walls = (radii: readonly number[]): Solid[] =>
      radii.map((r) => solid(`r${r}`, arc(r, { bottom: -50, top: 100 }), { grip: 0.2, bounce: 0.5 }))
    const alone = ride(world(walls([radius]), ball, [0, 0, 0]))
    assert.ok(Math.abs(alone.speed / v - 5 / 7) < 0.005, `${alone.speed} of ${v} m/s are left at one wall`)
    for (const room of [0.05, 0.1]) {
      const { hits, speed } = ride(world(walls([radius, radius - 6 - 2 * R - room]), ball, [0, 0, 0]))
      assert.deepEqual(hits, [], `${radius} mm with ${room} mm of room`)
      assert.ok(Math.abs(speed / alone.speed - 1) < 0.005, `${speed} m/s with ${room} mm of room, and ${alone.speed} at one wall`)
    }
  }
})

test('two balls that touch while they roll along a bend do not hit each other', () => {
  for (const [radius, v] of [
    [60, 6],
    [100, 3],
    [220, 6],
  ] as const) {
    const physics = open([{ ...floor(), grip: 0 }, solid('arc', arc(radius), { grip: 0 })], LEVEL, 2)
    const far = radius - 3 - R - 0.0005
    for (const angle of [0.05, 0.05 + 2 * Math.asin((R + 0.0005) / far)]) {
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
      physics.add({ at: [far * cos, far * sin, R], velocity: [-v * sin, v * cos, 0] })
    }
    for (let i = 0; i * STEP * v * 1000 < 2 * far; i++) {
      physics.step()
      assert.deepEqual([...physics.hits, ...physics.ballHits], [], `${radius} mm, step ${i}`)
    }
  }
})

test('a real hit on an arc is heard once, with its speed', () => {
  const solids = [{ ...floor(), grip: 0 }, solid('arc', [arc(120), lead(120)], { grip: 0, bounce: 0 })]
  // It comes from the side: 3 m/s, of which this part goes into the wall.
  for (const angle of [10, 30, 80]) {
    const at: XYZ = [0, 0, R]
    const velocity: XYZ = [3 * Math.cos(angle / DEGREES), 3 * Math.sin(angle / DEGREES), 0]
    const { hits } = ride(world(solids, { at, velocity }))
    assert.ok(hits.length === 1 && Math.abs(hits[0]! - 3) < 0.005, `${angle} degrees: ${hits}`)
  }
  // Off its middle, so that it slides on along the arc after the hit.
  const { hits: aside } = ride(world(solids, { at: [60, 0, R], velocity: [0, 3, 0] }))
  const across = 3 * Math.sqrt(1 - (60 / (120 - 3 - R)) ** 2)
  assert.ok(aside.length === 1 && Math.abs(aside[0]! - across) < 0.005, `${aside} instead of ${across}`)
  // It follows the arc, and then something pushes it into the wall.
  const physics = world(solids, start(120, 3, 0))
  for (let i = 0; i < 20; i++) physics.step()
  const { id, x, y } = physics.balls[0]!
  const far = Math.hypot(x, y)
  physics.push(id, [(0.8 * x) / far, (0.8 * y) / far, 0])
  const { hits } = ride(physics)
  assert.ok(hits.length === 1 && Math.abs(hits[0]! - 0.8) < 0.1, `${hits} instead of 0.8`)
  // The outer side bends away, so nothing is there to follow.
  const outside = ride(world(solids, { at: [0, 200, R], velocity: [0, -2, 0] }), undefined, 0.2)
  assert.ok(outside.hits.length === 1 && Math.abs(outside.hits[0]! - 2) < 0.005, `${outside.hits}`)
})

test('a ball that bounces along an arc gets slower with each hit', () => {
  for (const [radius, v] of [
    [100, 4.8],
    [60, 4.2],
    [200, 6],
  ] as const) {
    const table = { ...floor(), grip: 0 }
    const { velocity } = start(radius, v, 0)
    const ball: BallState = { at: [radius - 3 - R - 0.5, -20, R], velocity }
    const { hits } = ride(world([table, solid('arc', [arc(radius), lead(radius)], { grip: 0, bounce: 0.8 })], ball))
    assert.ok(hits.length > 3, `${hits}`)
    hits.forEach((speed, i) => assert.ok(i === 0 || speed < 0.82 * hits[i - 1]!, `${radius} mm: ${speed} after ${hits[i - 1]}`))
  }
})

test('a ball that runs off the end of an arc does not hit it', () => {
  const heard: string[] = []
  for (let radius = 50; radius < 250; radius += 7)
    for (const end of [0, 90, 180, 270]) {
      const physics = open([{ ...floor(), grip: 0 }, solid('arc', arc(radius, { start: end - 180 }), { grip: 0, bounce: 0.5 })])
      // It lies on the arc, 40 degrees before the end.
      const [far, angle, v] = [radius - 3 - R - 0.001, (end - 40) / DEGREES, 4]
      physics.add({
        at: [far * Math.cos(angle), far * Math.sin(angle), R],
        velocity: [-v * Math.sin(angle), v * Math.cos(angle), 0],
      })
      for (let i = 0; i * STEP * v * 1000 < (60 / DEGREES) * radius + 20; i++) {
        physics.step()
        for (const hit of physics.hits) if (hit.solid === 'arc') heard.push(`${radius} mm, end at ${end} degrees: ${hit.speed}`)
      }
    }
  assert.deepEqual(heard, [])
})

test('the curves that a ball follows stand in the order in which they came, as in a game that was loaded', () => {
  const ball = new Ball()
  const follow = (part: number): void => rememberHop(ball, part, -1, 1, 1)
  const inUse = (): number[] => ball.hopsOff.map(({ part }) => part).filter((part) => part >= 0)
  follow(1)
  follow(2)
  forgetHops(ball, (part) => part === 1)
  follow(3)
  assert.deepEqual(inUse(), [2, 3])
  follow(2)
  assert.deepEqual(inUse(), [2, 3])
  assert.equal(ball.hopsOff.length, 2, 'the free place is used again')
})

test('a game that is saved between two hops goes on with the same bits', () => {
  const solids = [floor(), solid('arc', [arc(120), lead(120)])]
  const [one, other] = [world(solids, start(120, 5, 0.2)), world(solids, start(120, 5, 0.2))]
  for (let k = 0; k < 20; k++) {
    one.step()
    other.load(JSON.parse(JSON.stringify(one.save())))
    const story = (physics: World): string => JSON.stringify([physics.step(), physics.balls, physics.hits])
    const saved = one.save()
    const wanted = [story(one), story(one)]
    assert.deepEqual([story(other), story(other)], wanted, `step ${k}`)
    one.load(saved)
  }
})
