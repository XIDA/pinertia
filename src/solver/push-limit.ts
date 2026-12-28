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
/**
 * Along a rail, a ball in front of a part that leans over it goes up to 1 / cos(lean) times as fast as the part. Chosen: 4, so up to 75 degrees. With 1.75, gates
 * that lean more did not start again, and with 6, a part that presses a ball against a wall creeps into it.
 */
const MOST_LEAN = 4
/** The sine of 70 degrees. Chosen: up to there, a try without friction freed nearly all random gates, and from there on, it held some that went before. */
const LID = 0.94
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

type Speeds = Pick<Ball, 'vx' | 'vy' | 'vz' | 'wx' | 'wy' | 'wz' | 'brakedX' | 'brakedY'>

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
  ball.start.solve = world.jointSolves
  copySpeeds(ball, ball.start)
}

/** Field by field, because a new object for each ball would make garbage in each solve. */
function copySpeeds(from: Speeds, to: Speeds): void {
  to.vx = from.vx
  to.vy = from.vy
  to.vz = from.vz
  to.wx = from.wx
  to.wy = from.wy
  to.wz = from.wz
  to.brakedX = from.brakedX
  to.brakedY = from.brakedY
}

/** Everything is as it was before the solve, but the parts keep their new speed. */
export function takeBack(world: SolverWorld): void {
  for (const ball of world.balls) {
    if (ball.start.solve !== world.jointSolves || ball.held) continue
    copySpeeds(ball.start, ball)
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

/**
 * Stops each part that gave its balls too much work, or one of them too much speed. Returns false if none did.
 * With a lot of grip, balls between a part and a rail can lock: the friction on the part presses them harder on the rail, and that locks them more. So when a
 * part pushes too hard at the start of a step, all is solved again without friction. If the push is still too hard, or a ball gets too fast, all is solved
 * with friction again, and the part stands still. Without this, a gate that had stopped never started again.
 * solve.tries: 0 at the start of a step, 1 without friction, and from 2 on, the part must stop. In the middle of a step it begins with 2, because a part that
 * is let through again and again hits the same balls until the step gives up.
 * solve.pressed: the contacts of the parts that pushed too hard with friction.
 */
export function stopTooHard(
  world: SolverWorld,
  solve: { tries: number; pressed: readonly Contact[] } = { tries: 2, pressed: [] },
): boolean {
  for (const mover of world.awake) mover.work = 0
  for (const contact of world.group) if (contact.live && isPushedByGame(world, contact)) addWork(world, contact)
  const noFriction = solve.tries === 1
  const isTooFast = isAnyTooFast(world, noFriction)
  const rubbed = workOfRubbing(world)
  const tooHard = world.awake.filter(
    ({ work, workBefore, fastest }) =>
      work > 0 && (isTooFast || workBefore + work - rubbed > mostWork(world, fastest, noFriction)),
  )
  const isWrong = tooHard.length > 0 || (noFriction && isTooFast)
  if (!noFriction)
    solve.pressed = tooHard.flatMap((mover) =>
      world.group.filter((one) => one.live && one.push > 0 && moverOf(world, one) === mover),
    )
  if (isWrong && solve.tries === 0 && isUnderLid(world)) solve.tries = 2
  if (isWrong && solve.tries > 0) for (const contact of solve.pressed) stop(world, contact)
  if (isWrong) solve.tries++
  else for (const mover of world.awake) mover.workBefore += Math.max(0, mover.work - rubbed)
  return isWrong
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
 * So much work may a part of this speed give to the balls that were in a solve of this step: enough to take all of them along, as if each came straight
 * against it. Without friction, also what takes them along a rail in front of a part that leans, see isAnyTooFast(). Not more: a part that squeezes a ball
 * into a corner must stop.
 * What gravity and a force give a ball in a step counts as speed, too. Without it, a part that starts slowly again could not push one ball up a slope,
 * or along a rail on which the slope presses it.
 */
function mostWork(world: SolverWorld, ofPart: number, noFriction: boolean): number {
  let sum = 0
  let leaning = 0
  for (const ball of world.balls) {
    if (ball.start.solve < 0) continue
    // The sum of the two arrows, so that a force which takes gravity away leaves no push for it. Not ball.ax: a parked ball has an old one.
    const { gravityX, gravityY, gravityZ } = gravityOn(world, ball)
    const fall = pushLength(world) * lengthOf(gravityX + ball.pullX, gravityY + ball.pullY, gravityZ + ball.pullZ)
    const before = Math.sqrt(ball.startSpeedSquared)
    const along = noFriction ? Math.min(MOST_LEAN * ofPart, lengthOf(ball.vx, ball.vy, ball.vz)) : 0
    sum += ball.mass * (ofPart + fall + before)
    leaning += ball.mass * along * (along + fall + before)
  }
  return ENOUGH * Math.max(ofPart * sum, leaning)
}

/**
 * Did the parts make a ball too fast? One that got no energy in this solve, or more than all the work of the parts, was thrown by
 * something else, such as a flipper or one clean hit.
 */
function isAnyTooFast(world: SolverWorld, noFriction: boolean): boolean {
  let given = 0
  let surplus = 0
  let fastest = 0
  let atFullSpeed = 0
  for (const mover of world.awake) {
    surplus -= mover.work
    if (mover.work <= 0) continue
    given += mover.work
    fastest = Math.max(fastest, mover.fastest)
    // 0: it had to stop in this step already, before a press cut the step.
    atFullSpeed = Math.max(atFullSpeed, mover.fastest / (mover.slowed || 1))
  }
  const mostSpeed = Math.min(MOST_SPEED * fastest, world.mostThrow)
  const isOne = world.balls.some((ball, id) => {
    if (ball.start.solve !== world.jointSolves || ball.held) return false
    const { vx, vy, vz } = ball.start
    const speed = lengthOf(ball.vx, ball.vy, ball.vz)
    const got = (ball.mass / 2) * (speed * speed - dot(vx, vy, vz, vx, vy, vz))
    surplus += got
    if (got <= 0) return false
    const before = Math.sqrt(ball.startSpeedSquared)
    const atStart = dot(vx, vy, vz, vx, vy, vz)
    // A wedge without friction shoots best, so then a ball may only fall, or go along with the part, or both. A part that starts slowly again may push it
    // out as fast as at its full speed: along a rail, a ball in front of a part that leans must go faster than the part.
    const most = Math.max(before, MOST_GAIN * fastest, atFullSpeed)
    if (noFriction) return speed * speed > most * most + Math.max(0, atStart - ball.startSpeedSquared)
    if (got > given * 1.001) return false
    if (speed > before + MOST_GAIN * fastest) return true
    return speed > Math.max(before, mostSpeed) && speed > 1.0001 * speedAlongPart(world, id)
  })
  if (isOne || !noFriction) return isOne
  // All balls together must not get more than the parts gave, and what takes them out of overlaps. Else the rounds ended too early.
  for (const { live, push, wantedSpeed } of world.group) if (live) surplus -= push * wantedSpeed
  return surplus > given * 0.001
}

/**
 * Is there a solid nearly opposite of a part that the game moves, on the same ball or on another one of the group, such as a post, or a rail under a part that
 * leans far over the balls? Nothing that is left of the push takes such a ball along, so a solve without friction does not help.
 */
function isUnderLid(world: SolverWorld): boolean {
  const { group } = world
  return group.some(
    (one) =>
      one.live &&
      isPushedByGame(world, one) &&
      group.some((two) => two.live && two.part >= 0 && dot(one.nx, one.ny, one.nz, two.nx, two.ny, two.nz) < -LID),
  )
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

/** The part of this contact stands still for the rest of the step. Its ball is squeezed until it has its full speed again. */
function stop(world: SolverWorld, contact: Contact): void {
  const mover = moverOf(world, contact)!
  mover.slowed = 0
  if (!mover.waiting) blockMover(world, mover.id)
  world.balls[contact.ball]!.squeezedBy = mover.id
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
  const roomAt = (ball: Ball): number => parts.reduce((least, part) => Math.min(least, roomTo(world, ball, part)), Infinity)
  const rooms = (): number[] => world.balls.map((ball) => (ball.active ? roomAt(ball) : Infinity))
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
