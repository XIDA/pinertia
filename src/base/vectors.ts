// Small vector math for building solids.
import type { Degrees, XYZ } from './units.ts'
import { cos, sin } from './math.ts'

export const UP: XYZ = [0, 0, 1]
export const dot = (a: XYZ, b: XYZ): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const plus = (a: XYZ, b: XYZ, share = 1): XYZ => [a[0] + b[0] * share, a[1] + b[1] * share, a[2] + b[2] * share]
export const minus = (a: XYZ, b: XYZ): XYZ => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const times = (a: XYZ, k: number): XYZ => [a[0] * k, a[1] * k, a[2] * k]
export const cross = (a: XYZ, b: XYZ): XYZ => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const lengthOf = (a: XYZ): number => Math.sqrt(dot(a, a))
export const unit = (a: XYZ): XYZ => times(a, 1 / lengthOf(a))

/** Chosen: far more than a cosine and a sine leave, and far less than a direction that somebody has written down with a few digits. */
const ROUNDING = 1e-12
/** The same direction, exactly 1 long. One that is so but for the last digits stays, so that nothing depends on how often this is asked. */
export const exactly = (a: XYZ): XYZ => (Math.abs(lengthOf(a) - 1) < ROUNDING ? a : unit(a))

/** How far a point is from the line through `at` along `axis`, which is 1 long. Where on this line `at` is does not count. */
export const awayFrom = (point: XYZ, at: XYZ, axis: XYZ): number => lengthOf(cross(minus(point, at), axis))

/** Turns a point around the line through `at` along `axis`, which is 1 long. */
export function turned(point: XYZ, at: XYZ, axis: XYZ, angle: Degrees): XYZ {
  const c = cos(angle)
  const from = minus(point, at)
  const along = times(axis, dot(axis, from) * (1 - c))
  return plus(plus(plus(at, from, c), cross(axis, from), sin(angle)), along)
}
