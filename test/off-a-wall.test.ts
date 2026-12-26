// A ball that rolls off the end of a wall, a block, an arc, or a flipper falls from the moment in which it is over the edge, wherever in a step that is.
// Each test goes back along its flight to that moment. There, it must have no speed away from the side on which it rolled, or into it.
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  type Ball,
  type Ball2D,
  createWorld,
  type Motion2D,
  type Shape2D,
  type Solid,
  type Solid2D,
  type World2D,
  type XY,
} from '../src/index.ts'
import { R, STEP } from './support.ts'

const G = 9.81
const radians = (degrees: number): number => (degrees * Math.PI) / 180
/** The end of the side on which it rolls, the direction in which it leaves it, and the speed of the side there, across this direction, in m/s. */
interface Edge {
  readonly at: XY
  readonly angle: number
  readonly rises?: number
}
interface Scene {
  readonly solid: Solid2D
  /** Where the edge is, so many seconds after the start. */
  edge(time: number): Edge
  /** The middle of the ball and the direction in which it rolls, so many mm before the edge. Without it, the side is straight. */
  start?(before: number): { at: XY; angle: number }
  /** How fast a solid with a motion goes, for aim(). */
  readonly aims?: number
  /** Turns on the coil, and waits until it is up. */
  readonly isUp?: boolean
}

/** Side views in 2D and in 3D. */
const views = ['2D', '3D'] as const
type View = (typeof views)[number]

/** The same solid, 40 mm high. */
function in3D(it: Solid2D): Solid {
  const { motion } = it
  const more =
    motion &&
    (motion.is === 'slide'
      ? { motion: { ...motion, along: [...motion.along, 0] } }
      : motion.is !== 'carried'
        ? { motion: { ...motion, at: [...motion.at, 0] } }
        : {})
  return { ...it, shapes: it.shapes.map((shape) => ({ ...shape, bottom: 0, top: 40 })), ...more } as Solid
}

/** The speed away from the side that the flight had over the edge, in mm/s. */
function speedAtEdge(view: View, scene: Scene, v: number, before: number): number {
  const id = scene.solid.id
  const flat = createWorld({ gravity: [0, -G] })
  const deep = createWorld({ gravity: [0, -G, 0] })
  const world = view === '2D' ? flat : deep
  if (view === '2D') flat.put(scene.solid)
  else deep.put(in3D(scene.solid))
  if (scene.isUp) {
    world.power(id, true)
    for (let step = 0; step < 60; step++) world.step()
  }
  const first = scene.edge(0)
  const [cos, sin] = [Math.cos(first.angle), Math.sin(first.angle)]
  const above = R + 0.0005
  const { at, angle } = scene.start?.(before) ?? {
    at: [first.at[0] - before * cos - above * sin, first.at[1] - before * sin + above * cos],
    angle: first.angle,
  }
  // On a solid that turns, each place has its own speed.
  const share = scene.aims && scene.solid.motion?.is === 'turn' ? (at[0] + 300) / 300 : 1
  const lift = (first.rises ?? 0) * share
  const velocity: XY = [v * Math.cos(angle) - lift * sin, v * Math.sin(angle) + lift * cos]
  const spin = (-v * 1000) / R / (Math.PI / 180)
  const ball =
    view === '2D'
      ? flat.add({ at, velocity, spin })
      : deep.add({ at: [...at, 20], velocity: [...velocity, 0], spin: [0, 0, spin] })
  const steps = Math.ceil(before / 1000 / v / STEP) + 14
  for (let step = 0; step < steps; step++) {
    if (scene.aims) world.aim(id, world.moved(id) + scene.aims * STEP)
    world.step()
  }
  const { x, y, vx, vy } = world.ball(ball) as Ball | Ball2D
  const past = (ago: number): number => {
    const { at, angle } = scene.edge(steps * STEP - ago)
    const dx = x - vx * ago * 1000 - at[0]
    const dy = y - (vy * ago + (G * ago * ago) / 2) * 1000 - at[1]
    return dx * Math.cos(angle) + dy * Math.sin(angle)
  }
  let [low, high] = [0, 20 * STEP]
  assert.ok(past(low) > 0 && past(high) < 0, 'it goes over the edge')
  for (let i = 0; i < 50; i++) {
    const middle = (low + high) / 2
    if (past(middle) > 0) low = middle
    else high = middle
  }
  const edge = scene.edge(steps * STEP - low)
  return ((vy + G * low) * Math.cos(edge.angle) - vx * Math.sin(edge.angle) - (edge.rises ?? 0)) * 1000
}

const solid = (shape: Shape2D, motion?: Motion2D): Solid2D => ({
  id: 'it',
  shapes: [shape],
  bounce: 0.3,
  grip: 0.3,
  ...(motion && { motion }),
})
/** The side of a wall that ends in the middle of the world and rises by so many degrees. */
const rising = (degrees: number, thick = 10, motion?: Motion2D): Solid2D =>
  solid(
    {
      is: 'wall',
      path: [
        [-600 * Math.cos(radians(degrees)), -600 * Math.sin(radians(degrees))],
        [0, 0],
      ],
      thick,
    },
    motion,
  )
const straight = (degrees: number, thick = 10): Scene => {
  const angle = radians(degrees)
  return {
    solid: rising(degrees, thick),
    edge: () => ({ at: [(-thick / 2) * Math.sin(angle), (thick / 2) * Math.cos(angle)], angle }),
  }
}
/** Its last pieces are so short that a fast ball goes over them and over the edge in one step. */
const inPieces = (): Scene => ({
  solid: solid({
    is: 'wall',
    path: [
      [-600, 0],
      [-9, 0],
      [-4, 0],
      [0, 0],
    ],
    thick: 10,
  }),
  edge: () => ({ at: [0, 5], angle: 0 }),
})
const block = (motion?: Motion2D): Scene => ({
  solid: solid(
    {
      is: 'block',
      corners: [
        [-400, 0],
        [0, 0],
        [0, -60],
        [-400, -60],
      ],
      round: 2,
    },
    motion,
  ),
  edge: () => ({ at: [0, 2], angle: 0 }),
})
/** Goes along (x, y) with `aims` in mm/s. */
const slides = (x: number, y: number, aims: number): Scene => ({
  solid: rising(0, 10, { is: 'slide', along: [x, y] }),
  edge: (time) => ({ at: [x * aims * time, 5 + y * aims * time], angle: 0, rises: (y * aims) / 1000 }),
  aims,
})
/** Turns around a place 300 mm before its end, with `aims` in degrees per second. */
const turns = (aims: number): Scene => ({
  solid: rising(0, 10, { is: 'turn', at: [-300, 0] }),
  edge: (time) => {
    const angle = radians(aims * time)
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
    return { at: [-300 + 300 * cos - 5 * sin, 300 * sin + 5 * cos], angle, rises: 0.3 * radians(aims) }
  },
  aims,
})
/** Inside of an arc, up to the angle `end`. */
function hollow(end: number): Scene {
  const to = radians(end)
  const angle = to + Math.PI / 2
  const inside = 146
  return {
    solid: solid({ is: 'arc', at: [0, 0], radius: 150, start: 200, sweep: end - 200, thick: 8 }),
    edge: () => ({ at: [inside * Math.cos(to), inside * Math.sin(to)], angle }),
    start: (before) => {
      const middle = inside - R - 0.0005
      const a = to - before / middle
      return { at: [middle * Math.cos(a), middle * Math.sin(a)], angle: a + Math.PI / 2 }
    },
  }
}
/** Over the outside of an arc, down to the angle `end`. */
function round(end: number): Scene {
  const to = radians(end)
  return {
    solid: solid({ is: 'arc', at: [0, 0], radius: 300, start: end, sweep: 60, thick: 8 }),
    edge: () => ({ at: [304 * Math.cos(to), 304 * Math.sin(to)], angle: to - Math.PI / 2 }),
    start: (before) => {
      const middle = 304 + R + 0.0005
      const a = to + before / middle
      return { at: [middle * Math.cos(a), middle * Math.sin(a)], angle: a - Math.PI / 2 }
    },
  }
}
/** The outer end of a flipper that rests, or that its coil holds up. */
function flipper(degrees: number, isUp: boolean, up = 6): Scene {
  const angle = radians(degrees) - Math.asin(4 / 90)
  const tip = [90 * Math.cos(radians(degrees)), 90 * Math.sin(radians(degrees))] as const
  const bat: Shape2D = {
    is: 'wall',
    path: [
      [0, 0],
      [90, 0],
    ],
    thick: 20,
    thickEnd: 12,
  }
  const motion: Motion2D = { is: 'hinge', at: [0, 0], stops: isUp ? [-30, degrees] : [degrees, degrees + 40], tipSpeed: { up } }
  return {
    solid: solid(bat, motion),
    edge: () => ({ at: [tip[0] - 6 * Math.sin(angle), tip[1] + 6 * Math.cos(angle)], angle }),
    isUp,
  }
}

const SPEEDS = [0.7, 1.7, 3.9]
/** The most in mm/s. The half of a step of gravity is 20. */
const SCENES: readonly (readonly [name: string, scene: Scene, speeds: readonly number[], most: number])[] = [
  ['a level wall', straight(0), SPEEDS, 2],
  ['a thin wall', straight(0, 0.2), SPEEDS, 2],
  ['a wall with short last pieces', inPieces(), SPEEDS, 2],
  ['a wall that goes up by 20 degrees', straight(20), SPEEDS, 4],
  ['a wall that goes down by 20 degrees', straight(-20), SPEEDS, 4],
  ['a block', block(), SPEEDS, 2],
  [
    'a block that is pushed',
    block({
      is: 'pushed',
      at: [-200, -30],
      mass: 1e6,
      brake: 0,
      within: [
        [-900, -900],
        [900, -900],
        [900, 900],
        [-900, 900],
      ],
    }),
    SPEEDS,
    3,
  ],
  ['a wall that goes up', slides(0, 1, 240), SPEEDS, 2],
  ['a wall that goes down', slides(0, 1, -240), SPEEDS, 2],
  ['a wall that goes along', slides(1, 0, 240), SPEEDS, 2],
  ['a wall that turns up', turns(48), SPEEDS, 4],
  // With 3.9 m/s, it goes in small hops there, and one of them can go over the edge.
  ['a wall that turns down', turns(-48), [0.7, 1.7], 4],
  ['the inside of an arc', hollow(300), [1.7, 3.9], 6],
  ['the outside of an arc', round(80), [1], 3],
  ['a flipper that rests', flipper(-10, false), SPEEDS, 3],
  ['a flipper that is up', flipper(10, true), [1, 1.7], 3],
]

for (const view of views)
  for (const [name, scene, speeds, most] of SCENES) {
    // In 3D, a block is only for a solid that balls push.
    if (view === '3D' && name === 'a block') continue
    test(`${view}: off the edge of ${name}, a ball falls from the edge on`, () => {
      const wrong: string[] = []
      for (const v of speeds)
        for (let i = 0; i < 12; i++) {
          const before = 40 + v * 1000 * STEP * (i / 12)
          const speed = speedAtEdge(view, scene, v, before)
          if (Math.abs(speed) > most) wrong.push(`${v} m/s, from ${before.toFixed(1)} mm: ${speed.toFixed(1)} mm/s`)
        }
      assert.deepEqual(wrong, [])
    })
  }

/** Where it is, and how fast in m/s. */
function look(world: World2D, ball: number) {
  const { x, y, vx, vy } = world.ball(ball)!
  return { x, y, speed: Math.hypot(vx, vy) }
}

test('a ball that lies still over the edges of two walls stays there', () => {
  for (const width of [0.5, 4, 12]) {
    const world = createWorld({ gravity: [0, -G] })
    world.put(
      solid({
        is: 'wall',
        path: [
          [-200, 0],
          [-width / 2 - 5, 0],
        ],
        thick: 10,
      }),
    )
    world.put({
      ...solid({
        is: 'wall',
        path: [
          [width / 2 + 5, 0],
          [200, 0],
        ],
        thick: 10,
      }),
      id: 'other',
    })
    const ball = world.add({ at: [0.1, 5 + R + 0.01], velocity: [0, 0] })
    for (let step = 0; step < 480; step++) world.step()
    const { x, y } = look(world, ball)
    for (let step = 0; step < 480; step++) world.step()
    const { x: laterX, y: laterY, speed } = look(world, ball)
    assert.ok(
      Math.abs(x) < 0.2 && Math.abs(laterX - x) < 1e-3 && Math.abs(laterY - y) < 1e-3 && speed < 1e-4,
      `${width} mm: ${laterX}, ${speed} m/s`,
    )
  }
})

test('a ball that hits the edge from above goes on along the round end', () => {
  for (let x = 0.5; x < 14; x += 0.7) {
    const world = createWorld({ gravity: [0, -G] })
    world.put({
      ...solid({
        is: 'wall',
        path: [
          [-200, 0],
          [0, 0],
        ],
        thick: 10,
      }),
      bounce: 0,
      grip: 0,
    })
    // It meets the round end at this angle.
    const angle = Math.asin(x / (R + 5))
    const [vx, vy] = [1, -1]
    const ball = world.add({ at: [x - 9, (R + 5) * Math.cos(angle) + 9], velocity: [vx, vy] })
    let hit = world.hits[0]
    for (let step = 0; step < 6 && !hit; step++) {
      world.step()
      hit = world.hits[0]
    }
    assert.ok(hit)
    for (let step = 0; step < 3; step++) world.step()
    const { vy: down } = world.ball(ball)!
    const [nx, ny] = [hit.place[0] / 5, hit.place[1] / 5]
    // What is left of its speed goes along the end. From then on, gravity only makes it faster.
    const along = vx * ny - vy * nx
    assert.ok(down < -along * nx + 0.01, `${x} mm: ${down} m/s instead of ${-along * nx}`)
  }
})

test('the shot of a flipper from its outer end changes evenly with the place of the ball', () => {
  // Slow, so that the ball leaves it while the coil still makes it faster.
  const slow = flipper(-30, false, 2)
  let last = NaN
  for (let before = 26; before < 50; before += 0.25) {
    const world = createWorld({ gravity: [0, -G] })
    world.put(slow.solid)
    const angle = radians(-30) - Math.asin(4 / 90)
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
    const { at } = slow.edge(0)
    const above = R + 0.0005
    const ball = world.add({
      at: [at[0] - before * cos - above * sin, at[1] - before * sin + above * cos],
      velocity: [2 * cos, 2 * sin],
      spin: 0,
    })
    for (let step = 0; step < 3; step++) world.step()
    world.power('it', true)
    for (let step = 0; step < 20; step++) world.step()
    const { speed } = look(world, ball)
    assert.ok(!(Math.abs(speed - last) > 0.01), `from ${before} mm: ${last}, then ${speed} m/s`)
    last = speed
  }
})

test('inside of a loop, a ball rolls from an arc into the next arc or wall without a hit', () => {
  const at = (r: number, angle: number): XY => [r * Math.cos(radians(angle)), r * Math.sin(radians(angle))]
  const end = 300
  const [x, y] = at(120, end)
  const next: Record<string, Shape2D> = {
    'as wide': { is: 'arc', at: [0, 0], radius: 120, start: end, sweep: 60, thick: 6 },
    narrower: { is: 'arc', at: at(60, end), radius: 60, start: end, sweep: 100, thick: 6 },
    wider: { is: 'arc', at: at(-180, end), radius: 300, start: end, sweep: 40, thick: 6 },
    wall: { is: 'wall', path: [[x, y], [x - 150 * Math.sin(radians(end)), y + 150 * Math.cos(radians(end))]], thick: 6 }, // prettier-ignore
  }
  for (const [name, shape] of Object.entries(next))
    for (const v of [3, 4, 6])
      for (let i = 0; i < 8; i++) {
        const world = createWorld({ gravity: [0, -G] })
        const first: Shape2D = { is: 'arc', at: [0, 0], radius: 120, start: 200, sweep: end - 200, thick: 6 }
        world.put({ id: 'it', shapes: [first, shape], bounce: 0.5, grip: 0 })
        const middle = 117 - R - 1e-4
        const angle = end - 20 - (v * 1000 * STEP * (i / 8)) / middle / radians(1)
        world.add({ at: at(middle, angle), velocity: [-v * Math.sin(radians(angle)), v * Math.cos(radians(angle))] })
        for (let step = 0; step * STEP * v < 0.075; step++) {
          world.step()
          assert.deepEqual(world.hits, [], `${name}, ${v} m/s, start ${i}`)
        }
      }
})

test('each ball of a row that slides over an edge falls as if it were alone', () => {
  for (const v of [1, 2, 3])
    for (let i = 0; i < 6; i++) {
      const world = createWorld({ gravity: [0, -G] })
      world.put({
        id: 'side',
        shapes: [
          {
            is: 'wall',
            path: [
              [-1000, 0],
              [0, 0],
            ],
            thick: 10,
          },
        ],
        bounce: 0,
        grip: 0,
      })
      // They touch, so the one that has just fallen is still at the next one, a hair lower.
      const row = Array.from({ length: 20 }, (_, k) =>
        world.add({ at: [-20 - v * 1000 * STEP * (i / 6) - k * (2 * R - 0.003), 5 + R + 0.0001], velocity: [v, 0], grip: 0 }),
      )
      for (let step = 0; step < 700 / v / 1000 / STEP; step++) world.step()
      for (const id of row) {
        const { x, vx, vy } = world.ball(id)!
        const wrong = (vy + (G * x) / 1000 / vx) * 1000
        assert.ok(Math.abs(wrong) < 0.1, `${v} m/s, ball ${id}: ${wrong.toFixed(1)} mm/s`)
      }
    }
})

test('a ball that hits a high side in the air keeps the speed of its fall', () => {
  const play = (hasWall: boolean, v: number, i: number): number => {
    const world = createWorld({ gravity: [0, 0, -G] })
    if (hasWall)
      world.put({
        id: 'high',
        shapes: [
          {
            is: 'wall',
            path: [
              [0, -300],
              [0, 300],
            ],
            thick: 10,
            bottom: 0,
            top: 300,
          },
        ],
        bounce: 0.8,
        grip: 0,
      })
    // It is at the top of its flight when it is there: so slow, it could also have rolled on something.
    const before = 30 + v * 1000 * STEP * (i / 20)
    const id = world.add({ at: [-5 - R - before, 0, 150], velocity: [v, 0, (G * before) / 1000 / v] })
    for (let step = 0; step < 20; step++) world.step()
    const { vx, vz } = world.ball(id)!
    assert.equal(vx < 0, hasWall)
    return vz
  }
  for (const v of [2, 3, 5])
    for (let i = 0; i < 20; i++) assert.ok(Math.abs(play(true, v, i) - play(false, v, i)) < 1e-9, `${v} m/s, ${i}`)
})
