// Several contacts at the same moment: a corner, a pinch, a pile, a ball that rolls along a wall.
// One contact alone would push the ball into the next one. So all of them are solved together, round after round, without bounce.

import { STEP } from '../base/limits.ts'
import { brakeInSolve, brakeSpin, turnTo } from './brake.ts'
import { clearLastPush } from './contacts.ts'
import { keepEnergy } from './curve.ts'
import { brakeOnTable, pushLength } from './forces.ts'
import { dot, lengthOf } from './math.ts'
import { frictionOf } from './hit-shape.ts'
import { prepareContact } from './joint-prepare.ts'
import { applyImpulse, impulse } from './joint-push.ts'
import { LEAP_EVERY, leapAhead } from './leap.ts'
import { isPushedByGame, rememberSpeeds, stopTooHard, takeBack } from './push-limit.ts'
import { seenFromPoint, seenSpeed } from './moving.ts'
import type { Ball, Contact, SolverWorld } from './world.ts'

/** The rounds stop when no speed changes by more than this. */
const GOOD_ENOUGH = 1e-9

/**
 * A press cuts a step into pieces, and only the pushes of a piece that is at least so long are the first guess for the next one. A push has
 * a part that grows with the time, from gravity, and one that does not, from balls that still move. A guess from a short piece would make the
 * second part much too large for a long one. Half a step: chosen, because then each step that one press cuts has such a piece.
 */
const SHORTEST_TO_REMEMBER = STEP / 2

/** The most that a speed changed in this round, and the visits of contacts in all rounds so far. Shared, like `impulse`. */
const round = { change: 0, visits: 0 }

/** atStepStart: also uses the pushes of the last step as a first guess, and remembers the new ones. */
export function solveTogether(world: SolverWorld, rounds: number, atStepStart: boolean): void {
  const contacts = world.contacts
  if (atStepStart) countContacts(world)
  for (const mover of world.movers) {
    mover.speedBefore = mover.speed
    mover.holdBefore = mover.holdImpulse
    mover.solveTurn = 0
  }
  let live = 0
  let isCarried = false
  for (const contact of contacts) {
    contact.live = false
    contact.push = contact.rubX = contact.rubY = contact.rubZ = 0
    contact.turnX = contact.turnY = contact.turnZ = 0
    const ball = world.balls[contact.ball]!
    // A ball with one contact needs no joint solve. The impact handles it, with bounce.
    if (ball.held || !ball.active || (atStepStart && ball.contactCount < 2)) {
      clearLastPush(contact)
      continue
    }
    contact.live = prepareContact(world, contact, atStepStart)
    if (!contact.live) continue
    ball.touched = true
    if (contact.other >= 0) world.balls[contact.other]!.touched = true
    live++
    isCarried ||= isPushedByGame(world, contact)
  }
  if (live === 0) return
  world.jointSolves++
  if (isCarried) rememberSpeeds(world)
  runRounds(world, rounds, atStepStart)
  // Again without the part that pushed too hard: it stands still now. So this ends when no part is left.
  while (isCarried && stopTooHard(world)) {
    takeBack(world)
    runRounds(world, rounds, atStepStart)
  }
  finish(world, atStepStart)
}

function runRounds(world: SolverWorld, rounds: number, atStepStart: boolean): void {
  const contacts = world.contacts
  if (atStepStart) chooseFirstGuess(world)
  forgetSettled(world)
  for (let i = 0; i < rounds; i++) {
    round.change = 0
    for (let n = 0; n < contacts.length; n++) {
      const contact = contacts[n]!
      if (contact.live && !isSettled(world, contact)) improve(world, contact)
    }
    if (round.change < GOOD_ENOUGH) break
    if (rounds > LEAP_EVERY * 2 && i < rounds - LEAP_EVERY && leapAhead(world, i)) forgetSettled(world)
  }
}

function forgetSettled(world: SolverWorld): void {
  round.visits = 0
  for (const contact of world.contacts) {
    contact.settledAt = 0
    world.balls[contact.ball]!.changedAt = 0
    if (contact.other >= 0) world.balls[contact.other]!.changedAt = 0
  }
}

/**
 * The last visit changed nothing, and nobody has pushed the balls of this contact since then. So a visit would calculate the same again. In a
 * room full of balls, that is most of the visits: only those around the last hit still change.
 */
function isSettled(world: SolverWorld, { settledAt, ball, other }: Contact): boolean {
  return settledAt > world.balls[ball]!.changedAt && (other < 0 || settledAt > world.balls[other]!.changedAt)
}

/**
 * A contact with another ball counts double for that ball, because it rests on something that can move. A shape also has the table that
 * brakes it, so the push of one ball that leans on it is solved together with its brake.
 */
function countContacts(world: SolverWorld): void {
  for (const id of world.there) world.balls[id]!.contactCount = world.balls[id]!.mostBraked > 0 ? 1 : 0
  for (const contact of world.contacts) {
    world.balls[contact.ball]!.contactCount++
    if (contact.other >= 0) world.balls[contact.other]!.contactCount += 2
  }
}

/**
 * The pushes of the last step are a good first guess while a pile rests, but a bad one when something has let go.
 * Then 20 rounds cannot take them back, and the walls that still push would shoot the balls away. It is worst after a jam:
 * there no pushes are right, so they grow in every step. So start with whichever is closer to the answer: the last pushes, or none.
 */
function chooseFirstGuess(world: SolverWorld): void {
  const errorWithout = worstError(world)
  for (const contact of world.contacts) if (contact.live) startWithLastPush(world, contact)
  for (const contact of world.contacts) if (contact.live) brakeShapes(world, contact)
  if (worstError(world) <= errorWithout) return
  for (const contact of world.contacts) {
    if (!contact.live) continue
    impulse.push = -contact.push
    impulse.rubX = -contact.rubX
    impulse.rubY = -contact.rubY
    impulse.rubZ = -contact.rubZ
    applyImpulse(world, contact)
    contact.push = contact.rubX = contact.rubY = contact.rubZ = 0
    turnTo(world.balls[contact.ball]!, contact, 0, 0, 0)
  }
}

/** How far the worst contact is from its answer, in m/s: it still closes too fast, or it pushes although it opens. */
function worstError(world: SolverWorld): number {
  let worst = 0
  for (const contact of world.contacts) {
    if (!contact.live) continue
    const tooSlow = contact.wantedSpeed - speedAlongNormal(world, contact)
    worst = Math.max(worst, tooSlow > 0 ? tooSlow : Math.min(-tooSlow, contact.push / contact.impulseForSpeed))
  }
  return worst
}

/** The speed at which the contact opens. Below 0 it closes. */
function speedAlongNormal(world: SolverWorld, contact: Contact): number {
  const { nx, ny, nz } = contact
  const ball = world.balls[contact.ball]!
  const vn = dot(ball.vx, ball.vy, ball.vz, nx, ny, nz)
  if (contact.other >= 0) {
    const other = world.balls[contact.other]!
    return other.held ? vn : vn - dot(other.vx, other.vy, other.vz, nx, ny, nz)
  }
  const moverId = world.parts[contact.part]!.mover
  if (moverId < 0 || world.movers[moverId]!.waiting) return vn
  const mover = world.movers[moverId]!
  return vn - mover.speed * contact.leverNormal - (mover.middleVx * nx + mover.middleVy * ny)
}

function startWithLastPush(world: SolverWorld, contact: Contact): void {
  const { nx, ny, nz } = contact
  // A press cuts a step into pieces, and gravity pushes for a shorter time in a shorter piece.
  const share = pushLength(world) / world.lastPushLength
  contact.push = contact.lastPush * share
  // The normal may have turned since then. Keep only what still lies along the surface.
  const v = dot(contact.lastRubX, contact.lastRubY, contact.lastRubZ, nx, ny, nz)
  contact.rubX = (contact.lastRubX - v * nx) * share
  contact.rubY = (contact.lastRubY - v * ny) * share
  contact.rubZ = (contact.lastRubZ - v * nz) * share
  impulse.push = contact.push
  impulse.rubX = contact.rubX
  impulse.rubY = contact.rubY
  impulse.rubZ = contact.rubZ
  applyImpulse(world, contact)
  // A ball that has rolled off the ground with the brake begins without.
  if (contact.brake > 0)
    turnTo(world.balls[contact.ball]!, contact, contact.lastTurnX * share, contact.lastTurnY * share, contact.lastTurnZ * share)
}

/** One contact gets its wanted speed. */
function improve(world: SolverWorld, contact: Contact): void {
  const ball = world.balls[contact.ball]!
  const { nx, ny, nz } = contact
  let rx = ball.vx
  let ry = ball.vy
  let rz = ball.vz
  const radius = contact.nest > 0 ? 0 : ball.radius
  let wx = ball.wx * radius
  let wy = ball.wy * radius
  let wz = ball.wz * radius
  let friction = 0
  // A part that gives way also changes by its other contacts, and a shape by its brake.
  let canSettle = !ball.outline
  let easiness = ball.inverseMass + radius * radius * ball.inverseInertia
  if (contact.part >= 0) {
    const part = world.parts[contact.part]!
    friction = ball.outline ? 0 : part.friction * ball.grip + contact.nest
    if (part.mover >= 0) {
      const mover = world.movers[part.mover]!
      if (!mover.waiting) {
        canSettle = false
        seenFromPoint(mover, contact.leverX, contact.leverY, contact.leverZ, rx, ry, rz)
        rx = seenSpeed.x
        ry = seenSpeed.y
        rz = seenSpeed.z
        easiness +=
          dot(contact.leverX, contact.leverY, contact.leverZ, contact.leverX, contact.leverY, contact.leverZ) *
          mover.inverseInertia
      }
    }
  } else {
    const other = world.balls[contact.other]!
    if (other.outline) canSettle = false
    friction = (ball.outline || other.outline ? frictionOf(ball, other) : world.ballFriction) * (ball.grip * other.grip)
    if (!other.held) {
      rx -= other.vx
      ry -= other.vy
      rz -= other.vz
      wx += other.wx * other.radius
      wy += other.wy * other.radius
      wz += other.wz * other.radius
      easiness += other.inverseMass + other.radius * other.radius * other.inverseInertia
    }
  }
  const vn = dot(rx, ry, rz, nx, ny, nz)
  // A contact can push, but not pull. The sum of all rounds must stay above 0, not each change.
  const push = Math.max(0, contact.push + (contact.wantedSpeed - vn) * contact.impulseForSpeed)
  impulse.push = push - contact.push
  contact.push = push

  let rubX = contact.rubX - (rx - vn * nx - contact.slipX - (wy * nz - wz * ny)) / easiness
  let rubY = contact.rubY - (ry - vn * ny - contact.slipY - (wz * nx - wx * nz)) / easiness
  let rubZ = contact.rubZ - (rz - vn * nz - contact.slipZ - (wx * ny - wy * nx)) / easiness
  const rubbing = lengthOf(rubX, rubY, rubZ)
  const most = friction * push
  if (rubbing > most) {
    const share = rubbing > 0 ? most / rubbing : 0
    rubX *= share
    rubY *= share
    rubZ *= share
  }
  impulse.rubX = rubX - contact.rubX
  impulse.rubY = rubY - contact.rubY
  impulse.rubZ = rubZ - contact.rubZ
  contact.rubX = rubX
  contact.rubY = rubY
  contact.rubZ = rubZ
  applyImpulse(world, contact)
  round.change = Math.max(round.change, Math.abs(impulse.push) * ball.inverseMass)
  const { turnX, turnY, turnZ } = contact
  if (contact.brake > 0 && radius > 0) round.change = Math.max(round.change, brakeInSolve(ball, contact, contact.brake * push))
  round.change = Math.max(round.change, brakeShapes(world, contact))
  round.visits++
  const hasPushed = impulse.push !== 0 || impulse.rubX !== 0 || impulse.rubY !== 0 || impulse.rubZ !== 0
  const hasTurned = turnX !== contact.turnX || turnY !== contact.turnY || turnZ !== contact.turnZ
  if (canSettle && !hasPushed && !hasTurned) {
    contact.settledAt = round.visits
    return
  }
  ball.changedAt = round.visits
  if (contact.other >= 0) world.balls[contact.other]!.changedAt = round.visits
}

/** The table brakes the shapes of this contact. Returns the largest change of a speed. */
function brakeShapes(world: SolverWorld, contact: Contact): number {
  const ball = world.balls[contact.ball]!
  const change = ball.outline ? brakeOnTable(ball) : 0
  if (contact.other < 0) return change
  const other = world.balls[contact.other]!
  return other.outline && !other.held ? Math.max(change, brakeOnTable(other)) : change
}

/** Keeps the pushes for the next step, keeps the speed along curves, and allows the tiny speed that is left over. */
function finish(world: SolverWorld, atStepStart: boolean): void {
  let leftOver = 0
  const remembers = atStepStart && world.stepLength >= SHORTEST_TO_REMEMBER
  if (remembers) world.lastPushLength = pushLength(world)
  for (const contact of world.contacts) {
    if (!contact.live) {
      if (atStepStart) clearLastPush(contact)
      continue
    }
    if (remembers) {
      contact.lastPush = contact.push
      contact.lastRubX = contact.rubX
      contact.lastRubY = contact.rubY
      contact.lastRubZ = contact.rubZ
      contact.lastTurnX = contact.turnX
      contact.lastTurnY = contact.turnY
      contact.lastTurnZ = contact.turnZ
    }
    leftOver = Math.max(leftOver, contact.wantedSpeed - speedAfterSolve(world, contact))
    const part = contact.part >= 0 ? world.parts[contact.part]! : null
    if (part && (part.spinBrake > 0 || part.grounds.length > 0) && contact.nest === 0)
      brakeSpin(world.balls[contact.ball]!, part, contact.nx, contact.ny, contact.nz, contact.push, contact.brake)
  }
  // The search for the next contact would find these contacts again and again, if it saw the speed that is left over.
  const pressLimit = Math.max(1e-7, Math.min(2e-3, 1.2 * leftOver))
  for (const contact of world.contacts) {
    if (!contact.live) continue
    raisePressLimit(world.balls[contact.ball]!, pressLimit)
    if (contact.other >= 0) raisePressLimit(world.balls[contact.other]!, pressLimit)
  }
}

function raisePressLimit(ball: Ball, limit: number): void {
  ball.pressLimit = Math.max(ball.pressLimit, limit)
}

const followsCurve = (ball: Ball, { part, corner }: Contact): boolean => ball.curvePart === part && ball.curveCorner === corner

function speedAfterSolve(world: SolverWorld, contact: Contact): number {
  const { nx, ny, nz } = contact
  const ball = world.balls[contact.ball]!
  ball.search = true
  const vn = speedAlongNormal(world, contact)
  if (contact.other >= 0) {
    world.balls[contact.other]!.search = true
    return vn
  }
  if (world.parts[contact.part]!.mover >= 0) return vn
  if (contact.oldCurveSpeed > 0 || (contact.wantedSpeed > 0 && followsCurve(ball, contact))) {
    const tx = ball.vx - vn * nx
    const ty = ball.vy - vn * ny
    const tz = ball.vz - vn * nz
    const k = keepEnergy(tx * tx + ty * ty + tz * tz, contact.oldCurveSpeed, contact.wantedSpeed)
    ball.vx += k * tx
    ball.vy += k * ty
    ball.vz += k * tz
  }
  return vn
}
