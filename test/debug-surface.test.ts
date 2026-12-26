// `debugLines` tells the truth: each line of a solid lies on the surface that the judge sees, for each shape with each motion, wherever it stands. No
// part of a shape is left out, and what touches or hits a solid does it on such a line.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { AnySolid, AnySolid2D, Motion, Motion2D, Shape2D, World, World2D, XY, XYZ } from '../src/index.ts'
import { createWorld } from '../src/index.ts'
import { debugLines, type DebugItem } from '../src/debug.ts'
import { gapTo } from '../src/testing.ts'
import { box, LEVEL, pushed, randomOutline, WIDE } from './pushed-shapes.ts'
import { KINDS, randomShape } from './random-shapes.ts'
import { dice, floor, open, R, solid, state, wall } from './support.ts'

/** LONG=1 looks at ten times as many. */
const MANY = process.env['LONG'] ? 10 : 1
/** The fineness that debug.ts promises, and the last digits of a Float32Array. */
const FINE = 0.1 + 1e-3
/** Along a line: both ends and three places between them. */
const SHARES = [0, 0.25, 0.5, 0.75, 1]
const SURFACE = ['still', 'moving', 'sensor', 'off', 'strained']

const steers = { tipSpeed: { up: 2, down: 2 } }
const MOTIONS: Record<string, Motion | undefined> = {
  none: undefined,
  turn: { is: 'turn', at: [10, -5, 3] },
  'turn that leans': { is: 'turn', at: [0, 5, 0], axis: [0.6, 0, 0.8] },
  slide: { is: 'slide', along: [0.6, 0, 0.8] },
  hinge: { is: 'hinge', at: [5, 0, 0], stops: [-60, 80], ...steers },
  'hinge that counts the other way around': { is: 'hinge', at: [5, 0, 0], axis: [0, 0, -1], stops: [-60, 80], ...steers },
  carried: { is: 'carried', at: [4, 7, 2] },
}
const MOTIONS_2D: Record<string, Motion2D | undefined> = {
  none: undefined,
  turn: { is: 'turn', at: [10, -5] },
  slide: { is: 'slide', along: [0.6, -0.8] },
  hinge: { is: 'hinge', at: [5, 0], stops: [-60, 80], ...steers },
  'hinge that counts the other way around': { is: 'hinge', at: [5, 0], stops: [60, -80], ...steers },
  carried: { is: 'carried', at: [4, 7] },
  pushed: { is: 'pushed', at: [4, 7], mass: 1, within: WIDE },
}
const SHAPES_2D: Record<string, Shape2D> = {
  post: { is: 'wall', path: [[20, 10]], thick: 30 },
  line: { is: 'wall', path: [[-60, 0], [0, 20], [60, 0]], thick: 10 },
  taper: { is: 'wall', path: [[-60, 0], [60, 0]], thick: 30, thickEnd: 8 },
  arc: { is: 'arc', at: [10, 0], radius: 50, start: 20, sweep: 230, thick: 6 },
  ring: { is: 'arc', at: [0, 0], radius: 50, start: 0, sweep: 360, thick: 6 },
  block: { is: 'block', corners: box(-50, -30, 50, 30), round: 3 },
  dent: { is: 'block', corners: [[-60, -60], [60, -60], [60, 60], [30, 60], [30, 0], [-30, 0], [-30, 60], [-60, 60]], round: 2 },
  star: { is: 'block', corners: [[90, 0], [-73, 53], [28, -86], [28, 86], [-73, -53]], round: 2 },
  eight: { is: 'block', corners: [[-90, -60], [90, 60], [90, -60], [-90, 60]], round: 2 },
} // prettier-ignore

/** Brings it to another place by the calls of a game. */
function move(world: World | World2D, { id, motion }: AnySolid | AnySolid2D, k: number): void {
  if (motion?.is === 'turn') world.aim(id, k * 1.3)
  if (motion?.is === 'slide') world.aim(id, k * 1.1)
  if (motion?.is === 'hinge') world.power(id, k < 60)
  if (motion?.is === 'carried') world.carry(id, { at: [motion.at[0] + k, motion.at[1] - k / 2], angle: k * 1.7 })
  if (motion?.is === 'pushed' && k % 20 === 0) world.push(id, [0.4, -0.3, ...(world.is2D ? [] : [0])] as unknown as XY & XYZ)
}

const placesOn = ({ points }: DebugItem, size: number): (XY & XYZ)[] => {
  const all: number[][] = []
  for (let i = 0; i < points.length; i += 2 * size)
    for (const share of SHARES)
      all.push(Array.from({ length: size }, (_, axis) => points[i + axis]! * (1 - share) + points[i + size + axis]! * share))
  return all as unknown as (XY & XYZ)[]
}

/** How far a place is from the surface of this solid, as it stands now. */
function judge(world: World | World2D, one: AnySolid | AnySolid2D): (at: XY & XYZ) => number {
  const gap = gapTo(one as Parameters<typeof gapTo>[0]) as (at: XY & XYZ, q?: number, middle?: XY) => number
  const roams = one.motion?.is === 'carried' || one.motion?.is === 'pushed'
  return (at) => gap(at, one.motion && world.moved(one.id), roams ? world.where(one.id).at : undefined)
}

/** All places on the lines of this solid. None is outside of it. */
function look(world: World | World2D, one: AnySolid | AnySolid2D, what: string, isStrict = false): (XY & XYZ)[] {
  const gap = judge(world, one)
  const places = debugLines(world)
    .filter(({ kind, solid }) => solid === one.id && SURFACE.includes(kind))
    .flatMap((lines) => placesOn(lines, world.is2D ? 2 : 3))
  assert.ok(places.length > 0, `${what}: it has lines`)
  for (const at of places) {
    const far = gap(at)
    assert.ok(far < FINE, `${what}: a line is ${far} mm outside of ${JSON.stringify(one)}`)
    assert.ok(!isStrict || far > -FINE, `${what}: a line is ${-far} mm inside of ${JSON.stringify(one)}`)
  }
  return places
}

/** False if this shape may not move like that, or with `place-taken`, if there is no room for it. */
function isTaken(world: World | World2D, one: AnySolid | AnySolid2D, refusal = 'bad-input'): boolean {
  try {
    ;(world as World).put(one as AnySolid)
    return true
  } catch (error) {
    assert.equal((error as { code: string }).code, refusal)
    return false
  }
}

const along = (at: XYZ, way: XYZ): number => at[0] * way[0] + at[1] * way[1] + at[2] * way[2]

for (const kind of KINDS)
  test(`each line of a ${kind} is on its surface, with each motion`, () => {
    const d = dice(7 + KINDS.indexOf(kind))
    const taken = new Set<string>()
    for (const [name, motion] of Object.entries(MOTIONS))
      for (const isSensor of [false, true])
        for (let i = 0; i < 4 * MANY; i++) {
          const { shape, spot } = randomShape(kind, d)
          // A level floor that never moves can also be a ground.
          const isGround = isSensor && !motion && kind === 'floor' && i % 2 === 1
          const own = isSensor ? { sensor: true, ...(isGround && { brake: 0.5 }) } : { bounce: 0.5, grip: 0.2 }
          const one = { id: 'it', shapes: [shape], ...own, ...(motion && { motion }) } as AnySolid
          const world = open([], LEVEL)
          if (!isTaken(world, one)) continue
          taken.add(`${name}${isGround ? ' of a ground' : isSensor ? ' of a sensor' : ''}`)
          // A thick line in one piece has no line inside of it, and a floor or a road has no inside.
          const isStrict = !['wall', 'arc'].includes(shape.is) || (shape.is === 'wall' && shape.path.length <= 2)
          const places = look(world, one, name, isStrict)
          // Nothing is left out: no place on the shape is outside of all its lines, in any direction.
          for (let k = 0; k < 40; k++) {
            const [way, at] = [d.direction(), spot()]
            const most = places.reduce((far, place) => Math.max(far, along(place, way)), -Infinity)
            if (!motion) assert.ok(along(at, way) < most + FINE, `${name}: ${at} is beside the lines of ${JSON.stringify(one)}`)
          }
          for (let k = 0; motion && k < 120; k++) {
            move(world, one, k)
            world.step()
            if (k % 30 === 7) look(world, one, name, isStrict)
          }
        }
    assert.ok(taken.size >= 6, `it moved in only ${taken.size} ways`)
    if (kind === 'wall') for (const name of ['carried', 'slide of a sensor']) assert.ok(taken.has(name), name)
    if (kind === 'floor') assert.ok(taken.has('none of a ground'))
  })

test('each line of each shape with each motion is on its surface in 2D', () => {
  let looks = 0
  const taken = new Set<string>()
  for (const [name, motion] of Object.entries(MOTIONS_2D))
    for (const [shapeName, shape] of Object.entries(SHAPES_2D))
      for (const isSensor of [false, true]) {
        const own = isSensor ? { sensor: true } : { bounce: 0.5, grip: 0.2 }
        const one = { id: 'it', shapes: [shape], ...own, ...(motion && { motion }) } as AnySolid2D
        const world = createWorld({ gravity: [0, 0] })
        if (!isTaken(world, one)) continue
        for (let k = 0; k < 120; k++) {
          move(world, one, k)
          world.step()
          if (k % 30 !== 7) continue
          look(world, one, `${name} ${shapeName}`, ['post', 'taper'].includes(shapeName))
          taken.add(`${name} ${shapeName}`)
          looks++
        }
      }
  assert.ok(looks > 170, `only ${looks} looks`)
  // An outline may cross itself if it stands still or slides.
  for (const name of ['none star', 'slide star', 'none eight', 'slide eight']) assert.ok(taken.has(name), name)
})

test('each line of a pushed solid is on its surface, and each contact and hit of it on both', () => {
  const d = dice(3)
  let [contacts, hits, both] = [0, 0, 0]
  /** What balls touched. */
  const balls = new Set<string>()
  for (let i = 0; i < 12 * MANY; i++) {
    const [one, other] = [randomOutline(d), randomOutline(d)]
    const solids: AnySolid[] = [
      floor(),
      solid('room', wall([...box(-90, -90, 190, 90), [-90, -90]], 5, 0, 60)),
      solid('leaning', wall([[60, 80], [100, 40]], 6, 0, 60)),
      solid('round', { is: 'arc', at: [150, 60], radius: 30, start: 180, sweep: 90, thick: 6, bottom: 0, top: 50 }),
      pushed('one', [0, 0], one.corners, { r: one.r, brake: 0.1 }),
      pushed('other', [110, d.between(-30, 0)], other.corners, { r: other.r, brake: 0.1 }),
    ] // prettier-ignore
    const world = open([], [1, 0.4, -9.8], 2)
    if (!solids.every((it) => isTaken(world, it, 'place-taken'))) continue
    if (world.isFree([-60, 60, R], R)) world.add(state([-60, 60, R], [1, -0.5, 0]))
    for (let k = 0; k < 400; k++) {
      if (k % 60 === 0) world.push('one', [d.between(0, 1.2), d.between(-0.6, 0.6), 0])
      world.step()
      if (k % 10 !== 0) continue
      const gaps = new Map(solids.map((it) => [it.id, judge(world, it)]))
      if (k % 100 === 0) for (const it of solids.slice(-2)) look(world, it, 'pushed')
      for (const { points, solid: id, ball } of debugLines(world, ['contact'])) {
        contacts++
        const at = [points[0]!, points[1]!, points[2]!] as unknown as XY & XYZ
        assert.ok(Math.abs(gaps.get(id!)!(at)) < 0.05, `the contact of ${id} is not on it`)
        if (ball !== undefined) {
          const { x, y, z } = world.ball(ball)!
          const far = Math.hypot(at[0] - x, at[1] - y, at[2] - z) - R
          assert.ok(Math.abs(far) < 0.05, `the contact of ${id} is ${far} mm beside the ball`)
          const isToward = Math.hypot(points[3]! - x, points[4]! - y, points[5]! - z) - (R - 10)
          assert.ok(Math.abs(isToward) < 0.05, `the contact of ${id} does not go toward the ball`)
          balls.add(id === 'one' || id === 'other' ? 'pushed' : 'still')
          continue
        }
        const inside = [0, 1, 2].map((axis) => at[axis]! + (points[3 + axis]! - at[axis]!) / 20) as unknown as XY & XYZ
        assert.ok(gaps.get(id!)!(inside) < 0, `the contact of two solids does not go toward ${id}`)
        const near = [...gaps.values()].filter((gap) => Math.abs(gap(at)) < 0.05).length
        assert.ok(near >= 2, `the contact of ${id} is only on ${near} solids`)
        both++
      }
      hits += debugLines(world, ['hit']).filter(({ ball }) => ball === undefined).length
    }
  }
  assert.equal(balls.size, 2, 'balls touched something pushed, and something else')
  assert.ok(contacts > 300 && both > 100 && hits > 50, `only ${contacts} contacts, ${both} of two solids, and ${hits} hits`)
})
