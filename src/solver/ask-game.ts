// A part can ask the game at the exact moment of a hit: bounce as always, leave with a certain speed, or let the ball through.
// A ball that may pass is free of all parts with the same owner until it has left all of them.

import { no } from '../base/errors.ts'
import { isInside } from '../base/math.ts'
import { FAR } from './constants.ts'
import { impact } from './impact.ts'
import { lengthOf } from './math.ts'
import { distanceNow, lever, leverAt } from './moving.ts'
import { surface } from './shapes.ts'
import { toBody } from './shape-time.ts'
import { meeting } from './shape-touch.ts'
import type { Area, Ball, Part, SolverWorld } from './world.ts'

/** Answers of SolverWorld.onHit. Any number from 0 on is the exact speed with which the ball leaves. */
export const NORMAL_BOUNCE = -1
export const PASS = -2

/** So far away from a part, a ball has left it. */
const HAS_LEFT = 1e-4
/** The search for the moment when a ball leaves a part goes on at least so far. Pieces that are closer together count as one. */
const SHORTEST_LOOK = 1e-4
const NO_PARTS: readonly Part[] = []

/**
 * Asks the game. speed: true speed toward the surface. After PASS, the ball is free already. The game may ask the solver something meanwhile,
 * or even step another world, and that writes into what all files of the solver share. So what belongs to this hit is put back.
 */
export function askGame(world: SolverWorld, ballId: number, partId: number, speed: number): number {
  const { nx, ny, nz, bend } = surface
  const { x, y, z } = lever
  const answer = world.onHit(partId, ballId, Math.max(0, speed), nx, ny, nz, world.time + world.now)
  surface.nx = nx
  surface.ny = ny
  surface.nz = nz
  surface.bend = bend
  lever.x = x
  lever.y = y
  lever.z = z
  impact.bounced = false
  if (answer >= 0) return answer
  if (answer === NORMAL_BOUNCE) return NORMAL_BOUNCE
  if (answer !== PASS)
    no('bad-answer', `Part ${partId}`, `onHit answered ${answer}`, 'answer -1 (normal bounce), -2 (pass), or a speed from 0 on')
  letPass(world.balls[ballId]!, world.parts[partId]!.owner)
  return PASS
}

/** The same when two of the balls meet and one of them is a shape. After PASS, the caller lets the ball through. */
export function askMeeting(world: SolverWorld, firstId: number, secondId: number, speed: number): number {
  const { nx, ny, nz } = meeting
  const answer = world.onMeet(firstId, secondId, speed)
  meeting.nx = nx
  meeting.ny = ny
  meeting.nz = nz
  impact.bounced = false
  return answer
}

/** From now on, the ball is free of this owner until it has left it. */
export function letPass(ball: Ball, owner: number): void {
  if (!ball.passing.includes(owner)) ball.passing.push(owner)
  ball.search = true
}

export function mayPass(ball: Ball, part: Part): boolean {
  return ball.passing.length > 0 && ball.passing.includes(part.owner)
}

/** Can this ball or shape hit the part? */
export function stops(ball: Ball, part: Part): boolean {
  if (part.role === 'solid') return !mayPass(ball, part)
  return part.role === 'fence' && ball.outline !== null && ball.outline.owner === part.owner
}

/**
 * A ball that has left every part of an owner can hit them again, from that moment on. A fast ball that comes back in the same step
 * must find the gate closed. So this also says when the ball has to look again: when it leaves the next owner on its way.
 */
export function endPassing(world: SolverWorld, ball: Ball): void {
  let kept = 0
  let passTime = FAR
  for (const owner of ball.passing) {
    if (wayToLeave(world, owner, ball, 0) <= 0) {
      ball.search = true
      continue
    }
    ball.passing[kept++] = owner
    passTime = Math.min(passTime, world.now + timeToLeave(world, owner, ball))
  }
  ball.passing.length = kept
  ball.passTime = passTime
}

/** When does the ball leave this owner, if it flies on like now? FAR if not before the next motor tick, because then all is looked at again. */
function timeToLeave(world: SolverWorld, owner: number, ball: Ball): number {
  const timeLeft = world.nextMotorTick - world.now
  const own = ball.held ? 0 : lengthOf(ball.vx, ball.vy, ball.vz)
  const speed = own + fastestPart(world, owner, ball, own * timeLeft)
  for (let time = 0; speed * timeLeft > 0;) {
    const way = wayToLeave(world, owner, ball, time)
    if (way <= 0) return time
    const next = time + Math.max(way, SHORTEST_LOOK) / speed
    // Not only `next >= timeLeft`: a ball can be so fast that this goes no farther, or is no number.
    if (!(next > time && next < timeLeft)) break
    time = next
  }
  return FAR
}

/** No point that the ball can touch on its next `way` moves faster with a part of this owner. A turning part is faster farther out. */
function fastestPart(world: SolverWorld, owner: number, ball: Ball, way: number): number {
  let fastest = 0
  for (const part of world.partsOf[owner] ?? NO_PARTS) {
    if (part.mover < 0) continue
    const mover = world.movers[part.mover]!
    if (mover.waiting) continue
    leverAt(mover, ball.x, ball.y, ball.z)
    const reach = lengthOf(lever.x, lever.y, lever.z) + (mover.kind === 'slide' ? 0 : ball.radius + way)
    fastest = Math.max(fastest, Math.abs(mover.speed) * reach + lengthOf(mover.middleVx, mover.middleVy, 0))
  }
  for (const other of world.balls) {
    if (other.outline?.owner === owner && !other.held) fastest = Math.max(fastest, lengthOf(other.vx, other.vy, 0))
  }
  return fastest
}

/**
 * The ball is still in or at the parts of this owner after `time`, and must go at least so far to leave them. 0: it has left them.
 * Also between the two sides of a round wall, or inside of a filled solid, it has not.
 */
function wayToLeave(world: SolverWorld, owner: number, ball: Ball, time: number): number {
  const flown = ball.held ? 0 : time
  const x = ball.x + ball.vx * flown
  const y = ball.y + ball.vy * flown
  const z = ball.z + ball.vz * flown
  let way = 0
  let asked: Area | null = null
  for (const part of world.partsOf[owner] ?? NO_PARTS) {
    if (part.role !== 'solid') continue
    const { side, filled } = part
    // A round wall is made of two parts, its inner and its outer side. Each one only sees balls on its own side.
    // As 'solid', it sees both: above 0 is farther from the axis than this side.
    if (part.kind === 'cylinder') part.side = 'solid'
    const d = distanceAfter(world, part, x, y, z, time)
    part.side = side
    if (!surface.onPart) continue
    // The outer side alone knows the whole wall. An owner may have several round walls, and the space between two of them is free.
    if (side === 'outside' && d < 0 && d > part.innerRadius - part.radius) way = Math.max(way, ball.radius)
    // Its sides follow each other, and all of them have the same area. To ask for each side would cost the square of the corners.
    if (filled !== null && filled !== asked && isInFilled(world, part, filled, x, y, z, time)) way = Math.max(way, ball.radius)
    asked = filled
    const away = part.kind === 'cylinder' && side !== 'solid' ? Math.abs(d) : d
    way = Math.max(way, ball.radius + HAS_LEFT - away)
  }
  for (const other of world.balls) {
    if (other === ball || other.outline?.owner !== owner || !other.active) continue
    const moves = other.held ? 0 : time
    way = Math.max(way, ball.radius + HAS_LEFT - toBody(other, x - other.vx * moves, y - other.vy * moves, z))
  }
  return way
}

/** Is this place in the area of a filled solid after `time`? Such a solid stands still or slides, so its area never turns. */
function isInFilled(world: SolverWorld, part: Part, area: Area, x: number, y: number, z: number, time: number): boolean {
  if (z < area.low || z > area.high) return false
  if (part.mover < 0) return isInside(area.corners, x, y)
  const { xx, xy, position, speed, waiting } = world.movers[part.mover]!
  const way = waiting ? position : position + speed * time
  return isInside(area.corners, x - xx * way, y - xy * way)
}

/** The distance from this place to the part, when its mover went on like now for `time`. */
function distanceAfter(world: SolverWorld, part: Part, x: number, y: number, z: number, time: number): number {
  if (part.mover < 0) return distanceNow(world, part, x, y, z)
  const mover = world.movers[part.mover]!
  const { position, ox, oy } = mover
  // Not moveOn(): it would begin a new line for the mover, or go on from an old one.
  if (!mover.waiting) {
    mover.position += mover.speed * time
    mover.ox += mover.middleVx * time
    mover.oy += mover.middleVy * time
  }
  const d = distanceNow(world, part, x, y, z)
  mover.position = position
  mover.ox = ox
  mover.oy = oy
  return d
}
