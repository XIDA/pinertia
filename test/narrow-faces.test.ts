// Floors and roads with pieces that are nearly as narrow as a line: a point on a straight side, points very close together, a thin strip.
// A ball that flies at such a surface bounces off it like off any other, from both sides, near and far from the origin.
import assert from 'node:assert/strict'
import test from 'node:test'
import type { Mm, Shape, World, XY, XYZ } from '../src/index.ts'
import { createWorld } from '../src/index.ts'
import { cross, dot, lengthOf, minus, plus, times, unit } from '../src/base/vectors.ts'
import { distanceTo, surface } from '../src/solver/shapes.ts'
import { partsOf, WORLD_AXES } from '../src/world/shapes.ts'
import { facesOf, sectionsOf } from '../src/testing/reference.ts'
import { Watch } from '../src/testing.ts'
import { dice, solid, STEP } from './support.ts'

/** So far from the place below the middle of a ball may the edge of a narrow piece touch it, together with the face, and push it aside by that angle. Chosen: nobody sees it. */
const AT_SEAM: Mm = 1e-3

type Dice = ReturnType<typeof dice>

/** What `put` may say to such a shape. */
const REFUSED = /has a dent|folds over itself|width of the road is|too short or too tight/
const GAMES = 1500
/** From less than rounding to what everybody sees. */
const tiny = (d: Dice, from = -9, to = 0): Mm => 10 ** d.between(from, to)

/** A rectangle with more points than it needs, on its sides or a hair outside of them, and with corners that are cut off by a hair. */
function outlineOf(d: Dice, long: Mm, wide: Mm): XY[] {
  const corners: XY[] = [[0, 0], [long, 0], [long, wide], [0, wide]] // prettier-ignore
  const outline = corners.flatMap((from, i): XY[] => {
    const to = corners[(i + 1) % 4]!
    const way: XY = [to[0] - from[0], to[1] - from[1]]
    const length = Math.hypot(...way)
    const out = d.pick([0, 0, tiny(d)])
    const at = (share: number, off: Mm): XY => [
      from[0] + way[0] * share + (way[1] / length) * off,
      from[1] + way[1] * share - (way[0] / length) * off,
    ]
    const near = Math.min(0.3, tiny(d) / length)
    const more = d.pick<readonly number[]>([
      [],
      [],
      [near],
      [1 - near],
      [d.between(0.1, 0.9)],
      [near, 2 * near],
      [0.5 - near, 0.5],
    ])
    // More than one point beside a line would be a dent, or none, by chance.
    return [from, ...more.map((share) => at(share, more.length === 1 ? out : 0))]
  })
  const first = Math.floor(d.between(0, outline.length))
  return [...outline.slice(first), ...outline.slice(0, first)]
}

/** Turned, and near or far from the origin. */
function placed(d: Dice, outline: readonly XY[]): XY[] {
  const angle = d.pick([0, 0, d.between(0, 7)])
  const far = d.pick([0, 0, 1000, 100_000])
  const [c, s, x, y] = [Math.cos(angle), Math.sin(angle), d.between(-far, far), d.between(-far, far)]
  return outline.map(([a, b]) => [x + c * a - s * b, y + s * a + c * b])
}

function shapeOf(d: Dice): Shape {
  const kind = d.next()
  const [long, wide] = [d.pick([d.between(20, 300), d.between(300, 5000)]), d.pick([d.between(20, 600), tiny(d, -4, 1)])]
  if (kind < 0.1) {
    const [x, y] = placed(d, [[0, 0]])[0]!
    const sweep = d.pick([0.001, 0.01, d.between(1, 360)])
    return {
      is: 'arc',
      at: [x, y],
      radius: d.between(100, 2000),
      start: d.between(0, 360),
      sweep,
      thick: tiny(d, -3, 1),
      top: 40,
    }
  }
  if (kind < 0.5) return { is: 'floor', outline: placed(d, outlineOf(d, long, wide)), z: d.pick([0, d.between(-50, 50)]) }
  if (kind < 0.7) {
    const [leanX, leanY] = [d.between(-1, 1), d.between(-1, 1)]
    return { is: 'floor', outline: placed(d, outlineOf(d, long, wide)).map(([x, y]) => [x, y, leanX * x + leanY * y]) }
  }
  const [x, y] = placed(d, [[0, 0]])[0]!
  const width = d.pick([wide, tiny(d, -3, 1)])
  const side = d.pick([0, 0, 0.001, 20])
  if (kind < 0.85) {
    const path: XYZ[] = [[x, y, 0]]
    let angle = d.between(0, 7)
    for (let i = d.pick([1, 2, 5]); i > 0; i--) {
      const go = d.pick([0.11, 1, d.between(50, 2000)])
      const last = path.at(-1)!
      path.push([
        last[0] + Math.cos(angle) * go,
        last[1] + Math.sin(angle) * go,
        last[2] + go * d.pick([0, d.between(-0.3, 0.3)]),
      ])
      angle += d.pick([0, 1e-7, d.between(-0.5, 0.5)])
    }
    return { is: 'road', path, width, side }
  }
  const pieces = Array.from({ length: d.pick([1, 3]) }, () =>
    d.pick([
      { go: d.pick([0.001, 0.01, d.between(20, 1000)]) },
      { up: d.pick([1, -1]) * d.pick([0.001, 0.01, d.between(1, 60)]), radius: d.between(100, 600) },
    ]),
  )
  return { is: 'road', at: [x, y, 0], angle: d.between(0, 360), slope: d.between(-20, 20), width, side, pieces }
}

/** As long as twice its area. */
const normalOf = ([a, b, c]: readonly [XYZ, XYZ, XYZ]): XYZ => cross(minus(b, a), minus(c, a))

/** A place on the surface, often on a narrow piece or near an edge, and the way up from there. */
function targetOf(d: Dice, shape: Shape): { at: XYZ; up: XYZ } {
  if (shape.is === 'arc') {
    const angle = ((shape.start + d.next() * shape.sweep) * Math.PI) / 180
    const up: XYZ = [Math.cos(angle), Math.sin(angle), 0]
    return { at: plus([...shape.at, 20], up, shape.radius), up }
  }
  if (shape.is === 'road' && shape.pieces) {
    const place = d.pick(sectionsOf(shape))
    const share = d.between(0.001, 0.999)
    const [[left, right], [leftOn, rightOn]] = [place(share), place(share + 1e-4)]
    const beside = d.next()
    const [at, on] = [plus(left, minus(right, left), beside), plus(leftOn, minus(rightOn, leftOn), beside)]
    return { at, up: unit(cross(minus(on, at), minus(left, right))) }
  }
  const faces = facesOf(shape as Parameters<typeof facesOf>[0]).flatMap((face) => face.slice(2).map((c, i) => [face[0]!, face[i + 1]!, c] as const)) // prettier-ignore
  for (;;) {
    const [a, b, c] = d.pick(faces)
    const normal = normalOf([a, b, c])
    if (lengthOf(normal) < 1e-7) continue
    // The corners of a floor that leans are rounded, so a very narrow piece of it alone may lean in another way.
    const flat = shape.is === 'floor' ? faces.map(normalOf).reduce((sum, one) => plus(sum, one), [0, 0, 0]) : normal
    const [u, v] = [d.next(), d.next()]
    const [p, q] = u + v > 1 ? [1 - u, 1 - v] : [u, v]
    return { at: plus(plus(a, minus(b, a), p), minus(c, a), q), up: times(unit(flat), Math.sign(flat[2]) || 1) }
  }
}

test('a ball bounces off every narrow piece', () => {
  let played = 0
  const faults: string[] = []
  for (let game = 0; game < GAMES; game++) {
    const d = dice(game)
    const shape = shapeOf(d)
    const world = createWorld()
    world.gravity = [0, 0, 0]
    try {
      world.put(solid('it', shape, { bounce: 1, grip: 0 }))
    } catch (error) {
      assert.match((error as Error).message, REFUSED)
      continue
    }
    const { at, up } = targetOf(d, shape)
    const radius = d.pick([13.5, 13.5, 0.5, 5])
    const thick = shape.is === 'arc' ? shape.thick / 2 : 0
    const [side, gap, speed] = [d.pick([1, -1]), d.between(0.5, 8), d.between(4, 12)]
    // It flies at the place, also at an angle.
    const across = d.pick([0, d.between(-1, 1)])
    const along = unit(cross(up, [0.3, 0.7, 0.1]))
    const way = plus(times(up, -side * speed), along, across * speed)
    const start = plus(plus(at, up, side * (radius + thick)), way, -gap / speed)
    // Another part of a road can be in the way.
    if (shape.is !== 'floor' && !world.isFree(start, radius)) continue
    played++
    const id = world.add({ at: start, velocity: way, spin: [0, 0, 0], radius })
    const say = (what: string): void => void faults.push(`game ${game} ${shape.is}: ${what}`)
    try {
      const seen = world.ahead(start, times(way, STEP * 1000), radius, id)
      if (!seen) say('nothing ahead')
      const saved = JSON.parse(JSON.stringify(world.save())) as ReturnType<World['save']>
      const watch = new Watch(world)
      const fault = watch.step()
      if (fault) say(fault)
      else if (world.hits.length === 0) say('no hit')
      else if (shape.is === 'floor') {
        const height = dot(minus([world.ball(id)!.x, world.ball(id)!.y, world.ball(id)!.z], at), up) * side
        const expected = radius + STEP * 1000 * speed - gap
        if (Math.abs(height - expected) > 1e-6 + (2 * AT_SEAM * STEP * 1000 * lengthOf(way)) / radius)
          say(`${height} high, not ${expected}`)
      }
      const first = JSON.stringify(world.balls)
      world.load(saved)
      world.step()
      if (JSON.stringify(world.balls) !== first) say('another way after a load')
    } catch (error) {
      say((error as Error).message.split('\n')[0]!)
    }
  }
  assert.deepEqual(faults, [])
  assert.ok(played > 0.7 * GAMES, `only ${played} games`)
})

/** Length, width of the narrow piece, place, radius, and way of a step of a ball that went through, or got lost. */
const THROUGH: readonly (readonly [Mm, Mm, XYZ, Mm, XYZ])[] = [
  [1200, 0.00017, [1164, 0.000017, 20], 13.5, [0, 0, -10]],
  [2000, 0.001, [1980, 0.00025, 5], 0.5, [0, 0, -3]],
  [10_000, 0.01, [7500, 0.0025, 5], 0.5, [0, 0, -3]],
  [1000, 0.00001, [750, 0.0000025, 20], 13.5, [0, 0, -10]],
  [1000, 0.00001, [750, 200, 20], 13.5, [0, 0, -10]],
]

test('a point on a straight side of a floor changes nothing for a ball', () => {
  for (const [long, near, at, radius, velocity] of THROUGH) {
    const after = [[], [[long, near] as XY]].map((more: XY[]) => {
      const world = createWorld()
      world.gravity = [0, 0, 0]
      world.put(solid('floor', { is: 'floor', outline: [[0, 0], [long, 0], ...more, [long, 400], [0, 400]], z: 0 }, { bounce: 1, grip: 0 })) // prettier-ignore
      const id = world.add({ at, velocity, radius })
      world.step()
      return world.ball(id)!.z
    })
    assert.ok(Math.abs(after[0]! - after[1]!) < 1e-6 && after[0]! > radius, `${long} x ${near}: ${after}`)
  }
})

test('a ball rolls straight over the narrow pieces of a floor', () => {
  // The three points beside the corner give a fan of pieces from there, each narrower than a hair, and the ball rolls along them and across.
  const outline: XY[] = [[0, 0], [1000, 0], [1000, 0.00002], [1000, 0.003], [1000, 0.5], [1000, 400], [0, 400]] // prettier-ignore
  for (const velocity of [
    [0.9, 0.0002, 0],
    [0.8, -0.3, 0],
    [0.01, -0.5, 0],
  ] as const) {
    const world = createWorld()
    world.put(solid('floor', { is: 'floor', outline, z: 0 }, { bounce: 0, grip: 0 }))
    const id = world.add({ at: [100, velocity[1] < -0.1 ? 60 : 0.001, 13.5], velocity: [...velocity], radius: 13.5 })
    for (let i = 0; i < 12; i++) {
      world.step()
      const { z, vx, vy, vz } = world.ball(id)!
      assert.ok(Math.abs(z - 13.5) < 1e-4, `z ${z} in step ${i}`)
      const off = Math.hypot(vx - velocity[0], vy - velocity[1], vz)
      assert.ok(off < 1e-4, `off by ${off} m/s in step ${i}`)
    }
  }
})

test('a ball that hits exactly beside a seam of a level floor keeps its speed along it', () => {
  const d = dice(1)
  for (let game = 0; game < GAMES; game++) {
    const long = d.pick([10, 100, 1000, 5000])
    const wide = d.pick([10, 100, 1000])
    // The floor goes on with a seam from its far corner to one of these points.
    const more: XY[] = d.pick([[], [[long, 0.002]], [[long, wide / 2]], [[long, 0.002], [long, wide / 2]]]) // prettier-ignore
    const world = createWorld()
    world.gravity = [0, 0, 0]
    world.put(solid('floor', { is: 'floor', outline: [[0, 0], [long, 0], ...more, [long, wide], [0, wide]], z: 0 }, { bounce: 1, grip: 0 })) // prettier-ignore
    const [x, y] = d.pick([[long, wide], ...more])
    const at = d.between(0.1, 0.9)
    const radius = d.pick([0.5, 5, 13.5])
    const off = d.pick([1, -1]) * tiny(d, -8, -3)
    // Beyond the outer edge, the edge is what it hits.
    if (y * at + off < 0) continue
    const velocity: XYZ = [d.between(-1, 1), d.between(-1, 1), -d.between(0.1, 3)]
    // It comes there after a millisecond.
    const start: XYZ = [x * at - velocity[0], y * at + off - velocity[1], radius - velocity[2]]
    const id = world.add({ at: start, velocity, radius })
    world.step()
    const { vx, vy, vz } = world.ball(id)!
    const wrong = Math.hypot(vx - velocity[0], vy - velocity[1], vz + velocity[2])
    assert.ok(wrong < 1e-7, `game ${game}: ${off} mm beside a seam of ${long} x ${wide}, ${wrong} m/s wrong`)
  }
})

test('over a floor that leans, there is no place that each piece leaves to another one', () => {
  // Rounding gives a needle of a piece any direction, so its neighbors must not trust it. Asked is the distance of each piece, exactly over the seams,
  // because a ball rarely comes there.
  for (let game = 0; game < GAMES; game++) {
    const d = dice(game)
    const [long, wide] = [d.pick([10, 100, 1000, 5000]), 400]
    // Three points beside a corner, so there is a row of needles.
    const near = tiny(d)
    const next = near + tiny(d)
    const ends: XY[] = [[long, near], [long, next], [long, next + 0.2]] // prettier-ignore
    const far = d.pick([1000, 1e5, 1e6])
    const [fromX, fromY, turn] = [d.between(-far, far), d.between(-far, far), d.between(0, 7)]
    const [leanX, leanY] = [d.between(-1, 1), d.between(-1, 1)]
    const on = ([a, b]: XY): XYZ => {
      const [x, y] = [fromX + Math.cos(turn) * a - Math.sin(turn) * b, fromY + Math.sin(turn) * a + Math.cos(turn) * b]
      return [x, y, leanX * (x - fromX) + leanY * (y - fromY)]
    }
    const outline = [[0, 0], [long, 0], ...ends, [long, wide], [0, wide]].map((corner) => on(corner as unknown as XY)) // prettier-ignore
    const parts = partsOf(solid('floor', { is: 'floor', outline }), WORLD_AXES)
    const up = unit([-leanX, -leanY, 1])
    for (let i = 0; i < 20; i++) {
      const [x, y] = d.pick(ends)
      const [share, high] = [d.between(0.01, 0.99), d.pick([1, -1]) * d.pick([13.5, 100, 1000])]
      const place = times(plus(on([x * share, y * share]), up, high), 0.001)
      const those = parts
        .map((part) => [Math.abs(distanceTo(part, ...place)), surface.onPart] as const)
        .filter(([, isOn]) => isOn)
      const nearest = Math.min(...those.map(([distance]) => distance * 1000))
      assert.ok(nearest < Math.abs(high) + 1e-4, `game ${game}, ${high} mm over ${share} of the way to ${y}: ${nearest}`)
    }
  }
})
