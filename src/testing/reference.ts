// A second opinion about where a shape is. It comes only from the words of the interface and shares no code of shapes with the engine:
// wall and arc are thick lines with round ends that stand from height `bottom` to `top`; a road is always level across, keeps its width
// in a bend, and has upright side walls that are `side` high as seen square to the floor along the center line before and after each point, and up to 60 degrees; a road in pieces is a row of lines across its way, with walls square on them; roads and floors have no thickness. Slow and simple on purpose. Never repair it to match the engine.
import { isInside } from '../base/math.ts'
import { no } from '../base/errors.ts'
import { copyOfSolid } from '../world/copy.ts'
import type { AnySolid2D, Sensor2D, Solid2D } from '../base/api-2d.ts'
import type { AnySolid, Motion, RoadPiece, Sensor, Shape, Solid } from '../base/api.ts'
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
      const sides = corners.map(([u, v], i) => toLine([x, y, 0], [u, v, 0], [...corners[(i + 1) % corners.length]!, 0]))
      const flat = Math.min(...sides)
      return upright((isInside(corners, x, y) ? -flat : flat) - r, z, bottom, top)
    }
  }
  if (shape.is === 'road' && shape.pieces) return toPieces(shape)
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
  // A direction with a few digits is meant to be 1 long.
  const way = motion.is === 'slide' ? motion.along : (motion.axis ?? [0, 0, 1])
  const long = size(way)
  if (motion.is === 'slide') return add(point, way, -q / long)
  return rotate(point, motion.at, [way[0] / long, way[1] / long, way[2] / long], -q)
}

/** Chosen: how far a solid of a 2D world goes up and down here, in mm. Its balls are at the height 0, so nobody sees its ends. */
const TALL = 1e9

/** A height that is undefined counts as missing, as in `put`. */
const isOf2D = ({ shapes }: AnySolid | AnySolid2D): boolean =>
  shapes.some((shape) => (shape.is === 'wall' || shape.is === 'arc' || shape.is === 'block') && shape.top === undefined)

/** A solid of a 2D world as one that stands up high, and any other as it is. Says nothing of its layers. */
export function standing(solid: AnySolid | AnySolid2D): AnySolid {
  if (!isOf2D(solid)) return solid as AnySolid
  const { shapes, motion, ...others } = solid as Solid2D
  const up = ([x, y]: XY): XYZ => [x, y, 0]
  return {
    ...others,
    shapes: shapes.map((shape) => ({ ...shape, bottom: -TALL, top: TALL })),
    ...(motion && { motion: { ...motion, ...(motion.is === 'slide' ? { along: up(motion.along) } : { at: up(motion.at) }) } }),
  } as unknown as AnySolid
}

/**
 * Distance from the surface of a solid to a point, below 0 inside of it. `q` says where a moving solid stands, and `middle` where the middle
 * of a 'carried' or 'pushed' one is, see `where`. For a solid of a 2D world, a point has two numbers, and its layers do not count: `gapTo(solid)([50, 0])`.
 */
export function gapTo(solid: Solid2D | Sensor2D): (point: XY, q?: number, middle?: XY) => Mm
/** The same for a solid of a 3D world. */
export function gapTo(solid: Solid | Sensor): (point: XYZ, q?: number, middle?: XY) => Mm
export function gapTo(solid: AnySolid | AnySolid2D): (point: XY | XYZ, q?: number, middle?: XY) => Mm {
  if (!Array.isArray(solid?.shapes))
    no('bad-input', 'gapTo', 'it got no solid', 'give a whole solid, and then the point: `gapTo(solid)([50, 0])`, and in 3D `gapTo(solid)([50, 0, 13.5])`') // prettier-ignore
  // The game may use its lists again for the next solid.
  const { shapes, motion } = copyOfSolid(standing(solid))
  const all = shapes.map(reference)
  const count = isOf2D(solid) ? 2 : 3
  return (point, q = 0, middle) => {
    if (!Array.isArray(point) || point.length !== count || !point.every(Number.isFinite))
      no('bad-input', 'gapTo', `the point is ${point}`, `give a list of ${count} normal numbers, as this solid has them`)
    const own = seenFrom(motion, [point[0], point[1], point[2] ?? 0], q, middle)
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

/**
 * The floor of a road between two points is two flat triangles. The interface does not say how they are cut: here from the right edge to the left
 * one, up the road. A floor that leans is cut from its first corner, because its corners may be a little beside one plane.
 */
export function facesOf(shape: Extract<Shape, { is: 'floor' } | { is: 'road'; path: readonly XYZ[] }>): XYZ[][] {
  if (shape.is === 'floor') {
    const corners = shape.outline.map(([x, y, own]): XYZ => [x, y, shape.z ?? own!])
    return shape.z === undefined ? corners.slice(2).map((corner, i) => [corners[0]!, corners[i + 1]!, corner]) : [corners]
  }
  const [left, right] = [edge(shape.path, shape.width / 2), edge(shape.path, -shape.width / 2)]
  // How high the walls are at each point: the steeper of its two sides counts.
  const steep = shape.path
    .slice(1)
    .map(([x, y, z], i) => Math.abs(Math.atan2(z - shape.path[i]![2], Math.hypot(x - shape.path[i]![0], y - shape.path[i]![1]))))
  const high = shape.path.map(
    (_, i) => shape.side / Math.cos(Math.min(Math.PI / 3, Math.max(...steep.slice(Math.max(0, i - 1), i + 1)))),
  )
  const up = ([x, y, z]: XYZ, i: number): XYZ => [x, y, z + high[i]!]
  return left.slice(1).flatMap((_, i): XYZ[][] => {
    const [a, b, c, d] = [left[i]!, right[i]!, right[i + 1]!, left[i + 1]!]
    const across = (p: XYZ, q: XYZ): number => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
    const leftStart = across(a, c)
    const rightStart = across(b, d)
    const clockwise = outer(add(b, a, -1), add(c, d, -1))[2] < 0
    const floor = (Math.abs(leftStart - rightStart) < 1e-4 ? clockwise : leftStart < rightStart) ? [[a, b, c], [a, c, d]] : [
      [a, b, d],
      [b, c, d],
    ]
    if (shape.side === 0) return floor
    return [...floor, [a, d, up(d, i + 1), up(a, i)], [b, c, up(c, i + 1), up(b, i)]]
  })
}

type PieceRoad = Extract<Shape, { is: 'road'; pieces: readonly RoadPiece[] }>
/** The floor from left to right, and the upper ends of the walls. */
export type Section = readonly [left: XYZ, right: XYZ, leftTop: XYZ, rightTop: XYZ]

/** For each piece of a road, its cross section after a share of its way. */
export function sectionsOf({ at, angle, slope = 0, width, side, pieces }: PieceRoad): ((share: number) => Section)[] {
  const [c, s] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)]
  // Seen from the side: how far ahead, how high, how steep. And how far to the left.
  let [far, high, steep, aside, wide] = [0, 0, (slope * Math.PI) / 180, 0, width]
  return pieces.map((piece) => {
    const [far0, high0, steep0, aside0, wide0] = [far, high, steep, aside, wide]
    const place = (share: number): readonly [far: number, high: number, steep: number, aside: number, wide: number] => {
      const wideNow = wide0 + ((piece.width ?? wide0) - wide0) * share
      if ('go' in piece)
        return [far0 + Math.cos(steep0) * piece.go * share, high0 + Math.sin(steep0) * piece.go * share, steep0, aside0, wideNow]
      const radius = piece.radius * Math.sign(piece.up)
      const now = steep0 + ((piece.up * Math.PI) / 180) * share
      return [
        far0 + radius * (Math.sin(now) - Math.sin(steep0)),
        high0 + radius * (Math.cos(steep0) - Math.cos(now)),
        now,
        aside0 + (piece.shift ?? 0) * share,
        wideNow,
      ]
    }
    ;[far, high, steep, aside, wide] = place(1)
    return (share) => {
      const [x, z, now, left, w] = place(share)
      const point = (beside: number, up: number): XYZ => {
        const [ahead, height] = [x - up * Math.sin(now), z + up * Math.cos(now)]
        return [at[0] + c * ahead - s * beside, at[1] + s * ahead + c * beside, at[2] + height]
      }
      return [point(left + w / 2, 0), point(left - w / 2, 0), point(left + w / 2, side), point(left - w / 2, side)]
    }
  })
}

/** For the search of the lowest place between two others, each try leaves this share of the way. */
const GOLDEN = (Math.sqrt(5) - 1) / 2

/** The nearest place is found by trying: in a few long parts of the way, then in the short parts of those that could hold it, then exactly. */
function toPieces(road: PieceRoad): (point: XYZ) => number {
  const lines = road.side > 0 ? ([[0, 1], [0, 2], [1, 3]] as const) : ([[0, 1]] as const) // prettier-ignore
  const [long, step] = [6, 8]
  const short = long * step
  const pieces = sectionsOf(road).map((section) => {
    const tried = Array.from({ length: short + 1 }, (_, i) => section(i / short))
    // So far does no point of the cross section go in a short part. A bend is a little longer than the straight way.
    const apart =
      Math.max(...tried.slice(1).flatMap((one, i) => one.map((corner, k) => size(add(corner, tried[i]![k]!, -1))))) * 1.01
    return { section, tried, apart }
  })
  return (point) => {
    const best: { here: number; i: number; far: (one: Section) => number; piece: (typeof pieces)[number] }[] = []
    let nearest = Infinity
    for (const piece of pieces)
      for (const [from, to] of lines) {
        const { tried, apart } = piece
        const far = (one: Section): number => toLine(point, one[from], one[to])
        const ends = Array.from({ length: long + 1 }, (_, i) => far(tried[i * step]!))
        nearest = Math.min(nearest, ...ends)
        for (let i = 0; i < long; i++) {
          if ((ends[i]! + ends[i + 1]! - apart * step) / 2 > nearest) continue
          const seen = Array.from({ length: step + 1 }, (_, k) =>
            k === 0 ? ends[i]! : k === step ? ends[i + 1]! : far(tried[i * step + k]!),
          )
          seen.forEach((here, k) => {
            if (here <= (seen[k - 1] ?? Infinity) && here <= (seen[k + 1] ?? Infinity))
              best.push({ here, i: i * step + k, far, piece })
          })
        }
      }
    best.sort((one, other) => one.here - other.here)
    for (const { here, i, far, piece } of best) {
      if (here - piece.apart > nearest) continue
      let [low, high] = [Math.max(0, i - 1) / short, Math.min(short, i + 1) / short]
      let [p, q] = [high - (high - low) * GOLDEN, low + (high - low) * GOLDEN]
      let [atP, atQ] = [far(piece.section(p)), far(piece.section(q))]
      for (let k = 0; k < 18; k++) {
        if (atP < atQ) {
          ;[high, q, atQ] = [q, p, atP]
          p = high - (high - low) * GOLDEN
          atP = far(piece.section(p))
        } else {
          ;[low, p, atP] = [p, q, atQ]
          q = low + (high - low) * GOLDEN
          atQ = far(piece.section(q))
        }
      }
      nearest = Math.min(nearest, here, atP, atQ)
    }
    return nearest
  }
}

function toLine(point: XYZ, a: XYZ, b: XYZ): number {
  const way = add(b, a, -1)
  const from = add(point, a, -1)
  // A round block has one corner, so its line has no length.
  return size(add(from, way, -Math.max(0, Math.min(1, inner(from, way) / (inner(way, way) || 1)))))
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
  // All corners together say where its upper side is, because some of them may be on one line, or twice the same.
  const normal = face.reduce<XYZ>(
    (sum, a, i) => add(sum, outer(add(a, face[0]!, -1), add(face[(i + 1) % face.length]!, face[0]!, -1))),
    [0, 0, 0],
  )
  let isOver = true
  let toEdge = Infinity
  face.forEach((a, i) => {
    const way = add(face[(i + 1) % face.length]!, a, -1)
    const from = add(point, a, -1)
    const share = size(way) > 0 ? Math.max(0, Math.min(1, inner(from, way) / inner(way, way))) : 0
    toEdge = Math.min(toEdge, size(add(from, way, -share)))
    if (inner(outer(way, from), normal) < 0) isOver = false
  })
  return isOver && size(normal) > 0 ? Math.abs(inner(add(point, face[0]!, -1), normal)) / size(normal) : toEdge
}
