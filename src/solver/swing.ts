// Brings a ball to rest that swings in one place for ever. Without rolling resistance nothing else would stop it,
// and gravity, which acts once in each step, can even keep it going.
// A ball that lies still is never touched, so that a ball on a flipper or at a gate leaves without delay.

import { lengthOf } from './math.ts'
import type { Ball, SolverWorld } from './world.ts'

/** The ball must stay this near, in meters, for this long, in seconds. */
const PLACE = 2e-3
const WATCH_TIME = 0.5
/** A shorter way than this in that time is not worth the work, and the game takes such a ball for still. */
const SHORTEST_WAY = 5e-3
/** A faster ball was just hit. It must keep its speed. */
const FASTEST = 0.2
/** What is left of the speed after each step. */
const LEFT = 0.9

/** Call it once in each step, before the forces. */
export function calmSwinging({ stepLength, drag }: SolverWorld, ball: Ball): void {
  const speed = lengthOf(ball.vx, ball.vy, ball.vz)
  // So far it comes in this step. Without the drag, a ball that strong air stops would count as one that swings.
  ball.swingWay += (speed * stepLength) / (1 + drag * stepLength)
  ball.swingTime += stepLength
  if (lengthOf(ball.x - ball.swingX, ball.y - ball.swingY, ball.z - ball.swingZ) > PLACE) {
    watchAnew(ball)
  } else if (ball.swingTime >= WATCH_TIME) {
    ball.swings = ball.swingWay > SHORTEST_WAY
    watchFromHere(ball)
  }
  if (!ball.swings || speed > FASTEST) return
  ball.vx *= LEFT
  ball.vy *= LEFT
  ball.vz *= LEFT
  ball.wx *= LEFT
  ball.wy *= LEFT
  ball.wz *= LEFT
}

/** Also call it when the game puts a ball somewhere. Else, the first look would depend on how far that is from where the ball, or nothing, was before. */
export function watchAnew(ball: Ball): void {
  watchFromHere(ball)
  ball.swings = false
}

function watchFromHere(ball: Ball): void {
  ball.swingX = ball.x
  ball.swingY = ball.y
  ball.swingZ = ball.z
  ball.swingWay = 0
  ball.swingTime = 0
}
