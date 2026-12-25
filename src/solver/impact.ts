// How fast does a ball leave after an impact? The same rule for parts and balls.

import { shareAt } from '../base/rubber.ts'
import { FINEST_MOTOR_TICK } from './constants.ts'
import { lengthOf } from './math.ts'
import type { Ball, Mover, SolverWorld } from './world.ts'

/** So much more than the push of a step gives counts as rest, or rounding would let a thing at rest bounce. */
const ROOM_FOR_ROUNDING = 1.1

/** Did the last hit bounce, or did the ball only lie on something? */
export const impact = { bounced: false }

/**
 * Inside of a step, a ball has the speed of its middle, and a motor tick works in the same way. So the speed that the solver
 * holds is not the true speed at this moment. Add this to get the true one.
 * pull: gravity along the normal. motorPart: what the motor of the other side still adds.
 */
export function correctionNow(world: SolverWorld, pull: number, motorPart: number): number {
  return pull * (world.now - world.stepLength * 0.5) + motorPart
}

/**
 * Up to this speed, two things only lie on each other. `pressed`: the most speed that the push of a step gives toward the other thing. A thing
 * at rest arrives with that much in each step (M. Mueller and others, "Detailed Rigid Body Simulation with Extended Position Based Dynamics", 2020).
 */
export function restSpeedOf(world: SolverWorld, pressed: number): number {
  return Math.max(world.noBounceSpeed, pressed * ROOM_FOR_ROUNDING)
}

/**
 * The same for a part. The whole push counts, not only what goes toward this part: in a corner, the other wall turns the rest toward it.
 * pull: the push along the normal. The correction already took half of it.
 */
export function restSpeedAt(world: SolverWorld, ball: Ball, pull: number): number {
  return restSpeedOf(world, lengthOf(ball.pushedX, ball.pushedY, ball.pushedZ) - Math.max(0, -pull) * 0.5 * world.stepLength)
}

/**
 * So much more for a ball that lies on a flipper: it arrives at another part with what the coil gives both in one motor tick. Without this, a ball
 * that a flipper pins to a wall would hum. Only where it already was in the last step: the game hears the first touch.
 */
export function pressedAt(world: SolverWorld, ballId: number, ball: Ball, partId: number): number {
  if (ball.carrierPart < 0 || ball.carrierPart === partId || ball.leftCarrier) return 0
  const mover = world.movers[world.parts[ball.carrierPart]!.mover]!
  if (mover.speedToCome === 0) return 0
  if (!wasThere(world, ballId, partId)) return 0
  const x = ball.x - mover.ox
  const y = ball.y - mover.oy
  const z = ball.z - mover.oz
  const far = lengthOf(mover.zy * z - mover.zz * y, mover.zz * x - mover.zx * z, mover.zx * y - mover.zy * x)
  return (2 * Math.abs(mover.speedToCome) * far * ball.inverseMass) / (ball.inverseMass + far * far * mover.inverseInertia)
}

function wasThere(world: SolverWorld, ballId: number, partId: number): boolean {
  for (let one = world.balls[ballId]!.firstContact; one; one = one.nextOfBall) if (one.isOld && one.part === partId) return true
  return false
}

/** So much more for a mover that gravity pulls: it arrives with its own push, too. */
export const pulledAt = (mover: Mover, leverNormal: number): number => Math.abs(mover.pulled * leverNormal)

/**
 * How far the correction can be wrong at a mover: the ball got the speed of the last motor tick, not the speed at this moment.
 * A press can cut this tick short, but the last one had its full length. A light flipper falls back from a ball that lies on it, and may touch it only
 * in the next tick. The speed of a ball that comes through the air is exact, but a bounce that is over long before the tick ends would come out wrong.
 */
export function loosenessAt(mover: Mover, leverNormal: number, isCarried: boolean): number {
  const lastTick = 0.5 * mover.acceleration * FINEST_MOTOR_TICK
  return (isCarried ? 3 : 1.1) * Math.abs(leverNormal) * Math.max(Math.abs(mover.speedToCome), Math.abs(lastTick))
}

/**
 * The speed of a hit that the game hears. A part that carries the ball gets faster with each motor tick and touches it again each time.
 * That is no hit, and neither is a ball that lies there under a strong push. restSpeed: see restSpeedAt().
 */
export function speedToReport(
  world: SolverWorld,
  speed: number,
  isCarried: boolean,
  looseness: number,
  restSpeed: number,
): number {
  if (speed > world.noBounceSpeed && speed <= restSpeed) return 0
  return isCarried && speed <= looseness ? 0 : speed
}

/**
 * Outgoing speed along the normal, as the solver holds it.
 * incoming: speed along the normal, below 0. correction: see correctionNow().
 * loss: rubber gives back less of a fast hit, see Part.
 * restSpeed: see restSpeedAt().
 * looseness: how far the correction can be wrong. Slow contacts must not bounce by it.
 */
export function bouncedSpeed(
  restSpeed: number,
  incoming: number,
  correction: number,
  bounce: number,
  loss: number,
  /** The `bounce` of the ball itself, or of both. */
  share: number,
  looseness: number,
): number {
  const trueSpeed = incoming + correction
  impact.bounced = -trueSpeed > restSpeed + looseness
  if (!impact.bounced) return 0
  return Math.max(0, -(shareAt(bounce, loss, -trueSpeed) * share) * trueSpeed - correction)
}
