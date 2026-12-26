// Before several contacts are solved together: is each contact really there, and which speed should the ball leave with?

import { STEP } from '../base/limits.ts'
import { askGame, askMeeting, NORMAL_BOUNCE, PASS, stops } from './ask-game.ts'
import { brakeUnder } from './brake.ts'
import { REMEMBER, TOUCH } from './constants.ts'
import { DEEPEST_REST } from './contact-time.ts'
import { isThere } from './contacts.ts'
import { letHopEnd, onCurve, outgoingSpeed, slip, slipFromTurn } from './curve.ts'
import { pressedTogether, pullBetween, tellBallHit } from './hit-balls.ts'
import { easeOf, letThrough } from './hit-shape.ts'
import { comesBackWith, hopToward, rememberHop } from './hops.ts'
import { correctionNow, loosenessAt, pressedAt, pulledAt, restSpeedAt, restSpeedOf, speedToReport } from './impact.ts'
import { dot, lengthOf } from './math.ts'
import { lever, leverAt, seenFromPoint, seenSpeed } from './moving.ts'
import { findNest, nest } from './nest.ts'
import { LIES_ON } from './motor.ts'
import { passes } from './shape-room.ts'
import { gapThere, meet, meeting, standAt, standBack } from './shape-touch.ts'
import { fills, pushAgainstWay, surface } from './shapes.ts'
import type { Ball, Contact, Part, SolverWorld } from './world.ts'

/** Contacts further apart than this do not count when the solve runs in the middle of a step. */
const TOUCHES_NOW = 1e-7

/** Works out everything about the contact that stays the same in all rounds. Returns false if it does not count now. */
export function prepareContact(world: SolverWorld, contact: Contact, atStepStart: boolean): boolean {
  const ball = world.balls[contact.ball]!
  const isCarried = contact.part >= 0 && contact.part === ball.carrierPart && !ball.leftCarrier
  const reach = isCarried ? LIES_ON : atStepStart ? REMEMBER : TOUCHES_NOW
  if (contact.part >= 0) {
    // Without a touch, there is no direction, and moveOut() does nothing.
    if (ball.outline) contact.nx = contact.ny = 0
    standAt(world, ball, world.parts[contact.part]!, contact.corner)
    const isLive = preparePart(world, contact, ball, reach, atStepStart)
    standBack(ball)
    // Also if a part moves into it now, and the contact is left to the search. Else, its neighbors would move it into the part, step by step.
    if (ball.outline) moveOut(contact, ball, null, atStepStart)
    return isLive
  }
  if (ball.outline || world.balls[contact.other]!.outline) return prepareShape(world, contact, ball, reach, atStepStart)
  return prepareBalls(world, contact, ball, reach)
}

function preparePart(world: SolverWorld, contact: Contact, ball: Ball, reach: number, atStepStart: boolean): boolean {
  const part = world.parts[contact.part]!
  if (!stops(ball, part)) return false
  contact.gap = gapThere(world, part, ball)
  if (contact.gap > reach || !surface.onPart) return false
  const isFilled = fills(part, ball.radius)
  if (isFilled && part.mover < 0) pushAgainstWay(part, ball.vx, ball.vy, ball.vz)
  findNest(world, part, ball)
  const { nx, ny, nz } = surface
  contact.nest = nest.strength
  contact.nx = nx
  contact.ny = ny
  contact.nz = nz
  contact.leverNormal = 0
  let inverseInertia = 0
  let rx = ball.vx
  let ry = ball.vy
  let rz = ball.vz
  if (part.mover >= 0) {
    const mover = world.movers[part.mover]!
    const d = contact.nest > 0 ? 0 : contact.gap + ball.radius
    leverAt(mover, ball.x - nx * d, ball.y - ny * d, ball.z - nz * d)
    contact.leverX = lever.x
    contact.leverY = lever.y
    contact.leverZ = lever.z
    contact.leverNormal = dot(lever.x, lever.y, lever.z, nx, ny, nz)
    if (!mover.waiting) {
      inverseInertia = mover.inverseInertia
      seenFromPoint(mover, lever.x, lever.y, lever.z, rx, ry, rz)
      rx = seenSpeed.x
      ry = seenSpeed.y
      rz = seenSpeed.z
    }
  }
  const vn = dot(rx, ry, rz, nx, ny, nz)
  if (atStepStart && part.mover >= 0 && startsWithHit(world, contact, ball, part, vn)) return false
  let answer = -1
  const comesBack =
    comesBackWith(world, ball, contact.part, contact.corner) || (part.mover < 0 ? hopToward(world, ball, nx, ny, nz) : 0)
  if (part.asksGame && vn < 0) {
    // A ball that lies in a corner makes no impact, but the game may want to let it fall or to throw it.
    const pull = dot(ball.ax, ball.ay, ball.az, nx, ny, nz)
    const correction = correctionNow(world, pull, 0)
    const isCarried = part.mover >= 0 && ball.carrierPart === contact.part
    const looseness = part.mover >= 0 ? loosenessAt(world.movers[part.mover]!, contact.leverNormal, isCarried) : 0
    const speed = -(vn + correction) - comesBack
    const pulled = part.mover >= 0 ? pulledAt(world.movers[part.mover]!, contact.leverNormal) : 0
    const restSpeed = restSpeedAt(world, ball, pull) + pressedAt(world, contact.ball, ball, contact.part) + pulled
    const reported = speedToReport(world, speed, isCarried, looseness, restSpeed)
    answer = askGame(world, contact.ball, contact.part, reported)
    if (answer === PASS) return false
    answer = Math.max(0, answer - correction)
  }
  // Off a flat part that moves, it hopped only because the part turns, and the part paid for that. Then the ball gets nothing back, as in hitPart().
  const paidItself = part.mover < 0 || part.curved
  contact.oldCurveSpeed = paidItself ? Math.max(0, Math.min(comesBack, -vn)) : 0
  onCurve.speed = 0
  let hop = contact.nest > 0 || isFilled ? 0 : outgoingSpeed(world, part, ball, contact.gap, rx, ry, rz)
  // Off a hinge without a coil, or with one that is off, a ball leaves no faster than it came, because nobody pays for more. See payForHop() in hit-part.ts.
  if (inverseInertia > 0 && !world.movers[part.mover]!.on) hop = Math.min(hop, Math.max(0, -vn))
  contact.wantedSpeed = Math.max(hop, answer)
  slip.x = slip.y = slip.z = 0
  if (part.mover >= 0 && contact.nest === 0) slipFromTurn(world, world.movers[part.mover]!, ball, ball.radius)
  contact.slipX = slip.x
  contact.slipY = slip.y
  contact.slipZ = slip.z
  // What the game throws away does not follow the curve, and comes back with an impact.
  let curveSpeed = hop > answer ? hop : 0
  // Off a flat part, or one that takes the ball along, it hops only because the part turns.
  contact.speedOnCurve = onCurve.speed
  contact.hop = onCurve.speed > 0 ? curveSpeed : 0
  if (contact.hop > 0) ball.hops = true
  // The step began while the ball hops off a curve. It comes down with all of that speed.
  if (part.curved && vn > 0) curveSpeed = Math.max(curveSpeed, Math.min(vn, comesBack))
  if (part.mover >= 0) {
    ball.carrierPart = contact.part
    ball.carrierCorner = contact.corner
    ball.carrierSpeed = curveSpeed
    ball.touchTime = world.time + world.now
    ball.leftCarrier = false
    ball.rolls = false
    ball.restX = ball.restY = ball.restZ = 0
    letHopEnd(ball, contact.wantedSpeed)
  } else if (contact.wantedSpeed > 0) ball.lastPart = ball.outline ? -1 : contact.part
  if (part.curved && contact.wantedSpeed > 0) rememberHop(ball, contact.part, contact.corner, curveSpeed)
  contact.impulseForSpeed = 1 / (ball.inverseMass + contact.leverNormal * contact.leverNormal * inverseInertia)
  const isLeft = ball.leftDeep && part.mover < 0
  contact.closing = isLeft
    ? speedOfLeft(world, contact, ball)
    : ball.outline && contact.gap <= 0
      ? 0
      : closingSpeed(world, contact.gap)
  contact.wantedSpeed += contact.closing
  // A shape never rolls.
  contact.brake = ball.outline ? 0 : brakeUnder(ball, part)
  return true
}

/**
 * The game gave the solid a new speed, and it goes into a ball that lies on it. That is a hit, however many other things the ball touches. This
 * solve has no bounce, so it leaves the contact to the search, which finds it at once. Without this, a ball in front of a plunger gets another
 * speed than one that is 0.01 mm away. A flipper has a weight and gets faster little by little, and one that had to stop begins slowly again.
 * vn: the speed of the ball away from the solid, seen from it.
 */
function startsWithHit(
  world: SolverWorld,
  { part: id, corner, leverNormal }: Contact,
  ball: Ball,
  part: Part,
  vn: number,
): boolean {
  const mover = world.movers[part.mover]!
  if (vn > -world.noBounceSpeed || !mover.drivenByCode || mover.waiting || mover.slowed < 1 || part.bounce * ball.bounce === 0)
    return false
  const { nx, ny, nz } = surface
  const pull = dot(ball.ax, ball.ay, ball.az, nx, ny, nz)
  const speed = -(vn + correctionNow(world, pull, 0)) - comesBackWith(world, ball, id, corner)
  return speed > restSpeedAt(world, ball, pull) + loosenessAt(mover, leverNormal, ball.carrierPart === id)
}

function prepareBalls(world: SolverWorld, contact: Contact, ball: Ball, reach: number): boolean {
  const other = world.balls[contact.other]!
  if (!isThere(other)) return false
  const dx = ball.x - other.x
  const dy = ball.y - other.y
  const dz = ball.z - other.z
  const d = lengthOf(dx, dy, dz)
  contact.gap = d - ball.radius - other.radius
  if (contact.gap > reach || d < 1e-14) return false
  contact.nx = dx / d
  contact.ny = dy / d
  contact.nz = dz / d
  // Balls that are solved together never come to hitBalls().
  tellBallHit(world, contact.ball, contact.other, contact.nx, contact.ny, contact.nz)
  contact.nest = 0
  contact.brake = 0
  const isLeft = ball.leftDeep || other.leftDeep
  contact.wantedSpeed = contact.closing = isLeft ? speedOfLeft(world, contact, ball) : closingSpeed(world, contact.gap)
  contact.oldCurveSpeed = contact.slipX = contact.slipY = contact.slipZ = 0
  contact.impulseForSpeed = 1 / (ball.inverseMass + (other.held ? 0 : other.inverseMass))
  return true
}

/** The same if at least one of them is a shape. The game may answer here, too, because a pressed ball comes here without a hit. */
function prepareShape(world: SolverWorld, contact: Contact, ball: Ball, reach: number, atStepStart: boolean): boolean {
  const other = world.balls[contact.other]!
  if (!isThere(other) || passes(ball, other)) return false
  contact.gap = meet(ball, other)
  if (contact.gap > reach) return false
  const { nx, ny, nz } = meeting
  const ease = easeOf(ball, nz) + easeOf(other, nz)
  // It lies on a shape that a part of the game holds, or that has another one below it.
  if (ease < 1e-9) return false
  const stays = other.held ? 0 : 1
  const vn = dot(ball.vx - other.vx * stays, ball.vy - other.vy * stays, ball.vz - other.vz * stays, nx, ny, nz)
  let answer = 0
  if (vn < 0) {
    const correction = correctionNow(world, pullBetween(ball, other, nx, ny, nz), 0)
    const restSpeed = restSpeedOf(world, pressedTogether(ball, other, nx, ny, nz))
    const reported = speedToReport(world, Math.max(0, -(vn + correction)), false, 0, restSpeed)
    const told = askMeeting(world, contact.ball, contact.other, reported)
    if (told === PASS) {
      letThrough(ball, other)
      return false
    }
    if (told !== NORMAL_BOUNCE) answer = Math.max(0, told - correction)
  }
  contact.nx = nx
  contact.ny = ny
  contact.nz = nz
  contact.nest = 0
  // This contact can be a used one, from a ball that rolled on a floor with a brake.
  contact.brake = 0
  const isMovedOut = ball.outline && other.outline && contact.gap < 0
  if (isMovedOut) moveOut(contact, ball, other.held ? null : other, atStepStart)
  contact.closing = isMovedOut ? 0 : closingSpeed(world, contact.gap)
  contact.wantedSpeed = answer + contact.closing
  contact.oldCurveSpeed = contact.slipX = contact.slipY = contact.slipZ = 0
  contact.impulseForSpeed = 1 / ease
  return true
}

/**
 * Only at the start of a step, before anything moves: takes a shape out of the solid or the shape that it is in, as far as it is deeper than what rests
 * may be, and without a speed. A speed would have to beat the brakes of a whole row of shapes. The rounds of a step cannot find such a push, so it
 * would grow from step to step, and long after a press, the row would creep. The heavier one of two goes as far as the lighter one, or an overlap
 * would go through a row very slowly.
 */
function moveOut({ gap, nx, ny }: Contact, shape: Ball, other: Ball | null, atStepStart: boolean): void {
  const tooDeep = -gap - DEEPEST_REST
  if (!atStepStart || tooDeep <= 0) return
  const way = Math.min(MOST_PARTED * STEP, tooDeep) / (other ? 2 : 1)
  shape.x += nx * way
  shape.y += ny * way
  if (!other) return
  other.x -= nx * way
  other.y -= ny * way
}

/**
 * What a crowd has left in each other is parted by place, see settle.ts: a speed would be energy from nothing. But where a weight presses, each solve lets
 * the ball sink by a hair, and there is no room. So there it goes as slowly as a ball that rests as deep as it may, with 0.2 mm/s at most.
 */
function speedOfLeft(world: SolverWorld, { gap }: Contact, { ax, ay, az }: Ball): number {
  return gap < 0 && ax === 0 && ay === 0 && az === 0 ? 0 : closingSpeed(world, Math.max(gap, -DEEPEST_REST))
}

/** The fastest that an overlap goes, in m/s. */
const MOST_PARTED = 0.05

/** This share of a small gap closes in a step. Chosen: far enough from 1 for any rounding, and after three steps a thousandth of the gap is left. */
const CLOSES = 0.9

/**
 * Lets most of a small gap close within this step. Not all of it: the two would touch exactly at the end of the step, and a rounding would decide
 * whether that is still in it. Pushes an overlap apart slowly: not faster in a short piece of a step, because the balls keep this speed.
 */
function closingSpeed(world: SolverWorld, gap: number): number {
  if (gap > TOUCH) return (-CLOSES * gap) / world.stepLength
  if (gap < -1e-6) return Math.min(MOST_PARTED, (-0.1 * gap) / Math.max(world.stepLength, STEP))
  return 0
}
