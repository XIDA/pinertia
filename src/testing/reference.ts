// A second opinion about where a shape is. It comes only from the words of the interface and shares no code of shapes with the engine:
// wall and arc are thick lines with round ends that stand from height `bottom` to `top`; a road is always level across, keeps its width
// in a bend, and has upright side walls; roads and floors have no thickness. Slow and simple on purpose. Never repair it to match the engine.
import { isInside } from '../base/math.ts'
import { no } from '../base/errors.ts'
import type { Motion, Sensor, Shape, Solid } from '../base/api.ts'
import type { Mm, XY, XYZ } from '../base/units.ts'

const add = (a: XYZ, b: XYZ, k = 1): XYZ => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
const inner = (a: XYZ, b: XYZ): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const outer = (a: XYZ, b: XYZ): XYZ => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const size = (a: XYZ): number => Math.sqrt(inner(a, a))

/** Distance from the surface. Below 0 is inside. */
export function reference(shape: Shape): (point: XYZ) => number {
  if (shape.is === 'wall') {
    const { path, thick, thickEnd = thick, bottom = 0, top } = shape
    const [r, rEnd] = [thick / 2, thickEnd / 2]
    const last = path.length - 1
    return ([x, y, z]) => {
      let flat = Infinity
      for (let i = 0; i < Math.max(1, last); i++) {
        const next = i >= last - 1 && last > 0 ? rEnd : r
        const [a, b] = [path[i]!, path[Math.min(last, i + 1)]!]
        // No point of a line is farther from its middle than half of its length.
        const least =
          Math.hypot(x - (a[0] + b[0]) / 2, y - (a[1] + b[1]) / 2) - Math.hypot(b[0] - a[0], b[1] - a[1]) / 2 - Math.max(r, rEnd)
        if (least < flat) flat = Math.min(flat, thickLine(x, y, a, b, r, next))
      }
      return upright(flat, z, bottom, top)
    }
  }
  if (shape.is === 'arc') {
    const { at, radius, start, sweep, bottom = 0, top } = shape
    const r = shape.thick / 2
    return ([px, py, z]) => {
      const [x, y] = [px - at[0], py - at[1]]
      const turn = ((((Math.atan2(y, x) * 180) / Math.PI - start) % 360) + 360) % 360
      const toEnd = (angle: number): number => {
        const a = (angle * Math.PI) / 180
        return Math.hypot(x - radius * Math.cos(a), y - radius * Math.sin(a))
      }
      const flat = turn <= sweep ? Math.abs(Math.hypot(x, y) - radius) : Math.min(toEnd(start), toEnd(start + sweep))
      return upright(flat - r, z, bottom, top)
    }
  }
  if (shape.is === 'block') {
    const { corners, round: r, bottom = 0, top } = shape
    return ([x, y, z]) => {
      const sides = corners.map((a, i) => thickLine(x, y, a, corners[(i + 1) % corners.length]!, 0, 0))
      const flat = Math.min(...sides)
      return upright((isInside(corners, x, y) ? -flat : flat) - r, z, bottom, top)
    }
  }
  const faces = facesOf(shape)
  // A face in this ball around its middle cannot be nearer than the ball, so most faces need no exact distance.
  const balls = faces.map((face) => {
    const middle = face.reduce<XYZ>((sum, corner) => add(sum, corner, 1 / face.length), [0, 0, 0])
    return { middle, radius: Math.max(...face.map((corner) => size(add(corner, middle, -1)))) }
  })
  return (point) => {
    let nearest = Infinity
    faces.forEach((face, i) => {
      const { middle, radius } = balls[i]!
      if (size(add(point, middle, -1)) - radius < nearest) nearest = Math.min(nearest, flatFace(point, face))
    })
    return nearest
  }
}

/** The point as the solid sees it that stands at q. A 'carried' one also needs its middle, because q is only its angle. */
export function seenFrom(motion: Motion | undefined, point: XYZ, q: number, middle?: XY): XYZ {
  if (!motion) return point
  if (motion.is === 'carried') {
    if (!middle) no('bad-input', 'gapTo', 'nobody said where the middle of this carried solid is', 'give it, see `where`')
    const [x, y, z] = point
    return rotate([x - middle[0] + motion.at[0], y - middle[1] + motion.at[1], z], motion.at, [0, 0, 1], -q)
  }
  if (motion.is === 'pushed') {
    if (!middle) no('bad-input', 'gapTo', 'nobody said where the middle of this pushed solid is', 'give it, see `where`')
    return [point[0] - middle[0] + motion.at[0], point[1] - middle[1] + motion.at[1], point[2]]
  }
  if (motion.is === 'slide') return add(point, motion.along, -q)
  return rotate(point, motion.at, motion.axis ?? [0, 0, 1], -q)
}

/**
 * Distance from the surface of a solid to a point, below 0 inside of it. `q` says where a moving solid stands, and `middle` where the middle
 * of a 'carried' or 'pushed' one is, see `where`.
 */
export function gapTo({ shapes, motion }: Solid | Sensor): (point: XYZ, q?: number, middle?: XY) => Mm {
  const all = shapes.map(reference)
  return (point, q = 0, middle) => {
    const own = seenFrom(motion, point, q, middle)
    return Math.min(...all.map((distance) => distance(own)))
  }
}

/** `turn`: cosine and sine, when they must have the same bits everywhere. */
export function rotate(
  point: XYZ,
  at: XYZ,
  axis: XYZ,
  degrees: number,
  [c, s] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)] as const,
): XYZ {
  const d = add(point, at, -1)
  return add(add(add(at, d, c), outer(axis, d), s), axis, inner(axis, d) * (1 - c))
}

function upright(flat: number, z: number, from: number, to: number): number {
  const off = Math.max(from - z, z - to)
  return flat > 0 && off > 0 ? Math.hypot(flat, off) : Math.max(flat, off)
}

/** All circles between two circles. The nearest one is found by trying, not by a formula. */
function thickLine(x: number, y: number, a: XY, b: XY, rA: number, rB: number): number {
  const far = (share: number): number => {
    const [dx, dy] = [x - a[0] - (b[0] - a[0]) * share, y - a[1] - (b[1] - a[1]) * share]
    return Math.sqrt(dx * dx + dy * dy) - rA - (rB - rA) * share
  }
  let [low, high] = [0, 1]
  for (let i = 0; i < 60; i++) {
    const [p, q] = [low + (high - low) / 3, high - (high - low) / 3]
    if (far(p) < far(q)) high = q
    else low = p
  }
  return Math.min(far((low + high) / 2), far(0), far(1))
}

/** The floor of a road between two points is two flat triangles. The interface does not say how they are cut: here from the right edge to the left one, up the road. */
export function facesOf(shape: Extract<Shape, { is: 'road' | 'floor' }>): XYZ[][] {
  if (shape.is === 'floor') return [shape.outline.map(([x, y]): XYZ => [x, y, shape.z])]
  const [left, right] = [edge(shape.path, shape.width / 2), edge(shape.path, -shape.width / 2)]
  const up = ([x, y, z]: XYZ): XYZ => [x, y, z + shape.side]
  return left.slice(1).flatMap((_, i): XYZ[][] => {
    const [a, b, c, d] = [left[i]!, right[i]!, right[i + 1]!, left[i + 1]!]
    const floor = [
      [a, b, d],
      [b, c, d],
    ]
    if (shape.side === 0) return floor
    return [...floor, [a, d, up(d), up(a)], [b, c, up(c), up(b)]]
  })
}

/** A line beside the path, cut where two neighbors meet. */
function edge(path: readonly XYZ[], beside: number): XYZ[] {
  const way = (i: number): XY => {
    const [a, b] = [path[i]!, path[i + 1]!]
    const length = Math.hypot(b[0] - a[0], b[1] - a[1])
    return [(b[0] - a[0]) / length, (b[1] - a[1]) / length]
  }
  return path.map(([x, y, z], i) => {
    const [u, v] = [way(Math.max(0, i - 1)), way(Math.min(path.length - 2, i))]
    const [ax, ay, bx, by] = [x - u[1] * beside, y + u[0] * beside, x - v[1] * beside, y + v[0] * beside]
    const bend = u[0] * v[1] - u[1] * v[0]
    if (Math.abs(bend) < 1e-9) return [ax, ay, z]
    const t = ((bx - ax) * v[1] - (by - ay) * v[0]) / bend
    return [ax + u[0] * t, ay + u[1] * t, z]
  })
}

/** A flat face without dents, anywhere in space. */
function flatFace(point: XYZ, face: readonly XYZ[]): number {
  const normal = outer(add(face[1]!, face[0]!, -1), add(face[2]!, face[0]!, -1))
  let isOver = true
  let toEdge = Infinity
  face.forEach((a, i) => {
    const way = add(face[(i + 1) % face.length]!, a, -1)
    const from = add(point, a, -1)
    const share = Math.max(0, Math.min(1, inner(from, way) / inner(way, way)))
    toEdge = Math.min(toEdge, size(add(from, way, -share)))
    if (inner(outer(way, from), normal) < 0) isOver = false
  })
  return isOver ? Math.abs(inner(add(point, face[0]!, -1), normal)) / size(normal) : toEdge
}
