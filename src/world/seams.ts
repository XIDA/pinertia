// Where triangles, bends, and bars of one solid meet, a ball must feel one surface, not the edge of each piece. Here every one learns its neighbors.
import type { XYZ } from '../base/units.ts'
import type { Part } from '../solver/world.ts'
import { SURELY } from '../solver/shapes.ts'
import { heightOf, type Triangle } from './geometry.ts'
import { dot, lengthOf, minus, plus, times, unit } from '../base/vectors.ts'

/** Corners closer than this (m) are one corner, so rounded points of a floor still meet. */
const SAME_PLACE = 1e-7

/** What meets others with its corners and edges: a triangle, the straight end of a bend of a road, or a bar of a wall, whose corners are its ends. */
interface Piece {
  readonly part: Part
  readonly corners: readonly XYZ[]
  /** From which corner to which one. */
  readonly edges: readonly (readonly [from: number, to: number])[]
  /** The ways into its surface from one of its corners, and from the edge between two of them. */
  readonly fromCorner: readonly (readonly XYZ[])[]
  readonly fromEdge: (a: number, b: number) => XYZ
  /** 1, or less if it is so narrow that rounding turns these ways. */
  readonly trust: number
  /** Its longest side. */
  readonly longest: number
}

/** Fills `beside` of all triangles, of the ends of bends, and of bars, see world.ts. The parts must be measured. */
export function joinSeams(parts: readonly Part[]): void {
  const pieces = parts.flatMap((part) =>
    part.kind === 'triangle'
      ? [triangle(part)]
      : part.kind === 'line' && part.beside.length > 0
        ? [endOfBend(part)]
        : part.kind === 'flipper' && part.radius === part.tipRadius
          ? [bar(part)]
          : [],
  )
  const near = nearPieces(pieces)
  for (const [me, { part, corners, edges, longest }] of pieces.entries()) {
    // For each edge and then for each corner. The end of a bend knows its own ways already, see pieces.ts.
    const beside: number[][] =
      part.beside.length > 0 ? part.beside.map((ways) => [...ways]) : [...edges, ...corners].map(() => [])
    for (const k of near[me]!) {
      const other = pieces[k]!
      // A post has no straight side beyond its center that could hide another end.
      if (other.part.kind === 'flipper' && other.part.length === 0) continue
      // The round end of a bar only goes on in one that is as thick and as high. A triangle has neither.
      if (other.part.radius !== part.radius || other.part.halfZ !== part.halfZ) continue
      // Rounding grows with the length. So in triangles over 1 m, the ways are shorter, and a neighbor must be nearer to be surely nearer.
      const size = Math.min(other.trust, 1 / Math.max(1, longest, other.longest))
      const meets = corners.map((corner) => cornerAt(other.corners, corner))
      meets.forEach((at, i) => {
        if (at >= 0) for (const way of other.fromCorner[at]!) addWay(beside[edges.length + i]!, way, size)
      })
      edges.forEach(([i, j], edge) => {
        const [a, b] = [meets[i]!, meets[j]!]
        if (a >= 0 && b >= 0 && a !== b) addWay(beside[edge]!, other.fromEdge(a, b), size)
      })
    }
    if (beside.some((ways) => ways.length > 0)) part.beside = beside
  }
}

/** A round floor has a million of them, so this makes no list for each. */
function addWay(list: number[], [x, y, z]: XYZ, size: number): void {
  list.push(x * size, y * size, z * size)
}

function triangle(part: Part): Piece {
  const corners = cornersOf(part)
  return {
    part,
    corners,
    trust: trustIn(corners),
    edges: EDGES,
    longest: longestSide(corners),
    fromCorner: corners.map((from, at) => corners.filter((_, i) => i !== at).map((to) => unit(minus(to, from)))),
    fromEdge: (a, b) => {
      const along = unit(minus(corners[b]!, corners[a]!))
      const across = minus(corners[3 - a - b]!, corners[a]!)
      return unit(plus(across, along, -dot(across, along)))
    },
  }
}

/** Its ways are there already, see pieces.ts. */
const endOfBend = (part: Part): Piece => between(part, part.beside.map(threes))

/** Two bars in one place hold the same, so none of them has a way to the other. */
function bar(part: Part): Piece {
  const x: XYZ = [part.xx, part.xy, part.xz]
  return between(part, [[[0, 0, 0]], [x], [times(x, -1)]])
}

/** A straight piece with two ends. own: the ways into it from its line, from its start, and from its end. */
function between(part: Part, own: readonly XYZ[][]): Piece {
  const at: XYZ = [part.ox, part.oy, part.oz]
  const corners = [at, plus(at, [part.xx, part.xy, part.xz], part.length)]
  return {
    part,
    corners,
    edges: [[0, 1]],
    trust: 1,
    longest: longestSide(corners),
    fromCorner: [own[1]!, own[2]!],
    fromEdge: () => own[0]![0]!,
  }
}

export const threes = (list: readonly number[]): XYZ[] =>
  list.flatMap((x, i) => (i % 3 ? [] : [[x, list[i + 1]!, list[i + 2]!] as const]))

/** Edge 0 lies on the x side of the triangle, 1 on its y side, 2 between their ends. */
const EDGES = [
  [0, 1],
  [0, 2],
  [1, 2],
] as const

function cornersOf(part: Part): Triangle {
  const at: XYZ = [part.ox, part.oy, part.oz]
  return [at, plus(at, [part.xx, part.xy, part.xz]), plus(at, [part.yx, part.yy, part.yz])]
}

/** Chosen: some times the rounding of a number, as a share of it. */
const ROUNDING = 1e-15

/**
 * Rounding moves each corner, and that turns a triangle by as much more as it is narrower. With a wrong way into it, a very narrow piece and its
 * neighbor could each leave the ball to the other one, and it would fall through. So its ways count so much less that for a point 1 m away,
 * which is farther than any ball reaches, the turn stays below SURELY.
 */
function trustIn(corners: Triangle): number {
  const farthest = Math.max(...corners.flat().map(Math.abs))
  return Math.min(1, (SURELY * heightOf(corners)) / (ROUNDING * farthest))
}

/** Which of these is at this place, or -1. A very narrow piece has two of them there, and then the nearest one counts. */
function cornerAt(corners: readonly XYZ[], [x, y, z]: XYZ): number {
  let [nearest, found] = [SAME_PLACE, -1]
  for (let i = 0; i < corners.length; i++) {
    const corner = corners[i]!
    const far = lengthOf([x - corner[0], y - corner[1], z - corner[2]])
    if (far < nearest) {
      nearest = far
      found = i
    }
  }
  return found
}

const longestSide = ([a, b, c = a]: readonly XYZ[]): number =>
  Math.max(lengthOf(minus(a!, b!)), lengthOf(minus(b!, c!)), lengthOf(minus(c!, a!)))

type Axis = 0 | 1 | 2

/**
 * For each piece, the others whose box touches its own, in their order. A long road has thousands of pieces. So they stand in a row along the longest side
 * of the solid, and each looks only at those that begin before it ends.
 */
function nearPieces(pieces: readonly Piece[]): number[][] {
  const near: number[][] = pieces.map(() => [])
  const boxes = pieces.map(({ part: { minX, minY, minZ, maxX, maxY, maxZ } }) => [[minX, maxX], [minY, maxY], [minZ, maxZ]] as const) // prettier-ignore
  const longs = ([0, 1, 2] as const).map((axis) => {
    const ends = boxes.map((box) => box[axis])
    return (
      ends.reduce((most, [, to]) => Math.max(most, to), -Infinity) -
      ends.reduce((least, [from]) => Math.min(least, from), Infinity)
    )
  })
  const [first, second, third] = ([0, 1, 2] as [Axis, Axis, Axis]).sort((a, b) => longs[b]! - longs[a]!)
  const row = pieces.map((_, i) => i).sort((a, b) => boxes[a]![first][0] - boxes[b]![first][0] || a - b)
  for (const [i, me] of row.entries()) {
    const mine = boxes[me]!
    for (let k = i + 1; k < row.length; k++) {
      const other = boxes[row[k]!]!
      if (other[first][0] > mine[first][1] + SAME_PLACE) break
      if (isApart(mine[second], other[second]) || isApart(mine[third], other[third])) continue
      near[me]!.push(row[k]!)
      near[row[k]!]!.push(me)
    }
  }
  for (const list of near) list.sort((a, b) => a - b)
  return near
}

const isApart = (a: readonly [number, number], b: readonly [number, number]): boolean =>
  a[0] > b[1] + SAME_PLACE || b[0] > a[1] + SAME_PLACE
