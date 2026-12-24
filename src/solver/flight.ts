// The ball for which contact-time.ts looks ahead, and whether that search ended.

import type { Ball } from './world.ts'

/** True after a search that ran out of rounds. Its time is safe, but it is no contact: move there and search again. */
export const search = { gaveUp: false }

/**
 * What timeToPart() looks at: a ball at (x, y, z) that flies straight on with this speed, for `most` seconds.
 * limit: slower into a surface than this counts as resting. Set it once for all parts, instead of giving ten numbers to each function:
 * Chrome and Node make a new object of almost every fraction that is given to a function.
 */
export const flight = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, radius: 0, most: 0, limit: 0 }

export function lookAlong(ball: Ball, vx: number, vy: number, vz: number, most: number, limit: number): void {
  flight.x = ball.x
  flight.y = ball.y
  flight.z = ball.z
  flight.vx = vx
  flight.vy = vy
  flight.vz = vz
  flight.radius = ball.radius
  flight.most = most
  flight.limit = limit
}
