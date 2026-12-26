// Brings a ball to rest that swings in one place for ever. Without rolling resistance nothing else would stop it,
// and gravity, which acts once in each step, can even keep it going.
// A ball that lies still is never touched, so that a ball on a flipper or at a gate leaves without delay.

import { lengthOf } from './math.ts'
import type { Ball, SolverWorld } from './world.ts'

/** The ball must stay this near, in meters, for this long, in seconds. */
const PLACE = 2e-3
const WATCH_TIME = 0.5
/**
 * A shorter way than this in that time needs no swing: up a slope to the edge of the place, a turn, and down to its other edge are three times PLACE. And
 * the game takes such a ball for still.
 */
const SHORTEST_WAY = 3.1 * PLACE
/** A faster ball was just hit. It must keep its speed. */
const FASTEST = 0.2
/** What is left of the speed after each step. */
const LEFT = 0.9

/**
 * Call it at the end of each step, before the game can push the ball. A push that holds a ball in the air or under a ceiling is a speed at the start of
 * each step, and gravity takes it again: that would look like a swing, and to calm it would take a part of the push.
 */
export function calmSwinging({ stepLength }: SolverWorld, ball: Ball): void {
  if (!ball.active || ball.outline) return
  const speed = lengthOf(ball.vx, ball.vy, ball.vz)
  if (ball.touched) ball.swingsOnIt = true
  ball.swingWay += speed * stepLength
  ball.swingTime += stepLength
  if (lengthOf(ball.x - ball.swingX, ball.y - ball.swingY, ball.z - ball.swingZ) > PLACE) {
    watchAnew(ball)
  } else if (ball.swingTime >= WATCH_TIME) {
    ball.swings = ball.swingsOnIt && ball.swingWay > SHORTEST_WAY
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
  ball.swingsOnIt = false
}
