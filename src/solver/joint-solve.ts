// Several contacts at the same moment: a corner, a pinch, a pile, a ball that rolls along a wall.
// One contact alone would push the ball into the next one. So all of them are solved together, round after round, without bounce.

import { STEP } from '../base/limits.ts'
import { bounceInTurn } from './bounce-in-turn.ts'
import { brakeInSolve, brakeSpin, turnTo } from './brake.ts'
import { IN_LINE, TOUCH } from './constants.ts'
import { pressLimitAt } from './contact-time.ts'
import { clearLastPush } from './contacts.ts'
import { brakeOnTable, pushLength } from './forces.ts'
import { dot, lengthOf } from './math.ts'
import { along, keepSpeedOnCurve } from './hit-part.ts'
import { rememberHop } from './hops.ts'
import { findGroups, findPiles, groupOf, hasMover, isPressed, mayHavePile, moverOf } from './groups.ts'
import { frictionOf } from './hit-shape.ts'
import { prepareContact } from './joint-prepare.ts'
import { applyImpulse, impulse } from './joint-push.ts'
import { LEAP_EVERY, leapAhead } from './leap.ts'
import { isPushedByGame, rememberSpeeds, stopTooHard, takeBack } from './push-limit.ts'
import { tellBalls } from './near-movers.ts'
import { lever, seenFromPoint, seenSpeed } from './moving.ts'
import { surface } from './shapes.ts'
import type { Ball, Contact, SolverWorld } from './world.ts'

/** The rounds stop when no speed changes by more than this. */
const GOOD_ENOUGH = 1e-9
/**
 * The same in a pile, as a share of the speed of its fastest ball, and never more than MOST_LEFT. 1,000 rounds would not end a pile, and the next step
 * goes on from its pushes. Chosen: with a hundredth, some piles take three times as long to come to rest, and with 1e-4 m/s for all, some never do.
 */
const GOOD_FOR_PILE = 1e-3
const MOST_LEFT = 1e-4
/** A pile gets at least so many rounds. With 20, too much speed is left over, and each rest of it is a touch that starts another solve. */
const ROUNDS_FOR_PILE = 60

/**
 * A press cuts a step into pieces, and only the pushes of a piece that is at least so long are the first guess for the next one. A push has
 * a part that grows with the time, from gravity, and one that does not, from balls that still move. A guess from a short piece would make the
 * second part much too large for a long one. Half a step: chosen, because then each step that one press cuts has such a piece.
 */
const SHORTEST_TO_REMEMBER = STEP / 2

/**
 * The most that a speed changed in this round, the visits of contacts in all rounds so far, the change that ends them, how much of the last pushes is
 * the first guess, whether the table brakes a shape, and how often a part has pushed too hard, see stopTooHard(). Shared, like `impulse`.
 */
export const round = {
  change: 0,
  visits: 0,
  enough: GOOD_ENOUGH,
  share: 1,
  hasShapes: false,
  tries: 0,
  pressed: [] as readonly Contact[],
}

const NO_CONTACTS: readonly Contact[] = []

/** Solves all groups at the start of a step. */
export function solveAtStart(world: SolverWorld): void {
  const wedged = countContacts(world)
  if (wedged > 1 || mayHavePile(world)) {
    const groups = findGroups(world, 2)
    if (mayHavePile(world)) findPiles(world)
    for (const group of groups) solve(world, group, 20, true)
  }
  // Most steps of a game: nothing to sort, because the contacts of the other balls do not count.
  else if (wedged === 1) solve(world, world.contacts, 20, true)
  else for (const contact of world.contacts) clearLastPush(contact)
  if (world.stepLength >= SHORTEST_TO_REMEMBER) world.lastPushLength = pushLength(world)
}

/** Deeper than this, in m, nothing comes to rest in a solid. See DEEPEST_REST, which is a little less. */
const INSIDE = 1e-5

/** So much speed into a surface, in m/s, may a solve leave to the search as rest. */
const MOST_LEFT_OVER = 2e-3

/** So much work of the walls, in m²/s², is no rounding or an end of the rounds that is good enough. */
const UNPAID = 1e-5

/** Solves the group of this ball in the middle of a step. Returns false if nothing in it can carry a ball. */
export function solveAround(world: SolverWorld, ball: number, rounds: number): boolean {
  const group = groupOf(world, ball)
  bounceInTurn(world, group)
  solve(world, group, rounds, false)
  return hasMover(world, group)
}

/** Balls on the same moving part feel each other through it. */
export function solveCarried(world: SolverWorld): void {
  for (const group of findGroups(world)) if (hasMover(world, group)) solve(world, group, 20, false)
}

/** atStepStart: also uses the pushes of the last step as a first guess, and remembers the new ones. */
function solve(world: SolverWorld, contacts: Contact[], leastRounds: number, atStepStart: boolean): void {
  world.group = contacts
  const { inPile } = world.balls[contacts[0]!.ball]!
  const rounds = inPile ? Math.max(leastRounds, ROUNDS_FOR_PILE) : leastRounds
  let live = 0
  let isCarried = false
  let isOnCurve = false
  let mayPay = false
  let hasShapes = false
  let hasOverlap = false
  let isInside = false
  // At the start of a step, countContacts() has done it.
  if (!atStepStart) for (const contact of contacts) world.balls[contact.ball]!.hops = false
  for (const contact of contacts) {
    contact.live = false
    contact.push = contact.rubX = contact.rubY = contact.rubZ = 0
    contact.turnX = contact.turnY = contact.turnZ = 0
    const ball = world.balls[contact.ball]!
    // A ball with one contact needs no joint solve. The impact handles it, with bounce. But on a pile, its impact would shake all others in each step.
    if (ball.held || !ball.active || (atStepStart && ball.contactCount < 2 && !(inPile && contact.other >= 0))) {
      clearLastPush(contact)
      continue
    }
    contact.hop = 0
    contact.live = prepareContact(world, contact, atStepStart)
    if (!contact.live) continue
    forgetSettled(world, contact)
    ball.touched = true
    if (contact.other >= 0) world.balls[contact.other]!.touched = true
    live++
    const mover = moverOf(world, contact)
    if (mover) {
      mover.speedBefore = mover.speed
      mover.holdBefore = mover.holdImpulse
      mover.solveTurn = 0
    }
    hasShapes ||= ball.mostBraked > 0 || (contact.other >= 0 && world.balls[contact.other]!.mostBraked > 0)
    isOnCurve ||= ball.hops
    mayPay ||= contact.oldCurveSpeed > 0
    contact.paysHops = false
    hasOverlap ||= contact.closing > 0
    isInside ||= contact.gap < -INSIDE
    isCarried ||= isPushedByGame(world, contact)
  }
  if (atStepStart && !inPile) for (const contact of contacts) if (contact.live && hasLeft(world, contact)) contact.live = false
  if (live === 0) return
  world.jointSolves++
  // Not before: in its answer to a touch, the game may step another world.
  round.hasShapes = hasShapes
  round.enough = inPile ? enoughForPile(world) : GOOD_ENOUGH
  if (isOnCurve || mayPay) findWhoPaysHops(world, isOnCurve)
  // What a changed solid left inside of a wall must come out, however long it takes. And a press needs the room that an overlap gives back.
  const mayLeave = hasOverlap && !isInside && !isPressed(world, contacts)
  if (isCarried || isOnCurve || mayLeave) rememberSpeeds(world)
  // Not on a curve: what ends a hop there would stay for the solve with friction.
  round.tries = atStepStart && !isOnCurve ? 0 : 2
  round.pressed = NO_CONTACTS
  runRounds(world, rounds, atStepStart)
  // Again without the hop of a ball that something stops, the part that pushed too hard, which stands still now, or the overlaps that cannot part. So this
  // ends when none is left.
  while ((isOnCurve && endHops(world)) || (isCarried && stopTooHard(world, round)) || (mayLeave && leaveOverlaps(world))) {
    takeBack(world)
    forgetAllSettled(world)
    runRounds(world, rounds, atStepStart)
  }
  // For a crowd, which does not begin here.
  round.tries = 0
  round.pressed = NO_CONTACTS
  // Not in a pile: with it, a shot into a crowd left five times as much energy in the balls as the exact way.
  if (!inPile) for (const { live, ball } of contacts) if (live) takeUnpaid(world, ball)
  finish(world, atStepStart)
}

/**
 * Friction can lock a ball in a narrow wedge: the harder both sides push, the harder they hold it. If it is a little too deep in one of them, no push takes it
 * out, so the pushes grow in each round. Then the ball still closes faster than the search takes for rest, which would find it there again and again, and it
 * would be held in each step, with all that leans on it. So the balls of such a jam stay as deep as they are. Returns false if there is none.
 */
function leaveOverlaps(world: SolverWorld): boolean {
  const closesStill = (one: Contact): boolean =>
    one.live && one.gap < 0 && speedAlongNormal(world, one) < -pressLimitAt(one.gap, MOST_LEFT_OVER)
  if (round.change < round.enough || !world.group.some(closesStill)) return false
  let areThere = false
  for (const contact of world.group) {
    if (!contact.live || contact.closing <= 0) continue
    contact.wantedSpeed -= contact.closing
    contact.closing = 0
    areThere = true
  }
  return areThere
}

/**
 * Seen from the part, its push gives a ball only the speed that the contact wants, of a bounce, a hop, or the end of an overlap: the work of the push, for a
 * ball of 1 kg, is the push times that speed. So the swing of a flipper is not counted here. But in a gap that is some thousandths of a millimeter
 * narrower than the ball, two sides push nearly exactly against each other. Then the rounds end long before they have taken back too much push, and what is
 * left of it would throw the ball out. So the ball gets slower, until the work is right.
 */
function takeUnpaid(world: SolverWorld, id: number): void {
  const ball = world.balls[id]!
  // The brakes of a shape take part in the rounds, too.
  if (ball.outline) return
  let work = 0
  let paid = 0
  for (const contact of world.group) {
    if (!contact.live || contact.ball !== id || contact.part < 0) continue
    const push = contact.push * ball.inverseMass
    work += push * speedAlongNormal(world, contact)
    paid += push * Math.max(0, contact.wantedSpeed)
  }
  if (work - paid < UNPAID) return
  const { vx, vy, vz, wx, wy, wz } = ball
  const now = dot(vx, vy, vz, vx, vy, vz) + (ball.inverseMass / ball.inverseInertia) * dot(wx, wy, wz, wx, wy, wz)
  // Half of what it had without these pushes, seen along its speed. The answer of: share² × now = share × (now - work) + paid.
  const half = (now - work) / 2
  const share = (half + Math.sqrt(half * half + now * paid)) / now
  // It stands still, and only the part moves. Or it is so fast that these squares are no numbers any more.
  if (!Number.isFinite(share)) return
  ball.vx *= share
  ball.vy *= share
  ball.vz *= share
  ball.wx *= share
  ball.wy *= share
  ball.wz *= share
}

/**
 * Has the ball just rolled from this side over a corner to the next one, which is nearly in one line with it? The first side would take the pull of gravity,
 * and give it to the other so slowly that the rounds end before. So the ball would go uphill for a moment without paying for it. Without this side, only
 * the other one carries it. If the ball comes back, the search finds the side again.
 */
function hasLeft({ balls, parts, group }: SolverWorld, { ball: id, part, gap, nx, ny, nz }: Contact): boolean {
  if (part < 0 || parts[part]!.mover >= 0 || gap <= TOUCH) return false
  const { vx, vy, vz, pushedX, pushedY, pushedZ } = balls[id]!
  if (dot(vx - pushedX, vy - pushedY, vz - pushedZ, nx, ny, nz) <= 0) return false
  return group.some((one) => one.live && one.ball === id && one.gap <= TOUCH && dot(one.nx, one.ny, one.nz, nx, ny, nz) > IN_LINE)
}

function enoughForPile({ group, balls }: SolverWorld): number {
  let fastest = 0
  for (const { ball, other } of group) {
    fastest = Math.max(fastest, balls[ball]!.startSpeedSquared)
    if (other >= 0) fastest = Math.max(fastest, balls[other]!.startSpeedSquared)
  }
  return Math.max(GOOD_ENOUGH, Math.min(MOST_LEFT, GOOD_FOR_PILE * Math.sqrt(fastest)))
}

function runRounds(world: SolverWorld, rounds: number, atStepStart: boolean): void {
  if (atStepStart) chooseFirstGuess(world)
  round.visits = 0
  // Nothing in a round changes who is live, and in a full pile a quarter of them is not. Not a new list, which would make garbage in each solve.
  const { live } = world.groups
  let count = 0
  for (const contact of world.group) if (contact.live) live[count++] = contact
  for (let i = 0; i < rounds; i++) {
    round.change = 0
    for (let n = 0; n < count; n++) {
      const contact = live[n]!
      if (!isSettled(world, contact)) improve(world, contact)
    }
    if (round.change < round.enough) break
    if (rounds > LEAP_EVERY * 2 && i < rounds - LEAP_EVERY && leapAhead(world, i)) forgetAllSettled(world)
  }
}

function forgetAllSettled(world: SolverWorld): void {
  round.visits = 0
  for (const contact of world.group) forgetSettled(world, contact)
}

function forgetSettled({ balls }: SolverWorld, contact: Contact): void {
  contact.settledAt = 0
  balls[contact.ball]!.changedAt = 0
  if (contact.other >= 0) balls[contact.other]!.changedAt = 0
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
 * brakes it, so the push of one ball that leans on it is solved together with its brake. Returns how many balls have more than one.
 */
function countContacts({ balls, there, contacts }: SolverWorld): number {
  let wedged = 0
  for (const id of there) {
    const ball = balls[id]!
    ball.contactCount = ball.mostBraked > 0 ? 1 : 0
    ball.hops = false
  }
  for (const { ball: id, part, other } of contacts) {
    const ball = balls[id]!
    if (++ball.contactCount === 2) wedged++
    if (ball.lastPart !== part) ball.lastPart = -1
    if (other < 0) continue
    if (balls[other]!.contactCount < 2) wedged++
    balls[other]!.contactCount += 2
  }
  return wedged
}

/**
 * The pushes of the last step are a good first guess while a pile rests, but a bad one when something has let go.
 * Then 20 rounds cannot take them back, and the walls that still push would shoot the balls away. It is worst after a jam:
 * there no pushes are right, so they grow in every step. So start with whichever is closer to the answer: the last pushes, or none.
 */
function chooseFirstGuess(world: SolverWorld): void {
  const errorWithout = worstError(world)
  // A press cuts a step into pieces, and gravity pushes for a shorter time in a shorter piece.
  round.share = pushLength(world) / world.lastPushLength
  for (const contact of world.group) if (contact.live) startWithLastPush(world, contact)
  if (round.hasShapes) for (const contact of world.group) if (contact.live) brakeShapes(world, contact)
  if (worstError(world) <= errorWithout) return
  for (const contact of world.group) {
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
  for (const contact of world.group) {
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
  const { share } = round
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
export function improve(world: SolverWorld, contact: Contact): void {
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
  let { inverseMass } = ball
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
      // The lighter ball of the two changes most.
      if (other.inverseMass > inverseMass) inverseMass = other.inverseMass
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
  const most = round.tries === 1 ? 0 : friction * push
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
  let change = Math.abs(impulse.push) * inverseMass
  const { turnX, turnY, turnZ } = contact
  if (contact.brake > 0 && radius > 0) change = Math.max(change, brakeInSolve(ball, contact, contact.brake * push))
  if (!canSettle) change = Math.max(change, brakeShapes(world, contact))
  if (change > round.change) round.change = change
  round.visits++
  const hasPushed = ball.inPile
    ? pushesEnough(inverseMass)
    : impulse.push !== 0 || impulse.rubX !== 0 || impulse.rubY !== 0 || impulse.rubZ !== 0
  const hasTurned = turnX !== contact.turnX || turnY !== contact.turnY || turnZ !== contact.turnZ
  if (canSettle && !hasPushed && !hasTurned) {
    contact.settledAt = round.visits
    return
  }
  ball.changedAt = round.visits
  if (contact.other >= 0) world.balls[contact.other]!.changedAt = round.visits
}

function pushesEnough(inverseMass: number): boolean {
  const { push, rubX, rubY, rubZ } = impulse
  return Math.max(Math.abs(push), Math.abs(rubX), Math.abs(rubY), Math.abs(rubZ)) * inverseMass > round.enough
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
  for (const contact of world.group) {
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
    // At the start of a tick, all balls look anyway.
    if (part && part.mover >= 0 && !atStepStart) tellBalls(world, part.mover, world.movers[part.mover]!.speedBefore)
    if (part && (part.spinBrake > 0 || part.grounds.length > 0) && contact.nest === 0)
      brakeSpin(world.balls[contact.ball]!, part, contact.nx, contact.ny, contact.nz, contact.push, contact.brake)
  }
  // The search for the next contact would find these contacts again and again, if it saw the speed that is left over.
  const pressLimit = Math.max(1e-7, Math.min(MOST_LEFT_OVER, 1.2 * leftOver))
  for (const contact of world.group) {
    if (!contact.live) continue
    raisePressLimit(world.balls[contact.ball]!, pressLimit)
    if (contact.other >= 0) raisePressLimit(world.balls[contact.other]!, pressLimit)
  }
}

function raisePressLimit(ball: Ball, limit: number): void {
  ball.pressLimit = Math.max(ball.pressLimit, limit)
}

function speedAfterSolve(world: SolverWorld, contact: Contact): number {
  const ball = world.balls[contact.ball]!
  ball.search = true
  if (contact.other >= 0) world.balls[contact.other]!.search = true
  const vn = speedAlongNormal(world, contact)
  if (contact.paysHops) payForHops(world, contact)
  return vn
}

const isOf = (id: number, { ball, other }: Contact): boolean => ball === id || other === id

/**
 * A ball that something stops does not follow the curve any more. Its hop would push it out of a wedge, or push away what stops it, and that energy
 * comes from nowhere. Ends the hop of each ball that lost half of its speed along the curve, or could not pay with the other half. Half: chosen,
 * far from a ball that goes on. Returns false if there was none.
 */
function endHops(world: SolverWorld): boolean {
  let didEnd = false
  for (const contact of world.group) {
    const { live, hop, speedOnCurve, nx, ny, nz } = contact
    if (!live || hop === 0) continue
    const ball = world.balls[contact.ball]!
    const x = ball.vx - ball.start.vx
    const y = ball.vy - ball.start.vy
    const z = ball.vz - ball.start.vz
    const across = dot(x, y, z, nx, ny, nz)
    const lost = dot(x, y, z, x, y, z) - across * across
    let cost = 0
    for (const one of world.group) if (one.live && isOf(contact.ball, one)) cost += costOfHop(one) * ball.inverseMass
    // In a bent channel as wide as the ball, the other wall stops the hop. The ball still follows the curve, so it comes to it without an impact.
    const isStopped = world.parts[contact.part]!.mover < 0 && isShortOf(world, contact.ball, hop / 2)
    if (!isStopped && Math.max(lost, cost) < (speedOnCurve * speedOnCurve) / 4) continue
    didEnd = true
    contact.wantedSpeed -= hop
    contact.hop = 0
    if (world.parts[contact.part]!.mover >= 0) ball.carrierSpeed = 0
    if (!isStopped && world.parts[contact.part]!.curved) rememberHop(ball, contact.part, contact.corner, 0)
    for (const one of world.group) if (isOf(contact.ball, one)) one.paysHops = false
  }
  return didEnd
}

/** Two fixed parts want the ball to go in opposite ways, so at least one of them does not get its speed, by more than `most`. */
const isShortOf = (world: SolverWorld, id: number, most: number): boolean =>
  world.group.some(
    (one) =>
      one.live &&
      one.ball === id &&
      one.part >= 0 &&
      world.parts[one.part]!.mover < 0 &&
      speedAlongNormal(world, one) < one.wantedSpeed - most,
  )

function findWhoPaysHops(world: SolverWorld, isOnCurve: boolean): void {
  for (const contact of world.group) {
    const { live, ball, other, oldCurveSpeed } = contact
    contact.paysHops =
      live && (oldCurveSpeed > 0 || (isOnCurve && (world.balls[ball]!.hops || (other >= 0 && world.balls[other]!.hops))))
    if (contact.paysHops) contact.speedBefore = speedAlongNormal(world, contact)
  }
}

/**
 * Following a curve costs no speed, and gives none: the ball pays with its speed along the surface for what the hop gave, see curve.ts. All contacts
 * of the ball count: in a wedge between a bend and a wall, the hop pushes the ball out of the wedge, and only the wall shows how hard.
 */
function payForHops(world: SolverWorld, contact: Contact): void {
  const part = contact.part >= 0 ? world.parts[contact.part]! : null
  // A part that the game moves gives and takes as much as it wants, so it counts only how the ball moves past it.
  const mover = part && part.mover >= 0 && world.movers[part.mover]!.drivenByCode ? world.movers[part.mover]! : null
  const first = world.balls[contact.ball]!
  const ball = contact.other < 0 || first.hops ? first : world.balls[contact.other]!
  const { nx, ny, nz } = contact
  let { vx, vy, vz } = ball
  if (mover) {
    lever.x = contact.leverX
    lever.y = contact.leverY
    lever.z = contact.leverZ
    seenFromPoint(mover, lever.x, lever.y, lever.z, vx, vy, vz)
    vx = seenSpeed.x
    vy = seenSpeed.y
    vz = seenSpeed.z
  }
  const vn = dot(vx, vy, vz, nx, ny, nz)
  surface.nx = nx
  surface.ny = ny
  surface.nz = nz
  along.x = vx - vn * nx
  along.y = vy - vn * ny
  along.z = vz - vn * nz
  keepSpeedOnCurve(ball, part, mover, -costOfHop(contact) * ball.inverseMass)
}

/**
 * Twice the energy that the push of this contact gave for hops. A push gives its strength times the middle of the speeds before and after it. A real
 * impact loses that, and so does the pull of gravity in this step. So for a ball with this contact alone, it is the difference of the squares of the
 * new hop and the one that ends here, as in hitPart().
 */
function costOfHop({ push, wantedSpeed, speedBefore, oldCurveSpeed }: Contact): number {
  if (speedBefore > 0) return push * (wantedSpeed + speedBefore)
  const change = wantedSpeed - speedBefore
  if (change <= 0) return 0
  const cost = (push / change) * (wantedSpeed * wantedSpeed - oldCurveSpeed * oldCurveSpeed)
  // Below 0, a gap is left, and the ball still comes nearer.
  return wantedSpeed < 0 ? Math.min(0, cost) : cost
}
