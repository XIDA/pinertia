// Where triangles of one solid meet, a ball must feel one surface, not the edge of each piece. Here every triangle learns its neighbors.
import type { XYZ } from '../base/units.ts'
import type { Part } from '../solver/world.ts'
import { dot, lengthOf, minus, plus, times, unit } from '../base/vectors.ts'

/** Corners closer than this (m) are one corner, so rounded points of a floor still meet. */
const SAME_PLACE = 1e-7

/** Fills `beside` of all triangles, see world.ts. The parts must be measured. */
export function joinSeams(parts: readonly Part[]): void {
  const triangles = parts.filter((part) => part.kind === 'triangle').map((part) => ({ part, corners: cornersOf(part) }))
  for (const { part, corners } of triangles) {
    // The three edges, then the three corners.
    const beside: number[][] = [[], [], [], [], [], []]
    for (const other of triangles) {
      if (other.part === part || isApart(part, other.part)) continue
      // Rounding grows with the length. So in triangles over 1 m, the ways are shorter, and a neighbor must be nearer to be surely nearer.
      const size = 1 / Math.max(1, longestSide(corners), longestSide(other.corners))
      const meets = corners.map((corner) => other.corners.findIndex((there) => lengthOf(minus(corner, there)) < SAME_PLACE))
      meets.forEach((at, i) => {
        if (at < 0) return
        const from = other.corners[at]!
        for (const to of other.corners) if (to !== from) beside[3 + i]!.push(...times(unit(minus(to, from)), size))
      })
      EDGES.forEach(([i, j], edge) => {
        const [a, b] = [meets[i]!, meets[j]!]
        if (a < 0 || b < 0 || a === b) return
        const along = unit(minus(other.corners[b]!, other.corners[a]!))
        const across = minus(other.corners[3 - a - b]!, other.corners[a]!)
        beside[edge]!.push(...times(unit(plus(across, along, -dot(across, along))), size))
      })
    }
    if (beside.some((ways) => ways.length > 0)) part.beside = beside
  }
}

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

const longestSide = ([a, b, c]: readonly XYZ[]): number =>
  Math.max(lengthOf(minus(a!, b!)), lengthOf(minus(b!, c!)), lengthOf(minus(c!, a!)))

const isApart = (a: Part, b: Part): boolean =>
  a.minX > b.maxX + SAME_PLACE ||
  b.minX > a.maxX + SAME_PLACE ||
  a.minY > b.maxY + SAME_PLACE ||
  b.minY > a.maxY + SAME_PLACE ||
  a.minZ > b.maxZ + SAME_PLACE ||
  b.minZ > a.maxZ + SAME_PLACE
