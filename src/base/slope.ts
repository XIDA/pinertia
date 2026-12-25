// The gravity of a table that leans. Its floor stays level, so the lean is only in the direction of the gravity.
import { no } from './errors.ts'
import { cos, sin } from './math.ts'
import type { Acceleration, Degrees } from './units.ts'

/** Standard gravity is 9.80665 m/s². Two digits are chosen. */
export const EARTH: Acceleration = 9.81

/**
 * The gravity of a table that leans by so many degrees toward the player, for `world.gravity`. A pinball table has about 6.5, and 0 is a level floor.
 * It has the same bits in every browser, which `Math.sin` does not promise.
 */
export function slope(degrees: Degrees): readonly [Acceleration, Acceleration, Acceleration] {
  if (typeof degrees === 'string')
    no('bad-input', 'slope', `it got the text "${degrees}"`, 'give a number without quotes, such as 6.5')
  if (!Number.isFinite(degrees)) no('bad-input', 'slope', `it is ${degrees} degrees`, 'use a normal number, such as 6.5')
  // Not -EARTH * ..., because -0 is no nice answer for a level floor.
  return [0, 0 - EARTH * sin(degrees), 0 - EARTH * cos(degrees)]
}
