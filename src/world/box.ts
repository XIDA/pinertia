// A box around the shapes of a solid. The exact distance is slow, and nobody needs it for a solid that is far away.
import type { Shape } from '../base/api.ts'
import type { Mm, XYZ } from '../base/units.ts'
import { barsOf, heightsOf, trianglesOf, type PieceRoad } from './geometry.ts'
import { partOf } from './shapes.ts'
import { sidesOf } from './pieces.ts'
import { times } from '../base/vectors.ts'
import type { Part } from '../solver/world.ts'

const M = 0.001

export interface Box {
  readonly low: XYZ
  readonly high: XYZ
}

export function boxAround(shapes: readonly Shape[]): Box {
  const corners = shapes.flatMap(cornersOf)
  const side = (pick: (...values: number[]) => number): XYZ => [0, 1, 2].map((i) => corners.reduce((far, corner) => pick(far, corner[i]!), corners[0]![i]!)) as unknown as XYZ // prettier-ignore
  return { low: side(Math.min), high: side(Math.max) }
}

/** Nothing in the box is nearer than this. It takes the farthest of the three directions, without a root, because most steps ask it for balls and sensors. */
export function leastDistance({ low, high }: Box, point: XYZ): Mm {
  let least = 0
  if (low[0] - point[0] > least) least = low[0] - point[0]
  if (point[0] - high[0] > least) least = point[0] - high[0]
  if (low[1] - point[1] > least) least = low[1] - point[1]
  if (point[1] - high[1] > least) least = point[1] - high[1]
  if (low[2] - point[2] > least) least = low[2] - point[2]
  if (point[2] - high[2] > least) least = point[2] - high[2]
  return least
}

const boxOf = ({ minX, minY, minZ, maxX, maxY, maxZ }: Part): Box => ({
  low: times([minX, minY, minZ], 1 / M),
  high: times([maxX, maxY, maxZ], 1 / M),
})
const partsOfRoad = (road: PieceRoad): Part[] =>
  sidesOf(road)
    .flat()
    .map((spec) => partOf(spec))

/** Boxes around everything round in the roads among these shapes. */
export const bendsOf = (shapes: readonly Shape[]): Box[] =>
  shapes.flatMap((shape) =>
    shape.is === 'road' && shape.pieces
      ? partsOfRoad(shape)
          .filter(({ halfAngle }) => halfAngle > 0)
          .map(boxOf)
      : [],
  )

/** Points whose box holds the whole shape. */
function cornersOf(shape: Shape): XYZ[] {
  if (shape.is === 'road' && shape.pieces) return partsOfRoad(shape).flatMap((part) => Object.values(boxOf(part)))
  if (shape.is === 'floor' || shape.is === 'road') return trianglesOf(shape).flat()
  const [low, high] = heightsOf(shape)
  const around = ([x, y]: readonly number[], r: Mm): XYZ[] => [[x! - r, y! - r, low], [x! + r, y! + r, high]] // prettier-ignore
  if (shape.is === 'arc') return around(shape.at, shape.radius + shape.thick / 2)
  return barsOf(shape).flatMap(({ a, b, rA, rB }) => [...around(a, rA), ...around(b, rB)])
}
