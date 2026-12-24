// What happens next? Finds the earliest contact, stop, or motor tick. Nothing moves before this is known.

import { endPassing, stops } from './ask-game.ts'
import { FAR } from './constants.ts'
import { timeToMeet, timeToPart } from './contact-time.ts'
import { flight, lookAlong, search } from './flight.ts'
import { isApart, isOutOfReach, lookAtMover, timeToCarried } from './contact-time-moving.ts'
import { goesThrough } from './contacts.ts'
import { findNearParts } from './grid.ts'
import { FREE, GONE, KEPT } from './meetings.ts'
import { standsStill } from './moving.ts'
import { passes } from './shape-room.ts'
import { found, timeOfPair, timeToPartFrom } from './shape-time.ts'
import type { Ball, SolverWorld } from './world.ts'

/** tick: nothing but the next motor tick or the end of the step. part, carried: ball hits a fixed or carried part. */
export type EventKind = 'tick' | 'part' | 'carried' | 'balls' | 'stop'

/** Result of findNextEvent(). first: a ball, or the mover at its stop. second: the part or the other ball, -1 = no contact, only look again. */
export const next: { time: number; kind: EventKind; first: number; second: number } = {
  time: 0,
  kind: 'tick',
  first: -1,
  second: -1,
}

export function findNextEvent(world: SolverWorld): void {
  setNext(world.nextMotorTick, 'tick', -1, -1)
  findNextStop(world)
  for (const id of world.there) {
    const ball = world.balls[id]!
    // Also for a parked ball: a pushed solid that goes through it must ask when it comes back.
    if (ball.passing.length > 0) {
      if (ball.search || world.moversChanged || isOwnerTurned(world, ball)) endPassing(world, ball)
      if (ball.passTime < next.time) setNext(ball.passTime, 'part', id, -1)
    }
    if (!ball.active) continue
    if (ball.search) searchFixedParts(world, ball)
    if (ball.search || world.moversChanged) searchCarriedParts(world, ball)
    if (ball.partTime < next.time) setNext(ball.partTime, 'part', id, ball.partHit)
    if (ball.moverTime < next.time) setNext(ball.moverTime, 'carried', id, ball.moverHit)
  }
  findNextMeeting(world)
  world.moversChanged = false
  for (const id of world.there) world.balls[id]!.search = false
}

/** Has a pushed solid that lets this ball pass another speed now? Then the ball leaves it at another moment. */
function isOwnerTurned(world: SolverWorld, ball: Ball): boolean {
  for (const id of world.there) {
    const other = world.balls[id]!
    if (other.search && passes(other, ball)) return true
  }
  return false
}

function setNext(time: number, kind: EventKind, first: number, second: number): void {
  next.time = time
  next.kind = kind
  next.first = first
  next.second = second
}

function findNextStop(world: SolverWorld): void {
  for (let id = 0; id < world.movers.length; id++) {
    const mover = world.movers[id]!
    if (mover.speed === 0 || mover.waiting) continue
    const stop = mover.speed > 0 ? mover.high : mover.low
    const time = world.now + (stop - mover.position) / mover.speed
    if (time < next.time) setNext(Math.max(time, world.now), 'stop', id, -1)
  }
}

function searchFixedParts(world: SolverWorld, ball: Ball): void {
  ball.partTime = FAR
  if (ball.held) return
  const timeLeft = world.stepLength - world.now
  const room = ball.radius + 1e-6
  const endX = ball.x + ball.vx * timeLeft
  const endY = ball.y + ball.vy * timeLeft
  const endZ = ball.z + ball.vz * timeLeft
  const minX = Math.min(ball.x, endX) - room
  const maxX = Math.max(ball.x, endX) + room
  const minY = Math.min(ball.y, endY) - room
  const maxY = Math.max(ball.y, endY) + room
  const minZ = Math.min(ball.z, endZ) - room
  const maxZ = Math.max(ball.z, endZ) + room
  findNearParts(world, ball, minX, minY, maxX, maxY)
  if (ball.outline) return searchForShape(world, ball, minX, minY, maxX, maxY, timeLeft)
  lookAlong(ball, ball.vx, ball.vy, ball.vz, timeLeft, ball.pressLimit)
  for (const id of ball.near) {
    const part = world.parts[id]!
    if (part.minX > maxX || part.maxX < minX || part.minY > maxY || part.maxY < minY || part.minZ > maxZ || part.maxZ < minZ)
      continue
    if (!stops(ball, part)) continue
    search.gaveUp = false
    const time = timeToPart(part)
    if (time >= 0 && (time < flight.most || ball.partTime === FAR)) {
      flight.most = time
      ball.partTime = world.now + time
      ball.partHit = search.gaveUp ? -1 : id
    }
  }
}

function searchForShape(
  world: SolverWorld,
  ball: Ball,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  timeLeft: number,
): void {
  const { low, high } = ball.outline!
  let best = timeLeft
  for (const id of ball.near) {
    const part = world.parts[id]!
    if (part.minX > maxX || part.maxX < minX || part.minY > maxY || part.maxY < minY || part.minZ > high || part.maxZ < low)
      continue
    if (!stops(ball, part)) continue
    search.gaveUp = false
    const time = timeToPartFrom(world, ball, part, best)
    if (time < 0 || (time >= best && ball.partTime !== FAR)) continue
    best = time
    ball.partTime = world.now + time
    ball.partHit = search.gaveUp ? -1 : id
    ball.partCorner = found.corner
  }
}

function searchCarriedParts(world: SolverWorld, ball: Ball): void {
  ball.moverTime = FAR
  let best = world.nextMotorTick - world.now
  // A held ball stands still, but a mover can still run into it.
  const { vx, vy, vz } = ball
  if (ball.held) ball.vx = ball.vy = ball.vz = 0
  for (let i = 0; i < world.movers.length; i++) {
    const mover = world.movers[i]!
    if (ball.held && standsStill(mover)) continue
    if (isOutOfReach(mover, ball, best)) continue
    if (!ball.outline) lookAtMover(mover, ball, best)
    for (let n = 0; n < mover.parts.length; n++) {
      const id = mover.parts[n]!
      const part = world.parts[id]!
      if ((!ball.outline && isApart(part)) || !stops(ball, part)) continue
      search.gaveUp = false
      const time = ball.outline ? timeToPartFrom(world, ball, part, best) : timeToCarried(world, part, ball, best)
      if (time >= 0 && (time < best || ball.moverTime === FAR)) {
        best = time
        ball.moverTime = world.now + time
        ball.moverHit = search.gaveUp ? -1 : id
        if (ball.outline) ball.moverCorner = found.corner
      }
    }
  }
  if (ball.held) {
    ball.vx = vx
    ball.vy = vy
    ball.vz = vz
  }
}

/**
 * Which two of all balls and shapes meet first? Each one remembers whom it meets first of those before it in `there`. Only the pairs of what has
 * changed cost a search. Of equal times, the pair wins whose later one comes first, and then the one whose other one comes first.
 */
function findNextMeeting(world: SolverWorld): void {
  const { there, meetings } = world
  const changes = noteChanges(world)
  for (let at = 0; at < there.length; at++) {
    const id = there[at]!
    if (changes > 0) updateFirst(world, at, changes)
    const first = meetings.firsts[id]!
    if (first >= 0 && meetings.timeOf(id, there[first]!) < next.time) setNextMeeting(world, id, there[first]!)
  }
}

/** Lists what has changed in `meetings.changed`, and returns how many there are. */
function noteChanges(world: SolverWorld): number {
  const { there, balls, meetings } = world
  const { kinds, changed } = meetings
  let changes = 0
  for (let at = 0; at < there.length; at++) {
    const id = there[at]!
    const ball = balls[id]!
    const kind = ball.active ? FREE : ball.parked ? KEPT : GONE
    if (!ball.search && kind === kinds[id]) continue
    kinds[id] = kind
    changed[changes++] = at
  }
  return changes
}

/** Whom does the body at this place of `there` meet first, of those before it? Only `changes` bodies have changed. */
function updateFirst(world: SolverWorld, at: number, changes: number): void {
  const { there, meetings } = world
  const { changed, firsts } = meetings
  const id = there[at]!
  let first = firsts[id]!
  let hasChanged = false
  let isFirstOld = false
  for (let i = 0; i < changes; i++) {
    if (changed[i] === at) hasChanged = true
    if (changed[i] === first) isFirstOld = true
  }
  if (hasChanged) for (let other = 0; other < at; other++) searchMeeting(world, id, there[other]!)
  else for (let i = 0; i < changes; i++) if (changed[i]! < at) searchMeeting(world, id, there[changed[i]!]!)
  if (hasChanged || isFirstOld) {
    first = -1
    for (let other = 0; other < at; other++) first = earlier(world, id, first, other)
  } else {
    for (let i = 0; i < changes; i++) if (changed[i]! < at) first = earlier(world, id, first, changed[i]!)
  }
  firsts[id] = first
}

/** Which of these two places in `there` does it meet first? -1 is nobody. */
function earlier(world: SolverWorld, id: number, first: number, other: number): number {
  const { there, meetings } = world
  const time = meetings.timeOf(id, there[other]!)
  if (time >= FAR) return first
  if (first < 0) return other
  const best = meetings.timeOf(id, there[first]!)
  return time < best || (time === best && other < first) ? other : first
}

/** `id` comes later in `there` than `otherId`. */
function searchMeeting(world: SolverWorld, id: number, otherId: number): void {
  const { meetings } = world
  const kind = meetings.kinds[id]!
  const otherKind = meetings.kinds[otherId]!
  const ball = world.balls[id]!
  const other = world.balls[otherId]!
  let time = -1
  if (kind !== GONE && otherKind !== GONE && !(kind === KEPT && otherKind === KEPT) && !goesThrough(ball, otherId))
    time = ball.outline || other.outline ? timeToShape(ball, other, world.stepLength - world.now) : timeUntilMeeting(ball, other)
  meetings.setTime(id, otherId, time < 0 ? FAR : world.now + time)
}

/** The later one of the two comes first, except that what can move comes before what the game holds, and a shape before a ball. */
function setNextMeeting(world: SolverWorld, id: number, otherId: number): void {
  const { meetings, balls } = world
  const isTurned = meetings.kinds[id] === KEPT || (balls[otherId]!.outline !== null && balls[id]!.outline === null)
  setNext(meetings.timeOf(id, otherId), 'balls', isTurned ? otherId : id, isTurned ? id : otherId)
}

/** Time until two balls meet. */
export function timeUntilMeeting(a: Ball, b: Ball): number {
  const movesA = a.held ? 0 : 1
  const movesB = b.held ? 0 : 1
  return timeToMeet(
    a.x - b.x,
    a.y - b.y,
    a.z - b.z,
    a.vx * movesA - b.vx * movesB,
    a.vy * movesA - b.vy * movesB,
    a.vz * movesA - b.vz * movesB,
    a.radius + b.radius,
    Math.max(a.pressLimit, b.pressLimit),
  )
}

/** The same if at least one of them is a shape. */
export function timeToShape(a: Ball, b: Ball, most: number): number {
  if (passes(a, b)) return -1
  const movesA = a.held ? 0 : 1
  const movesB = b.held ? 0 : 1
  const vx = a.vx * movesA - b.vx * movesB
  const vy = a.vy * movesA - b.vy * movesB
  return timeOfPair(a, b, vx, vy, a.vz * movesA - b.vz * movesB, Math.max(a.pressLimit, b.pressLimit), most)
}
