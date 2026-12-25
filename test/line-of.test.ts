// lineOf() gives the finished line of a road. Who draws it must see the road on which the balls roll, and the next road must start at its end.
import assert from 'node:assert/strict'
import test from 'node:test'
import { lineOf, type Road, type RoadPoint, type XYZ } from '../src/index.ts'
import { facesOf, reference, sectionsOf } from '../src/testing/reference.ts'
import { randomShape } from './random-shapes.ts'
import { ballOf, dice, energyOf, open, R, solid, state, STILL } from './support.ts'

const plus = (a: XYZ, b: XYZ, k: number): XYZ => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
const mean = (a: XYZ, b: XYZ, share = 0.5): XYZ => [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * share) as unknown as XYZ
const apart = (a: XYZ, b: XYZ): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/** As a game draws it: left and right edge, and the upper ends of the walls. */
function drawn({ at, width, left, up }: RoadPoint, side: number): XYZ[] {
  const edges = [plus(at, left, width / 2), plus(at, left, -width / 2)]
  return [...edges, ...edges.map((edge) => plus(edge, up, side))]
}

function toLine(point: XYZ, a: XYZ, b: XYZ): number {
  const way = [0, 1, 2].map((i) => b[i]! - a[i]!)
  const along = way.reduce((sum, x, i) => sum + x * (point[i]! - a[i]!), 0) / way.reduce((sum, x) => sum + x * x, 0)
  return apart(point, mean(a, b, Math.max(0, Math.min(1, along))))
}

/** In mm. The judge finds the nearest place along a road only so well. A ball is far enough away for that, but this is right at the surface. */
const JUDGE = 0.003

for (const off of [undefined, 0.01, 2])
  test(`the drawn road is nowhere farther than ${off ?? 'normally 0.1'} mm from the true one`, () => {
    const d = dice(17)
    const most = Math.hypot(off ?? 0.1, JUDGE)
    for (let i = 0; i < 60; i++) {
      const { shape } = randomShape('road in pieces', d)
      if (shape.is !== 'road' || !shape.pieces) throw new Error('no road in pieces')
      const lines = lineOf(shape, off).map((point) => drawn(point, shape.side))
      const gap = reference(shape)
      for (const [k, one] of lines.slice(0, -1).entries())
        for (const [i, corner] of one.entries()) {
          const far = gap(mean(corner, lines[k + 1]![i]!, d.next()))
          assert.ok(far < most, `road ${i}: ${far} mm between points ${k} and ${k + 1}`)
        }
      for (const section of sectionsOf(shape))
        for (const [i, corner] of section(d.next()).entries()) {
          const far = Math.min(...lines.slice(0, -1).map((one, k) => toLine(corner, one[i]!, lines[k + 1]![i]!)))
          assert.ok(far < most, `road ${i}: ${far} mm beside the line`)
        }
    }
  })

test('along a path, the drawn corners are the true ones, also where it turns', () => {
  const d = dice(5)
  for (let i = 0; i < 200; i++) {
    const { shape } = randomShape(i % 2 ? 'road' : 'road like a wave', d)
    if (shape.is !== 'road' || !shape.path) throw new Error('no road along a path')
    const corners = facesOf(shape).flat()
    const line = lineOf(shape)
    assert.equal(line.length, shape.path.length)
    for (const corner of line.flatMap((point) => drawn(point, shape.side)))
      assert.ok(Math.min(...corners.map((one) => apart(one, corner))) < 1e-6)
    for (const { along, left, angle, slope } of line) {
      const [a, s] = [(angle * Math.PI) / 180, (slope * Math.PI) / 180]
      assert.ok(apart(along, [Math.cos(a) * Math.cos(s), Math.sin(a) * Math.cos(s), Math.sin(s)]) < 1e-12)
      assert.ok(apart(left, [-Math.sin(a), Math.cos(a), 0]) < 1e-12)
    }
  }
})

test('a wall of a path is as high as `side`, seen square to the floor, and at a corner as high as the steeper side needs', () => {
  const line = lineOf({ is: 'road', path: [[0, 0, 0], [0, 100, 0], [0, 200, 100], [0, 300, 100], [0, 301, 900]], width: 50, side: 20 }) // prettier-ignore
  line.forEach(({ up }, i) => assert.ok(apart(up, [0, 0, [1, Math.SQRT2, Math.SQRT2, 2, 2][i]!]) < 1e-12, up.join()))
})

test('in a bend that climbs, the inner wall is lower than `side` by as much as the guide says, and the outer one is higher', () => {
  for (const [radius, width, slope, lower] of [[120, 45, 20, 0.03], [60, 60, 45, 0.37]] as const) {
    const path = [0, 15, 30, 45].map((turn, i): XYZ => {
      const [angle, chord] = [(turn * Math.PI) / 180, 2 * radius * Math.sin((7.5 * Math.PI) / 180)]
      return [radius * Math.cos(angle), radius * Math.sin(angle), i * chord * Math.tan((slope * Math.PI) / 180)]
    })
    const [from, to] = lineOf({ is: 'road', path, width, side: 20 }).slice(1).map((point) => drawn(point, 20)) as [XYZ[], XYZ[]]
    const [inner, outer] = [0, 1].map((edge) => {
      const flat = Math.hypot(to[edge]![0] - from[edge]![0], to[edge]![1] - from[edge]![1])
      return ((from[edge + 2]![2] - from[edge]![2]) * flat) / apart(from[edge]!, to[edge]!) / 20
    }) as [number, number]
    assert.ok(Math.abs(1 - lower - inner) < 0.005 && outer > 1, `${inner} and ${outer}`)
  } // prettier-ignore
})

test('where a road turns and climbs, each panel of a wall is flat, so a ball feels no fold in it', () => {
  for (const degrees of [15, 5, 1]) {
    const path = Array.from({ length: 1 + 300 / degrees }, (_, i): XYZ => {
      const angle = (i * degrees * Math.PI) / 180
      return [120 * Math.cos(angle), 120 * Math.sin(angle), 300 - 40 * angle]
    })
    const line = lineOf({ is: 'road', path, width: 40, side: 25 }).map((point) => drawn(point, 25))
    for (const [i, to] of line.slice(1).entries())
      for (const [low, high] of [
        [0, 2],
        [1, 3],
      ] as const) {
        const [a, b, c, d] = [line[i]![low]!, line[i]![high]!, to[low]!, to[high]!]
        const [u, v, w] = [b, c, d].map((one) => one.map((x, k) => x - a[k]!)) as [number[], number[], number[]]
        const volume =
          u[0]! * (v[1]! * w[2]! - v[2]! * w[1]!) -
          u[1]! * (v[0]! * w[2]! - v[2]! * w[0]!) +
          u[2]! * (v[0]! * w[1]! - v[1]! * w[0]!)
        assert.ok(Math.abs(volume) < 1e-6, `${degrees} degrees: ${volume} mm³`)
      }
  }
})

const PATH: Road = { is: 'road', path: [[0, 0, 0], [0, 100, 0], [0, 200, 40]], width: 50, side: 20 } // prettier-ignore

test('a road goes on where another one ends', () => {
  const { at, angle, slope, width } = lineOf(PATH).at(-1)!
  const next: Road = { is: 'road', at, angle, slope, width, side: 20, pieces: [{ up: -40, radius: 200 }, { go: 60 }] }
  const first = lineOf(next)[0]!
  assert.ok(apart(first.at, [0, 200, 40]) < 1e-9 && apart(first.along, lineOf(PATH)[2]!.along) < 1e-12)

  // The ball starts behind the kink of the path, so nothing may cost speed.
  const physics = open([solid('roads', [PATH, next], { bounce: 0.2, grip: 0 })], STILL)
  const [y, z] = [130, 12]
  const long = Math.hypot(100, 40)
  physics.add(state([0, y - (R * 40) / long, z + (R * 100) / long], [0, (300 / long) * 0.01, (120 / long) * 0.01]))
  const before = energyOf(physics, STILL)
  while (ballOf(physics).y < 230) physics.step()
  assert.ok(Math.abs(energyOf(physics, STILL) / before - 1) < 2e-3)
})

const BENDS: Road = { is: 'road', at: [0, 0, 0], angle: 90, width: 50, side: 0, pieces: [{ up: 90, radius: 100 }] }

test('a road has a path or pieces, and not both', () => {
  // @ts-expect-error: TypeScript says so, too.
  const both: Road = { ...PATH, pieces: [{ go: 10 }] }
  // @ts-expect-error: a path has its own direction.
  const turned: Road = { is: 'road', path: [[0, 0, 0], [0, 100, 0]], width: 50, side: 20, angle: 90 } // prettier-ignore
  // @ts-expect-error: one of the two is needed.
  const none: Road = { is: 'road', width: 50, side: 20 }
  for (const [road, what] of [
    [both, /along a `path` or in `pieces`[^]*Fix: give one of the two/],
    [turned, /"road" has no field "angle"[^]*Fix: /],
    [none, /along a `path` or in `pieces`[^]*Fix: give one of the two/],
  ] as const)
    for (const use of [() => open([solid('road', road)]), () => lineOf(road)]) assert.throws(use, what)
  // What is undefined is not there.
  open([solid('road', { ...PATH, pieces: undefined }), solid('bend', { ...BENDS, path: undefined })])
})

test('lineOf refuses what it cannot draw', () => {
  for (const off of [0, -1, NaN, Infinity, 1e-12, '1' as unknown as number])
    assert.throws(() => lineOf(BENDS, off), /`off` is[^]*Fix: /)
  for (const other of [null, undefined, 5, { ...BENDS, is: 'floor' }])
    assert.throws(() => lineOf(other as unknown as Road), /no road[^]*Fix: /)
  assert.throws(() => lineOf({ ...BENDS, width: -5 }), /width of the road[^]*Fix: /)
})
