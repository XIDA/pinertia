// The places in the one list of everything that moves freely: balls, and shapes that balls push. An empty place gets the next new one.

import { isThere } from './contacts.ts'
import { Ball, type SolverWorld } from './world.ts'

export const emptyPlace = (): Ball => Object.assign(new Ball(), { active: false })
export const isEmpty = (ball: Ball): boolean => !isThere(ball) && !ball.outline

/** Its next one starts anew: nothing that happened to the old one may stay there, such as the force that pulled it. Empty places at the end are given back, or each one would cost time for ever. */
export function leavePlace({ balls }: SolverWorld, place: number): void {
  balls[place] = emptyPlace()
  while (balls.length > 0 && isEmpty(balls[balls.length - 1]!)) balls.pop()
}

/** The first empty place, or a new one at the end. A shape keeps its place while it is switched off. */
export function takePlace(world: SolverWorld): number {
  const { balls, meetings } = world
  const free = balls.findIndex(isEmpty)
  if (free >= 0) return free
  balls.push(emptyPlace())
  meetings.makeRoom(balls.length)
  return balls.length - 1
}
