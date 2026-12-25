// What happens next? Finds the earliest contact, stop, or motor tick. Nothing moves before this is known.

import { endPassing, stops } from './ask-game.ts'
import { FAR } from './constants.ts'
import { timeToMeet, timeToPart } from './contact-time.ts'
import { flight, lookAlong, search } from './flight.ts'
import { isApart, lookAtMover, timeToCarried } from './contact-time-moving.ts'
import { goesThrough, isThere } from './contacts.ts'
import { findNearParts } from './grid.ts'
import { FREE, GONE, KEPT } from './meetings.ts'
import { standsStill } from './moving.ts'
import { isOutOfReach, listMovers } from './near-movers.ts'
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

/**
 * Nothing comes before what happens right now, so the search ends there: a ball that lies on its floor hits it again at the start of each step,
 * and that costs no look at the others. They keep their marks for the next search.
 */
export function findNextEvent(world: SolverWorld): void {
  const { crowds } = world
  setNext(crowds ? Math.min(world.nextMotorTick, crowds.nextTick) : world.nextMotorTick, 'tick', -1, -1)
  findNextStop(world)
  if (world.moversChanged)
    for (const id of world.there) {
      const ball = world.balls[id]!
      // A held ball has no way, so its list may be of another place.
      if (ball.nearMovers.length > 0 || ball.held || ball.passing.length > 0) ball.searchCarried = true
    }
  world.moversChanged = false
  for (const id of world.there) {
    if (next.time <= world.now) return
    const ball = world.balls[id]!
    // Also for a parked ball: a pushed solid that goes through it must ask when it comes back.
    if (ball.passing.length > 0) {
      if (ball.search || ball.searchCarried || isOwnerTurned(world, ball)) endPassing(world, ball)
      if (ball.passTime < next.time) setNext(ball.passTime, 'part', id, -1)
    }
    const isTurned = ball.search
    const lookAtCarried = isTurned || ball.searchCarried
    if (isTurned) ball.searchMeetings = true
    ball.search = ball.searchCarried = false
    if (!ball.active) continue
    if (isTurned) searchFixedParts(world, ball)
    if (ball.partTime < next.time) setNext(ball.partTime, 'part', id, ball.partHit)
    // Only for speed: it hits a fixed part right now, and looks again after that.
    if (next.time <= world.now) return
    if (lookAtCarried) searchCarriedParts(world, ball)
    if (ball.moverTime < next.time) setNext(ball.moverTime, 'carried', id, ball.moverHit)
  }
  // One ball alone meets nobody. At the start of each step, all count as changed, so nothing old is left when there are more again.
  if (next.time > world.now && world.there.length > 1) findNextMeeting(world)
}

/**
 * Looks at the fixed parts for all balls that still wait for it. Call it before their speeds change: each way that a ball looks along can make its
 * list of near parts longer, and the order of that list decides ties. So it must not depend on where a search ended.
 */
export function finishSearch(world: SolverWorld): void {
  for (const id of world.there) {
    const ball = world.balls[id]!
    if (!ball.search) continue
    ball.search = false
    ball.searchCarried = ball.searchMeetings = true
    if (ball.active) searchFixedParts(world, ball)
  }
}

/** Has a pushed solid that lets this ball pass another speed now? Then the ball leaves it at another moment. */
function isOwnerTurned(world: SolverWorld, ball: Ball): boolean {
  for (const id of world.there) {
    const other = world.balls[id]!
    if ((other.search || other.searchMeetings) && passes(other, ball)) return true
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
  for (const mover of world.awake) {
    if (mover.speed === 0 || mover.waiting) continue
    const stop = mover.speed > 0 ? mover.high : mover.low
    const time = world.now + (stop - mover.position) / mover.speed
    if (time < next.time) setNext(Math.max(time, world.now), 'stop', mover.id, -1)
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
      // Only for speed: nothing comes before that, and most hits of a ball that lies or rolls are such.
      if (time === 0) return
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
  // Here and not in listMovers(): with one ball on a flipper, each call counts.
  if (ball.boxesSeen !== world.boxesOfMovers) listMovers(world, ball)
  const near = ball.held ? null : ball.nearMovers
  const { length } = near ?? world.movers
  for (let i = 0; i < length; i++) {
    const mover = world.movers[near ? near[i]! : i]!
    if (ball.held && standsStill(mover)) continue
    // The only one near is most often the flipper that carries the ball, and there the question costs more than it saves.
    if (length > 1 && isOutOfReach(mover, ball, best)) continue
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
 * Which two of all balls and shapes meet first? Only the pairs that meet in this step are remembered, and only the pairs of what has changed cost
 * a search. Of equal times, the pair wins whose later one comes first in `there`, and then the one whose other one comes first.
 */
function findNextMeeting(world: SolverWorld): void {
  const { meetings } = world
  const changes = noteChanges(world)
  if (changes > 0) searchMeetings(world, changes)
  let first = -1
  for (let i = 0; i < meetings.pairs; i++) if (first < 0 || meetings.isBefore(i, first)) first = i
  if (first >= 0 && meetings.times[first]! < next.time) setNextMeeting(world, first)
}

/** Lists what has changed in `meetings.changed`, and returns how many there are. */
function noteChanges(world: SolverWorld): number {
  const { there, balls, meetings } = world
  const { kinds, changed, isChanged } = meetings
  let changes = 0
  for (const id of there) {
    const ball = balls[id]!
    const kind = ball.active ? FREE : ball.parked ? KEPT : GONE
    if (!ball.searchMeetings && kind === kinds[id]) continue
    ball.searchMeetings = false
    kinds[id] = kind
    changed[changes++] = id
    isChanged[id] = 1
    meetings.setBox(id, ball, world.stepLength - world.now)
  }
  return changes
}

/** Searches each pair in which one of the first `changes` bodies of `meetings.changed` is. */
function searchMeetings(world: SolverWorld, changes: number): void {
  const { there, meetings, balls, crowds } = world
  const { changed, isChanged } = meetings
  meetings.dropChanged()
  const outside = crowds && crowds.nextTick < FAR ? crowds.outside : there
  if (changes > FEW && (outside === there || outside.length > SOME)) sweepMeetings(world)
  else
    for (let i = 0; i < changes; i++) {
      const id = changed[i]!
      for (const other of balls[id]!.inCrowd ? outside : there) {
        // Two that have changed find each other only once.
        if (id === other || (isChanged[other] === 1 && other < id) || meetings.areApart(id, other)) continue
        searchMeeting(world, Math.max(id, other), Math.min(id, other))
      }
    }
  for (let i = 0; i < changes; i++) isChanged[changed[i]!] = 0
}

/** So many balls still look at all others. For more, it is faster to sort all of them first. */
const FEW = 3
/** Beside a crowd, all of its balls change at once. So many others are still asked one by one. Chosen. */
const SOME = 32

/** From left to right, each one looks only at those that begin before it ends. */
function sweepMeetings(world: SolverWorld): void {
  const { meetings } = world
  const { order, isChanged } = meetings
  meetings.sort()
  for (let i = 0; i < order.length; i++) {
    const id = order[i]!
    for (let k = i + 1; k < order.length; k++) {
      const other = order[k]!
      if (meetings.isRightOf(id, other)) break
      if (isChanged[id]! + isChanged[other]! === 0 || meetings.areApart(id, other)) continue
      searchMeeting(world, Math.max(id, other), Math.min(id, other))
    }
  }
}

/** `id` comes later in `there` than `otherId`. */
function searchMeeting(world: SolverWorld, id: number, otherId: number): void {
  const { meetings } = world
  const ball = world.balls[id]!
  const other = world.balls[otherId]!
  if (ball.inCrowd && other.inCrowd) return
  // One of the two must move, and the place of the other one may be empty.
  if (!((ball.active && isThere(other)) || (other.active && ball.parked)) || goesThrough(ball, otherId)) return
  const time =
    ball.outline || other.outline ? timeToShape(ball, other, world.stepLength - world.now) : timeUntilMeeting(ball, other)
  // What comes after the step is searched again in the next one.
  if (time >= 0 && world.now + time < world.stepLength) meetings.add(id, otherId, world.now + time)
}

/** The later one of the two comes first, except that what can move comes before what the game holds, and a shape before a ball. */
function setNextMeeting(world: SolverWorld, pair: number): void {
  const { meetings, balls } = world
  const id = meetings.higher[pair]!
  const otherId = meetings.lower[pair]!
  const isTurned = meetings.kinds[id] === KEPT || (balls[otherId]!.outline !== null && balls[id]!.outline === null)
  setNext(meetings.times[pair]!, 'balls', isTurned ? otherId : id, isTurned ? id : otherId)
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
