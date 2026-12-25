// The motor and stops of a mover.

import { FAR, FINEST_MOTOR_TICK } from './constants.ts'
import { along, rub } from './hit-part.ts'
import { clamp, dot } from './math.ts'
import { lever, leverAt } from './moving.ts'
import { gapThere, gapToPart, standAt, standBack } from './shape-touch.ts'
import { surface } from './shapes.ts'
import type { Ball, Mover, SolverWorld } from './world.ts'

/** Further away than this, a ball no longer lies on the part. */
const LIES_ON = 1e-4
/** A mover that hardly pushes the ball touches it only in some of the ticks. In between, the ball stays closer than this. */
const TOUCHES_AGAIN = 5e-6

/** Is there a mover that its motor can move? If not, the whole step is one tick. */
export function aMotorWorks(world: SolverWorld): boolean {
  for (const mover of world.movers) {
    if (mover.waiting || mover.drivenByCode) continue
    // With a brake or without stops, it rests wherever it is.
    if (mover.speed === 0 && (mover.brake > 0 || mover.low === -FAR)) continue
    const wayLeft = mover.on ? mover.position < mover.high : mover.position > mover.low
    if (mover.speed !== 0 || wayLeft) return true
  }
  return false
}

/** Length of the next motor tick: short while a ball lies on a moving part, because that ball feels every change of its speed. */
export function chooseTickLength(world: SolverWorld): number {
  let length = world.motorTick
  for (const id of world.there) {
    const ball = world.balls[id]!
    if (!ball.active || ball.carrierPart < 0) continue
    const part = world.parts[ball.carrierPart]!
    const gap = gapToPart(world, part, ball, ball.carrierCorner)
    const hadTouch = world.time + world.now - ball.touchTime < 1.01 * FINEST_MOTOR_TICK
    if (gap > TOUCHES_AGAIN && !hadTouch && !ball.leftCarrier) letGo(ball)
    if (gap > LIES_ON) {
      ball.carrierPart = -1
      continue
    }
    if (!world.movers[part.mover]!.atStop) length = Math.min(world.motorTick, FINEST_MOTOR_TICK)
  }
  return length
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
    if (gap > TOUCHES_AGAIN || dot(ball.vx, ball.vy, ball.vz, surface.nx, surface.ny, surface.nz) > 0) letGo(ball)
  }
}

/**
 * A ball that got no touch in a whole tick has left the mover, for example over the round tip, and nothing pushed it after its last touch.
 * That touch gave it the speed of the middle of the tick. Now it gets the true speed of that moment.
 */
function letGo(ball: Ball): void {
  ball.leftCarrier = true
  ball.vx += ball.restX
  ball.vy += ball.restY
  ball.vz += ball.restZ
  ball.search = true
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
    if (mover.brake === 0) mover.holdImpulse = Math.abs(force) * time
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
  if (!mover.drivenByCode) shareSpeed(world, moverId, speedNow(world, mover), forceOf(mover))
  mover.speed = mover.speedToCome = mover.acceleration = 0
  if (!mover.drivenByCode) {
    mover.atStop = true
    if (mover.brake === 0) mover.holdImpulse = Math.abs(forceOf(mover)) * timeLeft
  }
  world.moversChanged = true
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
    const difference = shared * leverNormal - dot(ball.vx, ball.vy, ball.vz, nx, ny, nz)
    ball.vx += difference * nx
    ball.vy += difference * ny
    ball.vz += difference * nz
    along.x = ball.vx - shared * lever.x
    along.y = ball.vy - shared * lever.y
    along.z = ball.vz - shared * lever.z
    const grip = (world.parts[ball.carrierPart]!.friction * ball.grip) / ball.inverseMass
    // A ball that rolled until now still rolls.
    if (!ball.outline) rub(ball, ball.rolls ? Infinity : grip * difference, ball.radius)
    ball.restX = ball.restY = ball.restZ = 0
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
  const most = 1e-4 + 1.1 * (ball.carrierSpeed + Math.abs(onePush * leverNormal))
  return Math.abs(difference) > most ? 0 : leverNormal
}
