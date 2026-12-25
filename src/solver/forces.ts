// Gravity of the world or of the ball, and the force of the game. For a shape that balls push, also its brake.

import type { Ball, SolverWorld } from './world.ts'

/** For so long gravity pushes at the start of a step what lies on something: half of the last step, and half of this one. */
export const pushLength = (world: SolverWorld): number => (world.lastLength + world.stepLength) / 2

/** Whose gravity pulls this ball? */
export const gravityOn = (world: SolverWorld, ball: Ball): SolverWorld | Ball => (ball.ownGravity ? ball : world)

/**
 * During a step, a ball moves with the speed that it has in the middle of it, so a fall is as long as the formula says, whatever the length of the
 * steps. It gets half of the push of gravity here, and finishForces() gives the other half ("velocity Verlet": W. C. Swope and others, "A computer
 * simulation method for the calculation of equilibrium constants for the formation of physical clusters of molecules", 1982).
 * The whole push of a `force` comes here, and then that of gravity, too: the force can depend on the place, and with the one of an old place for
 * the second half, a ball near a magnet would get faster and faster. And a force that takes gravity away must do so in each moment.
 */
export function applyForces(world: SolverWorld, ball: Ball, time: number): void {
  if (ball.outline) return applyOwnForces(ball, ball.outline.brake * Math.max(0, -world.gravityZ), time)
  const { gravityX, gravityY, gravityZ } = gravityOn(world, ball)
  ball.ax = gravityX + ball.pullX
  ball.ay = gravityY + ball.pullY
  ball.az = gravityZ + ball.pullZ
  const isPulled = ball.pullX !== 0 || ball.pullY !== 0 || ball.pullZ !== 0
  const lasts = isPulled ? time : time * 0.5
  ball.pushedX = gravityX * ball.owed + ball.ax * lasts
  ball.pushedY = gravityY * ball.owed + ball.ay * lasts
  ball.pushedZ = gravityZ * ball.owed + ball.az * lasts
  ball.owed = isPulled ? 0 : lasts
  ball.vx += ball.pushedX
  ball.vy += ball.pushedY
  ball.vz += ball.pushedZ
}

/**
 * The second half of gravity, for the balls that flew through the whole step. One that touched something gets it at the start of the next step:
 * what the ball lies on takes the push away then, so a ball that lies still has no speed when the game looks.
 */
export function finishForces(world: SolverWorld): void {
  for (const id of world.there) {
    const ball = world.balls[id]!
    if (!ball.active || ball.touched || ball.owed === 0) continue
    ball.vx += ball.ax * ball.owed
    ball.vy += ball.ay * ball.owed
    ball.vz += ball.az * ball.owed
    ball.owed = 0
  }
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
  ball.pushedX = ball.ax * time
  ball.pushedY = ball.ay * time
  ball.pushedZ = 0
  ball.vx = x
  ball.vy = y
  ball.brakedX = x - pulledX
  ball.brakedY = y - pulledY
}

/**
 * A bearing rubs with the same force at each speed (Coulomb's law of friction). So it takes the same speed away in each second, and in the end the
 * rest of it: a drag that gets weaker with the speed would never stop a part. As with a shape, it is one push at the start of the step, and only
 * against the way that the part turns. What is left of it holds a part at rest against the balls that lean on it.
 */
export function brakeMovers(world: SolverWorld): void {
  for (const mover of world.movers) {
    if (mover.brake === 0) continue
    // As long as gravity presses the balls that lean on it, also if a press cuts the step.
    const most = mover.brake * pushLength(world)
    const taken = Math.min(Math.abs(mover.speed), most)
    mover.speed -= mover.speed > 0 ? taken : -taken
    mover.holdImpulse = (most - taken) / mover.inverseInertia
  }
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
