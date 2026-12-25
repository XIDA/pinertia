// Which contacts belong together? Balls that touch each other, or the same moving part, form a group. Each group is solved alone, so a pile in one
// corner changes nothing for a ball in another one, and costs nothing for it.

import type { Contact, SolverWorld } from './world.ts'

/** A group with more balls than this is a pile. Chosen: pinball has at most so many balls in play, and these keep the most exact solve. */
const MOST_BALLS_IN_PLAY = 6

/** The lists keep their room. Each world has its own, because a game may step another one in its answer to a hit, in the middle of a solve. */
export class Groups {
  /** One for each ball, and behind them one for each mover: who stands for its group. That one stands for itself. */
  readonly leaders: number[] = []
  /** For each leader. */
  readonly balls: number[] = []
  readonly contacts: Contact[][] = []
  /** The contacts of each group, in the order of their first ones. */
  readonly all: Contact[][] = []
}

function leaderOf(leaders: number[], one: number): number {
  let id = one
  while (leaders[id] !== id) id = leaders[id] = leaders[leaders[id]!]!
  return id
}

/** Not `length = 0`: that throws the room of the list away, and the next step would need new room. */
function empty(list: unknown[]): void {
  while (list.length > 0) list.pop()
}

/** Sorts all contacts into groups. */
export function findGroups({ balls, movers, contacts, parts, groups }: SolverWorld): readonly Contact[][] {
  const { leaders, all } = groups
  for (let id = 0; id < balls.length + movers.length; id++) leaders[id] = id
  for (const { ball, part, other } of contacts) {
    const mover = other < 0 ? parts[part]!.mover : -1
    // What stands still for the whole step passes nothing on.
    if (balls[ball]!.held || (other < 0 ? mover < 0 || movers[mover]!.waiting : balls[other]!.held)) continue
    const first = leaderOf(leaders, ball)
    const second = leaderOf(leaders, other < 0 ? balls.length + mover : other)
    leaders[Math.max(first, second)] = Math.min(first, second)
  }
  for (const { ball } of contacts) empty((groups.contacts[leaderOf(leaders, ball)] ??= []))
  empty(all)
  for (const contact of contacts) {
    const group = groups.contacts[leaderOf(leaders, contact.ball)]!
    if (group.length === 0) all.push(group)
    group.push(contact)
  }
  return all
}

export function groupOf(world: SolverWorld, ball: number): Contact[] {
  findGroups(world)
  const { groups } = world
  return groups.contacts[leaderOf(groups.leaders, ball)]!
}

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

export const hasMover = ({ parts }: SolverWorld, group: readonly Contact[]): boolean =>
  group.some(({ part }) => part >= 0 && parts[part]!.mover >= 0)
