// The list of remembered contacts, and pushing overlaps apart at the end of a step.

import { stops } from './ask-game.ts'
import { FAR, REMEMBER } from './constants.ts'
import { NO_CONTACT, timeToMeet, timeToPart } from './contact-time.ts'
import { flight, lookAlong } from './flight.ts'
import { findPartsAround } from './grid.ts'
import { comesBackWith } from './hops.ts'
import { dot, lengthOf } from './math.ts'
import { gapNow, lever, leverAt, seenFromPoint, seenSpeed } from './moving.ts'
import { passes, roomForShape } from './shape-room.ts'
import { timeOfPair } from './shape-time.ts'
import { gapToPart, meet, meeting } from './shape-touch.ts'
import { surface } from './shapes.ts'
import { Contact, type Ball, type Part, type SolverWorld } from './world.ts'

/** An overlap up to this size is a rounding error. In a pile, it stays: to push out each last bit took two thirds of the time of a pile that lies still. */
const ROUNDING = 1e-6
/** An overlap that a game might see. Counted in SolverWorld.overlaps. */
const VISIBLE_OVERLAP = 1e-4
/** Rounding at the height of the last layer is far less, and no other place of a solid is so near by chance. */
const SAME_GAP = 1e-7
/** The most that one step pushes a ball out. Faster would look like a shot. */
const MOST_PUSH_OUT = 1e-3
/** Up to this speed away from a floor, in m/s, a ball rolls on it. A hop at a seam is no more. */
const NO_JUMP = 1e-4
/** A ball that is farther away than this cannot stop it. */
const FAR_ENOUGH = 2 * MOST_PUSH_OUT

/** Finds the contact of a ball with a part or with another ball, or adds it. The one that is not used is -1. */
export function rememberContact(world: SolverWorld, ball: number, part: number, other: number, corner = -1): Contact {
  for (let one = world.balls[ball]!.firstContact; one; one = one.nextOfBall) {
    if (one.part === part && one.other === other && one.corner === corner) return one
  }
  const contact = world.spareContacts.pop() ?? new Contact()
  contact.ball = ball
  contact.part = part
  contact.other = other
  contact.corner = corner
  contact.live = contact.isOld = false
  contact.push = contact.rubX = contact.rubY = contact.rubZ = 0
  contact.turnX = contact.turnY = contact.turnZ = 0
  clearLastPush(contact)
  world.contacts.push(contact)
  chain(world, contact)
  return contact
}

function chain({ balls }: SolverWorld, contact: Contact): void {
  const ball = balls[contact.ball]!
  contact.nextOfBall = ball.firstContact
  ball.firstContact = contact
}

function unchain({ balls }: SolverWorld, contact: Contact): void {
  const ball = balls[contact.ball]!
  if (ball.firstContact === contact) {
    ball.firstContact = contact.nextOfBall
    return
  }
  for (let one = ball.firstContact; one; one = one.nextOfBall) if (one.nextOfBall === contact) one.nextOfBall = contact.nextOfBall
}

/** These are all contacts of the world from now on. Each ball has a chain of its own, because with many balls, each hit would go through the whole list. */
export function listContacts(world: SolverWorld, contacts: Contact[]): void {
  world.contacts = contacts
  for (const ball of world.balls) ball.firstContact = null
  for (const contact of contacts) chain(world, contact)
}

/** Forgets all others. `stays` is asked once for each contact, in their order. */
export function keepContacts(world: SolverWorld, stays: (world: SolverWorld, contact: Contact) => boolean): void {
  const { contacts } = world
  let kept = 0
  for (let i = 0; i < contacts.length; i++) {
    const contact = contacts[i]!
    if (stays(world, contact)) contacts[kept++] = contact
    else {
      unchain(world, contact)
      world.spareContacts.push(contact)
    }
  }
  // Not `length = kept`, see empty().
  while (contacts.length > kept) contacts.pop()
}

export function clearLastPush(contact: Contact): void {
  contact.lastPush = contact.lastRubX = contact.lastRubY = contact.lastRubZ = 0
  contact.lastTurnX = contact.lastTurnY = contact.lastTurnZ = 0
}

/**
 * The pushes of a jam are no answer: 20 rounds only add to them, in each step again. As a first guess they would shoot balls when it ends. But a pile
 * needs the rounds of many steps, so without them it would never come to an answer: it would be held in each step, after all the work of a jam.
 */
export function forgetPushesOfHeldBalls(world: SolverWorld): void {
  for (const contact of world.contacts) {
    const ball = world.balls[contact.ball]!
    if (!ball.inPile && (ball.held || (contact.other >= 0 && world.balls[contact.other]!.held))) clearLastPush(contact)
  }
}

/** For a ball that stops or starts being a fixed thing for others, or that is taken away. */
export function forgetContactsOf(world: SolverWorld, ballId: number): void {
  keepContacts(world, (_, { ball, other }) => ball !== ballId && other !== ballId)
}

/**
 * To another height, in a 2D world. It goes on along what is there, too, as if nothing had happened: a bend would hear a hit of a ball that forgot it, and
 * a `kick` would shoot it away.
 */
export function riseTo(world: SolverWorld, ballId: number, z: number): void {
  const { parts } = world
  const ball = world.balls[ballId]!
  const from = ball.z
  const gapAt = (part: Part, corner: number, height: number): number => {
    ball.z = height
    return gapToPart(world, part, ball, corner)
  }
  /** This part, or that of the same solid at the same place on the new layer, or -1. By the gap, because the box of a part that moves is in its own axes. */
  const partThere = (id: number, corner: number): number => {
    const part = parts[id]
    if (!part) return -1
    const gap = gapAt(part, corner, from)
    const isSame = (one: Part): boolean =>
      one.owner === part.owner && one.kind === part.kind && Math.abs(gapAt(one, corner, z) - gap) < SAME_GAP && surface.onPart
    return isSame(part) ? id : parts.findIndex(isSame)
  }
  for (const hop of ball.hopsOff) hop.part = partThere(hop.part, hop.corner)
  ball.lastPart = partThere(ball.lastPart, -1)
  ball.carrierPart = partThere(ball.carrierPart, ball.carrierCorner)
  // The place that swing.ts watches goes with it.
  ball.swingZ = z
  const lasts = (contact: Contact): boolean => {
    contact.part = partThere(contact.part, contact.corner)
    ball.z = z
    return (
      contact.part >= 0 || (contact.other >= 0 && gapToBall(world.balls[contact.ball]!, world.balls[contact.other]!) <= REMEMBER)
    )
  }
  let own = 0
  keepContacts(world, (_, contact) => {
    if (contact.ball !== ballId && contact.other !== ballId) return true
    const stays = lasts(contact)
    if (stays) own++
    return stays
  })
  ball.z = z
  ball.held &&= ball.parked || own > 0
}

/**
 * The game has changed the speed by this much. If that is fast enough to bounce, alone or together with what it gave before, what the ball lies on is
 * met anew: contacts that last are solved without bounce, and would swallow it.
 */
export function meetAnew(world: SolverWorld, ballId: number, x: number, y: number, z: number): void {
  if (lengthOf(x, y, z) > world.noBounceSpeed || goesIntoIt(world, ballId)) forgetContactsOf(world, ballId)
}

/** Nothing goes into what it lies on when a step ends. So if it does now, the game gave it that speed. */
function goesIntoIt(world: SolverWorld, ballId: number): boolean {
  return world.contacts.some((contact) => {
    if (contact.ball !== ballId && contact.other !== ballId) return false
    const ball = world.balls[contact.ball]!
    let { vx, vy, vz } = ball
    let hop = 0
    if (contact.other >= 0) {
      const other = world.balls[contact.other]!
      if (gapToBall(ball, other) > REMEMBER) return false
      if (!other.held && !other.parked) {
        vx -= other.vx
        vy -= other.vy
        vz -= other.vz
      }
    } else {
      const gap = gapOfPart(world, ball, contact)
      if (gap > REMEMBER) return false
      const { mover: id } = world.parts[contact.part]!
      if (id >= 0) {
        const mover = world.movers[id]!
        // Its coil or gravity gives it a new speed all the time.
        if (!mover.drivenByCode && mover.speed !== 0) return false
        const d = gap + ball.radius
        leverAt(mover, ball.x - surface.nx * d, ball.y - surface.ny * d, ball.z - surface.nz * d)
        seenFromPoint(mover, lever.x, lever.y, lever.z, vx, vy, vz)
        vx = seenSpeed.x
        vy = seenSpeed.y
        vz = seenSpeed.z
      }
      hop = comesBackWith(world, ball, contact.part, contact.corner)
    }
    return -dot(vx, vy, vz, surface.nx, surface.ny, surface.nz) > world.noBounceSpeed + hop
  })
}

/** For two balls that go through each other from now on. */
export function forgetPair(world: SolverWorld, a: number, b: number): void {
  keepContacts(world, (_, { ball, other }) => !(ball === a && other === b) && !(ball === b && other === a))
}

/** Other balls can touch it: it is in play, or a part of the game keeps it. */
export function isThere(ball: Ball): boolean {
  return ball.active || ball.parked
}

/** Does it go through the ball in this place? */
export const goesThrough = (ball: Ball, place: number): boolean => ball.through.length > 0 && ball.through.includes(place)

/** At the end of a step: pushes overlaps out and forgets contacts that have opened. */
export const settleContacts = (world: SolverWorld): void => keepContacts(world, pushOut)

/** Tiny overlaps come from rounding or from a jam. Pushes the ball out, but never into something else. Does the contact last? */
function pushOut(world: SolverWorld, contact: Contact): boolean {
  contact.isOld = true
  const ball = world.balls[contact.ball]!
  if (!ball.active || (contact.other >= 0 && !isThere(world.balls[contact.other]!))) return false
  const gap = contact.part >= 0 ? gapOfPart(world, ball, contact) : gapToBall(ball, world.balls[contact.other]!)
  if (gap > (ball.inPile ? -ROUNDING : -1e-9)) {
    if (gap < REMEMBER) return true
    if (contact.part >= 0 && !ball.outline && !ball.held) fallOff(world, contact.ball, world.parts[contact.part]!)
    return false
  }
  if (gap < -VISIBLE_OVERLAP) world.overlaps++
  const { nx, ny, nz } = surface
  let way = Math.min(-gap * 0.5, MOST_PUSH_OUT)
  if (ball.outline) {
    const across = Math.sqrt(nx * nx + ny * ny)
    // It goes only across the table. A ball that lies on it has to go up by itself.
    if (across < 0.5) return true
    way = roomForShape(world, ball, nx / across, ny / across, way, ROUNDING)
    ball.x += (nx / across) * way
    ball.y += (ny / across) * way
    return true
  }

  const reach = ball.radius + way
  findPartsAround(world, ball, reach)
  lookAlong(ball, nx, ny, nz, way, ROUNDING)
  for (const id of ball.near) {
    const part = world.parts[id]!
    if (isFar(ball, part, reach) || !stops(ball, part)) continue
    const free = timeToPart(part)
    if (free >= 0 && free < flight.most) flight.most = free
  }
  way = flight.most
  for (const j of world.there) {
    const other = world.balls[j]!
    const reach = ball.radius + other.radius
    // Only for speed: most balls of a pile are too far away.
    if (Math.abs(ball.x - other.x) > reach + FAR_ENOUGH || Math.abs(ball.y - other.y) > reach + FAR_ENOUGH) continue
    if (j === contact.ball || !isThere(other) || goesThrough(ball, j)) continue
    if (other.outline && passes(ball, other)) continue
    const free = other.outline
      ? timeOfPair(ball, other, nx, ny, nz, ROUNDING, way)
      : timeToMeet(ball.x - other.x, ball.y - other.y, ball.z - other.z, nx, ny, nz, reach, ROUNDING)
    if (free !== NO_CONTACT && free < way) way = free
  }
  if (world.movers.length > 0) way = Math.min(way, roomToMovingParts(world, ball, nx, ny, nz))
  ball.x += nx * way
  ball.y += ny * way
  ball.z += nz * way
  return true
}

/** Something threw it up, or it is much faster than a fall. */
const isNoFall = (pull: number, out: number, longest: number): boolean => pull >= 0 || out > NO_JUMP || out < pull * longest

/**
 * The ball rolled off the edge of a floor or a road in this step. Until its end, the solver took it as if it still lay there, so gravity would begin to
 * pull it half a step after that, wherever in the step the edge was. Now it gets the speed of a fall that began at the edge.
 */
function fallOff(world: SolverWorld, ballId: number, part: Part): void {
  if (part.kind !== 'triangle' || part.mover >= 0) return
  const ball = world.balls[ballId]!
  const pullUp = dot(ball.ax, ball.ay, ball.az, part.zx, part.zy, part.zz)
  const outUp = dot(ball.vx, ball.vy, ball.vz, part.zx, part.zy, part.zz)
  const longest = 2 * world.stepLength
  // Nearly each bounce ends here, before anything has to be measured.
  if (isNoFall(pullUp, outUp, longest) && isNoFall(-pullUp, -outUp, longest)) return
  const far = gapNow(world, part, ball.x, ball.y, ball.z, 0)
  const above = far * dot(surface.nx, surface.ny, surface.nz, part.zx, part.zy, part.zz)
  const side = above < 0 ? -1 : 1
  const nx = side * part.zx
  const ny = side * part.zy
  const nz = side * part.zz
  const pull = side * pullUp
  const out = side * outUp
  if (isNoFall(pull, out, longest)) return
  // From the edge to the ball, along the floor.
  const x = far * surface.nx - above * part.zx
  const y = far * surface.ny - above * part.zy
  const z = far * surface.nz - above * part.zz
  const way = lengthOf(x, y, z)
  const speed = dot(ball.vx, ball.vy, ball.vz, x, y, z) / Math.max(way, ROUNDING)
  // A slower ball rolls around the edge. In the last step, the edge may still have held one that was already over it.
  if (speed * speed < -pull * ball.radius || way > 2 * speed * world.stepLength || liesOnSomething(world, ballId)) return
  const more = pull * (way / speed - ball.owed) - out
  ball.vx += more * nx
  ball.vy += more * ny
  ball.vz += more * nz
}

/** Most edges of triangles are only seams, and the ball rolls on. */
function liesOnSomething(world: SolverWorld, ballId: number): boolean {
  const ball = world.balls[ballId]!
  for (const contact of world.contacts)
    if (
      (contact.ball === ballId || contact.other === ballId) &&
      (contact.part < 0
        ? gapToBall(ball, world.balls[contact.ball === ballId ? contact.other : contact.ball]!)
        : gapOfPart(world, ball, contact)) < REMEMBER
    )
      return true
  const reach = ball.radius + REMEMBER
  findPartsAround(world, ball, reach)
  for (const id of ball.near) {
    const part = world.parts[id]!
    if (isFar(ball, part, reach) || !stops(ball, part)) continue
    if (gapNow(world, part, ball.x, ball.y, ball.z, ball.radius) < REMEMBER && surface.onPart) return true
  }
  return false
}

/** How far may the ball go along (nx, ny, nz) before it can touch a moving part? */
function roomToMovingParts(world: SolverWorld, ball: Ball, nx: number, ny: number, nz: number): number {
  let room = MOST_PUSH_OUT
  for (const { parts } of world.movers) {
    for (const id of parts) {
      const part = world.parts[id]!
      if (!stops(ball, part)) continue
      const gap = gapNow(world, part, ball.x, ball.y, ball.z, ball.radius)
      const goesThere = nx * surface.nx + ny * surface.ny + nz * surface.nz < -1e-6
      if (goesThere && gap < room) room = Math.max(0, gap)
    }
  }
  return room
}

/** Also sets `surface`. FAR if the ball is not on it. */
export function gapOfPart(world: SolverWorld, ball: Ball, contact: Contact): number {
  const part = world.parts[contact.part]!
  if (!stops(ball, part)) return FAR
  const gap = gapToPart(world, part, ball, contact.corner)
  return surface.onPart ? gap : FAR
}

/** Also sets `surface` to the direction from the other ball to this one. */
export function gapToBall(ball: Ball, other: Ball): number {
  if (ball.outline || other.outline) {
    if (passes(ball, other)) return FAR
    const gap = meet(ball, other)
    surface.nx = meeting.nx
    surface.ny = meeting.ny
    surface.nz = meeting.nz
    return gap
  }
  const dx = ball.x - other.x
  const dy = ball.y - other.y
  const dz = ball.z - other.z
  const d = lengthOf(dx, dy, dz)
  const apart = d >= 1e-14
  surface.nx = apart ? dx / d : 0
  surface.ny = apart ? dy / d : 0
  surface.nz = apart ? dz / d : 1
  return d - ball.radius - other.radius
}

export const isFar = ({ x, y, z }: Ball, { minX, maxX, minY, maxY, minZ, maxZ }: Part, reach: number): boolean =>
  minX > x + reach || maxX < x - reach || minY > y + reach || maxY < y - reach || minZ > z + reach || maxZ < z - reach

/** A ball that was put on top of something: remember every overlap, so that it gets pushed out slowly and not shot away. */
export function findOverlaps(world: SolverWorld, ballId: number): void {
  const ball = world.balls[ballId]!
  const r = ball.radius
  findPartsAround(world, ball, r)
  for (let id = 0; id < world.parts.length; id++) {
    const part = world.parts[id]!
    if ((part.mover < 0 && isFar(ball, part, r)) || !stops(ball, part)) continue
    if (gapNow(world, part, ball.x, ball.y, ball.z, r) < -ROUNDING && surface.onPart) rememberContact(world, ballId, id, -1)
  }
  findOverlapsWithBalls(world, ballId)
}

/** Also when a ball becomes a fixed thing: it may never refuse that, so a ball that is in it has to go out. */
export function findOverlapsWithBalls(world: SolverWorld, ballId: number): void {
  const ball = world.balls[ballId]!
  ball.justPlaced = false
  for (let j = 0; j < world.balls.length; j++) {
    const other = world.balls[j]!
    if (j === ballId || !isThere(other) || (ball.parked && other.parked) || goesThrough(ball, j)) continue
    if (gapToBall(ball, other) >= -ROUNDING) continue
    // The contact belongs to the ball that can move.
    const first = ball.parked || (j > ballId && !other.parked) ? j : ballId
    rememberContact(world, first, -1, first === j ? ballId : j)
  }
}
