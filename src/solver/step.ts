// One step of the game: go from event to event until the time is used up.

import {
  BOUNCES_BEFORE_JOINT_SOLVE,
  CONTACTS_BEFORE_HOLD,
  CONTACTS_BEFORE_JOINT_SOLVE,
  RESTS_BEFORE_JOINT_SOLVE,
  SAME_MOMENT,
} from './constants.ts'
import { endPassing, stops } from './ask-game.ts'
import { findOverlaps, findOverlapsWithBalls, forgetPushesOfHeldBalls, isThere, rememberContact } from './contacts.ts'
import { applyForces, finishForces, pullMovers } from './forces.ts'
import { buildGrid } from './grid.ts'
import { hitBalls } from './hit-balls.ts'
import { hitPart } from './hit-part.ts'
import { impact } from './impact.ts'
import { blockMover, calmHeldBalls, giveUp, holdBall, holdIfBusy } from './hold.ts'
import { solveAround, solveAtStart, solveCarried } from './joint-solve.ts'
import { aMotorWorks, arriveAtStop, chooseTickLength, letGoAtRest, runMotor } from './motor.ts'
import { moveOn, standsStill } from './moving.ts'
import { boxMovers, tellBalls } from './near-movers.ts'
import { isSqueezed } from './push-limit.ts'
import { findNextEvent, finishSearch, listBall, next } from './next-event.ts'
import { forgetEndedHops } from './hops.ts'
import { hitShape } from './hit-shape.ts'
import { settleContacts } from './settle.ts'
import { standAt, standBack } from './shape-touch.ts'
import { calmSwinging } from './swing.ts'
import { recordAllWays, recordTurns } from './ways.ts'
import type { Ball, SolverWorld } from './world.ts'

/** SolverWorld.maxEvents is enough for the arrivals of so many movers at their stops. */
const ENOUGH_FOR = 32

/** Moves the game on by `time` seconds, for example 1 / 240. */
export function step(world: SolverWorld, time: number): void {
  const { crowds } = world
  startStep(world, time)
  let eventsLeft = mostEvents(world)
  for (;;) {
    if (world.nextMotorTick <= world.now) startMotorTick(world)
    if (crowds && crowds.nextTick <= world.now) crowds.tick(world)
    if (world.recordWays) recordTurns(world)
    findNextEvent(world)
    moveToNext(world)
    world.onMoved?.()
    if (next.kind === 'tick') {
      if (world.now >= time - 1e-15) break
      world.now = Math.max(world.now, next.time)
      continue
    }
    // Only a first hit on a fixed part changes nothing but its own ball.
    if (next.kind !== 'part' || world.balls[next.first]!.momentContacts > 0 || eventsLeft === 0) finishSearch(world)
    if (--eventsLeft < 0) {
      giveUp(world)
      if (world.recordWays) recordAllWays(world)
      break
    }
    world.events++
    if (next.kind === 'stop') arriveAtStop(world, next.first)
    else handleContact(world)
  }
  finishForces(world)
  for (const id of world.there) calmSwinging(world, world.balls[id]!)
  if (calmHeldBalls(world)) forgetPushesOfHeldBalls(world)
  world.time += time
  settleContacts(world)
  crowds?.settle(world)
  world.now = time
  world.lastLength = time
  if (world.recordWays) recordAllWays(world)
}

/**
 * Only the last way out. Each ball has its own limit, and each mover can arrive at its stop. Without room for that, many flippers that arrive together
 * would take the rest of the step away from all balls. Counted from what is in the world, so that a loaded game has the same limit.
 */
const mostEvents = ({ maxEvents, there, movers }: SolverWorld): number =>
  maxEvents * (there.length + 1) + Math.max(0, movers.length - ENOUGH_FOR)

function startStep(world: SolverWorld, time: number): void {
  if (!world.gridReady) buildGrid(world)
  world.meetings.widest = -1
  world.now = 0
  world.stepLength = time
  world.nextMotorTick = 0
  world.motorsIdle = false
  world.strained = null
  boxMovers(world)
  // All look anew now. If a step gave up, a pair may be left, and nobody would drop it if both of its balls are gone.
  world.meetings.pairs = 0
  // It keeps its room, because it would leave garbage in each step to grow again.
  let there = 0
  for (let id = 0; id < world.balls.length; id++) {
    const ball = world.balls[id]!
    ball.wasHeld = ball.held
    ball.held = ball.parked
    if (ball.squeezedBy >= 0 && !isSqueezed(world, ball)) ball.squeezedBy = -1
    ball.start.solve = -1
    ball.stepContacts = 0
    ball.touched = ball.inPile = false
    if (!isThere(ball)) continue
    listBall(world, there++, id)
    ball.pressLimit = 1e-9
    ball.momentContacts = 0
    ball.momentRests = 0
    ball.momentTime = -1
    // A held ball has none, but its old speed would still count for the push of a carried part.
    ball.startSpeedSquared = ball.startSpinSquared = 0
    if (ball.passing.length > 0) endPassing(world, ball)
    if (!ball.active) continue
    ball.line.vx = NaN
    ball.startSpeedSquared = ball.vx * ball.vx + ball.vy * ball.vy + ball.vz * ball.vz
    ball.startSpinSquared = ball.wx * ball.wx + ball.wy * ball.wy + ball.wz * ball.wz
    applyForces(world, ball)
    // A pushed solid is never put where another solid is, only where a ball may be.
    if (ball.justPlaced) (ball.outline ? findOverlapsWithBalls : findOverlaps)(world, id)
    if (ball.hopsOff.length > 0) forgetEndedHops(ball)
  }
  if (there < world.there.length) world.meetings.hasAll = false
  world.there.length = there
  for (const mover of world.awake) {
    mover.line.speed = NaN
    mover.waiting = false
    mover.workBefore = mover.fastest = 0
  }
  pullMovers(world)
  world.crowds?.start(world)
  if (world.recordWays) {
    world.wayNumbers = 0
    recordAllWays(world)
  }
}

function startMotorTick(world: SolverWorld): void {
  const works = aMotorWorks(world)
  world.motorsIdle = !works
  if (!works) letGoAtRest(world)
  const nextTick = works ? world.now + chooseTickLength(world) : world.stepLength
  world.nextMotorTick = nextTick < world.stepLength - 1e-9 ? nextTick : world.stepLength
  for (const mover of world.awake) if (!mover.waiting) runMotor(world, mover.id, world.nextMotorTick - world.now)
  world.isNewTick = true
  if (works) world.crowds?.motorPushed(world)
  if (world.now === 0 && world.contacts.length > 0) {
    solveAtStart(world)
    wakeMotors(world)
  }
  // Balls on the same part feel each other through it.
  if (works && world.sharesPart) solveCarried(world)
  else if (works) pushCarried(world)
}

/**
 * The motor has just made the parts faster. A ball that lies on one gets its push now, also when a rounding or the end of the last tick has left
 * a tiny gap between them, see `TOUCHES` in testing/watch.ts. So nobody must search for this contact first, and a ball on the round end of a flipper does not lose it too early.
 */
function pushCarried(world: SolverWorld): void {
  for (const id of world.there) {
    const ball = world.balls[id]!
    if (!ball.active || ball.held || ball.carrierPart < 0 || ball.leftCarrier || ball.touchTime === world.time + world.now)
      continue
    if (ball.inCrowd) continue
    const part = world.parts[ball.carrierPart]!
    const mover = world.movers[part.mover]!
    if (mover.atStop || mover.pushOn === 0 || mover.waiting || !stops(ball, part)) continue
    ball.search = ball.touched = true
    impact.bounced = false
    hitPartWith(world, ball, id, ball.carrierPart, ball.carrierCorner)
  }
}

/** To the next event, or to the end of the step. */
function moveToNext(world: SolverWorld): void {
  const time = Math.min(next.time, world.stepLength)
  const { now } = world
  if (time <= now) return
  // Then this way has no more pieces.
  const isLast = time === world.stepLength
  for (const id of world.there) {
    const ball = world.balls[id]!
    if (ball.held || !ball.active) continue
    const { line, vx, vy, vz } = ball
    // All pieces of a straight way are counted from its beginning. So the events of others, which cut the time into other pieces, do not change the
    // last bits of its places.
    if (line.vx !== vx || line.vy !== vy || line.vz !== vz) {
      if (isLast) {
        ball.x += vx * (time - now)
        ball.y += vy * (time - now)
        ball.z += vz * (time - now)
        continue
      }
      line.x = ball.x
      line.y = ball.y
      line.z = ball.z
      line.vx = vx
      line.vy = vy
      line.vz = vz
      line.since = now
    }
    const way = time - line.since
    ball.x = line.x + vx * way
    ball.y = line.y + vy * way
    ball.z = line.z + vz * way
  }
  for (const mover of world.awake) {
    if (mover.waiting) continue
    if (standsStill(mover)) {
      mover.line.speed = NaN
      continue
    }
    moveOn(mover, now, time, isLast)
    if (mover.position > mover.high) mover.position = mover.high
    else if (mover.position < mover.low) mover.position = mover.low
  }
  world.now = time
}

function handleContact(world: SolverWorld): void {
  const { kind, first, second } = next
  const ball = world.balls[first]!
  const wasFree = !ball.held
  holdIfBusy(world, first)
  if (kind === 'balls') {
    holdIfBusy(world, second)
    // Held just now, it gave its contacts away: the search looks again, and the one that can move comes first.
    if (wasFree && ball.held) {
      world.balls[second]!.search = true
      return
    }
  }
  const corner = ball.outline === null || kind === 'balls' ? -1 : kind === 'part' ? ball.partCorner : ball.moverCorner
  ball.search = true
  ball.stepContacts++
  if (kind === 'balls') {
    world.balls[second]!.search = true
    world.balls[second]!.stepContacts++
  } else if (second < 0) return // the search gave up early: only look again from here
  // A crowd keeps its own contacts, and all of it is solved at its next tick.
  const isInCrowd = ball.inCrowd || (kind === 'balls' && world.balls[second]!.inCrowd)
  if (!isInCrowd)
    rememberContact(world, first, kind === 'balls' ? -1 : second, kind === 'balls' ? second : -1, corner).live = false
  ball.touched = true
  if (kind === 'balls') world.balls[second]!.touched = true
  countContactAtThisMoment(world, ball)
  const moverId = kind === 'carried' ? world.parts[second]!.mover : -1
  if (moverId >= 0 && ball.held) {
    blockMover(world, moverId)
    return
  }
  if (ball.momentContacts > CONTACTS_BEFORE_HOLD) {
    holdBall(world, first)
    if (kind === 'balls') holdBall(world, second)
    return
  }
  if (ball.momentContacts > (ball.momentRests === 0 ? BOUNCES_BEFORE_JOINT_SOLVE : CONTACTS_BEFORE_JOINT_SOLVE)) {
    const limit = pressLimitAfter(ball.momentContacts)
    ball.pressLimit = limit
    if (kind === 'balls') world.balls[second]!.pressLimit = Math.max(world.balls[second]!.pressLimit, limit)
    if (!isInCrowd) return solveNow(world, first, ball.momentContacts < 6 ? 20 : 60)
  }
  impact.bounced = false
  const speed = moverId < 0 ? 0 : world.movers[moverId]!.speed
  if (kind !== 'balls') hitPartWith(world, ball, first, second, corner)
  else if (ball.outline || world.balls[second]!.outline) hitShape(world, first, second)
  else hitBalls(world, first, second)
  if (moverId >= 0) {
    tellBalls(world, moverId, speed)
    wakeMotors(world)
  }
  if (isInCrowd) return world.crowds?.hit(world, first, kind === 'balls' ? second : -1)
  if (impact.bounced || ++ball.momentRests < RESTS_BEFORE_JOINT_SOLVE) return
  solveNow(world, first, 20)
}

function solveNow(world: SolverWorld, id: number, rounds: number): void {
  const ball = world.balls[id]!
  if (solveAround(world, id, rounds)) wakeMotors(world)
  // The pile was held in the last step, too: more solves rarely end that, and the next step goes on from its pushes. Not under a press: that needs
  // all solves, or the pile would hold it for ever.
  else if (ball.wasHeld && ball.inPile && ball.momentContacts > CONTACTS_BEFORE_JOINT_SOLVE) holdBall(world, id)
}

/** `corner` is the one with which a shape touches the part. */
function hitPartWith(world: SolverWorld, ball: Ball, first: number, second: number, corner: number): void {
  if (!ball.outline) return hitPart(world, first, second, corner)
  // Another corner on the same part is another contact, and the part does not carry the shape there yet.
  if (ball.carrierCorner !== corner) ball.carrierPart = -1
  standAt(world, ball, world.parts[second]!, corner)
  hitPart(world, first, second, corner)
  standBack(ball)
  ball.carrierCorner = corner
}

function countContactAtThisMoment(world: SolverWorld, ball: Ball): void {
  if (world.now - ball.momentTime < SAME_MOMENT) {
    ball.momentContacts++
    return
  }
  ball.momentContacts = 1
  ball.momentRests = 0
  ball.momentTime = world.now
  ball.pressLimit = 1e-9
}

/** The longer a ball stays at the same moment, the more speed into a surface counts as resting. */
function pressLimitAfter(contacts: number): number {
  if (contacts < 6) return 1e-7
  if (contacts < 12) return 1e-5
  return contacts < 18 ? 1e-4 : 1e-3
}

/** Balls have knocked a resting part away: its motor must work again from now on, not from the next step. */
function wakeMotors(world: SolverWorld): void {
  if (!world.motorsIdle) return
  for (const mover of world.awake) if (!mover.drivenByCode && mover.speed !== 0) world.nextMotorTick = world.now
}
