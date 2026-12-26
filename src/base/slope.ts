// The gravity of a table that leans. Its floor stays level, so the lean is only in the direction of the gravity.
import { no } from './errors.ts'
import { cos, sin } from './math.ts'
import type { Acceleration, Degrees } from './units.ts'

/** Standard gravity is 9.80665 m/s². Two digits are chosen. */
export const EARTH: Acceleration = 9.81

/**
 * The gravity of a table that leans by so many degrees toward the player, for a 3D world. A pinball table has about 6.5, and 0 is a level floor. In 2D there is no floor on
 * which a ball rolls, so take its second number for a ball that slides, and 5/7 of that for one that rolls: `[0, -0.79]` for 6.5 degrees.
 * It has the same bits in every browser, which `Math.sin` does not promise.
 */
export function slope(degrees: Degrees): readonly [Acceleration, Acceleration, Acceleration] {
  if (typeof degrees === 'string')
    no('bad-input', 'slope', `it got the text "${degrees}"`, 'give a number without quotes, such as 6.5')
  // A larger one has too few digits left for a direction.
  if (!(Math.abs(degrees) <= 1e9)) no('bad-input', 'slope', `it is ${degrees} degrees`, 'use a normal number, such as 6.5')
  // Not -EARTH * ..., because -0 is no nice answer for a level floor.
  return [0, 0 - EARTH * sin(degrees), 0 - EARTH * cos(degrees)]
}
