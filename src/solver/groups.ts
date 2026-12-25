// Which contacts belong together? Balls that touch each other, or the same moving part, form a group. Each group is solved alone, so a pile in one
// corner changes nothing for a ball in another one, and costs nothing for it.

import type { Contact, SolverWorld } from './world.ts'

/** A group with more balls than this is a pile. Chosen: pinball has at most so many balls in play, and these keep the most exact solve. */
const MOST_BALLS_IN_PLAY = 6

/** One for each ball, and behind them one for each mover: who stands for its group. That one stands for itself. All lists here keep their room. */
const leaders: number[] = []
const ballsIn: number[] = []
const contactsOf: Contact[][] = []
/** The leaders, in the order of their first contacts. */
const order: number[] = []

function leaderOf(one: number): number {
  let id = one
  while (leaders[id] !== id) id = leaders[id] = leaders[leaders[id]!]!
  return id
}

function join(a: number, b: number): void {
  const first = leaderOf(a)
  const second = leaderOf(b)
  leaders[Math.max(first, second)] = Math.min(first, second)
}

/** Sorts all contacts into groups, and returns how many there are. */
export function findGroups(world: SolverWorld): number {
  const { balls, movers, contacts, parts, there } = world
  for (let id = 0; id < balls.length + movers.length; id++) {
    leaders[id] = id
    ballsIn[id] = 0
  }
  for (const { ball, part, other } of contacts) {
    // What stands still for the whole step passes nothing on.
    if (balls[ball]!.held) continue
    if (other >= 0) {
      if (!balls[other]!.held) join(ball, other)
      continue
    }
    const { mover } = parts[part]!
    if (mover >= 0 && !movers[mover]!.waiting) join(ball, balls.length + mover)
  }
  for (const id of there) ballsIn[leaderOf(id)]!++
  for (const { ball } of contacts) (contactsOf[leaderOf(ball)] ??= []).length = 0
  let groups = 0
  for (const contact of contacts) {
    const leader = leaderOf(contact.ball)
    const list = contactsOf[leader]!
    if (list.length === 0) order[groups++] = leader
    list.push(contact)
  }
  return groups
}

/** Is the ball in a pile? As findGroups() has left it. */
export const isInPile = (ball: number): boolean => ballsIn[leaderOf(ball)]! > MOST_BALLS_IN_PLAY

/** From now on, a joint solve is about this group. */
export function takeGroup(world: SolverWorld, group: number): void {
  world.group = contactsOf[order[group]!]!
}

export function takeGroupOf(world: SolverWorld, ball: number): void {
  world.group = contactsOf[leaderOf(ball)]!
}

export const hasMover = ({ group, parts }: SolverWorld): boolean => group.some(({ part }) => part >= 0 && parts[part]!.mover >= 0)
