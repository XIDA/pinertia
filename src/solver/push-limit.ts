// A part that the game leads has no weight, so a joint solve lets it push without any limit. Balls that it drives apart like a wedge would
// fly away many times faster than the part. So it may give them only so much work. If a solve needs more, the part stands still for the
// rest of the step. To go only as slow as needed would lift more balls over each other.

import { STEP } from '../base/limits.ts'
import { blockMover } from './hold.ts'
import { gravityOn, pushLength } from './forces.ts'
import { moverOf } from './groups.ts'
import { speedAtTouch, touchSpeed } from './joint-push.ts'
import { dot, lengthOf } from './math.ts'
import { gapNow, moveOn } from './moving.ts'
import { roomBetween } from './shape-overlap.ts'
import type { Ball, Contact, Part, SolverWorld } from './world.ts'

/** How often the work is allowed that takes all balls along with the part. 1 is needed for one ball that comes straight. */
const ENOUGH = 2
/** And so much faster than at the start of the step may a ball get, in speeds of the part. Without it, one ball can get the work for all. */
const MOST_GAIN = 1.2
/** So fast may it push a ball in the end, in speeds of the part. Without it, a part that leans to a wall makes a ball faster in each step. */
const MOST_SPEED = 3
/** A squeezed ball jumps off its part by less than this, in meters. */
const STILL_THERE = 0.0005
/** So far may a ball that was squeezed jump off, and the part still comes back to it slowly. */
const JUMPS = 0.01

/** Does the contact press on a part that the game moves now? */
export function isPushedByGame(world: SolverWorld, contact: Contact): boolean {
  if (contact.part < 0) return false
  const { mover: id } = world.parts[contact.part]!
  if (id < 0) return false
  const mover = world.movers[id]!
  return mover.drivenByCode && !mover.waiting && (mover.speed !== 0 || mover.middleVx !== 0 || mover.middleVy !== 0)
}

/** Remembers what takeBack() needs, for all balls of this solve. */
export function rememberSpeeds(world: SolverWorld): void {
  for (const contact of world.group) {
    if (!contact.live) continue
    remember(world, contact.ball)
    if (contact.other >= 0) remember(world, contact.other)
  }
}

function remember(world: SolverWorld, id: number): void {
  const ball = world.balls[id]!
  if (ball.start.solve === world.jointSolves) return
  const { vx, vy, vz, wx, wy, wz, brakedX, brakedY } = ball
  Object.assign(ball.start, { solve: world.jointSolves, vx, vy, vz, wx, wy, wz, brakedX, brakedY })
}

/** Everything is as it was before the solve, but the parts keep their new speed. */
export function takeBack(world: SolverWorld): void {
  for (const ball of world.balls) {
    if (ball.start.solve !== world.jointSolves || ball.held) continue
    const { vx, vy, vz, wx, wy, wz, brakedX, brakedY } = ball.start
    Object.assign(ball, { vx, vy, vz, wx, wy, wz, brakedX, brakedY })
  }
  for (const contact of world.group) {
    const mover = contact.live && moverOf(world, contact)
    if (mover && !mover.drivenByCode) {
      mover.speed = mover.speedBefore
      mover.holdImpulse = mover.holdBefore
      mover.solveTurn = 0
    }
    contact.push = contact.rubX = contact.rubY = contact.rubZ = 0
    contact.turnX = contact.turnY = contact.turnZ = 0
  }
}

/** Stops each part that gave its balls too much work, or one of them too much speed. Returns false if none did. */
export function stopTooHard(world: SolverWorld): boolean {
  for (const id of world.awake) world.movers[id]!.work = 0
  for (const contact of world.group) if (contact.live && isPushedByGame(world, contact)) addWork(world, contact)
  const isTooFast = isAnyTooFast(world)
  const rubbed = workOfRubbing(world)
  let didStop = false
  for (const id of world.awake) {
    const mover = world.movers[id]!
    if (mover.work <= 0) continue
    const most = ENOUGH * mover.fastest * weightedSpeeds(world, mover.fastest)
    if (!isTooFast && mover.workBefore + mover.work - rubbed <= most) continue
    didStop = true
    stop(world, id)
  }
  if (!didStop)
    for (const id of world.awake) {
      const mover = world.movers[id]!
      mover.workBefore += Math.max(0, mover.work - rubbed)
    }
  return didStop
}

/** The work of the part at this contact, and how fast it moves there. */
function addWork(world: SolverWorld, contact: Contact): void {
  const mover = world.movers[world.parts[contact.part]!.mover]!
  const ux = mover.speed * contact.leverX + mover.middleVx
  const uy = mover.speed * contact.leverY + mover.middleVy
  const uz = mover.speed * contact.leverZ
  const { nx, ny, nz, push, rubX, rubY, rubZ } = contact
  mover.work += push * dot(nx, ny, nz, ux, uy, uz) + dot(rubX, rubY, rubZ, ux, uy, uz)
  const speed = lengthOf(ux, uy, uz)
  mover.fastest = Math.max(mover.fastest, speed)
}

/**
 * What the friction of this solve turned into heat. No ball flies from that, so it does not count. A ball with a good grip on the part and
 * on the floor cannot roll without rubbing. To push it takes several times its weight, and without this the part would never start.
 */
function workOfRubbing(world: SolverWorld): number {
  let sum = 0
  for (const contact of world.group) {
    if (!contact.live || contact.part < 0 || contact.nest > 0) continue
    const { rubX, rubY, rubZ } = contact
    speedAtTouch(world, contact)
    // The friction lies along the surface, so the speed along the normal does not matter.
    sum += Math.max(0, -dot(rubX, rubY, rubZ, touchSpeed.x, touchSpeed.y, touchSpeed.z))
  }
  return sum
}

/**
 * The push that takes all balls that were in a solve of this step along with a part of this speed, as if each came straight against it.
 * What gravity and a force give a ball in a step counts as speed, too. Without it, a part that starts slowly again could not push one ball up a slope,
 * or along a rail on which the slope presses it.
 */
function weightedSpeeds(world: SolverWorld, speed: number): number {
  let sum = 0
  for (const ball of world.balls) {
    if (ball.start.solve < 0) continue
    // The sum of the two arrows, so that a force which takes gravity away leaves no push for it. Not ball.ax: a parked ball has an old one.
    const { gravityX, gravityY, gravityZ } = gravityOn(world, ball)
    const fall = pushLength(world) * lengthOf(gravityX + ball.pullX, gravityY + ball.pullY, gravityZ + ball.pullZ)
    sum += ball.mass * (speed + fall + Math.sqrt(ball.startSpeedSquared))
  }
  return sum
}

/**
 * Did the parts make a ball too fast? One that got no energy in this solve, or more than all the work of the parts, was thrown by
 * something else, such as a flipper or one clean hit.
 */
function isAnyTooFast(world: SolverWorld): boolean {
  let given = 0
  let fastest = 0
  for (const id of world.awake) {
    const mover = world.movers[id]!
    if (mover.work <= 0) continue
    given += mover.work
    fastest = Math.max(fastest, mover.fastest)
  }
  const mostSpeed = Math.min(MOST_SPEED * fastest, world.mostThrow)
  return world.balls.some((ball, id) => {
    if (ball.start.solve !== world.jointSolves || ball.held) return false
    const { vx, vy, vz } = ball.start
    const speed = lengthOf(ball.vx, ball.vy, ball.vz)
    const got = (ball.mass / 2) * (speed * speed - dot(vx, vy, vz, vx, vy, vz))
    if (got <= 0 || got > given * 1.001) return false
    const before = Math.sqrt(ball.startSpeedSquared)
    if (speed > before + MOST_GAIN * fastest) return true
    return speed > Math.max(before, mostSpeed) && speed > 1.0001 * speedAlongPart(world, id)
  })
}

/**
 * A ball that slides along a part and is taken along by it: it keeps its speed along the surface and gets the speed of the part. That is
 * no throw, however fast the ball slides. Without this, a part that starts slowly again stands still while a fast ball slides along it.
 * It is 0 if something holds the ball against the part. In such a wedge the ball would get faster with each step.
 */
function speedAlongPart(world: SolverWorld, ball: number): number {
  let most = 0
  const { vx, vy, vz } = world.balls[ball]!.start
  for (const { ball: id, part, live, other, nx, ny, nz, leverX, leverY, leverZ } of world.group) {
    if (id !== ball && other !== ball) continue
    if (!live) continue
    if (other >= 0) return 0
    const { mover: moverId } = world.parts[part]!
    if (moverId < 0 || !world.movers[moverId]!.drivenByCode) continue
    if (world.group.some((one) => one.live && one.ball === ball && dot(one.nx, one.ny, one.nz, nx, ny, nz) < -0.01)) return 0
    const { speed, middleVx, middleVy } = world.movers[moverId]!
    const push = dot(nx, ny, nz, speed * leverX + middleVx, speed * leverY + middleVy, speed * leverZ)
    const across = dot(vx, vy, vz, nx, ny, nz)
    most = Math.max(most, Math.sqrt(dot(vx, vy, vz, vx, vy, vz) - across * across + push * push))
  }
  return most
}

/** It stands still for the rest of the step. Its balls are squeezed until it has its full speed again. */
function stop(world: SolverWorld, id: number): void {
  world.movers[id]!.slowed = 0
  blockMover(world, id)
  for (const contact of world.group) {
    if (contact.live && contact.part >= 0 && world.parts[contact.part]!.mover === id && contact.push > 0)
      world.balls[contact.ball]!.squeezedBy = id
  }
}

/**
 * After the game set its speed for a step: a part that had to stop comes back to its full speed in a few steps, not at once. But if it goes away from
 * all that is near, there is nothing that it could shoot.
 */
export function easeIn(world: SolverWorld, id: number): void {
  const mover = world.movers[id]!
  if (mover.slowed === 1) return
  mover.slowed = goesAway(world, id) ? 1 : Math.min(1, 0.05 + 1.5 * mover.slowed)
  mover.speed *= mover.slowed
  mover.middleVx *= mover.slowed
  mover.middleVy *= mover.slowed
}

/** Does the part leave each ball that is near it? */
function goesAway(world: SolverWorld, id: number): boolean {
  const mover = world.movers[id]!
  const parts = world.parts.filter((part) => part.mover === id)
  const rooms = (): number[] =>
    world.balls.map((ball) => (ball.active ? Math.min(...parts.map((part) => roomTo(world, ball, part))) : Infinity))
  const { position, ox, oy, line } = mover
  const before = rooms()
  // A thousandth of a step shows the direction, and turns nothing past a ball.
  line.speed = NaN
  moveOn(mover, 0, STEP / 1000, true)
  const after = rooms()
  Object.assign(mover, { position, ox, oy })
  return before.every((room, i) => room > JUMPS || after[i]! > room)
}

const roomTo = (world: SolverWorld, ball: Ball, part: Part): number =>
  ball.outline ? roomBetween(world, ball, part) : gapNow(world, part, ball.x, ball.y, ball.z, ball.radius)

/** Until the part has its full speed again, or the ball is somewhere else. */
export function isSqueezed(world: SolverWorld, ball: Ball): boolean {
  if (world.movers[ball.squeezedBy]!.slowed === 1) return false
  return world.parts.some((part) => part.mover === ball.squeezedBy && roomTo(world, ball, part) < STILL_THERE)
}
