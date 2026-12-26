// A box around the shapes of a solid. The exact distance is slow, and nobody needs it for a solid that is far away.
import type { Shape } from '../base/api.ts'
import type { Mm, XYZ } from '../base/units.ts'
import { lengthOf } from '../base/vectors.ts'
import { barsOf, heightsOf, trianglesOf } from './geometry.ts'
import { FINE, pointsOf } from './pieces.ts'

export interface Box {
  readonly low: XYZ
  readonly high: XYZ
}

export const boxAround = (shapes: readonly Shape[]): Box => boxOf(shapes.flatMap(cornersOf))

export function boxOf(corners: readonly XYZ[]): Box {
  const side = (pick: (...values: number[]) => number): XYZ => [0, 1, 2].map((i) => corners.reduce((far, corner) => pick(far, corner[i]!), corners[0]![i]!)) as unknown as XYZ // prettier-ignore
  return { low: side(Math.min), high: side(Math.max) }
}

/** Holds what is in the box at each angle around this axis. */
export function boxOfTurn({ low, high }: Box, at: XYZ, axis: XYZ): Box {
  const [x, y, z] = at.map((middle, i) => Math.max(middle - low[i]!, high[i]! - middle)) as [number, number, number]
  const isUpright = axis[0] === 0 && axis[1] === 0
  const r = lengthOf([x, y, isUpright ? 0 : z])
  const [bottom, top] = isUpright ? [low[2], high[2]] : [at[2] - r, at[2] + r]
  return { low: [at[0] - r, at[1] - r, bottom], high: [at[0] + r, at[1] + r, top] }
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

/** Between two points, a bend may be a little farther out than both. */
export const withRoom = (points: readonly XYZ[]): XYZ[] => points.flatMap(([x, y, z]): XYZ[] => [[x - FINE, y - FINE, z - FINE], [x + FINE, y + FINE, z + FINE]]) // prettier-ignore

/** Points whose box holds the whole shape. */
function cornersOf(shape: Shape): XYZ[] {
  if (shape.is === 'road' && shape.pieces) return withRoom(pointsOf(shape))
  if (shape.is === 'floor' || shape.is === 'road') return trianglesOf(shape).flat()
  const [low, high] = heightsOf(shape)
  const around = ([x, y]: readonly number[], r: Mm): XYZ[] => [[x! - r, y! - r, low], [x! + r, y! + r, high]] // prettier-ignore
  if (shape.is === 'arc') return around(shape.at, shape.radius + shape.thick / 2)
  return barsOf(shape).flatMap(({ a, b, rA, rB }) => [...around(a, rA), ...around(b, rB)])
}
