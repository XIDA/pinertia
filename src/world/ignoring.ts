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

/**
 * After balls have moved. Only those that go through each other can change: some of them are apart now. Who ignores whom is as before, so this
 * looks at no other pair. It drops them in the order in which updateWhoGoesThrough() would.
 */
export function endWhoIsApart(world: SolverWorld, wishes: readonly (Wishes | null)[]): void {
  const { balls } = world
  for (let i = 0; i < balls.length; i++) {
    const ball = balls[i]!
    if (ball.through.length === 0) continue
    const goesOn = (j: number): boolean => ignoreEachOther(wishes[i]!, wishes[j]!) || overlap(ball, balls[j]!)
    for (const j of ball.through.filter((other) => other < i && !goesOn(other))) {
      ball.through = ball.through.filter((other) => other !== j)
      balls[j]!.through = balls[j]!.through.filter((other) => other !== i)
      forgetPair(world, i, j)
    }
  }
}

/**
 * After a change of the balls, their tags, or what they ignore. Tells the solver which balls go through each other from now on. Two that no longer ignore each other, but are inside of each other, go
 * on until they are apart, as in a gate. `wishes` has null for a place without a ball.
 */
export function updateWhoGoesThrough(world: SolverWorld, wishes: readonly (Wishes | null)[]): void {
  const { balls } = world
  if (wishes.every((one) => !one?.ignores.length) && balls.every(({ through }) => !through.length)) return
  const before = balls.map(({ through }) => through)
  for (const ball of balls) ball.through = []
  for (const [i, a] of balls.entries())
    for (let j = 0; j < i; j++) {
      const b = balls[j]!
      const [mine, yours] = [wishes[i], wishes[j]]
      const did = before[i]!.includes(j)
      const does = !!mine && !!yours && (ignoreEachOther(mine, yours) || (did && overlap(a, b)))
      if (does) {
        a.through.push(j)
        b.through.push(i)
      }
      if (does === did) continue
      if (does) forgetPair(world, i, j)
    }
}
