// Where triangles and bends of one solid meet, a ball must feel one surface, not the edge of each piece. Here every one learns its neighbors.
import type { XYZ } from '../base/units.ts'
import type { Part } from '../solver/world.ts'
import { SURELY } from '../solver/shapes.ts'
import { heightOf, type Triangle } from './geometry.ts'
import { dot, lengthOf, minus, plus, times, unit } from '../base/vectors.ts'

/** Corners closer than this (m) are one corner, so rounded points of a floor still meet. */
const SAME_PLACE = 1e-7

/** What meets others with its corners and edges: a triangle, or the straight end of a bend of a road. */
interface Piece {
  readonly part: Part
  readonly corners: readonly XYZ[]
  /** From which corner to which one. */
  readonly edges: readonly (readonly [from: number, to: number])[]
  /** The ways into its surface from one of its corners, and from the edge between two of them. */
  readonly fromCorner: (at: number) => readonly XYZ[]
  readonly fromEdge: (a: number, b: number) => XYZ
  /** 1, or less if it is so narrow that rounding turns these ways. */
  readonly trust: number
}

/** Fills `beside` of all triangles and of the ends of bends, see world.ts. The parts must be measured. */
export function joinSeams(parts: readonly Part[]): void {
  const pieces = parts.flatMap((part) =>
    part.kind === 'triangle' ? [triangle(part)] : part.kind === 'line' && part.beside.length > 0 ? [endOfBend(part)] : [],
  )
  // Every piece asks for every other one, so the boxes lie in one list. A long road has hundreds of triangles.
  const boxes = Float64Array.from(pieces.flatMap(({ part: { minX, minY, minZ, maxX, maxY, maxZ } }) => [minX, minY, minZ, maxX, maxY, maxZ])) // prettier-ignore
  for (const [me, { part, corners, edges }] of pieces.entries()) {
    // For each edge and then for each corner. The end of a bend knows its own ways already, see pieces.ts.
    const beside: number[][] = part.kind === 'line' ? part.beside.map((ways) => [...ways]) : [[], [], [], [], [], []]
    for (let k = 0; k < pieces.length; k++) {
      if (k === me || isApart(boxes, 6 * me, 6 * k)) continue
      const other = pieces[k]!
      // Rounding grows with the length. So in triangles over 1 m, the ways are shorter, and a neighbor must be nearer to be surely nearer.
      const size = Math.min(other.trust, 1 / Math.max(1, longestSide(corners), longestSide(other.corners)))
      const meets = corners.map((corner) => cornerAt(other.corners, corner))
      meets.forEach((at, i) => {
        if (at >= 0) for (const way of other.fromCorner(at)) beside[edges.length + i]!.push(...times(way, size))
      })
      edges.forEach(([i, j], edge) => {
        const [a, b] = [meets[i]!, meets[j]!]
        if (a >= 0 && b >= 0 && a !== b) beside[edge]!.push(...times(other.fromEdge(a, b), size))
      })
    }
    if (beside.some((ways) => ways.length > 0)) part.beside = beside
  }
}

function triangle(part: Part): Piece {
  const corners = cornersOf(part)
  return {
    part,
    corners,
    trust: trustIn(corners),
    edges: EDGES,
    fromCorner: (at) => corners.filter((_, i) => i !== at).map((to) => unit(minus(to, corners[at]!))),
    fromEdge: (a, b) => {
      const along = unit(minus(corners[b]!, corners[a]!))
      const across = minus(corners[3 - a - b]!, corners[a]!)
      return unit(plus(across, along, -dot(across, along)))
    },
  }
}

/** Its ways are there already, see pieces.ts. */
function endOfBend(part: Part): Piece {
  const at: XYZ = [part.ox, part.oy, part.oz]
  const own = part.beside.map(threes)
  return {
    part,
    corners: [at, plus(at, [part.xx, part.xy, part.xz], part.length)],
    edges: [[0, 1]],
    trust: 1,
    fromCorner: (i) => own[1 + i]!,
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
function cornerAt(corners: readonly XYZ[], place: XYZ): number {
  let [nearest, found] = [SAME_PLACE, -1]
  corners.forEach((corner, i) => {
    const far = lengthOf(minus(place, corner))
    if (far < nearest) [nearest, found] = [far, i]
  })
  return found
}

const longestSide = ([a, b, c = a]: readonly XYZ[]): number =>
  Math.max(lengthOf(minus(a!, b!)), lengthOf(minus(b!, c!)), lengthOf(minus(c!, a!)))

/** Are the boxes that begin at these places of the list apart? */
function isApart(boxes: Float64Array, a: number, b: number): boolean {
  for (let i = 0; i < 3; i++)
    if (boxes[a + i]! > boxes[b + i + 3]! + SAME_PLACE || boxes[b + i]! > boxes[a + i + 3]! + SAME_PLACE) return true
  return false
}
