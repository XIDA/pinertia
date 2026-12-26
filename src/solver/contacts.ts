// The list of remembered contacts.

import { stops } from './ask-game.ts'
import { FAR, REMEMBER } from './constants.ts'
import { findPartsAround, putInOrder } from './grid.ts'
import { comesBackWith } from './hops.ts'
import { dot, empty, lengthOf } from './math.ts'
import { gapNow, lever, leverAt, seenFromPoint, seenSpeed } from './moving.ts'
import { passes } from './shape-room.ts'
import { gapToPart, meet, meeting } from './shape-touch.ts'
import { surface } from './shapes.ts'
import { Contact, type Ball, type Part, type SolverWorld } from './world.ts'

/** What a contact has the other way around when its two balls change places. */
const TURNED = ['nx', 'ny', 'nz', 'lastRubX', 'lastRubY', 'lastRubZ'] as const

/** An overlap up to this size is a rounding error. In a pile, it stays: to push out each last bit took two thirds of the time of a pile that lies still. */
export const ROUNDING = 1e-6
/** Rounding at the height of the last layer is far less, and no other place of a solid is so near by chance. */
const SAME_GAP = 1e-7

/** Finds the contact of a ball with a part or with another ball, or adds it. The one that is not used is -1. */
export function rememberContact(world: SolverWorld, ball: number, part: number, other: number, corner = -1): Contact {
  for (let one = world.balls[ball]!.firstContact; one; one = one.nextOfBall) {
    if (one.part === part && one.other === other && one.corner === corner) return one
  }
  // The other one can have it, see giveContactsAway().
  if (other >= 0) for (let one = world.balls[other]!.firstContact; one; one = one.nextOfBall) if (one.other === ball) return one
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

/**
 * This ball is held from now on. A contact belongs to the ball that can move: only that one is solved with it. Not between a ball and a shape, where the shape
 * always comes first.
 */
export function giveContactsAway(world: SolverWorld, ballId: number): void {
  const { balls } = world
  let next: Contact | null
  for (let one = balls[ballId]!.firstContact; one; one = next) {
    next = one.nextOfBall
    const { other } = one
    if (other < 0 || balls[other]!.held || balls[other]!.outline || balls[ballId]!.outline) continue
    unchain(world, one)
    one.ball = other
    one.other = ballId
    for (const name of TURNED) one[name] = -one[name]
    chain(world, one)
  }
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

/** Has a crowd left one of these two a little in something? Then no speed parts them, only the end of a step does, and either one may go. */
export const isLeft = (ball: Ball, other: Ball): boolean => ball.leftDeep || other.leftDeep

/** All that findOverlaps() asks. It keeps its room. */
const around: number[] = []

/** A ball that was put on top of something: remember every overlap, so that it gets pushed out slowly and not shot away. Is there one? */
export function findOverlaps(world: SolverWorld, ballId: number): boolean {
  const ball = world.balls[ballId]!
  const r = ball.radius
  let isDeep = false
  findPartsAround(world, ball, r)
  empty(around)
  for (const id of ball.near) around.push(id)
  for (const { parts } of world.movers) for (const id of parts) putInOrder(around, id)
  for (const id of around) {
    const part = world.parts[id]!
    if ((part.mover < 0 && isFar(ball, part, r)) || !stops(ball, part)) continue
    if (gapNow(world, part, ball.x, ball.y, ball.z, r) >= -ROUNDING || !surface.onPart) continue
    rememberContact(world, ballId, id, -1)
    isDeep = true
  }
  return findOverlapsWithBalls(world, ballId) || isDeep
}

/** Also when a ball becomes a fixed thing: it may never refuse that, so a ball that is in it has to go out. Is there one? */
export function findOverlapsWithBalls(world: SolverWorld, ballId: number): boolean {
  const ball = world.balls[ballId]!
  let isDeep = false
  ball.justPlaced = false
  for (let j = 0; j < world.balls.length; j++) {
    const other = world.balls[j]!
    if (j === ballId || !isThere(other) || (ball.parked && other.parked) || goesThrough(ball, j)) continue
    if (gapToBall(ball, other) >= -ROUNDING) continue
    // The contact belongs to the ball that can move.
    const first = ball.parked || (j > ballId && !other.parked) ? j : ballId
    rememberContact(world, first, -1, first === j ? ballId : j)
    isDeep = true
  }
  return isDeep
}
