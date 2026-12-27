// Turns the shapes of a solid (mm, degrees) into the simple parts of the solver (meters, radians).
// Every surface needs its faces, its edges, and its ends. A ball gets in where one is missing: shapes.test.ts looks for it.
import type { Shape, Solid } from '../base/api.ts'
import type { Mm, XY, XYZ } from '../base/units.ts'
import { cos, sin } from '../base/math.ts'
import { barsOf, endsOf, heightsOf, trianglesOf, type Arc, type Bar } from './geometry.ts'
import { largestShare, lossOf } from '../base/rubber.ts'
import { joinSeams, threes } from './seams.ts'
import { sidesOf, type Sizes, type Spec } from './pieces.ts'
import { measurePart } from '../solver/bounds.ts'
import { Part, type Area } from '../solver/world.ts'
import { dot, minus, times, unit } from '../base/vectors.ts'

const M = 0.001
const UP: XYZ = [0, 0, 1]
/** Minimum length of a nonzero bar, also used for the ends of arcs. A single post has length zero. */
const POST_LENGTH: Mm = 0.001

/** Where a solid is described: its own place and three axes of length 1. */
export interface Axes {
  readonly at: XYZ
  readonly x: XYZ
  readonly y: XYZ
  readonly z: XYZ
}
export const WORLD_AXES: Axes = { at: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: UP }

type Add = (...spec: Spec) => void

/** All solver parts of a solid, seen from `axes`. */
export function partsOf(solid: Solid, axes: Axes): Part[] {
  const parts: Part[] = []
  const add: Add = (kind, at, x, y, z, sizes: Sizes = {}) => {
    const part = partOf([kind, at, x, y, z, sizes], axes)
    part.bounce = largestShare(solid.bounce)
    part.loss = lossOf(solid.bounce)
    part.friction = solid.grip
    part.brake = solid.brake ?? 0
    part.spinBrake = solid.spinBrake ?? 0
    part.asksGame = true
    // A triangle that stands upright is a side wall of a road. It would slow a ball that rolls along it.
    if (sizes.spinBrake === 0 || (kind === 'triangle' && x[0] * y[1] - x[1] * y[0] === 0)) part.spinBrake = 0
    parts.push(part)
  }
  for (const shape of solid.shapes) addShape(shape, add)
  joinSeams(parts)
  return parts
}

/** Only its place and form, and nothing of the material. */
export function partOf([kind, at, x, y, z, sizes]: Spec, axes = WORLD_AXES): Part {
  const part = new Part()
  const [ox, oy, oz] = times(seenFrom(axes, minus(at, axes.at)), M)
  const [xx, xy, xz] = seenFrom(axes, x)
  const [yx, yy, yz] = seenFrom(axes, y)
  const [zx, zy, zz] = seenFrom(axes, z)
  Object.assign(part, { kind, ox, oy, oz, xx, xy, xz, yx, yy, yz, zx, zy, zz, ...sizes })
  if (part.beside.length > 0) part.beside = part.beside.map((ways) => threes(ways).flatMap((way) => seenFrom(axes, way)))
  measurePart(part)
  return part
}

const seenFrom = (axes: Axes, v: XYZ): XYZ => [dot(axes.x, v), dot(axes.y, v), dot(axes.z, v)]

function addShape(shape: Shape, add: Add): void {
  if (shape.is === 'wall') for (const bar of barsOf(shape)) addBar(bar, heightsOf(shape), add)
  else if (shape.is === 'arc') addArc(shape, add)
  else if (shape.is === 'road' && shape.pieces) for (const spec of new Set(sidesOf(shape).flat())) add(...spec)
  // Its sides stop every ball, so nothing gets inside. They know the whole area, for a ball that may pass.
  else if (shape.is === 'block') {
    const [low, high] = heightsOf(shape)
    const filled: Area = { corners: shape.corners.map(([x, y]): XY => [x * M, y * M]), low: low * M, high: high * M }
    for (const bar of barsOf(shape)) addBar(bar, [low, high], add, { filled })
  } else for (const [a, b, c] of trianglesOf(shape)) add('triangle', a, times(minus(b, a), M), times(minus(c, a), M), UP)
}

/** The solver knows this body with its flat top and bottom and all its edges. */
function addBar({ a, b, rA, rB }: Bar, [low, high]: readonly [Mm, Mm], add: Add, more: Sizes = {}): void {
  const way: XYZ = [b[0] - a[0], b[1] - a[1], 0]
  const length = Math.sqrt(dot(way, way))
  const x: XYZ = length ? unit(way) : [1, 0, 0]
  const sizes = { radius: rA * M, tipRadius: rB * M, length: (length ? Math.max(length, POST_LENGTH) : 0) * M, halfZ: ((high - low) / 2) * M }
  add('flipper', [a[0], a[1], (low + high) / 2], x, [-x[1], x[0], 0], UP, { ...sizes, ...more })
}

function addArc(arc: Arc, add: Add): void {
  const { at, radius, start, sweep } = arc
  const heights = heightsOf(arc)
  const r = arc.thick / 2
  const middle = start + sweep / 2
  const x: XYZ = [cos(middle), sin(middle), 0]
  const y: XYZ = [-x[1], x[0], 0]
  // -2 is below every cosine, so a full circle has no gap from rounding.
  const cosHalfAngle = sweep >= 360 ? -2 : cos(sweep / 2)
  const [inner, outer] = [(radius - r) * M, (radius + r) * M]
  const wall = { low: heights[0] * M, high: heights[1] * M, cosHalfAngle, curved: true }
  add('cylinder', [...at, 0], x, y, UP, { ...wall, radius: inner, side: 'hollow' })
  add('cylinder', [...at, 0], x, y, UP, { ...wall, radius: outer, innerRadius: inner, side: 'outside' })
  for (const z of heights) {
    add('ring', [...at, z], x, y, UP, { innerRadius: inner, outerRadius: outer, cosHalfAngle })
    for (const edge of [inner, outer]) add('wire', [...at, z], x, y, UP, { radius: edge, cosHalfAngle, curved: true })
  }
  // The length of these posts goes into the arc. Toward the ball that comes along it, even a thousandth of a millimeter is a bump that it hits.
  endsOf(arc).forEach((end, i) => {
    const angle = i === 0 ? start : start + sweep
    const into = i === 0 ? POST_LENGTH : -POST_LENGTH
    const next: XY = [end[0] - into * sin(angle), end[1] + into * cos(angle)]
    addBar({ a: end, b: next, rA: r, rB: r }, heights, add)
  })
}
