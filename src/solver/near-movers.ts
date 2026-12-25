// Which movers can a ball meet at all? Each mover has a box, seen from above, that it does not leave in a step, and each ball lists the boxes that
// its way can reach. So a ball looks at the flippers beside it, however many there are.

import { FAR } from './constants.ts'
import { empty } from './math.ts'
import type { Ball, Mover, SolverWorld } from './world.ts'

/** In meters: so far a mover can go before all balls list again. Chosen: something that slides or is carried gets a new box every few steps. */
const ROOM = 0.03

/**
 * At the start of each step, after the game has set the speeds. Only the game moves the middle of a mover that turns, or one that slides, and nothing
 * makes them faster in a step.
 */
export function boxMovers(world: SolverWorld): void {
  for (const mover of world.movers) {
    const { kind, xx, xy, middleVx, middleVy } = mover
    const turnsOnly = kind === 'turn' && middleVx === 0 && middleVy === 0
    // A sensor has nothing to hit, and an empty box. One that only turns keeps its box, until a jump or a load empties it.
    if (mover.parts.length === 0 || (turnsOnly && mover.maxX > -FAR)) continue
    const position = kind === 'slide' ? mover.position : 0
    const speed = kind === 'slide' ? mover.speed : 0
    const wayX = ((middleVx + xx * speed) * world.stepLength) / 2
    const wayY = ((middleVy + xy * speed) * world.stepLength) / 2
    const x = mover.ox + mover.midX + xx * position + wayX
    const y = mover.oy + mover.midY + xy * position + wayY
    const reachX = mover.halfX + Math.abs(wayX)
    const reachY = mover.halfY + Math.abs(wayY)
    if (x - reachX >= mover.minX && y - reachY >= mover.minY && x + reachX <= mover.maxX && y + reachY <= mover.maxY) continue
    const room = turnsOnly ? 0 : ROOM
    mover.minX = x - reachX - room
    mover.minY = y - reachY - room
    mover.maxX = x + reachX + room
    mover.maxY = y + reachY + room
    world.boxesOfMovers++
  }
}

/** Can no part of this mover touch the ball within `most` seconds? Ask once for all of its parts, and before lookAtMover(). */
export const isOutOfReach = ({ minX, minY, maxX, maxY }: Mover, { x, y, vx, vy, radius }: Ball, most: number): boolean =>
  Math.max(minX - x, x - maxX) > radius + Math.abs(vx) * most || Math.max(minY - y, y - maxY) > radius + Math.abs(vy) * most

/** Makes the list of the ball again: after a new box of a mover, and after findNearParts() gave the ball another one. */
export function listMovers(world: SolverWorld, ball: Ball): void {
  const { nearMovers } = ball
  ball.boxesSeen = world.boxesOfMovers
  empty(nearMovers)
  for (let id = 0; id < world.movers.length; id++) {
    const { minX, minY, maxX, maxY } = world.movers[id]!
    if (minX <= ball.nearMaxX && maxX >= ball.nearMinX && minY <= ball.nearMaxY && maxY >= ball.nearMinY) nearMovers.push(id)
  }
}
