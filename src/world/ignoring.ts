// Which balls go through each other? Their tags and their `ignores` decide, but nobody is ever locked inside of another ball.
import { forgetPair } from '../solver/contacts.ts'
import { lengthOf } from '../solver/math.ts'
import type { Ball, SolverWorld } from '../solver/world.ts'

export interface Wishes {
  readonly tag: string
  /** Tags of the balls that it goes through. */
  readonly ignores: readonly string[]
}

/** An overlap up to this size is a rounding error, in meters. */
const ROUNDING = 1e-6

/** One of the two is enough. */
export const ignoreEachOther = (a: Wishes, b: Wishes): boolean => a.ignores.includes(b.tag) || b.ignores.includes(a.tag)

const overlap = (a: Ball, b: Ball): boolean => lengthOf(a.x - b.x, a.y - b.y, a.z - b.z) < a.radius + b.radius - ROUNDING

/** Two balls, by their places, that no longer ignore each other but are not apart yet. */
export type Leaving = readonly [first: number, second: number]

/** After balls have moved. Who ignores whom is as before, so only those that wait to be apart can change. Returns those that still wait. */
export function endWhoIsApart(world: SolverWorld, leaving: readonly Leaving[]): readonly Leaving[] {
  if (leaving.length === 0) return leaving
  const { balls } = world
  return leaving.filter(([i, j]) => {
    const [a, b] = [balls[i]!, balls[j]!]
    if (overlap(a, b)) return true
    a.through = a.through.filter((other) => other !== j)
    b.through = b.through.filter((other) => other !== i)
    return false
  })
}

/**
 * After a change of the ball in this place, of its tag, or of what it ignores: only its own pairs can change. Tells the solver which balls it goes through from
 * now on. Two that no longer ignore each other, but are inside of each other, go on until they are apart, as in a gate: it returns all of these.
 * `wishes` has null for a place without a ball.
 */
export function updateWhoGoesThrough(
  world: SolverWorld,
  wishes: readonly (Wishes | null)[],
  place: number,
  leaving: readonly Leaving[],
): readonly Leaving[] {
  const ball = world.balls[place]!
  const before = ball.through
  if (before.length === 0 && wishes.every((one) => !one?.ignores.length)) return leaving
  const mine = wishes[place]
  const now = leaving.filter((pair) => !pair.includes(place))
  ball.through = []
  for (const [i, other] of world.balls.entries()) {
    if (i === place) continue
    const yours = wishes[i]
    const did = before.includes(i)
    const ignores = !!mine && !!yours && ignoreEachOther(mine, yours)
    const isLeaving = !!mine && !!yours && !ignores && did && overlap(ball, other)
    if (isLeaving) now.push([place, i])
    const does = ignores || isLeaving
    if (does) ball.through.push(i)
    // Always in the order of the places, because it is in each save.
    if (other.through.includes(place) !== does)
      other.through = does ? [...other.through, place].sort((x, y) => x - y) : other.through.filter((one) => one !== place)
    if (does && !did) forgetPair(world, place, i)
  }
  return now
}
