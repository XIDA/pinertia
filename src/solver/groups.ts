// Which contacts belong together? Balls that touch each other, or the same moving part, form a group. Each group is solved alone, so a pile in one
// corner changes nothing for a ball in another one, and costs nothing for it.

import type { Contact, SolverWorld } from './world.ts'

/** A group with more balls than this is a pile. Chosen: pinball has at most so many balls in play, and these keep the most exact solve. */
const MOST_BALLS_IN_PLAY = 6

/** One for each ball, and behind them one for each mover: who stands for its group. That one stands for itself. All lists here keep their room. */
const leaders: number[] = []
const ballsOf: number[] = []
const contactsOf: Contact[][] = []
const groups: Contact[][] = []

function leaderOf(one: number): number {
  let id = one
  while (leaders[id] !== id) id = leaders[id] = leaders[leaders[id]!]!
  return id
}

/** Not `length = 0`: that throws the room of the list away, and the next step would need new room. */
function empty(list: unknown[]): void {
  while (list.length > 0) list.pop()
}

/** Sorts all contacts into groups, in the order of their first contacts. */
export function findGroups({ balls, movers, contacts, parts }: SolverWorld): readonly Contact[][] {
  for (let id = 0; id < balls.length + movers.length; id++) leaders[id] = id
  for (const { ball, part, other } of contacts) {
    const mover = other < 0 ? parts[part]!.mover : -1
    // What stands still for the whole step passes nothing on.
    if (balls[ball]!.held || (other < 0 ? mover < 0 || movers[mover]!.waiting : balls[other]!.held)) continue
    const first = leaderOf(ball)
    const second = leaderOf(other < 0 ? balls.length + mover : other)
    leaders[Math.max(first, second)] = Math.min(first, second)
  }
  for (const { ball } of contacts) empty((contactsOf[leaderOf(ball)] ??= []))
  empty(groups)
  for (const contact of contacts) {
    const group = contactsOf[leaderOf(contact.ball)]!
    if (group.length === 0) groups.push(group)
    group.push(contact)
  }
  return groups
}

export function groupOf(world: SolverWorld, ball: number): Contact[] {
  findGroups(world)
  return contactsOf[leaderOf(ball)]!
}

/** Tells each ball if it is in a pile, for the whole step. After findGroups(). */
export function findPiles({ balls, there }: SolverWorld): void {
  for (const id of there) ballsOf[id] = 0
  for (const id of there) {
    const leader = leaderOf(id)
    ballsOf[leader] = ballsOf[leader]! + 1
  }
  for (const id of there) balls[id]!.inPile = ballsOf[leaderOf(id)]! > MOST_BALLS_IN_PLAY
}

export const hasMover = ({ parts }: SolverWorld, group: readonly Contact[]): boolean =>
  group.some(({ part }) => part >= 0 && parts[part]!.mover >= 0)
