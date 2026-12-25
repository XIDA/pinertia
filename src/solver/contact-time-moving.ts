// When does a ball touch a part that moves? Both move at a steady speed until the next motor tick.
// Turning bends the way of the part, so its surface may come closer faster and faster.
// The search goes in steps that are safe even then, see timeToClose().

import { FAR, TOUCH } from './constants.ts'
import { DEEPEST_REST, LEAST_WAY_BESIDE, NO_CONTACT, pressLimitAt, SHORTER_LEAP, timeToClose } from './contact-time.ts'
import { search } from './flight.ts'
import { lengthOf } from './math.ts'
import { distanceToCarried, intoMover, lever, leverAt, roundnessThere, seen } from './moving.ts'
import { alongZ, surface } from './shapes.ts'
import type { Ball, Mover, Part, SolverWorld } from './world.ts'

const ROUNDS = 200
const LEAST_WAY = 1e-6
/** Keeps a division away from zero when nothing moves. */
const TINY_SPEED = 1e-9

/** Time until the ball touches this carried part, or NO_CONTACT if not within `most` seconds. */
export function timeToCarried(world: SolverWorld, part: Part, ball: Ball, most: number): number {
  const mover = world.movers[part.mover]!
  const moverSpeed = mover.waiting ? 0 : mover.speed
  // Seen from the middle of the mover, the part only turns, and the ball flies straight.
  const vx = ball.vx - (mover.waiting ? 0 : mover.middleVx)
  const vy = ball.vy - (mover.waiting ? 0 : mover.middleVy)
  const { vz } = ball
  if (mover.kind === 'turn' && staysOffLayer(part, mover, ball, vx, vy, vz, most)) return NO_CONTACT
  const ballSpeed = lengthOf(vx, vy, vz)
  const turnSpeed = Math.abs(moverSpeed)
  const away = awayFromAxis(mover, ball)

  const bendingOfTurn = bendingLimit(mover, away, ballSpeed, turnSpeed, most)
  const approachLimit = fastestApproach(mover, away, ballSpeed, turnSpeed, most) + TINY_SPEED
  const leastTime = LEAST_WAY / approachLimit
  const hollow = part.curved && part.side !== 'solid' && part.side !== 'outside'

  // A ball that lies in one bend of a road rolls into the next one just as deep. Everything else it touches only from outside.
  const deepest = part.halfAngle > 0 ? 2 * DEEPEST_REST : 0

  // In a round road that is hardly wider than the ball, a longer leap would go over the whole next bend.
  const space = part.halfAngle > 0 && hollow && part.kind === 'cylinder' ? part.radius - ball.radius : 1
  let leap = Math.max(LEAST_WAY, Math.min(LEAST_WAY_BESIDE, space / 4)) / approachLimit
  let leapt = 0
  let t = 0
  let isAsked = part.kind !== 'flipper'
  for (let round = 0; round < ROUNDS; round++) {
    const x = ball.x + vx * t
    const y = ball.y + vy * t
    const z = ball.z + vz * t
    const position = mover.position + moverSpeed * t
    const d = distanceToCarried(part, mover, position, x, y, z)
    const { nx, ny, nz } = surface
    const gap = d - ball.radius
    if (surface.onPart && gap < -LEAST_WAY && leapt > leastTime) {
      t -= leapt
      leap *= SHORTER_LEAP
      leapt = 0
      continue
    }
    leapt = 0
    leverAt(mover, x - nx * d, y - ny * d, z - nz * d)
    const v = (vx - moverSpeed * lever.x) * nx + (vy - moverSpeed * lever.y) * ny + (vz - moverSpeed * lever.z) * nz
    let bending = bendingOfTurn
    let longest = FAR
    if (hollow) {
      // Without this, a ball can get through a round wall that moves.
      const roundness = roundnessThere(part)
      bending = bendingOfTurn + (2 * approachLimit * approachLimit) / roundness
      longest = roundness / (2 * approachLimit)
    }
    if (!surface.onPart && gap < LEAST_WAY_BESIDE) {
      let forward = (-gap - deepest) / approachLimit
      if (forward < leap) forward = leapt = Math.min(leap, most - t)
      t += forward
      if (t > most || forward <= 0) return NO_CONTACT
      continue
    }
    const pressLimit = pressLimitAt(gap, ball.pressLimit)
    if (gap <= TOUCH && v < -pressLimit) return t
    if (bending === 0 && v >= -pressLimit) return NO_CONTACT
    const room = gap > 0 ? gap : 0
    // It lies on the bar and is pressed on it, so each round from here goes on by the least time only. This must not hide that the search gives up.
    if (!isAsked && room === 0 && v < 0 && round + (most - t) / leastTime < ROUNDS - 2) {
      isAsked = true
      if (onlyRests(part, mover, ball, { t, most, v, gap, bending, least: 4 * leastTime })) return NO_CONTACT
    }
    let forward = bending === 0 ? room / -v : timeToClose(room, v, bending)
    if (forward > longest) forward = Math.max(longest, room / approachLimit)
    t += Math.max(forward, leastTime)
    if (t > most) return NO_CONTACT
  }
  search.gaveUp = true
  return t
}

/**
 * Does a ball that touches this bar at `t` surely stay slower into it than what counts as resting, until `most`? Its speed into a bar grows by at
 * most `bending` in each second, so a look is good for the time that it needs to the limit. Half of it leaves room for rounding. False: not sure.
 */
function onlyRests(part: Part, mover: Mover, ball: Ball, from: Resting): boolean {
  const { most, bending } = from
  const moverSpeed = mover.waiting ? 0 : mover.speed
  const vx = ball.vx - (mover.waiting ? 0 : mover.middleVx)
  const vy = ball.vy - (mover.waiting ? 0 : mover.middleVy)
  // Deeper in the bar, less counts as resting. It cannot sink further than this while it rests.
  const limit = pressLimitAt(from.gap - ball.pressLimit * (most - from.t), ball.pressLimit)
  let { t, v } = from
  for (;;) {
    const forward = (v + limit) / (2 * bending)
    if (t + forward > most) return true
    if (forward < from.least) return false
    t += forward
    const x = ball.x + vx * t
    const y = ball.y + vy * t
    const z = ball.z + ball.vz * t
    const d = distanceToCarried(part, mover, mover.position + moverSpeed * t, x, y, z)
    const { nx, ny, nz } = surface
    leverAt(mover, x - nx * d, y - ny * d, z - nz * d)
    v = (vx - moverSpeed * lever.x) * nx + (vy - moverSpeed * lever.y) * ny + (ball.vz - moverSpeed * lever.z) * nz
  }
}

/** Where onlyRests() begins. least: a look that is good for less time is not worth it. */
interface Resting {
  t: number
  most: number
  v: number
  gap: number
  bending: number
  least: number
}

/**
 * A part that turns never leaves its layer across the axis of the mover, and a ball that flies straight comes closer to that layer evenly. So
 * this answer is exact where the search below is only careful: it knows that a turn can bend a surface toward the ball, but not that the top
 * of a disc does not. A ball that rolled on such a disc needed one contact for each 0.2 mm of its way.
 */
function staysOffLayer(part: Part, mover: Mover, ball: Ball, vx: number, vy: number, vz: number, most: number): boolean {
  const height = alongZ(mover, ball.x - mover.ox, ball.y - mover.oy, ball.z - mover.oz)
  const isAbove = height > part.layerHigh
  if (!isAbove && height >= part.layerLow) return false
  const gap = (isAbove ? height - part.layerHigh : part.layerLow - height) - ball.radius
  if (gap < -DEEPEST_REST) return false
  const up = alongZ(mover, vx, vy, vz)
  const v = isAbove ? up : -up
  return v >= -pressLimitAt(gap, ball.pressLimit) || gap + v * most > TOUCH
}

/** Can no part of this mover touch the ball within `most` seconds? Ask once for all of its parts: most movers are far away, and this saves time. */
export function isOutOfReach(mover: Mover, ball: Ball, most: number): boolean {
  const dx = ball.x - mover.ox
  const dy = ball.y - mover.oy
  const dz = ball.z - mover.oz
  // The way along the three axes together is never shorter than the real way, and needs no root.
  let reach = mover.reach + ball.radius + (Math.abs(ball.vx) + Math.abs(ball.vy) + Math.abs(ball.vz)) * most
  if (mover.kind === 'slide') reach += Math.abs(mover.position) + Math.abs(mover.speed) * most
  else reach += (Math.abs(mover.middleVx) + Math.abs(mover.middleVy)) * most
  return dx * dx + dy * dy + dz * dz > reach * reach
}

/** What the ball can reach on a mover, seen from it: a box around its middle now. Set by lookAtMover(). */
const near = { x: 0, y: 0, z: 0, reach: 0 }

/** Call it before isApart(), for a mover that is not out of reach. */
export function lookAtMover(mover: Mover, ball: Ball, most: number): void {
  intoMover(mover, mover.position, ball.x, ball.y, ball.z)
  near.x = seen.x
  near.y = seen.y
  near.z = seen.z
  const { vx, vy, vz } = ball
  const moves = mover.waiting ? 0 : 1
  const away = awayFromAxis(mover, ball)
  const ballSpeed = lengthOf(vx - moves * mover.middleVx, vy - moves * mover.middleVy, vz)
  const approach = fastestApproach(mover, away, ballSpeed, moves * Math.abs(mover.speed), most)
  near.reach = ball.radius + approach * most * 1.000001 + 1e-6
}

/**
 * Can this part surely not touch the ball that lookAtMover() saw? Only for parts whose distance is that of the part itself: the search takes the
 * wall of a round part for a full one, and can stop there to look again.
 */
export function isApart(part: Part): boolean {
  if (part.kind !== 'triangle' && part.kind !== 'flipper') return false
  const { x, y, z, reach } = near
  return (
    part.minX > x + reach ||
    part.maxX < x - reach ||
    part.minY > y + reach ||
    part.maxY < y - reach ||
    part.minZ > z + reach ||
    part.maxZ < z - reach
  )
}

/** Only this far does a turn carry. The height along the axis does not count, so a high flipper plays like a low one, to the last bit. */
function awayFromAxis(mover: Mover, ball: Ball): number {
  const dx = ball.x - mover.ox
  const dy = ball.y - mover.oy
  const dz = ball.z - mover.oz
  const height = alongZ(mover, dx, dy, dz)
  return lengthOf(dx - height * mover.zx, dy - height * mover.zy, dz - height * mover.zz)
}

/**
 * No distance between the ball and a point of the mover can shrink faster than this: it is the speed of the ball, seen from the mover.
 * Every shape on the mover stands still there, so its distance changes at most as fast.
 */
function fastestApproach(mover: Mover, away: number, ballSpeed: number, turnSpeed: number, most: number): number {
  if (mover.kind === 'slide') return ballSpeed + turnSpeed
  return ballSpeed + turnSpeed * (away + ballSpeed * most)
}

/** The most that turning can speed up the approach, in meters per second for each second. */
function bendingLimit(mover: Mover, away: number, ballSpeed: number, turnSpeed: number, most: number): number {
  if (mover.kind === 'slide') return 0
  return turnSpeed * (2 * ballSpeed + turnSpeed * (away + ballSpeed * most))
}
