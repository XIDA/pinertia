// Solves a crowd for a small step: all pairs, also those that only will meet, and all walls that they touch, in a fixed number of rounds. First what is inside of
// each other is moved apart, without any speed. Then fast pairs hit one after the other, as in the exact way. Then the rounds, in which nothing bounces.
// So each part of it only takes energy, or gives none. The numbers lie side by side in arrays: a visit takes less than half of the time of improve().

import { stops } from './ask-game.ts'
import { brakeSpin } from './brake.ts'
import { FAR } from './constants.ts'
import { keyOf, OF_BALL, OF_CONTACT, type Lists } from './crowd-lists.ts'
import { pushLength } from './forces.ts'
import { hitBalls } from './hit-balls.ts'
import { blockMover } from './hold.ts'
import { prepareContact } from './joint-prepare.ts'
import { improve, round } from './joint-solve.ts'
import { gapNow } from './moving.ts'
import { tellBalls } from './near-movers.ts'
import { isPushedByGame, stopTooHard, takeBack } from './push-limit.ts'
import { surface } from './shapes.ts'
import type { Contact, Mover, SolverWorld } from './world.ts'

/**
 * Most contacts settle after some rounds, so more of them cost little. Measured with 100 balls that fall: 10 rounds leave overlaps of 0.24 mm,
 * 40 leave 0.06 and need a third more visits. Balls of different sizes need more: with a mass ratio of 16, 100 rounds leave a third of what 40 do.
 */
const ROUNDS = 100
/** The rounds stop when no change moves a ball further than this until the next small step, in m. Chosen: the overlap that stays. */
const GOOD_ENOUGH = 1e-6
const SLOP = 1e-6
/**
 * And when no change is more than this share of the fastest speed. In a slow pile, all balls can sink together so slowly that no pair of them is wrong by more
 * than GOOD_ENOUGH, and moveApart() lifts them again: 1 of 200 piles did so for 2 s after a shot. Measured: this takes 4 to 11% more visits, 0.003 takes 56%.
 */
const GOOD_SHARE = 0.01
/** Only what is deeper than this in m is moved apart, to SLOP. Chosen: so most balls keep their straight way, and nothing must be searched again. */
const TOO_DEEP = 5e-6
/** So little speed is no reason to begin a push, in m/s. */
const NO_REASON = 1e-4
/** So often everything is moved apart. Measured: with 10, the overlaps at the end of a fall are gone. */
const ROUNDS_APART = 10
/** At most so far at once, in m, or a ball could jump past another one. Chosen. */
const MOST_APART = 1e-3
/** So often a fast pair may hit in a small step. Measured with a ball of 10 m/s: with 2, it comes back as fast as in the exact way, and with 20 a fifth faster. */
const HITS = 2
/** What the rounds leave over would press balls so far into each other until the next small step, in m. Then what presses must wait. Chosen. */
const JAM = 2e-5
/** The same if balls are still so deep in each other that moveApart() finds no room, in m. Without it, a lid crushes a pile little by little. Chosen. */
const PRESSED = 5e-5

/** In Lists.isStruck: a mover pushes it, and not only another ball hit it. */
const SHOVED = 2
/** Between balls that touch already, a hit that is slower than this in m/s is told no further. Chosen: with less, a pile that falls tells far more hits than in the exact way. */
const PASSED_ON = 0.2

/** `time`: until the next small step. `isFirst`: the first one of the step, which begins with the pushes of the last step and leaves its own. */
export function solveCrowd(world: SolverWorld, lists: Lists, time: number, isFirst: boolean): void {
  world.jointSolves++
  readBalls(world, lists)
  const tooDeep = moveApart(world, lists, isFirst)
  hitInTurn(world, lists, time)
  const contacts = prepare(world, lists, time, isFirst)
  const { slow, balls, before, members } = lists
  const numbers = OF_BALL * (members.length + 1)
  world.group = slow
  let isCarried = false
  let mayGrow = false
  for (const contact of slow) {
    isCarried ||= isPushedByGame(world, contact)
    mayGrow ||= isOnMoving(world, contact.part)
  }
  if (isCarried) rememberAll(world, lists)
  const energy = mayGrow ? Infinity : energyOf(lists)
  before.set(balls.subarray(0, numbers))
  for (;;) {
    runRounds(world, lists, contacts, time, isFirst)
    // Off a bend, a ball hops, and many hops at once can add up to more than there was. Then nothing hops in this small step.
    if (energyOf(lists) > energy * (1 + 1e-9)) {
      forgetPushes(lists, contacts, true)
      balls.set(before.subarray(0, numbers))
      runRounds(world, lists, contacts, time, isFirst)
    }
    if (!isCarried) break
    for (let slot = 0; slot < members.length; slot++) writeBall(world, lists, slot)
    if (!stopTooHard(world) && !stopJam(world, lists, contacts, time, tooDeep)) break
    // Again, with the part standing still. So this ends when none is left.
    takeBack(world)
    forgetPushes(lists, contacts, false)
    balls.set(before.subarray(0, numbers))
  }
  for (let slot = 0; slot < members.length; slot++) {
    writeBall(world, lists, slot)
    const ball = world.balls[members[slot]!]!
    if (isFirst) ball.search = true
    // The rounds leave a little speed into a wall, and that is no hit.
    ball.pressLimit = Math.max(ball.pressLimit, GOOD_ENOUGH)
  }
  finish(world, lists, contacts, time, isFirst)
  for (const { part } of slow) {
    const id = world.parts[part]!.mover
    if (id < 0) continue
    const mover = world.movers[id]!
    tellBalls(world, id, mover.speedBefore)
    mover.speedBefore = mover.speed
  }
}

export const isMoving = ({ speed, middleVx, middleVy }: Mover): boolean => speed !== 0 || middleVx !== 0 || middleVy !== 0

function isOnMoving({ parts, movers }: SolverWorld, part: number): boolean {
  const { mover } = parts[part]!
  return mover >= 0 && isMoving(movers[mover]!)
}

// The balls, there and back

function readBalls(world: SolverWorld, { members, balls, places, changedAt }: Lists): void {
  let at = 0
  for (let slot = 0; slot < members.length; slot++, at += OF_BALL) {
    const { x, y, z, vx, vy, vz, wx, wy, wz, radius, inverseMass, inverseInertia, held } = world.balls[members[slot]!]!
    const moves = held ? 0 : 1
    balls[at] = vx * moves
    balls[at + 1] = vy * moves
    balls[at + 2] = vz * moves
    balls[at + 3] = wx * radius * moves
    balls[at + 4] = wy * radius * moves
    balls[at + 5] = wz * radius * moves
    balls[at + 6] = inverseMass * moves
    balls[at + 7] = radius * radius * inverseInertia * moves
    places[4 * slot] = x
    places[4 * slot + 1] = y
    places[4 * slot + 2] = z
    places[4 * slot + 3] = radius
    changedAt[slot] = 0
  }
  balls.fill(0, at, at + OF_BALL)
  changedAt[members.length] = 0
}

function readBall(world: SolverWorld, { members, balls }: Lists, slot: number): void {
  const { vx, vy, vz, wx, wy, wz, radius } = world.balls[members[slot]!]!
  const at = OF_BALL * slot
  balls[at] = vx
  balls[at + 1] = vy
  balls[at + 2] = vz
  balls[at + 3] = wx * radius
  balls[at + 4] = wy * radius
  balls[at + 5] = wz * radius
}

/** Only if the solve has changed it: else, what the search has found for this ball stays right. */
function writeBall(world: SolverWorld, { members, balls }: Lists, slot: number): void {
  const ball = world.balls[members[slot]!]!
  if (ball.held) return
  const at = OF_BALL * slot
  const { vx, vy, vz, wx, wy, wz, radius } = ball
  if (
    vx === balls[at] &&
    vy === balls[at + 1] &&
    vz === balls[at + 2] &&
    wx * radius === balls[at + 3] &&
    wy * radius === balls[at + 4] &&
    wz * radius === balls[at + 5]
  )
    return
  ball.search = true
  ball.vx = balls[at]!
  ball.vy = balls[at + 1]!
  ball.vz = balls[at + 2]!
  ball.wx = balls[at + 3]! / ball.radius
  ball.wy = balls[at + 4]! / ball.radius
  ball.wz = balls[at + 5]! / ball.radius
}

/** For takeBack(), which knows only the balls at the contacts of `world.group`. */
function rememberAll(world: SolverWorld, { members }: Lists): void {
  for (const id of members) {
    const ball = world.balls[id]!
    const { start } = ball
    start.solve = world.jointSolves
    start.vx = ball.vx
    start.vy = ball.vy
    start.vz = ball.vz
    start.wx = ball.wx
    start.wy = ball.wy
    start.wz = ball.wz
    start.brakedX = ball.brakedX
    start.brakedY = ball.brakedY
  }
}

/** Of the speed and the spin of all members. */
function energyOf({ balls, members }: Lists): number {
  let sum = 0
  for (let slot = 0, at = 0; slot < members.length; slot++, at += OF_BALL) {
    const easy = balls[at + 6]!
    if (easy === 0) continue
    const [x, y, z] = [balls[at]!, balls[at + 1]!, balls[at + 2]!]
    const [sx, sy, sz] = [balls[at + 3]!, balls[at + 4]!, balls[at + 5]!]
    sum += (x * x + y * y + z * z) / easy + (sx * sx + sy * sy + sz * sz) / balls[at + 7]!
  }
  return sum / 2
}

/** The fastest member along one axis, in m/s. */
function fastestOf({ balls, members }: Lists): number {
  let fastest = 0
  for (let slot = 0, at = 0; slot < members.length; slot++, at += OF_BALL)
    fastest = Math.max(fastest, Math.abs(balls[at]!), Math.abs(balls[at + 1]!), Math.abs(balls[at + 2]!))
  return fastest
}

// Before the rounds

/** Moves balls out of each other, and at last out of walls. Speed for it would be energy from nothing. Returns how deep one still was in the last round. */
function moveApart(
  world: SolverWorld,
  { places, one, two, balls, pairs, members, walls, slots, changedAt }: Lists,
  isFirst: boolean,
): number {
  // Later in a step, only what this has moved can be too deep in a wall.
  if (isFirst) changedAt.fill(1, 0, members.length)
  let hasMoved = false
  let deepest = 0
  for (let i = 0; i < ROUNDS_APART; i++) {
    deepest = 0
    for (let n = 0; n < pairs; n++) {
      const a = 4 * one[n]!
      const b = 4 * two[n]!
      const x = places[a]! - places[b]!
      const y = places[a + 1]! - places[b + 1]!
      const z = places[a + 2]! - places[b + 2]!
      const least = places[a + 3]! + places[b + 3]! - SLOP
      const near = least - TOO_DEEP
      const far = x * x + y * y + z * z
      if (far >= near * near) continue
      const d = Math.sqrt(far)
      const easyA = balls[2 * a + 6]!
      const easyB = balls[2 * b + 6]!
      if (d < 1e-14 || easyA + easyB === 0) continue
      const way = Math.min(MOST_APART, least - d)
      if (way > deepest) deepest = way
      const share = way / d / (easyA + easyB)
      places[a] = places[a]! + share * easyA * x
      places[a + 1] = places[a + 1]! + share * easyA * y
      places[a + 2] = places[a + 2]! + share * easyA * z
      places[b] = places[b]! - share * easyB * x
      places[b + 1] = places[b + 1]! - share * easyB * y
      places[b + 2] = places[b + 2]! - share * easyB * z
      changedAt[one[n]!] = changedAt[two[n]!] = 1
    }
    if (deepest > 0) hasMoved = true
    else if (i > 0) break
    for (const { ball: id, part: partId } of walls) {
      const slot = slots[id]!
      if (changedAt[slot] === 0) continue
      const at = 4 * slot
      const ball = world.balls[id]!
      const part = world.parts[partId]!
      if (balls[2 * at + 6] === 0 || !stops(ball, part)) continue
      const gap = gapNow(world, part, places[at]!, places[at + 1]!, places[at + 2]!, ball.radius)
      if (gap >= -TOO_DEEP || !surface.onPart) continue
      const way = Math.min(MOST_APART, -gap - SLOP / 2)
      hasMoved = true
      places[at] = places[at]! + way * surface.nx
      places[at + 1] = places[at + 1]! + way * surface.ny
      places[at + 2] = places[at + 2]! + way * surface.nz
    }
    if (deepest < GOOD_ENOUGH) break
  }
  if (!hasMoved) return 0
  for (let slot = 0, at = 0; slot < members.length; slot++, at += 4) {
    const ball = world.balls[members[slot]!]!
    if (ball.x === places[at] && ball.y === places[at + 1] && ball.z === places[at + 2]) continue
    ball.x = places[at]!
    ball.y = places[at + 1]!
    ball.z = places[at + 2]!
    ball.search = true
    // Its straight way begins again.
    ball.line.vx = NaN
  }
  return deepest
}

/**
 * Each pair that meets fast enough to bounce hits as in the exact way, in the order of time. If all of them bounced at the same moment, a pile would throw
 * a fast ball back like a trampoline. In another order, a ball would hit the wrong one of two, and the right one would never be told.
 */
function hitInTurn(world: SolverWorld, lists: Lists, time: number): void {
  const { members, one, two, pairs, settledAt, meetAt, late } = lists
  settledAt.fill(0, 0, pairs)
  late.fill(0, 0, 3 * members.length)
  let [now, a, b] = [0, -1, -1]
  for (;;) {
    let first = -1
    let at = time
    for (let n = 0; n < pairs; n++) {
      const [i, k] = [one[n]!, two[n]!]
      if (a < 0 || i === a || i === b || k === a || k === b)
        meetAt[n] = settledAt[n]! < HITS ? meetingTime(lists, i, k, now, world.noBounceSpeed) : FAR
      if (meetAt[n]! >= at) continue
      at = meetAt[n]!
      first = n
    }
    if (first < 0) break
    now = at
    a = one[first]!
    b = two[first]!
    settledAt[first] = settledAt[first]! + 1
    hitThen(world, lists, a, b, now)
  }
}

/** When two members meet, if fast enough to bounce, not before `now`, both counted from this small step. FAR if they do not. */
function meetingTime({ places, balls, late }: Lists, a: number, b: number, now: number, slowest: number): number {
  const [va, vb, pa, pb, la, lb] = [OF_BALL * a, OF_BALL * b, 4 * a, 4 * b, 3 * a, 3 * b]
  const vx = balls[va]! - balls[vb]!
  const vy = balls[va + 1]! - balls[vb + 1]!
  const vz = balls[va + 2]! - balls[vb + 2]!
  const x = places[pa]! + late[la]! - places[pb]! - late[lb]! + now * vx
  const y = places[pa + 1]! + late[la + 1]! - places[pb + 1]! - late[lb + 1]! + now * vy
  const z = places[pa + 2]! + late[la + 2]! - places[pb + 2]! - late[lb + 2]! + now * vz
  const along = vx * x + vy * y + vz * z
  if (along >= 0) return FAR
  const reach = places[pa + 3]! + places[pb + 3]!
  const far = x * x + y * y + z * z - reach * reach
  if (far <= 0) return along * along > slowest * slowest * (far + reach * reach) ? now : FAR
  const speed = vx * vx + vy * vy + vz * vz
  // The square of their speed toward each other when they touch, times the square of the reach. Below 0, they pass each other.
  const left = along * along - speed * far
  if (left <= slowest * slowest * reach * reach) return FAR
  return now + far / (Math.sqrt(left) - along)
}

/** The two hit where they are at that moment. Their places do not change, but `late` says how far beside its new way each one begins. */
function hitThen(world: SolverWorld, lists: Lists, a: number, b: number, now: number): void {
  const { members, places, balls, late } = lists
  for (const slot of [a, b]) {
    writeBall(world, lists, slot)
    const ball = world.balls[members[slot]!]!
    ball.x = places[4 * slot]! + late[3 * slot]! + now * ball.vx
    ball.y = places[4 * slot + 1]! + late[3 * slot + 1]! + now * ball.vy
    ball.z = places[4 * slot + 2]! + late[3 * slot + 2]! + now * ball.vz
  }
  hitBalls(world, members[a]!, members[b]!)
  for (const slot of [a, b]) {
    const ball = world.balls[members[slot]!]!
    const at = OF_BALL * slot
    late[3 * slot] = late[3 * slot]! + now * (balls[at]! - ball.vx)
    late[3 * slot + 1] = late[3 * slot + 1]! + now * (balls[at + 1]! - ball.vy)
    late[3 * slot + 2] = late[3 * slot + 2]! + now * (balls[at + 2]! - ball.vz)
    ball.x = places[4 * slot]!
    ball.y = places[4 * slot + 1]!
    ball.z = places[4 * slot + 2]!
    ball.search = true
    readBall(world, lists, slot)
  }
}

/** Works out what stays the same in all rounds. Returns how many contacts have a row: the pairs, and then the plain walls. */
function prepare(world: SolverWorld, lists: Lists, time: number, isFirst: boolean): number {
  const { members, one, two, pairs, places, balls, walls, slow, plain, slots, contacts: rows, settledAt } = lists
  for (let n = 0, at = 0; n < pairs; n++, at += OF_CONTACT) {
    const [a, b] = [one[n]!, two[n]!]
    const [pa, pb, va, vb] = [4 * a, 4 * b, OF_BALL * a, OF_BALL * b]
    let x = places[pa]! - places[pb]!
    let y = places[pa + 1]! - places[pb + 1]!
    let z = places[pa + 2]! - places[pb + 2]!
    const reach = places[pa + 3]! + places[pb + 3]!
    // Two middles at one place have no direction.
    let d = Math.sqrt(x * x + y * y + z * z) || 1
    let gap = d - reach
    const vx = balls[va]! - balls[vb]!
    const vy = balls[va + 1]! - balls[vb + 1]!
    const vz = balls[va + 2]! - balls[vb + 2]!
    const along = vx * x + vy * y + vz * z
    if (gap > 0 && along < 0) {
      // Two that pass each other come nearer, and yet they do not hit. So what counts is the direction in which they are nearest, and how far they are from there.
      const nearest = Math.min(time, -along / (vx * vx + vy * vy + vz * vz))
      const [px, py, pz] = [x + nearest * vx, y + nearest * vy, z + nearest * vz]
      const least = Math.sqrt(px * px + py * py + pz * pz)
      if (least > reach) {
        gap = (px * x + py * y + pz * z) / least - reach
        ;[x, y, z, d] = [px, py, pz, least]
      }
    }
    rows[at] = x / d
    rows[at + 1] = y / d
    rows[at + 2] = z / d
    // A gap may close until the next small step, and no more.
    rows[at + 3] = gap > 0 ? -gap / time : 0
    setMasses(rows, at, balls, va, vb)
    rows[at + 6] = world.ballFriction * world.balls[members[a]!]!.grip * world.balls[members[b]!]!.grip
    // Until tellTouches(): the gap that it closes, or NaN if the game has heard it.
    rows[at + 11] = settledAt[n] === 0 ? gap : NaN
  }
  slow.length = plain.length = 0
  let contacts = pairs
  for (const contact of walls) {
    contact.push = contact.rubX = contact.rubY = contact.rubZ = 0
    contact.turnX = contact.turnY = contact.turnZ = contact.hop = 0
    contact.paysHops = false
    // As at the start of a step: a wall further away than REMEMBER comes as an event, because the game must be asked at the moment of the touch.
    // Later in it, a ball that a mover has hit is solved with the mover. Else the two hit each other again and again at one moment.
    contact.live = prepareContact(world, contact, isFirst || world.parts[contact.part]!.mover < 0)
    if (!contact.live) continue
    const { ball, nest, brake, slipX, slipY, slipZ, wantedSpeed } = contact
    const part = world.parts[contact.part]!
    if (part.mover >= 0) {
      const mover = world.movers[part.mover]!
      mover.speedBefore = mover.speed
      mover.holdBefore = mover.holdImpulse
      mover.solveTurn = 0
    }
    if (part.mover >= 0 || nest > 0 || brake > 0 || slipX !== 0 || slipY !== 0 || slipZ !== 0) {
      slow.push(contact)
      continue
    }
    plain.push(contact)
    const slot = slots[ball]!
    const at = OF_CONTACT * contacts
    one[contacts] = slot
    two[contacts] = members.length
    settledAt[contacts++] = 0
    rows[at] = contact.nx
    rows[at + 1] = contact.ny
    rows[at + 2] = contact.nz
    rows[at + 3] = wantedSpeed
    setMasses(rows, at, balls, OF_BALL * slot, OF_BALL * members.length)
    rows[at + 6] = part.friction * world.balls[ball]!.grip
  }
  forgetPushes(lists, contacts, false)
  return contacts
}

/** What a push of 1 needs, along the normal and along the surface, for two members in the rows `a` and `b`. */
function setMasses(rows: Float64Array, at: number, balls: Float64Array, a: number, b: number): void {
  const easy = balls[a + 6]! + balls[b + 6]!
  rows[at + 4] = easy > 0 ? 1 / easy : 0
  rows[at + 5] = easy > 0 ? 1 / (easy + balls[a + 7]! + balls[b + 7]!) : 0
}

/** `isCalm`: and nothing leaves anything else, not even a bend. */
function forgetPushes({ contacts: rows, settledAt, changedAt, slow }: Lists, contacts: number, isCalm: boolean): void {
  changedAt.fill(0)
  settledAt.fill(0, 0, contacts)
  for (let n = 0, at = 0; n < contacts; n++, at += OF_CONTACT) {
    rows[at + 7] = rows[at + 8] = rows[at + 9] = rows[at + 10] = 0
    if (isCalm && rows[at + 3]! > 0) rows[at + 3] = 0
  }
  for (const contact of slow) {
    contact.push = contact.rubX = contact.rubY = contact.rubZ = 0
    contact.turnX = contact.turnY = contact.turnZ = 0
    if (isCalm) contact.wantedSpeed = Math.min(0, contact.wantedSpeed)
  }
}

// The rounds

const state = { change: 0, visits: 0 }

function runRounds(world: SolverWorld, lists: Lists, contacts: number, time: number, isFirst: boolean): void {
  if (isFirst && lists.known.size > 0) startWithLast(world, lists, contacts)
  const { pairs, slow, slots, settledAt, changedAt } = lists
  const enough = Math.min(GOOD_ENOUGH / time, fastestOf(lists) * GOOD_SHARE)
  state.visits = round.visits = 0
  round.enough = enough
  round.hasShapes = false
  for (let i = 0; i < ROUNDS; i++) {
    state.change = 0
    visit(lists, 0, pairs, enough)
    for (const contact of slow) {
      const slot = slots[contact.ball]!
      writeBall(world, lists, slot)
      round.change = 0
      improve(world, contact)
      world.balls[contact.ball]!.search = true
      readBall(world, lists, slot)
      state.change = Math.max(state.change, round.change)
      if (round.change > enough) changedAt[slot] = ++state.visits
    }
    visit(lists, pairs, contacts, enough)
    if (state.change < enough) break
  }
  // Walls have the last word, also about what is less than enough, so no ball goes on into one. Three times, for a ball in a corner of three.
  for (let i = 0; i < 3 && contacts > pairs; i++) {
    settledAt.fill(0, pairs, contacts)
    visit(lists, pairs, contacts, 0)
  }
}

/** One round over some of the rows: each contact gets its wanted speed, and friction. */
function visit(lists: Lists, from: number, to: number, enough: number): void {
  const { one, two, contacts: rows, balls, changedAt, settledAt } = lists
  let { change, visits } = state
  // What goes into a wall would be an event.
  const reason = from === 0 ? NO_REASON : 0
  for (let n = from, at = from * OF_CONTACT; n < to; n++, at += OF_CONTACT) {
    const slotA = one[n]!
    const slotB = two[n]!
    const settled = settledAt[n]!
    if (settled > changedAt[slotA]! && settled > changedAt[slotB]!) continue
    const a = slotA * OF_BALL
    const b = slotB * OF_BALL
    const nx = rows[at]!
    const ny = rows[at + 1]!
    const nz = rows[at + 2]!
    const oldPush = rows[at + 7]!
    const rx = balls[a]! - balls[b]!
    const ry = balls[a + 1]! - balls[b + 1]!
    const rz = balls[a + 2]! - balls[b + 2]!
    const vn = rx * nx + ry * ny + rz * nz
    visits++
    let push = oldPush + (rows[at + 3]! - vn) * rows[at + 4]!
    if (!(push > (oldPush === 0 ? reason * rows[at + 4]! : 0))) {
      if (oldPush === 0) {
        settledAt[n] = visits
        continue
      }
      push = 0
    }
    // The surfaces turn past each other.
    const wx = balls[a + 3]! + balls[b + 3]!
    const wy = balls[a + 4]! + balls[b + 4]!
    const wz = balls[a + 5]! + balls[b + 5]!
    const ease = rows[at + 5]!
    const oldX = rows[at + 8]!
    const oldY = rows[at + 9]!
    const oldZ = rows[at + 10]!
    let x = oldX - (rx - vn * nx - (wy * nz - wz * ny)) * ease
    let y = oldY - (ry - vn * ny - (wz * nx - wx * nz)) * ease
    let z = oldZ - (rz - vn * nz - (wx * ny - wy * nx)) * ease
    const rubbing = x * x + y * y + z * z
    const most = rows[at + 6]! * push
    if (rubbing > most * most) {
      const share = most / Math.sqrt(rubbing)
      x *= share
      y *= share
      z *= share
    }
    rows[at + 7] = push
    rows[at + 8] = x
    rows[at + 9] = y
    rows[at + 10] = z
    const dn = push - oldPush
    const dx = x - oldX
    const dy = y - oldY
    const dz = z - oldZ
    // Written out, and not as give(): a call for each visit makes the rounds a third slower.
    const px = dn * nx + dx
    const py = dn * ny + dy
    const pz = dn * nz + dz
    const tx = nz * dy - ny * dz
    const ty = nx * dz - nz * dx
    const tz = ny * dx - nx * dy
    const easyA = balls[a + 6]!
    const easyB = balls[b + 6]!
    const turnsA = balls[a + 7]!
    const turnsB = balls[b + 7]!
    balls[a] = balls[a]! + px * easyA
    balls[a + 1] = balls[a + 1]! + py * easyA
    balls[a + 2] = balls[a + 2]! + pz * easyA
    balls[b] = balls[b]! - px * easyB
    balls[b + 1] = balls[b + 1]! - py * easyB
    balls[b + 2] = balls[b + 2]! - pz * easyB
    balls[a + 3] = balls[a + 3]! + tx * turnsA
    balls[a + 4] = balls[a + 4]! + ty * turnsA
    balls[a + 5] = balls[a + 5]! + tz * turnsA
    balls[b + 3] = balls[b + 3]! + tx * turnsB
    balls[b + 4] = balls[b + 4]! + ty * turnsB
    balls[b + 5] = balls[b + 5]! + tz * turnsB
    const easy = Math.max(easyA, easyB)
    const moved = Math.abs(dn) * easy
    if (moved > change) change = moved
    if (Math.max(moved, Math.abs(dx) * easy, Math.abs(dy) * easy, Math.abs(dz) * easy) > enough) {
      if (easyA > 0) changedAt[slotA] = visits
      if (easyB > 0) changedAt[slotB] = visits
    } else settledAt[n] = visits
  }
  state.change = change
  state.visits = visits
}

/**
 * Begins with the pushes of the last step, but only with as much of them as takes the most energy away. So the first guess never gives any. The energy along
 * this way is a parabola, and its slope at both ends says where it is lowest.
 */
function startWithLast(world: SolverWorld, lists: Lists, contacts: number): void {
  const { one, two, contacts: rows, balls, before, members, pairs, plain, known } = lists
  const share = pushLength(world) / world.lastPushLength
  let atStart = 0
  for (let n = 0, at = 0; n < contacts; n++, at += OF_CONTACT) {
    const [a, b] = [one[n]!, two[n]!]
    const id = members[a]!
    const last = known.get(n < pairs ? keyOf(id, members[b]!, -1) : keyOf(id, -1, plain[n - pairs]!.part))
    if (!last || !(last.lastPush > 0)) continue
    const { lastRubX, lastRubY, lastRubZ } = last
    const [nx, ny, nz] = [rows[at]!, rows[at + 1]!, rows[at + 2]!]
    const along = lastRubX * nx + lastRubY * ny + lastRubZ * nz
    // The friction of the last step is the one on its first ball.
    const way = last.ball === id ? share : -share
    rows[at + 7] = last.lastPush * share
    rows[at + 8] = (lastRubX - along * nx) * way
    rows[at + 9] = (lastRubY - along * ny) * way
    rows[at + 10] = (lastRubZ - along * nz) * way
    atStart += slopeAt(before, OF_BALL * a, OF_BALL * b, rows, at)
    give(balls, OF_BALL * a, OF_BALL * b, rows, at)
  }
  let atEnd = 0
  for (let n = 0, at = 0; n < contacts; n++, at += OF_CONTACT)
    if (rows[at + 7]! > 0) atEnd += slopeAt(balls, OF_BALL * one[n]!, OF_BALL * two[n]!, rows, at)
  if (atStart < 0 && atEnd <= 0) return
  const best = atStart >= 0 ? 0 : atStart / (atStart - atEnd)
  for (let at = 0; at < OF_BALL * members.length; at++) balls[at] = before[at]! + best * (balls[at]! - before[at]!)
  for (let n = 0, at = 0; n < contacts; n++, at += OF_CONTACT) for (let i = at + 7; i < at + 11; i++) rows[i] = rows[i]! * best
}

/** How the energy begins to change if this contact gets its push. */
function slopeAt(balls: Float64Array, a: number, b: number, rows: Float64Array, at: number): number {
  const [nx, ny, nz, wanted] = [rows[at]!, rows[at + 1]!, rows[at + 2]!, rows[at + 3]!]
  const rx = balls[a]! - balls[b]!
  const ry = balls[a + 1]! - balls[b + 1]!
  const rz = balls[a + 2]! - balls[b + 2]!
  const wx = balls[a + 3]! + balls[b + 3]!
  const wy = balls[a + 4]! + balls[b + 4]!
  const wz = balls[a + 5]! + balls[b + 5]!
  return (
    rows[at + 7]! * (rx * nx + ry * ny + rz * nz - wanted) +
    rows[at + 8]! * (rx - (wy * nz - wz * ny)) +
    rows[at + 9]! * (ry - (wz * nx - wx * nz)) +
    rows[at + 10]! * (rz - (wx * ny - wy * nx))
  )
}

function give(balls: Float64Array, a: number, b: number, rows: Float64Array, at: number): void {
  const [nx, ny, nz, push] = [rows[at]!, rows[at + 1]!, rows[at + 2]!, rows[at + 7]!]
  const [x, y, z] = [rows[at + 8]!, rows[at + 9]!, rows[at + 10]!]
  addTo(balls, a, 1, push * nx + x, push * ny + y, push * nz + z, nz * y - ny * z, nx * z - nz * x, ny * x - nx * y)
  addTo(balls, b, -1, push * nx + x, push * ny + y, push * nz + z, nz * y - ny * z, nx * z - nz * x, ny * x - nx * y)
}
function addTo(
  balls: Float64Array,
  at: number,
  side: 1 | -1,
  px: number,
  py: number,
  pz: number,
  tx: number,
  ty: number,
  tz: number,
): void {
  const easy = side * balls[at + 6]!
  const turns = balls[at + 7]!
  balls[at] = balls[at]! + px * easy
  balls[at + 1] = balls[at + 1]! + py * easy
  balls[at + 2] = balls[at + 2]! + pz * easy
  balls[at + 3] = balls[at + 3]! + tx * turns
  balls[at + 4] = balls[at + 4]! + ty * turns
  balls[at + 5] = balls[at + 5]! + tz * turns
}

// After the rounds

/**
 * The crowd cannot give way any more: what the rounds leave over would press balls into each other. Then each part that the game moves into it waits
 * for the rest of the step.
 */
function stopJam(
  world: SolverWorld,
  { one, two, contacts: rows, balls, slow }: Lists,
  contacts: number,
  time: number,
  tooDeep: number,
): boolean {
  let left = tooDeep > PRESSED ? Infinity : 0
  for (let n = 0, at = 0; n < contacts; n++, at += OF_CONTACT) {
    const a = OF_BALL * one[n]!
    const b = OF_BALL * two[n]!
    const vn =
      (balls[a]! - balls[b]!) * rows[at]! +
      (balls[a + 1]! - balls[b + 1]!) * rows[at + 1]! +
      (balls[a + 2]! - balls[b + 2]!) * rows[at + 2]!
    left = Math.max(left, rows[at + 3]! - vn)
  }
  if (left * time <= JAM) return false
  let didStop = false
  for (const contact of slow) {
    if (contact.push <= 0 || !isPushedByGame(world, contact)) continue
    const { mover: id } = world.parts[contact.part]!
    const mover = world.movers[id]!
    // One that goes away from the crowd gives it room.
    if (mover.speed * contact.leverNormal + mover.middleVx * contact.nx + mover.middleVy * contact.ny <= 0) continue
    mover.slowed = 0
    blockMover(world, id)
    didStop = true
  }
  return didStop
}

/**
 * Others have pushed two members together in this small step. So fast they touch: they close their gap in it, and the push takes the rest. What has lain
 * together already is as close as the rounds leave it. It only counts if one of the two was struck: then it passes the hit on, as in a row of balls.
 */
function tellTouches(world: SolverWorld, lists: Lists, time: number, isFirst: boolean): void {
  const { one, two, contacts: rows, slots, members, pairs, slow, struck, isStruck } = lists
  isStruck.fill(0, 0, members.length)
  for (const id of struck) isStruck[slots[id]!] = 1
  struck.length = 0
  for (const { ball, part, push } of slow) if (push > 0 && isOnMoving(world, part)) isStruck[slots[ball]!] = SHOVED
  const tell = (n: number, speed: number): void => {
    const at = n * OF_CONTACT
    world.onBallHit(members[one[n]!]!, members[two[n]!]!, speed, rows[at]!, rows[at + 1]!, rows[at + 2]!)
    rows[at + 11] = NaN
  }
  for (let n = 0, at = 0; n < pairs; n++, at += OF_CONTACT) {
    const gap = rows[at + 11]!
    const speed = gap / time + rows[at + 7]! / rows[at + 4]!
    if (rows[at + 7]! > 0 && gap > GOOD_ENOUGH && speed > world.noBounceSpeed) tell(n, speed)
    if (Number.isNaN(rows[at + 11]!)) for (const slot of [one[n]!, two[n]!]) isStruck[slot] = Math.max(1, isStruck[slot]!)
  }
  // At the start of a step, a push is also the weight of a pile.
  for (let isNew = !isFirst; isNew;) {
    isNew = false
    for (let n = 0, at = 0; n < pairs; n++, at += OF_CONTACT) {
      if (Number.isNaN(rows[at + 11]!)) continue
      const how = Math.max(isStruck[one[n]!]!, isStruck[two[n]!]!)
      const speed = rows[at + 7]! / rows[at + 4]!
      if (how === 0 || !(speed > (how === SHOVED ? world.noBounceSpeed : PASSED_ON))) continue
      tell(n, speed)
      isStruck[one[n]!] = isStruck[two[n]!] = how
      isNew = true
    }
  }
}

/** What pushes counts as a touch. The pushes of the first small step are the first guess of the next step. */
function finish(world: SolverWorld, lists: Lists, contacts: number, time: number, isFirst: boolean): void {
  const { one, two, contacts: rows, members, pairs, plain, slow } = lists
  if (isFirst) world.lastPushLength = pushLength(world)
  tellTouches(world, lists, time, isFirst)
  for (let n = 0, at = 0; n < contacts; n++, at += OF_CONTACT) {
    const push = rows[at + 7]!
    if (push <= 0) continue
    const id = members[one[n]!]!
    const other = n < pairs ? members[two[n]!]! : -1
    const part = n < pairs ? -1 : plain[n - pairs]!.part
    world.balls[id]!.touched = true
    if (other >= 0) world.balls[other]!.touched = true
    else brakeOn(world, plain[n - pairs]!, push)
    if (isFirst)
      lists.kept.push(keep(lists.newContact(id, part, other), push, rows[at + 8]!, rows[at + 9]!, rows[at + 10]!, 0, 0, 0))
  }
  for (const contact of slow) {
    const { ball, part, push, rubX, rubY, rubZ, turnX, turnY, turnZ } = contact
    if (push <= 0) continue
    world.balls[ball]!.touched = true
    if (contact.nest === 0) brakeOn(world, contact, push)
    if (isFirst) lists.kept.push(keep(lists.newContact(ball, part, -1), push, rubX, rubY, rubZ, turnX, turnY, turnZ))
  }
}

function brakeOn(world: SolverWorld, { ball, part: id, nx, ny, nz, brake }: Contact, push: number): void {
  const part = world.parts[id]!
  if (part.spinBrake <= 0 && part.grounds.length === 0) return
  world.balls[ball]!.search = true
  brakeSpin(world.balls[ball]!, part, nx, ny, nz, push, brake)
}

function keep(
  contact: Contact,
  push: number,
  x: number,
  y: number,
  z: number,
  turnX: number,
  turnY: number,
  turnZ: number,
): Contact {
  contact.lastPush = push
  contact.lastRubX = x
  contact.lastRubY = y
  contact.lastRubZ = z
  contact.lastTurnX = turnX
  contact.lastTurnY = turnY
  contact.lastTurnZ = turnZ
  return contact
}
