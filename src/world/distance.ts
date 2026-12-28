// Distance from a point to the surface of a solid, in mm. Below 0 is inside. Roads and floors are thin, so they have no inside.
import type { Shape } from '../base/api.ts'
import type { Mm, XYZ } from '../base/units.ts'
import { cos, isInside, sin } from '../base/math.ts'
import { barsOf, endsOf, hasDent, heightsOf, trianglesOf } from './geometry.ts'
import type { Arc, Bar, Block, PieceRoad, Triangle, Wall } from './geometry.ts'
import { partOf } from './shapes.ts'
import { sidesOf } from './pieces.ts'
import { distanceTo as toPart, surface } from '../solver/shapes.ts'
import { cross, dot, lengthOf, minus, plus } from '../base/vectors.ts'

export type DistanceTo = (point: XYZ) => Mm

/** The calculated distance to a triangle may be so much less than that to its box, in mm. */
const ROUNDING = 1e-6

/** The nearest of all shapes. */
export const distanceTo = (shapes: readonly Shape[]): DistanceTo => nearestOf(shapes.map(distanceToShape))

export const nearestOf =
  (all: readonly DistanceTo[]): DistanceTo =>
  (point) =>
    all.reduce((nearest, distance) => Math.min(nearest, distance(point)), Infinity)

/** The same shapes in pieces, for a search that must see more than the nearest side. A piece has no dent, except for an arc and a block with dents, whose ends and sides count twice. */
export function distancesTo(shapes: readonly Shape[]): DistanceTo[] {
  return shapes.flatMap((shape): DistanceTo[] => {
    if (shape.is === 'road' && shape.pieces) return distancesToPieces(shape)
    if (shape.is === 'road' || shape.is === 'floor')
      return trianglesOf(shape).map((triangle) => (point) => toTriangle(point, triangle))
    if (shape.is === 'wall') return uprights(shape, barsOf(shape))
    const bars = shape.is === 'arc' ? roundEndsOf(shape) : hasDent(shape) ? barsOf(shape) : []
    return [distanceToShape(shape), ...uprights(shape, bars)]
  })
}

/** Each of these as a body of its own, as high as the shape. */
function uprights(shape: Wall | Arc | Block, bars: readonly Bar[]): DistanceTo[] {
  const [low, high] = heightsOf(shape)
  return bars.map(
    (bar) =>
      ([x, y, z]) =>
        standing(flatToBar(x, y, bar), z, low, high),
  )
}

const M = 0.001

/**
 * The solver has the only formula for a screw, so it is asked. It is slow, and a ball asks for many points near each other. The distance to a part
 * changes at most as much as the point moves, so the last answer mostly tells that a part cannot be the nearest one.
 */
const distancesToPieces = (road: PieceRoad): DistanceTo[] =>
  sidesOf(road).map((side) => {
    const parts = side.map((spec) => ({ part: partOf(spec), from: [0, 0, 0] as [number, number, number], gap: -Infinity }))
    return (point) => {
      let nearest = Infinity
      for (const one of parts) {
        if (one.gap - lengthOf(minus(point, one.from)) > nearest + ROUNDING) continue
        const distance = toPart(one.part, point[0] * M, point[1] * M, point[2] * M) / M
        // Its numbers and not the list, which the game may use again for another place.
        for (let i = 0; i < 3; i++) one.from[i] = point[i]!
        // One that is not beside the point can be nearer to the next one.
        one.gap = surface.onPart ? distance : -Infinity
        if (surface.onPart && distance < nearest) nearest = distance
      }
      return nearest
    }
  })

function distanceToShape(shape: Shape): DistanceTo {
  if (shape.is === 'road' && shape.pieces) return nearestOf(distancesToPieces(shape))
  if (shape.is === 'road' || shape.is === 'floor') return distanceToNearest(trianglesOf(shape))
  const [low, high] = heightsOf(shape)
  if (shape.is === 'arc') {
    const flat = flatToArc(shape)
    return ([x, y, z]) => standing(flat(x, y), z, low, high)
  }
  const bars = barsOf(shape.is === 'block' ? { ...shape, round: 0 } : shape)
  return ([x, y, z]) => {
    let flat = Infinity
    for (const bar of bars) flat = Math.min(flat, flatToBar(x, y, bar))
    if (shape.is === 'block') flat = (isInside(shape.corners, x, y) ? -flat : flat) - shape.round
    return standing(flat, z, low, high)
  }
}

/** A long road has hundreds of triangles, and a ball is near a few of them. So only those are calculated whose box is not farther away than the best one. */
function distanceToNearest(triangles: readonly Triangle[]): DistanceTo {
  // Lowest and highest x, y, and z of each triangle, in one list because it is read very often.
  const boxes = Float64Array.from(
    triangles.flatMap((corners) =>
      [0, 1, 2].flatMap((i) => [Math.min(...corners.map((c) => c[i]!)), Math.max(...corners.map((c) => c[i]!))]),
    ),
  )
  // The next point is mostly near the same triangle.
  let last = 0
  return (point) => {
    const [x, y, z] = point
    let nearest = toTriangle(point, triangles[last]!)
    for (let i = 0, at = 0; i < triangles.length; i++, at += 6) {
      const far = Math.max(0, boxes[at]! - x, x - boxes[at + 1]!)
      const wide = Math.max(0, boxes[at + 2]! - y, y - boxes[at + 3]!)
      const tall = Math.max(0, boxes[at + 4]! - z, z - boxes[at + 5]!)
      const enough = nearest + ROUNDING
      if (far * far + wide * wide + tall * tall > enough * enough) continue
      const distance = toTriangle(point, triangles[i]!)
      if (distance < nearest) [nearest, last] = [distance, i]
    }
    return nearest
  }
}

/** `flat` is the distance from the outline seen from above. The body stands on it from height `low` to `high`. */
function standing(flat: Mm, z: Mm, low: Mm, high: Mm): Mm {
  const above = Math.max(low - z, z - high)
  return flat > 0 && above > 0 ? Math.sqrt(flat * flat + above * above) : Math.max(flat, above)
}

function flatToBar(x: Mm, y: Mm, { a, b, rA, rB }: Bar): Mm {
  const [px, py, wayX, wayY] = [x - a[0], y - a[1], b[0] - a[0], b[1] - a[1]]
  const length = Math.sqrt(wayX * wayX + wayY * wayY)
  if (length === 0) return Math.sqrt(px * px + py * py) - rA
  const along = (px * wayX + py * wayY) / length
  const beside = Math.abs(px * wayY - py * wayX) / length
  // The side of a bar that gets thinner is not parallel to its middle line, so its nearest circle lies nearer to the thick end.
  const thinning = (rA - rB) / length
  const nearest = Math.min(length, Math.max(0, along - (beside * thinning) / Math.sqrt(1 - thinning * thinning)))
  const ahead = along - nearest
  return Math.sqrt(ahead * ahead + beside * beside) - (rA - thinning * nearest)
}

const roundEndsOf = (arc: Arc): Bar[] => endsOf(arc).map((end) => ({ a: end, b: end, rA: arc.thick / 2, rB: arc.thick / 2 }))

function flatToArc(arc: Arc): (x: Mm, y: Mm) => Mm {
  const { at, radius, start, sweep } = arc
  const r = arc.thick / 2
  const ends = roundEndsOf(arc)
  const [middleX, middleY, reaches] = [cos(start + sweep / 2), sin(start + sweep / 2), cos(sweep / 2)]
  return (x, y) => {
    const [px, py] = [x - at[0], y - at[1]]
    const out = Math.sqrt(px * px + py * py)
    if (ends.length === 0 || px * middleX + py * middleY >= reaches * out) return Math.abs(out - radius) - r
    return Math.min(...ends.map((end) => flatToBar(x, y, end)))
  }
}

function toTriangle(point: XYZ, [a, b, c]: Triangle): Mm {
  const [ab, ac, ap] = [minus(b, a), minus(c, a), minus(point, a)]
  const normal = cross(ab, ac)
  const area = dot(normal, normal)
  const shareB = dot(cross(ap, ac), normal) / area
  const shareC = dot(cross(ab, ap), normal) / area
  if (shareB >= 0 && shareC >= 0 && shareB + shareC <= 1) return Math.abs(dot(ap, normal)) / Math.sqrt(area)
  return Math.min(toLine(point, a, b), toLine(point, b, c), toLine(point, c, a))
}

function toLine(point: XYZ, a: XYZ, b: XYZ): Mm {
  const way = minus(b, a)
  const from = minus(point, a)
  const share = Math.min(1, Math.max(0, dot(from, way) / dot(way, way)))
  return lengthOf(plus(from, way, -share))
}
