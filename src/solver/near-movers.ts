// Which movers can a ball meet at all? Each mover has a box, seen from above, that it does not leave in a step, and each ball lists the boxes that
// its way can reach. So a ball looks at the flippers beside it, however many there are.

import { angle, empty, sinCos } from './math.ts'
import type { Ball, Mover, Part, SolverWorld } from './world.ts'

/** In meters: so far a mover can go before all balls list again. Chosen: something that slides or is carried gets a new box every few steps. */
export const ROOM = 0.03

/**
 * At the start of each step, after the game has set the speeds. Only the game moves the middle of a mover that turns, or one that slides, and nothing
 * makes them faster in a step.
 */
export function boxMovers(world: SolverWorld): void {
  for (const mover of world.awake) {
    // What a motor moves only turns.
    if (mover.drivenByCode) boxMover(world, mover, ROOM)
  }
}

/** Gives it a new box, with so much `room` around it, if it can leave its old one by more than `spare` in so many seconds. */
export function boxMover(world: SolverWorld, mover: Mover, room: number, time = world.stepLength, spare = 0): void {
  // A sensor has nothing to hit, and an empty box.
  if (mover.parts.length === 0) return
  const { kind, xx, xy, middleVx, middleVy } = mover
  const position = kind === 'slide' ? mover.position : 0
  const speed = kind === 'slide' ? mover.speed : 0
  const wayX = ((middleVx + xx * speed) * time) / 2
  const wayY = ((middleVy + xy * speed) * time) / 2
  const x = mover.ox + mover.midX + xx * position + wayX
  const y = mover.oy + mover.midY + xy * position + wayY
  const reachX = mover.halfX + Math.abs(wayX) - spare
  const reachY = mover.halfY + Math.abs(wayY) - spare
  if (x - reachX >= mover.minX && y - reachY >= mover.minY && x + reachX <= mover.maxX && y + reachY <= mover.maxY) return
  const wide = room + spare
  mover.minX = x - reachX - wide
  mover.minY = y - reachY - wide
  mover.maxX = x + reachX + wide
  mover.maxY = y + reachY + wide
  world.boxesOfMovers++
}

/** More than rounding can move a corner, in meters. */
export const SPARE = 1e-6

/**
 * A box around the parts of a mover from now until the next motor tick. The one above holds all places of a flipper, and that of something carried has
 * much room. Most balls beside a mover are out of this one, and need not ask its parts.
 */
export function tighten({ now, nextMotorTick }: SolverWorld, mover: Mover): void {
  const { position, xx, xy, yx, yy, zx, zy, tight } = mover
  const [x, y, z] = mover.own
  const slides = mover.kind === 'slide'
  sinCos(slides ? 0 : position)
  const { cos, sin } = angle
  // Its axes at this angle, seen from above.
  const ax = xx * cos + yx * sin
  const ay = xy * cos + yy * sin
  const bx = yx * cos - xx * sin
  const by = yy * cos - xy * sin
  const along = slides ? x.middle + position : x.middle
  // No corner is farther from the axis than this.
  const lever = slides ? 1 : Math.abs(x.middle) + x.half + Math.abs(y.middle) + y.half
  const goes =
    (Math.abs(mover.speed) * lever + Math.abs(mover.middleVx) + Math.abs(mover.middleVy)) * (nextMotorTick - now) + SPARE
  tight.x = mover.ox + ax * along + bx * y.middle + zx * z.middle
  tight.y = mover.oy + ay * along + by * y.middle + zy * z.middle
  tight.halfX = Math.abs(ax) * x.half + Math.abs(bx) * y.half + Math.abs(zx) * z.half + goes
  tight.halfY = Math.abs(ay) * x.half + Math.abs(by) * y.half + Math.abs(zy) * z.half + goes
  tight.isRight = true
}

/** The steps look at this mover from now on. Only this puts one into `awake`. driveSolids() takes out what stands still again, and Solids.remove() what is gone. */
export function wakeMover({ awake, movers }: SolverWorld, id: number): void {
  let place = awake.length
  while (place > 0 && awake[place - 1]!.id > id) place--
  const mover = movers[id]!
  mover.id = id
  if (awake[place - 1] !== mover) awake.splice(place, 0, mover)
}

/**
 * All balls near this mover look for the carried parts again, but only if it has another speed than `before`: those that lie on a large thing that
 * turns touch it many times in each step, and it does not get slower.
 */
export function tellBalls({ there, balls, movers }: SolverWorld, id: number, before = NaN): void {
  if (movers[id]!.speed === before) return
  movers[id]!.tight.isRight = false
  for (const one of there) {
    const ball = balls[one]!
    // A held ball has no way, so its list may be of another place.
    if (ball.held || ball.nearMovers.includes(id)) ball.searchCarried = true
  }
}

/** Can this fixed part, or no part of this mover, touch the ball within `most` seconds? Ask once for all of its parts, and before lookAtMover(). */
export const isOutOfReach = ({ minX, minY, maxX, maxY }: Mover | Part, { x, y, vx, vy, radius }: Ball, most: number): boolean =>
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
