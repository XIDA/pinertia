// The way of every ball inside the last step, as straight pieces. The game uses it to see what a fast ball crossed,
// for example a sensor of any shape. It costs nothing while SolverWorld.recordWays is false.

import type { SolverWorld } from './world.ts'

/** Numbers of one row in SolverWorld.ways: ball, time since the start of the step, x, y, z. */
export const WAY_ROW = 5

/** Adds a row for each ball that is in play. */
export function recordAllWays(world: SolverWorld): void {
  for (const id of world.there) recordWay(world, id)
}

/** Adds a row for each ball that flies in a new direction or with a new speed since its last row. */
export function recordTurns(world: SolverWorld): void {
  for (const id of world.there) {
    const ball = world.balls[id]!
    // A held ball stands still. Times 0, because reading its speed from another object would make this slow for all balls.
    const moves = ball.held ? 0 : 1
    if (ball.vx * moves !== ball.wayVx || ball.vy * moves !== ball.wayVy || ball.vz * moves !== ball.wayVz) recordWay(world, id)
  }
}

function recordWay(world: SolverWorld, ballId: number): void {
  const ball = world.balls[ballId]!
  if (!ball.active || ball.outline) return
  const moves = ball.held ? 0 : 1
  ball.wayVx = ball.vx * moves
  ball.wayVy = ball.vy * moves
  ball.wayVz = ball.vz * moves
  const { ways } = world
  ways[world.wayNumbers++] = ballId
  ways[world.wayNumbers++] = world.now
  ways[world.wayNumbers++] = ball.x
  ways[world.wayNumbers++] = ball.y
  ways[world.wayNumbers++] = ball.z
}
