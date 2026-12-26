// Which contacts belong together? Balls that touch each other, or the same moving part, form a group. Each group is solved alone, so a pile in one
// corner changes nothing for a ball in another one, and costs nothing for it.

import { empty } from './math.ts'
import type { Contact, Mover, SolverWorld } from './world.ts'

/** A group with more balls than this is a pile. Chosen: pinball has at most so many balls in play, and these keep the most exact solve. */
const MOST_BALLS_IN_PLAY = 6

function leaderOf(leaders: number[], one: number): number {
  let id = one
  while (leaders[id] !== id) id = leaders[id] = leaders[leaders[id]!]!
  return id
}

/**
 * To what does the ball of this contact pass its pushes on? To a ball, or to a mover, whose numbers begin behind those of the balls. -1: to nothing,
 * because that stands still for the whole step.
 */
function neighborOf({ balls, movers, parts }: SolverWorld, { ball, part, other }: Contact): number {
  if (balls[ball]!.held) return -1
  if (other >= 0) return balls[other]!.held ? -1 : other
  const { mover } = parts[part]!
  return mover < 0 || movers[mover]!.waiting ? -1 : balls.length + mover
}

/**
 * Do all contacts belong together? A few balls mostly do, and then there is nothing to sort. So this looks only once at each contact, with one bit
 * for each ball and mover, and says no if that is not enough. `least`: balls with fewer contacts do not count.
 */
function areSurelyOne(world: SolverWorld, least: number): boolean {
  const { balls, movers, contacts } = world
  if (mayHavePile(world) || balls.length + movers.length > 32) return false
  let all = 0
  let group = 0
  for (const contact of contacts) {
    if (balls[contact.ball]!.contactCount < least) continue
    const own = 1 << contact.ball
    const neighbor = neighborOf(world, contact)
    const both = neighbor < 0 ? own : own | (1 << neighbor)
    all |= own
    if (group === 0 || group & both) group |= both
  }
  return (all & ~group) === 0
}

/** Sorts all contacts into groups. If only one group has balls with at least so many contacts, the others may be in it, too. */
export function findGroups(world: SolverWorld, least = 0): readonly Contact[][] {
  const { balls, movers, contacts, groups } = world
  const { leaders, all } = groups
  empty(all)
  if (contacts.length > 0 && areSurelyOne(world, least)) {
    all.push(contacts)
    return all
  }
  for (let id = 0; id < balls.length + movers.length; id++) leaders[id] = id
  for (const contact of contacts) {
    const neighbor = neighborOf(world, contact)
    if (neighbor < 0) continue
    const first = leaderOf(leaders, contact.ball)
    const second = leaderOf(leaders, neighbor)
    leaders[Math.max(first, second)] = Math.min(first, second)
  }
  for (const { ball } of contacts) empty((groups.contacts[leaderOf(leaders, ball)] ??= []))
  for (const contact of contacts) {
    const group = groups.contacts[leaderOf(leaders, contact.ball)]!
    if (group.length === 0) all.push(group)
    group.push(contact)
  }
  return all
}

export function groupOf(world: SolverWorld, ball: number): Contact[] {
  const all = findGroups(world)
  const { leaders, contacts } = world.groups
  return all.length === 1 ? all[0]! : contacts[leaderOf(leaders, ball)]!
}

export const mayHavePile = ({ there }: SolverWorld): boolean => there.length > MOST_BALLS_IN_PLAY

/** Tells each ball if it is in a pile, for the whole step. After findGroups(). */
export function findPiles({ balls, there, groups }: SolverWorld): void {
  const { leaders } = groups
  for (const id of there) groups.balls[id] = 0
  for (const id of there) {
    const leader = leaderOf(leaders, id)
    groups.balls[leader] = groups.balls[leader]! + 1
  }
  for (const id of there) balls[id]!.inPile = groups.balls[leaderOf(leaders, id)]! > MOST_BALLS_IN_PLAY
}

export function hasMover(world: SolverWorld, group: readonly Contact[]): boolean {
  for (const contact of group) if (moverOf(world, contact)) return true
  return false
}

/** Does something press on these that moves now, or waits because it cannot go on? A part that rests is as good as a wall. */
export function isPressed(world: SolverWorld, group: readonly Contact[]): boolean {
  return group.some((contact) => {
    const mover = moverOf(world, contact)
    return mover !== null && (mover.waiting || mover.speed !== 0 || mover.middleVx !== 0 || mover.middleVy !== 0)
  })
}

export function moverOf({ parts, movers }: SolverWorld, { part }: Contact): Mover | null {
  const id = part < 0 ? -1 : parts[part]!.mover
  return id < 0 ? null : movers[id]!
}
