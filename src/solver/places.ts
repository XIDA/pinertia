// The places in the one list of everything that moves freely: balls, and shapes that balls push. An empty place gets the next new one.

import { isThere } from './contacts.ts'
import { Ball, type SolverWorld } from './world.ts'

export const emptyPlace = (): Ball => Object.assign(new Ball(), { active: false })

/** The first empty place, or a new one at the end. A shape keeps its place while it is switched off. */
export function takePlace(world: SolverWorld): number {
  const { balls, meetings } = world
  const free = balls.findIndex((ball) => !isThere(ball) && !ball.outline)
  if (free >= 0) return free
  balls.push(emptyPlace())
  meetings.makeRoom(balls.length)
  return balls.length - 1
}
