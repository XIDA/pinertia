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
export interface Moment extends Bend {
  readonly what: 'enter' | 'leave'
  /** Speed of the ball in mm per second. */ readonly speed: number
  /** Where the ball comes from when it enters, and where it goes when it leaves. Length 1, or 0 for a ball that lies still. */
  readonly away: XYZ
}
export interface MovingSensor {
  gap(point: XYZ, time: Seconds): Mm
  /** The same gap for every point that is at most `reach` away from `point`, from fewer pieces. */
  gapNear(point: XYZ, reach: Mm): MovingSensor['gap']
  /** True only if the whole straight way between two places, with both ends, is nearer to the sensor than this gap, or farther away if not `isInside`. False says nothing. */
  stays(isInside: boolean, from: XYZ, to: XYZ, gap: Mm): boolean
  /** No point of the sensor that is this near to `point` moves faster, in mm per second. */
  speedAt(point: XYZ): number
}

/** So many looks are normal. A ball that goes along the border needs thousands, and then it is worth it to ask for the rest of the way at once, or to look only at the pieces nearby. Chosen. */
const MANY_LOOKS = 32

/** Between two bends, the ball flies straight with an even speed. */
export function crossings(way: readonly Bend[], sensor: MovingSensor, wasInside: boolean): Moment[] {
  const found: Moment[] = []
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
    let near: MovingSensor['gap'] | null = null
    for (let gone = 0, looks = 1; ; looks++) {
      const at = plus(from.at, velocity, gone)
      if (looks === MANY_LOOKS) {
        // Not if this look finds that it has just crossed the border.
        if (sensor.stays(inside, at, to.at, inside ? 2 * EDGE : EDGE)) break
        const half = (lasts - gone) / 2
        near = sensor.gapNear(plus(at, velocity, half), speed * half)
      }
      const time = from.time + gone
      const gap = near ? near(at, time) : sensor.gap(at, time)
      const edge = inside ? 2 * EDGE : EDGE
      if (gap <= edge !== inside) {
        inside = !inside
        const away = times(velocity, speed > 0 ? (inside ? -1 : 1) / speed : 0)
        found.push({ what: inside ? 'enter' : 'leave', time, at, speed, away })
      }
      const next = Math.min(lasts, gone + Math.max(EDGE, Math.abs(gap - edge)) / fastest)
      // Also the end for a ball so fast that the look goes no farther, or for which nothing is a number any more: the step tells that.
      if (!(next > gone)) break
      gone = next
    }
  }
  return found
}
