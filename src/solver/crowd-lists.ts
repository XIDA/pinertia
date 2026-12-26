// What a crowd keeps between its small steps: who belongs to it, which pairs and walls may meet, and the numbers of its solve. And how it lists them.

import { stops } from './ask-game.ts'
import { listContacts } from './contacts.ts'
import { findNearParts } from './grid.ts'
import { gapNow } from './moving.ts'
import { listMovers } from './near-movers.ts'
import { Contact, type Ball, type SolverWorld } from './world.ts'

/** Pairs nearer than this, in m, are on the list, and more if they move fast. Chosen: with less, falling piles list again in each small step. */
const ROOM = 3e-3
/** So much more for a mover, in m: it may go toward the ball. Chosen: the tip of a fast flipper goes 0.02 to 0.06 m in a step, and what comes later is an event. */
export const ROOM_AT_MOVERS = 0.02

/**
 * Numbers of a member, side by side: its speed, the speed of its surface from its spin, and how easily a push changes both. One more after the last
 * member stands for all walls: nothing moves it.
 */
export const OF_BALL = 8
/** Numbers of a contact: normal, wanted speed, two masses, friction, push, friction so far, and the gap that nobody has told, see tellTouches(). */
export const OF_CONTACT = 12

export class Lists {
  /** The members, from left to right. The place of a ball in this list is its slot. */
  members: number[] = []
  /** For each ball: its slot, and where and how fast it was when the lists were made. */
  slots = new Int32Array(0)
  seen = new Float64Array(0)
  since = 0

  /** For each ball: the ends of the way that it can go, for sweep(). */
  private readonly left: number[] = []
  private readonly right: number[] = []

  /** The two sides of each contact as slots: first all pairs, then the plain walls. */
  one = new Int32Array(0)
  two = new Int32Array(0)
  pairs = 0
  /** After sweep(): how far the two of a pair stay from each other in the time of the sweep, in m. */
  gaps = new Float64Array(0)
  contacts = new Float64Array(0)
  /** The visit that found nothing to do at a contact, and the last visit that changed a member. */
  settledAt = new Int32Array(0)
  changedAt = new Int32Array(0)
  /** The members that an event has hit since the last solve, and for each member: was it hit, also over others? See tellTouches(). */
  readonly struck: number[] = []
  isStruck = new Uint8Array(0)

  /** For hitInTurn(): when each pair meets, and for each member how far beside its place its new way begins, in m. */
  meetAt = new Float64Array(0)
  late = new Float64Array(0)

  balls = new Float64Array(0)
  before = new Float64Array(0)
  /** Of each member: its middle and its radius. */
  places = new Float64Array(0)

  /** Each part that a member may meet, and of these the ones that count now: in the rows above, or solved one by one, see crowd-solve.ts. */
  walls: Contact[] = []
  readonly plain: Contact[] = []
  readonly slow: Contact[] = []

  /** The contacts of the last step, by their keys, and those of this one. */
  readonly known = new Map<number, Contact>()
  readonly kept: Contact[] = []
  readonly spare: Contact[] = []

  /** It keeps what it has, because new lists in each step would leave garbage. */
  makeRoom(members: number, contacts: number, balls: number): void {
    if (this.slots.length < balls) {
      this.slots = new Int32Array(balls + 64)
      this.seen = new Float64Array(6 * (balls + 64))
    }
    if (this.changedAt.length < members + 1) {
      this.changedAt = new Int32Array(members + 65)
      this.isStruck = new Uint8Array(members + 65)
      this.balls = new Float64Array(OF_BALL * (members + 65))
      this.before = new Float64Array(OF_BALL * (members + 65))
      this.places = new Float64Array(4 * (members + 65))
      this.late = new Float64Array(3 * (members + 65))
    }
    if (this.one.length >= contacts) return
    const room = 2 * contacts + 64
    const [one, two] = [new Int32Array(room), new Int32Array(room)]
    one.set(this.one)
    two.set(this.two)
    this.one = one
    this.two = two
    const gaps = new Float64Array(room)
    gaps.set(this.gaps)
    this.gaps = gaps
    this.settledAt = new Int32Array(room)
    this.meetAt = new Float64Array(room)
    this.contacts = new Float64Array(OF_CONTACT * room)
  }

  /**
   * Finds all pairs of `ids` that may meet in the next `time` seconds, from left to right. Sorts `ids`. So the order of the
   * pairs depends only on where the balls are, and a loaded game has the same.
   *
   * No pair of members gets lost, because nothing else looks at it: the ends hold the whole way of a ball along x, so two that are left out stay ROOM apart as
   * long as both keep their speed. And areRight() sees each one that is more than half of ROOM beside that way.
   */
  sweep({ balls }: SolverWorld, ids: number[], time: number): void {
    const { left, right } = this
    this.pairs = 0
    for (const id of ids) {
      const { x, vx, radius, held } = balls[id]!
      const way = held ? 0 : vx * time
      left[id] = x - radius - ROOM / 2 + Math.min(0, way)
      right[id] = x + radius + ROOM / 2 + Math.max(0, way)
    }
    for (let i = 1; i < ids.length; i++) {
      const id = ids[i]!
      const at = left[id]!
      let to = i
      for (; to > 0; to--) {
        const other = ids[to - 1]!
        if (left[other]! < at || (left[other] === at && other < id)) break
        ids[to] = other
      }
      ids[to] = id
    }
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i]!
      const ball = balls[id]!
      const end = right[id]!
      const goesThrough = ball.through.length > 0
      for (let k = i + 1; k < ids.length; k++) {
        const otherId = ids[k]!
        if (left[otherId]! > end) break
        const other = balls[otherId]!
        const x = other.x - ball.x
        const y = other.y - ball.y
        const z = other.z - ball.z
        // One that a jam holds stands still, and keeps the number of its speed.
        const moves = ball.held ? 0 : 1
        const otherMoves = other.held ? 0 : 1
        const vx = other.vx * otherMoves - ball.vx * moves
        const vy = other.vy * otherMoves - ball.vy * moves
        const vz = other.vz * otherMoves - ball.vz * moves
        const touch = ball.radius + other.radius
        const reach = touch + ROOM + 1.5 * time * Math.sqrt(vx * vx + vy * vy + vz * vz)
        const far = x * x + y * y + z * z
        if (far > reach * reach || (goesThrough && ball.through.includes(otherId))) continue
        if (this.pairs >= this.one.length) this.makeRoom(0, this.pairs + 1, 0)
        const d = Math.sqrt(far) || 1
        this.one[this.pairs] = Math.max(id, otherId)
        this.two[this.pairs] = Math.min(id, otherId)
        this.gaps[this.pairs++] = d - touch - Math.max(0, -(vx * x + vy * y + vz * z) / d) * time
      }
    }
  }

  /** After sweep(): gives each member its slot, and lists the parts that it may meet in the next `time` seconds. */
  listParts(world: SolverWorld, time: number): void {
    const { balls, parts, movers } = world
    const { members, walls, spare } = this
    this.makeRoom(members.length, this.pairs, balls.length)
    this.since = world.now
    for (const contact of walls) spare.push(contact)
    walls.length = 0
    for (let slot = 0; slot < members.length; slot++) {
      const id = members[slot]!
      const ball = balls[id]!
      const { x, y, z, vx, vy, vz, radius, held } = ball
      this.slots[id] = slot
      const at = 6 * id
      this.seen[at] = x
      this.seen[at + 1] = y
      this.seen[at + 2] = z
      this.seen[at + 3] = held ? 0 : vx
      this.seen[at + 4] = held ? 0 : vy
      this.seen[at + 5] = held ? 0 : vz
      const room = ROOM + 1.5 * time * Math.sqrt(vx * vx + vy * vy + vz * vz)
      const reach = radius + room
      findNearParts(world, ball, x - reach, y - reach, x + reach, y + reach)
      for (const id of ball.near) {
        const part = parts[id]!
        if (part.minX > x + reach || part.maxX < x - reach || part.minY > y + reach || part.maxY < y - reach) continue
        if (part.minZ > z + reach || part.maxZ < z - reach) continue
        if (stops(ball, part) && gapNow(world, part, x, y, z, radius) <= room) this.addWall(slot, id)
      }
      if (movers.length === 0) continue
      if (ball.boxesSeen !== world.boxesOfMovers) listMovers(world, ball)
      for (const mover of ball.nearMovers)
        for (const id of movers[mover]!.parts) {
          const part = parts[id]!
          if (stops(ball, part) && gapNow(world, part, x, y, z, radius) < room + ROOM_AT_MOVERS) this.addWall(slot, id)
        }
    }
    this.makeRoom(members.length, this.pairs + walls.length, balls.length)
    const { one, two } = this
    for (let i = 0; i < this.pairs; i++) {
      one[i] = this.slots[one[i]!]!
      two[i] = this.slots[two[i]!]!
    }
  }

  private addWall(slot: number, part: number): void {
    this.walls.push(this.newContact(this.members[slot]!, part, -1))
  }

  newContact(ball: number, part: number, other: number): Contact {
    const contact = this.spare.pop() ?? new Contact()
    contact.ball = ball
    contact.part = part
    contact.other = other
    contact.corner = -1
    return contact
  }

  /** How much the speed of a member has changed since the last solve, in m/s. */
  changeOf({ vx, vy, vz, held }: Ball, id: number): number {
    const { balls } = this
    const at = OF_BALL * this.slots[id]!
    return held ? 0 : Math.abs(vx - balls[at]!) + Math.abs(vy - balls[at + 1]!) + Math.abs(vz - balls[at + 2]!)
  }

  /** Until `time`, is each member where the lists believed, up to half of the room? */
  areRight({ balls, now }: SolverWorld, time: number): boolean {
    const { members, seen } = this
    const lasts = time - now
    const was = time - this.since
    for (const id of members) {
      const { x, y, z, vx, vy, vz, held } = balls[id]!
      const at = 6 * id
      const goes = held ? 0 : lasts
      const dx = x + vx * goes - seen[at]! - seen[at + 3]! * was
      const dy = y + vy * goes - seen[at + 1]! - seen[at + 4]! * was
      const dz = z + vz * goes - seen[at + 2]! - seen[at + 5]! * was
      if (dx * dx + dy * dy + dz * dz > (ROOM * ROOM) / 4) return false
    }
    return true
  }

  /** From now on, the contacts of the members are the crowd's. */
  takeContacts(world: SolverWorld): void {
    const { contacts, balls } = world
    let left = 0
    for (const contact of contacts) {
      const { ball, other, part } = contact
      if (balls[ball]!.inCrowd && (other < 0 || balls[other]!.inCrowd)) this.known.set(keyOf(ball, other, part), contact)
      else contacts[left++] = contact
    }
    if (left === contacts.length) return
    contacts.length = left
    listContacts(world, contacts)
  }

  /** Forgets the contacts of the last step. */
  empty(): void {
    for (const contact of this.known.values()) this.spare.push(contact)
    this.known.clear()
    for (const contact of this.kept) this.spare.push(contact)
    this.kept.length = 0
  }
}

/** More balls or parts than this have no place in a key. */
const MOST = 33_554_432
/** The same number for a pair in both orders, and below 0 for a part. */
export const keyOf = (ball: number, other: number, part: number): number => {
  if (other < 0) return -1 - (ball * MOST + part)
  return ball > other ? ball * MOST + other : other * MOST + ball
}
