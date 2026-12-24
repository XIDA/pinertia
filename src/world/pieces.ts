// A road in pieces, which also bends up and down, exactly round. Here it becomes simple parts, and here everybody asks where it goes.
import type { RoadPiece } from '../base/api.ts'
import type { Degrees, Mm, XYZ } from '../base/units.ts'
import { cos, RADIANS, sin } from '../base/math.ts'
import { cross, lengthOf, minus, plus, times, unit } from '../base/vectors.ts'
import type { Part, PartKind } from '../solver/world.ts'
import type { PieceRoad } from './geometry.ts'

const M = 0.001
const UP: XYZ = [0, 0, 1]

/** A road at one place of its way: the middle of its floor, how steep it goes on, and how wide it is. */
export interface Stop {
  readonly at: XYZ
  readonly slope: Degrees
  readonly width: Mm
}

type Heading = Pick<PieceRoad, 'angle'>
const ahead = ({ angle }: Heading): XYZ => [cos(angle), sin(angle), 0]
export const leftOf = ({ angle }: Heading): XYZ => [-sin(angle), cos(angle), 0]
/** The way of the floor where it has this slope, and the direction square to the floor. */
export const wayAt = (road: Heading, slope: Degrees): XYZ => plus(times(ahead(road), cos(slope)), UP, sin(slope))
export const awayAt = (road: Heading, slope: Degrees): XYZ => plus(times(ahead(road), -sin(slope)), UP, cos(slope))

/** After this share of a piece that starts at `from`. */
function goOn(road: PieceRoad, from: Stop, piece: RoadPiece, share = 1): Stop {
  const width = from.width + ((piece.width ?? from.width) - from.width) * share
  if ('go' in piece) return { at: plus(from.at, wayAt(road, from.slope), piece.go * share), slope: from.slope, width }
  const slope = from.slope + piece.up * share
  // To the middle of the circle, and from there back to the floor.
  const reach = piece.up > 0 ? piece.radius : -piece.radius
  const middle = plus(from.at, awayAt(road, from.slope), reach)
  return { at: plus(plus(middle, awayAt(road, slope), -reach), leftOf(road), (piece.shift ?? 0) * share), slope, width }
}

/** The start, and the end of each piece. */
export function jointsOf(road: PieceRoad): Stop[] {
  const joints: Stop[] = [{ at: road.at, slope: road.slope ?? 0, width: road.width }]
  for (const piece of road.pieces) joints.push(goOn(road, joints.at(-1)!, piece))
  return joints
}

/** The start, and then so many places that no straight line between two of them is farther than `off` from the floor or the walls. */
export function stopsOf(road: PieceRoad, off: Mm): Stop[] {
  const joints = jointsOf(road)
  const stops = road.pieces.flatMap((piece, i) => {
    if ('go' in piece) return [joints[i + 1]!]
    // The middle of a line between two points of a circle is radius * (1 - cos(angle / 2)) from it, and that is less than radius * angle² / 8.
    const farthest = piece.radius + (piece.up < 0 ? road.side : 0)
    const steps = Math.max(1, Math.ceil((Math.abs(piece.up) * RADIANS) / Math.sqrt((8 * off) / farthest)))
    return Array.from({ length: steps }, (_, k) => goOn(road, joints[i]!, piece, (k + 1) / steps))
  })
  return [joints[0]!, ...stops]
}

/** The corners of the floor and the walls at one place: left, right, and the upper ends of both walls. */
function cornersAt(road: PieceRoad, { at, slope, width }: Stop): XYZ[] {
  const [left, away] = [leftOf(road), awayAt(road, slope)]
  const floor = [plus(at, left, width / 2), plus(at, left, -width / 2)]
  return [...floor, ...floor.map((point) => plus(point, away, road.side))]
}

/** Chosen, in mm: much less than what a player can see. */
export const FINE: Mm = 0.1

/** Points along all of its edges. */
export const pointsOf = (road: PieceRoad): XYZ[] => stopsOf(road, FINE).flatMap((stop) => cornersAt(road, stop))

export type Sizes = Partial<Omit<Part, 'kind' | 'mover'>>
/** What a part of the solver is made of: its place in mm, its axes, and its sizes in meters. */
export type Spec = readonly [kind: PartKind, at: XYZ, x: XYZ, y: XYZ, z: XYZ, sizes?: Sizes]

/** The floor and the walls of each piece of the road. A round edge between the two is the same object in both. */
export function sidesOf(road: PieceRoad): Spec[][] {
  const joints = jointsOf(road)
  return road.pieces.flatMap((piece, i) =>
    'go' in piece ? straight(road, joints[i]!, joints[i + 1]!) : bent(road, joints[i]!, joints[i + 1]!, piece),
  )
}

/** Nothing slows a ball that turns on the spot while it rolls along a wall. */
const WALL = { spinBrake: 0 }

function straight(road: PieceRoad, from: Stop, to: Stop): Spec[][] {
  const [a, b, aUp, bUp] = cornersAt(road, from) as [XYZ, XYZ, XYZ, XYZ]
  const [c, d, cUp, dUp] = cornersAt(road, to) as [XYZ, XYZ, XYZ, XYZ]
  const face = (p: XYZ, q: XYZ, r: XYZ, sizes?: Sizes): Spec => [
    'triangle',
    p,
    times(minus(q, p), M),
    times(minus(r, p), M),
    UP,
    sizes,
  ]
  const wall = (p: XYZ, q: XYZ, pUp: XYZ, qUp: XYZ): Spec[] => [face(p, q, pUp, WALL), face(q, qUp, pUp, WALL)]
  const floor = [face(a, b, c), face(b, d, c)]
  return road.side === 0 ? [floor] : [floor, wall(a, c, aUp, cUp), wall(b, d, bUp, dUp)]
}

/**
 * In degrees. Each bend goes on so far beyond its end. A ball exactly at a joint is on one side of it for the one bend and on the other side for the
 * other one, by rounding, and without this both may say that it is not on them. Chosen: 1000 times more than rounding, and nobody sees it.
 */
const HAIR: Degrees = 1e-7

type Bend = Extract<RoadPiece, { up: Degrees }>

/**
 * The floor lies on a cylinder whose axis goes across. Seen along this axis, the edges and walls are circles and flat rings. With a `shift` or
 * another width they also go along the axis, evenly with the angle: then an edge is a screw line, and a wall is a screw surface.
 */
function bent(road: PieceRoad, from: Stop, to: Stop, { up, radius, shift = 0 }: Bend): Spec[][] {
  const turn = Math.abs(up)
  const way = up > 0 ? 1 : -1
  const isClosed = turn === 360 && shift === 0
  const middle = plus(from.at, awayAt(road, from.slope), way * radius)
  const left = leftOf(road)
  /** Seen from the middle of the circle, in the middle of this much of the bend. `z` goes to the right in a bend up, and else to the left. */
  const axesAt = (share: number): [x: XYZ, y: XYZ, z: XYZ] => {
    const slope = from.slope + up * share
    return [times(awayAt(road, slope), -way), wayAt(road, slope), times(left, -way)]
  }
  /** Where an edge is along `z` in the middle of the bend, and how far it goes on with each radian. */
  const edgeOf = (side: 1 | -1): { z: Mm; rise: Mm } => {
    const [start, end] = [(side * from.width) / 2, shift + (side * to.width) / 2]
    return { z: (-way * (start + end)) / 2, rise: (-way * (end - start)) / (turn * RADIANS) }
  }
  const [low, high] = up > 0 ? [edgeOf(1), edgeOf(-1)] : [edgeOf(-1), edgeOf(1)]
  // -2 is below every cosine, so a full circle has no gap from rounding.
  const whole = { cosHalfAngle: turn === 360 ? -2 : cos(turn / 2 + HAIR), halfAngle: (turn / 2) * RADIANS, curved: true }
  const strip = { ...whole, low: low.z * M, lowRise: low.rise * M, high: high.z * M, highRise: high.rise * M, radius: radius * M }
  const floor: Spec[] = [
    ['cylinder', middle, ...axesAt(0.5), { ...strip, side: 'hollow' }],
    ['cylinder', middle, ...axesAt(0.5), { ...strip, side: 'outside', innerRadius: radius * M }],
  ]
  /** A circle or a ring along an edge. The solver wants a screw in pieces of at most half a turn. */
  const along = (kind: 'wire' | 'ring', { z, rise }: { z: Mm; rise: Mm }, sizes: Sizes): Spec[] => {
    const pieces = rise !== 0 && turn > 180 ? 2 : 1
    return Array.from({ length: pieces }, (_, i): Spec => {
      const share = (i + 0.5) / pieces
      const [x, y, axis] = axesAt(share)
      const at = plus(middle, axis, z + rise * turn * RADIANS * (share - 0.5))
      const halfAngle = turn / 2 / pieces
      const cosHalfAngle = pieces === 1 ? whole.cosHalfAngle : cos(halfAngle + HAIR)
      return [
        kind,
        at,
        x,
        y,
        axis,
        { ...sizes, cosHalfAngle, halfAngle: halfAngle * RADIANS, rise: rise * M, curved: kind === 'wire' || rise !== 0 },
      ]
    })
  }
  const top = radius - way * road.side
  const [starts, ends] = [cornersAt(road, from), cornersAt(road, to)] as [[XYZ, XYZ, XYZ, XYZ], [XYZ, XYZ, XYZ, XYZ]]
  /** The way into the bend from its start or end. Square to the floor lines, and along the edges that have this `rise`. */
  const inward = (slope: Degrees, isEnd: boolean, rise = 0): XYZ => {
    const on = plus(times(wayAt(road, slope), radius), left, -way * rise)
    return times(unit(on), isEnd ? -1 : 1)
  }
  for (const [corners, { slope }, isEnd] of [
    [starts, from, false],
    [ends, to, true],
  ] as const)
    // prettier-ignore
    if (!isClosed)
      floor.push(line(corners[0], corners[1], [inward(slope, isEnd), ...[1, -1].map((side) => inward(slope, isEnd, edgeOf(side as 1 | -1).rise))]))
  const rounds = ([1, -1] as const).map((side) => along('wire', edgeOf(side), { radius: radius * M }))
  floor.push(...rounds.flat())
  if (road.side === 0) return [floor]
  const wall = (i: 0 | 1): Spec[] => {
    const edge = edgeOf(i ? -1 : 1)
    const [inner, outer] = [Math.min(radius, top) * M, Math.max(radius, top) * M]
    const sides = [
      ...along('ring', edge, { ...WALL, innerRadius: inner, outerRadius: outer }),
      ...rounds[i]!,
      ...along('wire', edge, { radius: top * M }),
    ]
    if (isClosed) return sides
    // On a screw, each place of the end goes on in another direction. So nobody can say who is nearer, and the end always counts.
    const ways = (slope: Degrees, isEnd: boolean): XYZ[] => (edge.rise === 0 ? Array<XYZ>(3).fill(inward(slope, isEnd)) : [])
    return [...sides, line(starts[i], starts[i + 2]!, ways(from.slope, false)), line(ends[i], ends[i + 2]!, ways(to.slope, true))]
  }
  return [floor, wall(0), wall(1)]
}

/** `ways` go into the surface that ends there: square to the line, and along its edges from `a` and from `b`. */
function line(a: XYZ, b: XYZ, ways: readonly XYZ[]): Spec {
  const x = unit(minus(b, a))
  const beside = ways.length > 0 ? [ways[0]!, [...ways[1]!, ...x], [...ways[2]!, ...times(x, -1)]] : []
  const y = unit(cross(Math.abs(x[2]) > 0.9 ? [1, 0, 0] : UP, x))
  return ['line', a, x, y, cross(x, y), { length: lengthOf(minus(b, a)) * M, beside }]
}
