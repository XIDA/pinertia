// The bounce of rubber, which gives back a smaller share of a fast hit than of a slow one.
// 1 / share grows in a straight line with the speed. This law is chosen, because it needs only two numbers and a faster ball always leaves faster.
// No measurement of real rubber is in this repository, so the numbers of a solid are up to the game.
import type { Bounce } from './api.ts'
import type { Speed } from './units.ts'

/** Up to this speed, the share is `slow`. Chosen, like `FAST`. */
const SLOW: Speed = 1
/** At this speed, it is `fast`. */
const FAST: Speed = 10

/**
 * The smallest `fast` that a `slow` allows, as a share of it. A ball leaves with speed / (1 / slow + loss x (speed - 1)), and that only
 * grows with the speed while the loss is below 1 / slow. So `fast` must be more than a tenth of `slow`, which is calculated. A fifth is chosen, to keep room to spare.
 */
export const LEAST_FAST: number = 0.2

/** The largest share that ever comes back. */
export const largestShare = (bounce: Bounce): number => (typeof bounce === 'number' ? bounce : bounce.slow)

/** The second number of a contact: how much 1 / share grows for each m/s above 1 m/s. 0 is the same share at each speed. */
export function lossOf(bounce: Bounce): number {
  // Also for rubber that gives back nothing, where 1 / share has no value.
  if (typeof bounce === 'number' || bounce.slow === bounce.fast) return 0
  return (1 / bounce.fast - 1 / bounce.slow) / (FAST - SLOW)
}

/** The share of the speed that comes back when a ball arrives with `speed`. */
export function shareAt(largest: number, loss: number, speed: Speed): number {
  if (loss === 0 || speed <= SLOW) return largest
  // The order of the calculation is part of `behavior`, and its rounding may not give back more than `slow`.
  return Math.min(largest, 1 / (1 / largest + loss * (speed - SLOW)))
}
