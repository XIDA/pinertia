// Where triangles and bends of one solid meet, a ball must feel one surface, not the edge of each piece. Here every one learns its neighbors.
import type { XYZ } from '../base/units.ts'
import type { Part } from '../solver/world.ts'
import { dot, lengthOf, minus, plus, times, unit } from '../base/vectors.ts'

/** Corners closer than this (m) are one corner, so rounded points of a floor still meet. */
const SAME_PLACE = 1e-7

/** What meets others with its corners and edges: a triangle, or the straight end of a bend of a road. */
interface Piece {
  readonly part: Part
  readonly corners: readonly XYZ[]
  /** From which corner to which one. */
  readonly edges: readonly (readonly [from: number, to: number])[]
  /** For each edge and then for each corner: the ways into its own surface that it knows from the start, and then those of the others, too. */
  readonly beside: number[][]
  /** The ways into its surface from one of its corners, and from the edge between two of them. */
  readonly fromCorner: (at: number) => readonly XYZ[]
  readonly fromEdge: (a: number, b: number) => XYZ
}

/** Fills `beside` of all triangles and of the ends of bends, see world.ts. The parts must be measured. */
export function joinSeams(parts: readonly Part[]): void {
  const pieces = parts.flatMap((part) =>
    part.kind === 'triangle' ? [triangle(part)] : part.kind === 'line' && part.beside.length > 0 ? [endOfBend(part)] : [],
  )
  // Every piece asks for every other one, so the boxes lie in one list. A long road has hundreds of triangles.
  const boxes = Float64Array.from(pieces.flatMap(({ part: { minX, minY, minZ, maxX, maxY, maxZ } }) => [minX, minY, minZ, maxX, maxY, maxZ])) // prettier-ignore
  for (const [me, { part, corners, edges, beside }] of pieces.entries()) {
    for (let k = 0; k < pieces.length; k++) {
      if (k === me || isApart(boxes, 6 * me, 6 * k)) continue
      const other = pieces[k]!
      // Rounding grows with the length. So in triangles over 1 m, the ways are shorter, and a neighbor must be nearer to be surely nearer.
      const size = 1 / Math.max(1, longestSide(corners), longestSide(other.corners))
      const meets = corners.map((corner) => other.corners.findIndex((there) => lengthOf(minus(corner, there)) < SAME_PLACE))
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
    edges: EDGES,
    beside: [[], [], [], [], [], []],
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
    beside: part.beside.map((ways) => [...ways]),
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

function cornersOf(part: Part): XYZ[] {
  const at: XYZ = [part.ox, part.oy, part.oz]
  return [at, plus(at, [part.xx, part.xy, part.xz]), plus(at, [part.yx, part.yy, part.yz])]
}

const longestSide = ([a, b, c = a]: readonly XYZ[]): number =>
  Math.max(lengthOf(minus(a!, b!)), lengthOf(minus(b!, c!)), lengthOf(minus(c!, a!)))

/** Are the boxes that begin at these places of the list apart? */
function isApart(boxes: Float64Array, a: number, b: number): boolean {
  for (let i = 0; i < 3; i++)
    if (boxes[a + i]! > boxes[b + i + 3]! + SAME_PLACE || boxes[b + i]! > boxes[a + i + 3]! + SAME_PLACE) return true
  return false
}
