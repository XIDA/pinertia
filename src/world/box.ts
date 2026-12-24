// A box around the shapes of a solid. The exact distance is slow, and nobody needs it for a solid that is far away.
import type { Shape } from '../base/api.ts'
import type { Mm, XYZ } from '../base/units.ts'
import { barsOf, trianglesOf } from './geometry.ts'

export interface Box {
  readonly low: XYZ
  readonly high: XYZ
}

export function boxAround(shapes: readonly Shape[]): Box {
  const corners = shapes.flatMap(cornersOf)
  const side = (pick: (...values: number[]) => number): XYZ => [0, 1, 2].map((i) => corners.reduce((far, corner) => pick(far, corner[i]!), corners[0]![i]!)) as unknown as XYZ // prettier-ignore
  return { low: side(Math.min), high: side(Math.max) }
}

/** True only if everything in the box is farther away than this. It asks each direction alone, because most steps ask this for each ball and each sensor. */
export function isFarFrom({ low, high }: Box, point: XYZ, distance: Mm): boolean {
  return (
    low[0] - point[0] > distance ||
    point[0] - high[0] > distance ||
    low[1] - point[1] > distance ||
    point[1] - high[1] > distance ||
    low[2] - point[2] > distance ||
    point[2] - high[2] > distance
  )
}

/** Points whose box holds the whole shape. */
function cornersOf(shape: Shape): XYZ[] {
  if (shape.is === 'floor' || shape.is === 'road') return trianglesOf(shape).flat()
  const { from, to } = shape
  const around = ([x, y]: readonly number[], r: Mm): XYZ[] => [[x! - r, y! - r, from], [x! + r, y! + r, to]] // prettier-ignore
  if (shape.is === 'arc') return around(shape.at, shape.radius + shape.r)
  return barsOf(shape).flatMap(({ a, b, rA, rB }) => [...around(a, rA), ...around(b, rB)])
}
