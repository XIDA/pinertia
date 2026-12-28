// A crowd: a pile that is so large that exact moments cost too much. The step goes from event to event, and in a pile each touch would solve the whole pile
// again. A crowd is solved only a few times in a step, for all that will meet until the next time. Nothing between its own balls is an event. What it
// does not foresee still is: a ball from outside, a wall, and a mover. So a ball that hits a crowd, or that a flipper shoots out of it, comes at its exact moment.
// The main entry does not load this file. A game gets it from `pinertia/crowds`.

import { stops } from './ask-game.ts'
import { FAR, REMEMBER } from './constants.ts'
import { findOverlaps, gapOfPart, listContacts } from './contacts.ts'
import { Lists, ROOM_AT_MOVERS } from './crowd-lists.ts'
import { isMoving, solveCrowd } from './crowd-solve.ts'
import { fallOff } from './fall-off.ts'
import { lengthOf } from './math.ts'
import { gapNow } from './moving.ts'
import { isOutOfReach } from './near-movers.ts'
import type { Ball, Contact, Mover, SolverWorld } from './world.ts'

/** More balls than this are a crowd. Measured: 40 balls on flippers cost the same with 10, and more with 40. */
const MANY = 20
/** And it stays one until it has no more than this, or a ball that comes and goes would change the way in each step. Chosen: half. */
const STILL_MANY = 10
/** Balls so near to each other belong together, in m, and those that will meet in this step. Chosen: so far they get in some steps of a fall. */
const NEAR = 2e-3
/** So often it is solved in a step. Measured with 100 balls that fall, for the same number of rounds in all: 2 leave overlaps that are three times as deep, and 8 the same. */
const TIMES = 4
/**
 * Rounds cannot carry the push of a heavy ball through many light ones. Measured: with a mass ratio of 16, overlaps stay below 0.3 mm, with 64 they
 * are 0.9 mm deep. A pile with a larger ratio than this keeps the exact way.
 */
const MOST_UNEVEN = 20
/**
 * A crowd whose balls are all slower than this, in m/s, goes back to the exact way: that brings it to rest, and costs less there. A crowd creeps. Something must
 * be SUDDEN times as fast to make it one again. Chosen.
 */
const QUIET = 0.02
const SUDDEN = 2.5
/** A hit changes the speed of a member by more than this, in m/s: then all are solved again at once. With less, it goes only a few micrometers wrong. Chosen. */
const NOTICED = 0.01
/**
 * So often it is solved at the same moment, because a ball leaves the way that the lists believed. Then the small step gets shorter and shorter, or two balls
 * that no list has could go through each other. Measured: 3 of 32,000 small steps of piles that hit each other did that.
 */
const TRIES = 5
/** But not shorter than this, in s, so that each step ends. In it, a ball leaves its way only with more than 1,500 m/s, or if it is moved out of others. Chosen. */
const SHORTEST = 1e-6

export class Crowds {
  nextTick = FAR
  readonly outside: number[] = []
  private isFirst = false
  private readonly lists = new Lists()
  /** Everything that can be in a crowd, from left to right, and groups of it: for each ball, another one of its group, and at last its leader. */
  private readonly order: number[] = []
  private readonly leaders: number[] = []
  /** For each leader: how many balls it has, the lightest and the heaviest one, and the square of the highest speed. */
  private readonly sizes: number[] = []
  private readonly lightest: number[] = []
  private readonly heaviest: number[] = []
  private readonly fastest: number[] = []

  /** At the start of a step, when gravity has pushed. */
  start(world: SolverWorld): void {
    const { balls, there } = world
    const { lists, order } = this
    const { members } = lists
    // Also what a step has left that an error of the game ended.
    members.length = 0
    this.nextTick = FAR
    if (this.mayHaveCrowd(world)) {
      this.findGroups(world)
      for (const id of order) if (this.isInCrowd(balls[id]!, id)) members.push(id)
    }
    for (const id of there) balls[id]!.wasInCrowd = false
    for (const id of members) take(balls[id]!)
    // Balls that have come to rest without gravity press on nothing. As contacts, they are parted at the end of the step.
    for (const id of there) if (balls[id]!.leftDeep && !balls[id]!.inCrowd) balls[id]!.leftDeep = findOverlaps(world, id)
    if (members.length === 0) return
    this.isFirst = true
    this.nextTick = 0
    lists.empty()
    lists.struck.length = 0
    // The pairs that findGroups() has found are those of all balls. That is right if all of them are members.
    if (members.length < order.length) lists.sweep(world, members, world.stepLength)
    lists.listParts(world, world.stepLength)
    this.leaveOthers(world)
  }

  /** Solves it for the time until its next tick. */
  tick(world: SolverWorld): void {
    const { now, stepLength } = world
    const { lists } = this
    const tick = stepLength / TIMES
    // The small part more is for roundings.
    let next = (Math.floor(now / tick + 1e-6) + 1) * tick
    if (next > stepLength - 1e-9) next = stepLength
    // A motor pushes in ticks of its own.
    if (!world.motorsIdle && this.touchesMotor(world)) next = Math.min(next, world.nextMotorTick)
    this.nextTick = next
    // Not the first one, however short the piece of the step is: the world does not have the contacts of the crowd any more.
    if (next - now < 1e-9 && !this.isFirst) return
    for (let i = 1; ; i++) {
      if (!lists.areRight(world, next)) this.listAgain(world)
      solveCrowd(world, lists, next - now, this.isFirst)
      this.isFirst = false
      if (lists.areRight(world, next) || next - now < SHORTEST) return
      if (i >= TRIES) this.nextTick = next = now + (next - now) / 2
    }
  }

  /** A motor has given its mover another speed. */
  motorPushed(world: SolverWorld): void {
    if (this.nextTick < FAR && this.lists.slow.length > 0) this.nextTick = world.now
  }

  /** `id` has hit a wall or a mover, or it and `other` have hit each other. At least one of the two is a member. */
  hit(world: SolverWorld, id: number, other: number): void {
    const { balls } = world
    const member = balls[id]!.inCrowd ? id : other
    const second = member === id ? other : id
    if (second >= 0 && !balls[second]!.inCrowd) this.join(world, second)
    else if (this.lists.changeOf(balls[member]!, member) > NOTICED) {
      this.lists.struck.push(member)
      this.nextTick = world.now
    }
  }

  /** At the end of a step, after settleContacts(): what still touches goes back to the world, and a member that rolled off an edge gets its fall. */
  settle(world: SolverWorld): void {
    const { balls } = world
    const { members, kept, known } = this.lists
    if (members.length === 0) return
    let left = 0
    for (const contact of kept) {
      const ball = balls[contact.ball]!
      const gap = contact.other < 0 ? gapOfPart(world, ball, contact) : gapBetween(ball, balls[contact.other]!)
      // It pushed in the first small step, so it was there at the start.
      contact.isOld = true
      if (gap < REMEMBER) world.contacts.push(contact)
      else kept[left++] = contact
    }
    kept.length = left
    listContacts(world, world.contacts)
    // Also what the last step has left: over an edge, a ball presses on nothing any more.
    for (const contact of known.values()) letFall(world, contact)
    for (const contact of kept) letFall(world, contact)
    for (const id of members) balls[id]!.inCrowd = false
  }

  /** What has just hit a crowd belongs to it from now on, with all that it touches. */
  private join(world: SolverWorld, first: number): void {
    const { balls, contacts } = world
    const { members } = this.lists
    const ids = new Set([first])
    // Not with groupOf(): its lists are only made when something asks, so a loaded game would have others.
    for (let size = 0; size < ids.size;) {
      size = ids.size
      for (const { ball, other } of contacts) if (other >= 0 && (ids.has(ball) || ids.has(other))) ids.add(ball).add(other)
    }
    for (const id of ids) {
      const ball = balls[id]!
      if (ball.inCrowd || !canJoin(ball) || !this.fits(world, ball)) continue
      take(ball)
      members.push(id)
    }
    this.nextTick = world.now
    this.listAgain(world)
    this.leaveOthers(world)
  }

  /** One that is far heavier or lighter than a member hits it as a ball from outside, until the next step decides again. */
  private fits({ balls }: SolverWorld, { mass }: Ball): boolean {
    return this.lists.members.every((id) => isEven(Math.min(mass, balls[id]!.mass), Math.max(mass, balls[id]!.mass)))
  }

  private listAgain(world: SolverWorld): void {
    const { lists } = this
    const time = world.stepLength - world.now
    lists.sweep(world, lists.members, time)
    lists.listParts(world, time)
  }

  /** Takes the contacts of the members, and lists all others. */
  private leaveOthers(world: SolverWorld): void {
    this.lists.takeContacts(world)
    this.outside.length = 0
    for (const id of world.there) if (!world.balls[id]!.inCrowd) this.outside.push(id)
  }

  /** Later in a step, only what the last solve has found counts. One that comes later hits it, and then all are solved again. */
  private touchesMotor({ parts, movers }: SolverWorld): boolean {
    const { walls, slow } = this.lists
    return (this.isFirst ? walls : slow).some(({ part }) => parts[part]!.mover >= 0 && !movers[parts[part]!.mover]!.drivenByCode)
  }

  /** Balls that only roll near each other need no search: in a pile, at least so many hang together. The last step has listed what touches. */
  private mayHaveCrowd({ there, contacts }: SolverWorld): boolean {
    if (there.length <= MANY || contacts.length < STILL_MANY - 1) return false
    const { leaders, sizes } = this
    for (const id of there) {
      leaders[id] = id
      sizes[id] = 1
    }
    for (const { ball, other } of contacts) {
      if (other < 0) continue
      const a = this.leaderOf(ball)
      const b = this.leaderOf(other)
      if (a === b) continue
      leaders[b] = a
      sizes[a] = sizes[a]! + sizes[b]!
      if (sizes[a]! >= STILL_MANY) return true
    }
    return false
  }

  /** Which balls touch or will meet, also over others, and what are they like? */
  private findGroups(world: SolverWorld): void {
    const { balls, there } = world
    const { order, leaders, sizes, lightest, heaviest, fastest, lists } = this
    for (const id of there) leaders[id] = -1
    // The order of the last step is nearly right.
    let left = 0
    for (const id of order) {
      if (!balls[id] || !canJoin(balls[id])) continue
      order[left++] = id
      leaders[id] = id
    }
    order.length = left
    for (const id of there) {
      if (leaders[id] === id || !canJoin(balls[id]!)) continue
      order.push(id)
      leaders[id] = id
    }
    lists.sweep(world, order, world.stepLength)
    for (let i = 0; i < lists.pairs; i++) {
      if (lists.gaps[i]! >= NEAR) continue
      const a = this.leaderOf(lists.one[i]!)
      const b = this.leaderOf(lists.two[i]!)
      leaders[Math.max(a, b)] = Math.min(a, b)
    }
    for (const id of order) {
      sizes[id] = heaviest[id] = fastest[id] = 0
      lightest[id] = FAR
    }
    for (const id of order) {
      const { mass, startSpeedSquared, wasInCrowd } = balls[id]!
      const leader = this.leaderOf(id)
      sizes[leader] = sizes[leader]! + 1
      lightest[leader] = Math.min(lightest[leader]!, mass)
      heaviest[leader] = Math.max(heaviest[leader]!, mass)
      fastest[leader] = Math.max(fastest[leader]!, wasInCrowd ? startSpeedSquared : startSpeedSquared / (SUDDEN * SUDDEN))
    }
    // Balls that something has pressed into each other cost the exact way very much, also if all of them are slow.
    for (let i = 0; i < lists.pairs; i++) if (lists.gaps[i]! < -REMEMBER) fastest[this.leaderOf(lists.one[i]!)] = FAR
    for (const mover of world.awake)
      for (const id of order) {
        const leader = this.leaderOf(id)
        if (sizes[leader]! <= STILL_MANY || heaviest[leader] === FAR) continue
        // Balls at a gate or a spinner never come to rest in a crowd: measured, some go on with 0.03 m/s, and the game hears four times as many hits.
        if (hasNoMotor(mover)) {
          if (isAt(world, mover, balls[id]!)) heaviest[leader] = FAR
          // Under a lid that comes down, or that waits for it, a pile is slow and yet not quiet.
        } else if (fastest[leader]! < QUIET * QUIET && isPressing(mover) && isAt(world, mover, balls[id]!)) fastest[leader] = FAR
      }
    // The rounds cannot move a block that balls push, or a ball that the game holds. Each touch would be an event that solves the whole crowd.
    for (const other of balls) {
      if (!other || !(other.active || other.parked) || canJoin(other)) continue
      for (const id of order) {
        const { x, y, z, radius } = balls[id]!
        if (isNearer(x - other.x, y - other.y, z - other.z, radius + other.radius + NEAR)) heaviest[this.leaderOf(id)] = FAR
      }
    }
  }

  private isInCrowd({ wasInCrowd }: Ball, id: number): boolean {
    const leader = this.leaderOf(id)
    if (this.sizes[leader]! <= (wasInCrowd ? STILL_MANY : MANY)) return false
    return isEven(this.lightest[leader]!, this.heaviest[leader]!) && this.fastest[leader]! >= QUIET * QUIET
  }

  private leaderOf(id: number): number {
    const { leaders } = this
    while (leaders[id] !== id) id = leaders[id] = leaders[leaders[id]!]!
    return id
  }
}

function letFall(world: SolverWorld, contact: Contact): void {
  if (contact.part < 0) return
  const gap = gapOfPart(world, world.balls[contact.ball]!, contact)
  if (gap >= REMEMBER) fallOff(world, contact, gap, contact.isOld)
}

const canJoin = ({ active, outline, held }: Ball): boolean => active && !outline && !held
const isEven = (light: number, heavy: number): boolean => heavy <= MOST_UNEVEN * light
const isNearer = (x: number, y: number, z: number, reach: number): boolean => x * x + y * y + z * z < reach * reach
const take = (ball: Ball): void => void (ball.inCrowd = ball.wasInCrowd = ball.leftDeep = ball.inPile = true)
const hasNoMotor = ({ drivenByCode, pushOn, pushOff }: Mover): boolean => !drivenByCode && pushOn === 0 && pushOff === 0
const isPressing = (mover: Mover): boolean => isMoving(mover) || mover.slowed < 1
const isAt = (world: SolverWorld, mover: Mover, ball: Ball): boolean =>
  !isOutOfReach(mover, ball, world.stepLength) &&
  mover.parts.some(
    (id) =>
      stops(ball, world.parts[id]!) && gapNow(world, world.parts[id]!, ball.x, ball.y, ball.z, ball.radius) < ROOM_AT_MOVERS,
  )
const gapBetween = (a: Ball, b: Ball): number => lengthOf(a.x - b.x, a.y - b.y, a.z - b.z) - a.radius - b.radius
