// Finds each moment when the middle of a ball goes into or out of a sensor. It follows the real way of the ball,
// so neither a fast ball nor a ball that turns back inside of one step is missed.
import type { Mm, Seconds, XYZ } from '../base/units.ts'
import { lengthOf, minus, plus, times } from '../base/vectors.ts'

/** A ball is in when its middle is nearer to the sensor than this, and out again when it is farther away than twice this. So one that lies on the border does not flicker. */
export const EDGE: Mm = 0.01

/** A place where the way of a ball bends. */
export interface Bend {
  readonly time: Seconds
  readonly at: XYZ
}
export interface Crossing extends Bend {
  readonly what: 'enter' | 'leave'
  /** Speed of the ball in mm per second. */ readonly speed: number
  /** Where the ball comes from when it enters, and where it goes when it leaves. Length 1, or 0 for a ball that lies still. */
  readonly away: XYZ
}
export interface MovingSensor {
  gap(point: XYZ, time: Seconds): Mm
  /** No point of the sensor that is this near to `point` moves faster, in mm per second. */
  speedAt(point: XYZ): number
}

/** Between two bends, the ball flies straight with an even speed. */
export function crossings(way: readonly Bend[], sensor: MovingSensor, wasInside: boolean): Crossing[] {
  const found: Crossing[] = []
  let inside = wasInside
  for (const [i, from] of way.entries()) {
    const to = way[i + 1]
    if (!to) break
    const lasts = to.time - from.time
    if (lasts <= 0 && i + 2 < way.length) continue
    const velocity = lasts > 0 ? times(minus(to.at, from.at), 1 / lasts) : ([0, 0, 0] as const)
    const speed = lengthOf(velocity)
    // The gap cannot change faster than this, so the search may jump as far as the gap allows.
    const fastest = speed + Math.max(sensor.speedAt(from.at), sensor.speedAt(to.at)) + 1e-9
    for (let gone = 0; ;) {
      const at = plus(from.at, velocity, gone)
      const gap = sensor.gap(at, from.time + gone)
      const edge = inside ? 2 * EDGE : EDGE
      if (gap <= edge !== inside) {
        inside = !inside
        const away = times(velocity, speed > 0 ? (inside ? -1 : 1) / speed : 0)
        found.push({ what: inside ? 'enter' : 'leave', time: from.time + gone, at, speed, away })
      }
      if (gone >= lasts) break
      gone = Math.min(lasts, gone + Math.max(EDGE, Math.abs(gap - edge)) / fastest)
    }
  }
  return found
}
