// Which movers can a ball meet at all? Each mover has a box, seen from above, that it does not leave in a step, and each ball lists the boxes that
// its way can reach. So a ball looks at the flippers beside it, however many there are.

import type { Ball, Mover, SolverWorld } from './world.ts'

/** In meters: so far a mover can go before all balls list again. Chosen: something that slides or is carried gets a new box every few steps. */
const ROOM = 0.03

const way = { minX: 0, minY: 0, maxX: 0, maxY: 0 }

/**
 * Where can it be in the next `time` seconds, seen from above? Only the game moves the middle of one that turns, or one that slides, and nothing makes
 * them faster in a step.
 */
function findWay(mover: Mover, time: number): void {
  const { midX, midY, halfX, halfY } = mover
  const slides = mover.kind === 'slide'
  const x = mover.ox + midX + (slides ? mover.xx * mover.position : 0)
  const y = mover.oy + midY + (slides ? mover.xy * mover.position : 0)
  const wayX = (slides ? mover.xx * mover.speed : mover.middleVx) * time
  const wayY = (slides ? mover.xy * mover.speed : mover.middleVy) * time
  way.minX = x + Math.min(0, wayX) - halfX
  way.minY = y + Math.min(0, wayY) - halfY
  way.maxX = x + Math.max(0, wayX) + halfX
  way.maxY = y + Math.max(0, wayY) + halfY
}

/** At the start of each step, after the game has set the speeds. */
export function boxMovers(world: SolverWorld): void {
  for (const mover of world.movers) {
    // A sensor has nothing to hit, and an empty box.
    if (mover.parts.length === 0) continue
    findWay(mover, world.stepLength)
    if (way.minX >= mover.minX && way.minY >= mover.minY && way.maxX <= mover.maxX && way.maxY <= mover.maxY) continue
    // One that only turns stays in its box.
    const room = mover.kind === 'turn' && mover.middleVx === 0 && mover.middleVy === 0 ? 0 : ROOM
    mover.minX = way.minX - room
    mover.minY = way.minY - room
    mover.maxX = way.maxX + room
    mover.maxY = way.maxY + room
    world.boxesOfMovers++
  }
}

/** Can no part of this mover touch the ball within `most` seconds? Ask once for all of its parts, and before lookAtMover(). */
export function isOutOfReach(mover: Mover, ball: Ball, most: number): boolean {
  findWay(mover, most)
  const reachX = ball.radius + Math.abs(ball.vx) * most
  const reachY = ball.radius + Math.abs(ball.vy) * most
  return way.minX > ball.x + reachX || way.maxX < ball.x - reachX || way.minY > ball.y + reachY || way.maxY < ball.y - reachY
}

/** The list of the ball. It is made again after a new box of a mover, and after findNearParts() gave the ball another one. */
export function moversNear(world: SolverWorld, ball: Ball): readonly number[] {
  const { nearMovers } = ball
  if (ball.boxesSeen === world.boxesOfMovers) return nearMovers
  ball.boxesSeen = world.boxesOfMovers
  // Not `length = 0`: that gives the room back, and each new list would leave garbage.
  while (nearMovers.length > 0) nearMovers.pop()
  for (let id = 0; id < world.movers.length; id++) {
    const { minX, minY, maxX, maxY } = world.movers[id]!
    if (minX <= ball.nearMaxX && maxX >= ball.nearMinX && minY <= ball.nearMaxY && maxY >= ball.nearMinY) nearMovers.push(id)
  }
  return nearMovers
}

/** Must it look again when a mover has another speed? A held ball has no way, so its list may be of another place. */
export const mayMeetMovers = ({ nearMovers, held, passing }: Ball): boolean => nearMovers.length > 0 || held || passing.length > 0
