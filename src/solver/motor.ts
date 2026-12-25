// The motor and stops of a mover.

import { FAR, FINEST_MOTOR_TICK } from './constants.ts'
import { slip, slipToMiddle } from './curve.ts'
import { along, letGo, rub } from './hit-part.ts'
import { clamp, dot, lengthOf } from './math.ts'
import { lever, leverAt, seenFromPoint, seenSpeed } from './moving.ts'
import { tellBalls } from './near-movers.ts'
import { gapThere, gapToPart, standAt, standBack } from './shape-touch.ts'
import { surface } from './shapes.ts'
import type { Ball, Mover, Part, SolverWorld } from './world.ts'

/** Further away than this, a ball no longer lies on the part. */
export const LIES_ON = 1e-4
/** In m. A ball farther from the edge to the round tip does not get there in one tick. */
const NEAR_THE_TIP = 0.01
/** A ball that is farther away than this when a tick ends got its last push in it. The judge in testing/watch.ts knows no touch farther away, too. */
const HAS_LEFT = 5e-5

/** Is there a mover that its motor can move? If not, the whole step is one tick. */
export function aMotorWorks(world: SolverWorld): boolean {
  for (const mover of world.awake) {
    if (mover.waiting || mover.drivenByCode) continue
    // A free one or one without stops rests wherever it is.
    if (mover.speed === 0 && (mover.isFree || mover.low === -FAR)) continue
    const wayLeft = mover.on ? mover.position < mover.high : mover.position > mover.low
    if (mover.speed !== 0 || wayLeft) return true
  }
  return false
}

/** Length of the next motor tick: short while a ball lies on a moving part, because that ball feels every change of its speed. */
export function chooseTickLength(world: SolverWorld): number {
  let length = FINEST_MOTOR_TICK
  world.sharesPart = false
  for (const id of world.there) {
    const ball = world.balls[id]!
    if (!ball.active || ball.carrierPart < 0) continue
    const part = world.parts[ball.carrierPart]!
    const gap = gapToPart(world, part, ball, ball.carrierCorner)
    if (!ball.leftCarrier && gap > HAS_LEFT) letGo(ball)
    if (gap > LIES_ON) {
      ball.carrierPart = -1
      continue
    }
    const mover = world.movers[part.mover]!
    if (mover.atStop) continue
    if (surface.toBend > 0 && surface.toBend < NEAR_THE_TIP && leapsOff(ball, mover, part)) length = FINEST_MOTOR_TICK / 2
    if (mover.pushOn > 0 && isOnWithOther(world, part.mover, id)) world.sharesPart = true
  }
  return length
}

/** Has one of the balls before this one the same carrier? */
function isOnWithOther({ balls, parts, there }: SolverWorld, mover: number, ball: number): boolean {
  for (const id of there) {
    if (id === ball) return false
    const { active, carrierPart } = balls[id]!
    if (active && carrierPart >= 0 && parts[carrierPart]!.mover === mover) return true
  }
  return false
}

/**
 * Does a fast ball get over the edge to the round tip in the next tick? Its straight way would end so high above the round end that the motor
 * no longer pushes it, see pushCarried() in step.ts. After half a tick it is a quarter as high.
 */
function leapsOff(ball: Ball, mover: Mover, part: Part): boolean {
  leverAt(mover, ball.x, ball.y, ball.z)
  seenFromPoint(mover, lever.x, lever.y, lever.z, ball.vx, ball.vy, ball.vz)
  const way = lengthOf(seenSpeed.x, seenSpeed.y, seenSpeed.z) * FINEST_MOTOR_TICK
  return way > surface.toBend && way * way > 2 * HAS_LEFT * (ball.radius + part.tipRadius)
}

/** When all motors rest, nobody looks at the ticks any more. A ball that left just before gets its last speed now, not when a flipper moves again. */
export function letGoAtRest(world: SolverWorld): void {
  for (const id of world.there) {
    const ball = world.balls[id]!
    // A ball that lies on a part at rest has nothing to get, so a table at rest costs no search here.
    if (!ball.active || ball.held || ball.carrierPart < 0 || ball.leftCarrier) continue
    if (ball.restX === 0 && ball.restY === 0 && ball.restZ === 0) continue
    const gap = gapToPart(world, world.parts[ball.carrierPart]!, ball, ball.carrierCorner)
    // The part stands still now. So a ball that moves away from it has left, even if it is still very near.
    if (gap > HAS_LEFT || dot(ball.vx, ball.vy, ball.vz, surface.nx, surface.ny, surface.nz) > 0) letGo(ball)
  }
}

/** The motor for the next `time` seconds. */
export function runMotor(world: SolverWorld, moverId: number, time: number): void {
  const mover = world.movers[moverId]!
  mover.atStop = false
  mover.acceleration = 0
  if (mover.drivenByCode) {
    mover.speedToCome = 0
    return
  }
  const force = forceOf(mover)
  if (force * mover.speedToCome < 0) {
    // The motor was switched. What it pushed until now belongs to the balls too, before it pushes the other way.
    const oldForce = mover.on ? mover.pushOff : mover.pushOn
    mover.speed = shareSpeed(world, moverId, mover.speed + mover.speedToCome, oldForce)
    mover.speedToCome = 0
  }
  // First finish the last tick. Then move with the speed in the middle of this tick: that gives the exact way.
  const v = clamp(mover.speed + mover.speedToCome, -mover.maxSpeed, mover.maxSpeed)
  const middle = clamp(v + force * time * 0.5 * mover.inverseInertia, -mover.maxSpeed, mover.maxSpeed)
  mover.speedToCome = clamp(v + force * time * mover.inverseInertia, -mover.maxSpeed, mover.maxSpeed) - middle
  mover.speedTime = world.now + time * 0.5
  mover.acceleration = time > 0 ? (2 * mover.speedToCome) / time : 0
  if ((mover.position >= mover.high && middle >= 0) || (mover.position <= mover.low && middle <= 0)) {
    mover.speed = mover.speedToCome = mover.acceleration = 0
    mover.atStop = true
    if (!mover.isFree) mover.holdImpulse = Math.abs(force) * time
    return
  }
  mover.speed = middle
}

function forceOf(mover: Mover): number {
  return mover.on ? mover.pushOn : mover.pushOff
}

function speedNow(world: SolverWorld, mover: Mover): number {
  return mover.speed + mover.acceleration * (world.now - mover.speedTime)
}

/** The mover reaches one of its stops now. */
export function arriveAtStop(world: SolverWorld, moverId: number): void {
  const mover = world.movers[moverId]!
  mover.position = mover.speed > 0 ? mover.high : mover.low
  const timeLeft = Math.max(0, world.nextMotorTick - world.now)
  // With its coil off, the ball lacks nothing, see `rest` in hit-part.ts. And a light part that turns fast would throw it with its friction, for nothing.
  if (mover.on) shareSpeed(world, moverId, speedNow(world, mover), forceOf(mover))
  mover.speed = mover.speedToCome = mover.acceleration = 0
  tellBalls(world, moverId)
  if (mover.drivenByCode) return
  // Its button was let go on the way: then it turns back at once, not only in the next tick.
  if (forceOf(mover) * (mover.position === mover.high ? 1 : -1) < 0) {
    world.nextMotorTick = world.now
    return
  }
  mover.atStop = true
  if (!mover.isFree) mover.holdImpulse = Math.abs(forceOf(mover)) * timeLeft
}

/**
 * The solver gives a mover the push of a tick up to its middle, and a ball that lies on it goes along with that speed.
 * When the ball gets free, both need the true speed at this moment, or the shot depends on where in a tick that happens.
 * This is a last touch without a bounce: mover and balls share what they have now. Returns the speed of the mover after it.
 */
function shareSpeed(world: SolverWorld, moverId: number, speed: number, force: number): number {
  const mover = world.movers[moverId]!
  const onePush = Math.abs(force) * mover.inverseInertia * FINEST_MOTOR_TICK
  let turning = speed
  let weight = 1
  for (const id of world.there) {
    const ball = world.balls[id]!
    const leverNormal = leverOfBallOn(world, moverId, ball, speed, onePush)
    if (leverNormal === 0) continue
    const heavy = (leverNormal * mover.inverseInertia) / ball.inverseMass
    turning += heavy * dot(ball.vx, ball.vy, ball.vz, surface.nx, surface.ny, surface.nz)
    weight += heavy * leverNormal
  }
  const shared = turning / weight
  for (const id of world.there) {
    const ball = world.balls[id]!
    const leverNormal = leverOfBallOn(world, moverId, ball, speed, onePush)
    if (leverNormal === 0) continue
    const { nx, ny, nz } = surface
    // A ball that rolled until now still rolls. One that slides still does so in the direction of the middle of the tick.
    slip.x = slip.y = slip.z = 0
    if (!ball.rolls) slipToMiddle(mover, ball, ball.radius, mover.speedTime - world.now)
    const turns = ball.rolls ? shared : mover.speed
    const difference = shared * leverNormal - dot(ball.vx, ball.vy, ball.vz, nx, ny, nz)
    ball.vx += difference * nx
    ball.vy += difference * ny
    ball.vz += difference * nz
    const across = (shared - turns) * leverNormal
    along.x = ball.vx - turns * lever.x - slip.x - across * nx
    along.y = ball.vy - turns * lever.y - slip.y - across * ny
    along.z = ball.vz - turns * lever.z - slip.z - across * nz
    const grip = (world.parts[ball.carrierPart]!.friction * ball.grip) / ball.inverseMass
    if (!ball.outline) rub(ball, ball.rolls ? Infinity : grip * difference, ball.radius)
    ball.restX = ball.restY = ball.restZ = ball.carrierSpeed = 0
    ball.search = true
  }
  return shared
}

/** How far the ball moves along the normal when the mover moves by 1. 0 if it does not lie on the mover. Sets `surface`. */
function leverOfBallOn(world: SolverWorld, moverId: number, ball: Ball, speed: number, onePush: number): number {
  if (!ball.active || ball.held || ball.carrierPart < 0 || ball.leftCarrier) return 0
  const part = world.parts[ball.carrierPart]!
  if (part.mover !== moverId) return 0
  const mover = world.movers[moverId]!
  standAt(world, ball, part, ball.carrierCorner)
  const gap = gapThere(world, part, ball)
  const { nx, ny, nz } = surface
  const d = gap + ball.radius
  leverAt(mover, ball.x - nx * d, ball.y - ny * d, ball.z - nz * d)
  standBack(ball)
  if (!surface.onPart || gap > LIES_ON) return 0
  const leverNormal = dot(lever.x, lever.y, lever.z, nx, ny, nz)
  const difference = speed * leverNormal - dot(ball.vx, ball.vy, ball.vz, nx, ny, nz)
  // A larger difference is a real bounce, which must stay.
  const most = 1e-4 + 1.1 * (Math.abs(ball.carrierSpeed) + Math.abs(onePush * leverNormal))
  return Math.abs(difference) > most ? 0 : leverNormal
}
