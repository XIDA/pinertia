// How far can a shape move before it touches something? Only to push small overlaps apart, when nothing else moves.

import { stops } from './ask-game.ts'
import { findNearParts } from './grid.ts'
import { timeOfPair, timeToPartFrom } from './shape-time.ts'
import type { Ball, SolverWorld } from './world.ts'

/** It goes in the direction (nx, ny), 1 long, for `most` meters. It may touch what it goes away from, and overlap it by `overlap`. */
export function roomForShape(world: SolverWorld, ball: Ball, nx: number, ny: number, most: number, overlap: number): number {
  const { vx, vy, pressLimit } = ball
  const waited = world.movers.map((mover) => mover.waiting)
  for (const mover of world.movers) mover.waiting = true
  // With 1 m/s, a time in seconds is a way in meters.
  Object.assign(ball, { vx: nx, vy: ny, pressLimit: overlap })
  let way = most
  const look = (id: number): void => {
    const part = world.parts[id]!
    if (!stops(ball, part)) return
    const free = timeToPartFrom(world, ball, part, way)
    if (free >= 0) way = Math.min(way, free)
  }
  const reach = ball.radius + most
  findNearParts(world, ball, ball.x - reach, ball.y - reach, ball.x + reach, ball.y + reach)
  ball.near.forEach(look)
  for (const { parts } of world.movers) parts.forEach(look)
  for (const other of world.balls) {
    if (other === ball || !(other.active || other.parked) || passes(other, ball)) continue
    const free = timeOfPair(ball, other, nx, ny, 0, overlap, way)
    if (free >= 0) way = Math.min(way, free)
  }
  Object.assign(ball, { vx, vy, pressLimit })
  world.movers.forEach((mover, i) => (mover.waiting = waited[i]!))
  return way
}

/** Does one of the two let the other one through? Only a ball can pass a shape. */
export function passes(a: Ball, b: Ball): boolean {
  if (a.outline) return !b.outline && b.passing.includes(a.outline.owner)
  return b.outline !== null && a.passing.includes(b.outline.owner)
}
