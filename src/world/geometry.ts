// The simple pieces of every shape: bars, round ends, and triangles.
// Solver parts, distances, and checks all start from these, so they cannot disagree about where a shape is.
import type { RoadPiece, Sensor, Shape, Solid } from '../base/api.ts'
import type { Mm, XY, XYZ } from '../base/units.ts'
import { cos, distance, sin } from '../base/math.ts'
import { cross, lengthOf, minus } from '../base/vectors.ts'

export type Wall = Extract<Shape, { is: 'wall' }>
export type Arc = Extract<Shape, { is: 'arc' }>
export type PathRoad = Extract<Shape, { is: 'road'; path: readonly XYZ[] }>
export type PieceRoad = Extract<Shape, { is: 'road'; pieces: readonly RoadPiece[] }>
export type Floor = Extract<Shape, { is: 'floor' }>
export type Block = Extract<Shape, { is: 'block' }>

/** Of its lower and upper edge. */
export const heightsOf = ({ bottom = 0, top }: Wall | Arc | Block): readonly [low: Mm, high: Mm] => [bottom, top]

/** Seen from above: a straight piece with round ends of radius `rA` and `rB`. */
export interface Bar {
  readonly a: XY
  readonly b: XY
  readonly rA: Mm
  readonly rB: Mm
}

/** The corners of a floor in space. */
export const cornersOf = ({ outline, z }: Floor): XYZ[] => outline.map(([x, y, own]) => [x, y, z ?? own!])

export type Triangle = readonly [XYZ, XYZ, XYZ]

/** Of a block, these are its sides. The area between them is filled as well, see distance.ts. */
export function barsOf(shape: Wall | Block): Bar[] {
  const r = shape.is === 'wall' ? shape.thick / 2 : shape.round
  const path = shape.is === 'wall' ? shape.path : around(shape.corners)
  const rEnd = shape.is === 'wall' ? (shape.thickEnd ?? shape.thick) / 2 : r
  const last = path.length - 1
  if (last === 0) return [{ a: path[0]!, b: path[0]!, rA: r, rB: r }]
  return path.slice(1).map((b, i) => bar(path[i]!, b, r, i === last - 1 ? rEnd : r))
}

/** Chosen, in radians: a turn below it is none. On a slanted side, rounding puts a corner about 1e-13 beside the line, and nobody sees a dent of 1 mm in 1000 km. */
const STRAIGHT = 1e-9

/** Where an outline goes at a corner: 1 to the left, -1 to the right, and 0 straight on, or back exactly the way it came. A calculation: the cross product. */
export function turnOf([x, y]: XYZ, [nextX, nextY]: XYZ): number {
  const turn = x * nextY - y * nextX
  return Math.abs(turn) <= STRAIGHT * (x * nextX + y * nextY) ? 0 : Math.sign(turn)
}

/** From each corner to the next one, and from the last to the first. */
export const sidesOfOutline = (outline: readonly XY[]): readonly XYZ[] =>
  outline.map(([x, y], i) => {
    const next = outline[(i + 1) % outline.length]!
    return [next[0] - x, next[1] - y, 0]
  })

/** How often an outline goes around if it turns only to one side: it goes up once and down once in each round. */
export const roundsOf = (ways: readonly XYZ[]): number =>
  ways.filter((way, i) => way[1] <= 0 !== ways[(i + 1) % ways.length]![1] <= 0).length / 2

/** The same at the end of each of these sides. */
export const turnsOf = (ways: readonly XYZ[]): number[] => ways.map((way, i) => turnOf(way, ways[(i + 1) % ways.length]!))

/** Does its outline turn to both sides, or cross itself, as a star of one line? */
export function hasDent({ corners }: Block): boolean {
  const ways = sidesOfOutline(corners)
  const turns = turnsOf(ways)
  return (turns.includes(1) && turns.includes(-1)) || roundsOf(ways) > 1
}

/** The corners in their order, and back to the first one. One and two corners have no way back. */
export const around = (corners: readonly XY[]): readonly XY[] => (corners.length > 2 ? [...corners, corners[0]!] : corners)

function bar(a: XY, b: XY, rA: Mm, rB: Mm): Bar {
  const length = distance(a, b)
  if (length > Math.abs(rA - rB)) return { a, b, rA, rB }
  // The thick end covers the thin one.
  return rA > rB ? { a, b: a, rA, rB: rA } : { a: b, b, rA: rB, rB }
}

/** The middle of both round ends of an arc. A full circle has none. */
export function endsOf({ at, radius, start, sweep }: Arc): XY[] {
  if (sweep >= 360) return []
  return [start, start + sweep].map((angle): XY => [at[0] + radius * cos(angle), at[1] + radius * sin(angle)])
}

/** Chosen, in mm: nobody sees it. A floor that is nowhere wider is only a line, and has no upper side that a ball could meet. */
const LEAST_WIDTH = 1e-6
/** Chosen, in mm: about what rounding makes of corners on one line. A piece of a floor may be as narrow as that, because the pieces beside it end at its sides. */
const LEAST_HEIGHT = 1e-9

export function trianglesOf(shape: PathRoad | Floor): Triangle[] {
  if (shape.is === 'road') return roadTriangles(shape)
  const [first, ...rest] = cornersOf(shape)
  const all = rest.slice(1).map((c, i): Triangle => [first!, rest[i]!, c])
  const heights = all.map(heightOf)
  if (Math.max(...heights) <= LEAST_WIDTH) return []
  // Corners on a line with the first one give lines. Another triangle has the same side, so the floor misses nothing without them.
  return all.filter((_, i) => heights[i]! > LEAST_HEIGHT)
}

/** Over its longest side. */
export function heightOf([a, b, c]: Triangle): number {
  const [ab, ac, bc] = [minus(b, a), minus(c, a), minus(c, b)]
  return lengthOf(cross(ab, ac)) / Math.max(lengthOf(ab), lengthOf(ac), lengthOf(bc))
}

/** Diagonals within 0.1 micrometers count as equal. Road coordinates are in mm. */
const SAME_LENGTH = 1e-4

/** Two flat triangles between two points of the path, and two more for each side wall. */
function roadTriangles(road: PathRoad): Triangle[] {
  const [edges, rises] = [roadEdges(road), risesOf(road)]
  return edges.slice(1).flatMap(([c, d], i): Triangle[] => {
    const [a, b] = edges[i]!
    const up = ([x, y, z]: XYZ, k = i): XYZ => [x, y, z + road.side * rises[k]!]
    const ad = lengthOf(minus(a, d))
    const bc = lengthOf(minus(b, c))
    // Use the shorter diagonal. In an even bend its direction breaks the tie symmetrically.
    const even = Math.abs(ad - bc) < SAME_LENGTH
    const fromLeft = even ? cross(minus(b, a), minus(d, c))[2] < 0 : ad < bc
    const floor: Triangle[] = fromLeft ? [[b, d, a], [a, d, c]] : [
      [a, b, c],
      [b, d, c],
    ]
    if (road.side === 0) return floor
    return [...floor, [a, c, up(a)], [c, up(c, i + 1), up(a)], [b, up(b), d], [d, up(b), up(d, i + 1)]]
  })
}

/**
 * So much higher than `side` do the walls stand at each point. They are upright, so on a slope they need 1 / cos(slope) for their full height over the
 * floor, and where the slope changes, the steeper side counts. At most 2, for 60 degrees: beyond that, a wall would soon be a tower.
 */
export function risesOf({ path }: PathRoad): number[] {
  const rises = path.slice(1).map(([x, y, z], i) => {
    const [a, b, c] = path[i]!
    const flat = distance([x, y], [a, b])
    return Math.min(2, Math.sqrt(flat * flat + (z - c) * (z - c)) / flat)
  })
  return path.map((_, i) => Math.max(rises[i - 1] ?? 1, rises[i] ?? 1))
}

/** Left and right edge at each point. In a bend, both edges meet on the line that halves it, so the road keeps its width. */
export function roadEdges({ path, width }: PathRoad): [XYZ, XYZ][] {
  const leftOf = (i: number): XY => {
    const [a, b] = [path[i]!, path[i + 1]!]
    const [x, y] = [b[0] - a[0], b[1] - a[1]]
    const length = Math.sqrt(x * x + y * y)
    return [-y / length, x / length]
  }
  return path.map(([x, y, z], i) => {
    const before = leftOf(Math.max(0, i - 1))
    const after = leftOf(Math.min(path.length - 2, i))
    const share = width / 2 / (1 + before[0] * after[0] + before[1] * after[1])
    const dx = (before[0] + after[0]) * share
    const dy = (before[1] + after[1]) * share
    return [
      [x + dx, y + dy, z],
      [x - dx, y - dy, z],
    ]
  })
}

/** Sand, grass, or ice: a sensor that only changes the `brake` of the floor under it. */
export const isGround = ({ sensor, brake }: Solid | Sensor): boolean => sensor === true && brake !== undefined
