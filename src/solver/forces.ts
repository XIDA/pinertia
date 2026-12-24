// Gravity of the world or of the ball, and the force of the game. For a shape that balls push, also its brake.

import type { Ball, SolverWorld } from './world.ts'

/** Whose gravity pulls this ball? */
export const gravityOn = (world: SolverWorld, ball: Ball): SolverWorld | Ball => (ball.ownGravity ? ball : world)

/** Gives the ball the push of the whole step at once. impact.ts takes that into account. */
export function applyForces(world: SolverWorld, ball: Ball, time: number): void {
  if (ball.outline) return applyOwnForces(ball, ball.outline.brake * Math.max(0, -world.gravityZ), time)
  const { gravityX, gravityY, gravityZ } = gravityOn(world, ball)
  ball.ax = gravityX + ball.pullX
  ball.ay = gravityY + ball.pullY
  ball.az = gravityZ + ball.pullZ
  ball.vx += ball.ax * time
  ball.vy += ball.ay * time
  ball.vz += ball.az * time
}

/**
 * `brake` is in m/s² here: only what presses the shape on the table brakes it. The slope never pulls it. First the game pulls it, then the brake
 * takes speed away, so a pull weaker than the brake moves nothing that stands. The brake counts as one push at the start of the step, and
 * `ax` and `ay` do not hold it: as a force it would keep its direction when the shape turns around, and give back what it took.
 */
function applyOwnForces(ball: Ball, brake: number, time: number): void {
  const { vx, vy } = ball
  ball.mostBraked = brake * time
  const pulledX = vx + ball.pullX * time
  const pulledY = vy + ball.pullY * time
  const speed = Math.sqrt(pulledX * pulledX + pulledY * pulledY)
  const left = speed <= brake * time ? 0 : 1 - (brake * time) / speed
  const x = pulledX * left
  const y = pulledY * left
  ball.ax = left > 0 ? ball.pullX : 0
  ball.ay = left > 0 ? ball.pullY : 0
  ball.az = 0
  ball.vx = x
  ball.vy = y
  ball.brakedX = x - pulledX
  ball.brakedY = y - pulledY
}

/**
 * The table also holds a shape against what a joint solve gives it. Without this, a ball that leans on a crate pushes it on in each step,
 * however strong its brake is. All that the table takes in a step is one sum, so it is never more than the brake of one step.
 * Returns the change of the speed.
 */
export function brakeOnTable(ball: Ball): number {
  if (ball.mostBraked === 0) return 0
  const wantedX = ball.brakedX - ball.vx
  const wantedY = ball.brakedY - ball.vy
  const wanted = Math.sqrt(wantedX * wantedX + wantedY * wantedY)
  const share = wanted > ball.mostBraked ? ball.mostBraked / wanted : 1
  const x = wantedX * share - ball.brakedX
  const y = wantedY * share - ball.brakedY
  ball.vx += x
  ball.vy += y
  ball.brakedX += x
  ball.brakedY += y
  return Math.sqrt(x * x + y * y)
}
