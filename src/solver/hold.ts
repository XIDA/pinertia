// A jam: a ball that gets too many contacts at the same moment is held. It stands still until the next step.
// Holding is what keeps the promise that no ball goes through anything, even between two strong flippers.

import { mayPass } from './ask-game.ts'
import { lengthOf } from './math.ts'
import { wakeMover } from './near-movers.ts'
import { gapToPart, meet } from './shape-touch.ts'
import { passes } from './shape-room.ts'
import type { Ball, SolverWorld } from './world.ts'

const TOUCHES = 1e-6

/** Holds the ball, every mover that presses on it, and every ball that touches it. */
export function holdBall(world: SolverWorld, ballId: number): void {
  const ball = world.balls[ballId]!
  if (ball.held) return
  ball.held = true
  ball.search = true
  ball.timesHeld++
  world.holds++
  for (const contact of world.contacts) {
    if (contact.ball !== ballId && contact.other !== ballId) continue
    if (contact.part >= 0) {
      const part = world.parts[contact.part]!
      if (part.mover < 0 || mayPass(ball, part)) continue
      if (gapToPart(world, part, ball, contact.corner) < TOUCHES) blockMover(world, part.mover)
      continue
    }
    const otherId = contact.ball === ballId ? contact.other : contact.ball
    const other = world.balls[otherId]!
    if (ball.outline || other.outline) {
      if (!passes(ball, other) && meet(ball, other) < TOUCHES) holdBall(world, otherId)
      continue
    }
    const d = lengthOf(other.x - ball.x, other.y - ball.y, other.z - ball.z)
    if (d < other.radius + ball.radius + TOUCHES) holdBall(world, otherId)
  }
}

/** The part waits until the next step, because it may not push a held ball. */
export function blockMover(world: SolverWorld, id: number): void {
  const mover = world.movers[id]!
  wakeMover(world, id)
  mover.waiting = true
  mover.timesBlocked++
  world.moversChanged = true
}

/**
 * After too many contacts in a step, the ball with the most of them waits for the rest of it, and the time goes on for all others.
 * SolverWorld.strained says so. Returns false if all balls wait already.
 */
export function holdBusiest(world: SolverWorld): boolean {
  let busiest = -1
  for (let id = 0; id < world.balls.length; id++) {
    const ball = world.balls[id]!
    if (!ball.active || ball.held || ball.stepContacts === 0) continue
    if (busiest < 0 || ball.stepContacts > world.balls[busiest]!.stepContacts) busiest = id
  }
  if (busiest < 0) return false
  holdBall(world, busiest)
  reportStrain(world, busiest)
  return true
}

/**
 * The last way out, when a step has too many contacts although its balls wait. Balls and movers stand still for the rest of it.
 * No ball can get through anything by that: only the time slows down. SolverWorld.strained says so too.
 */
export function giveUp(world: SolverWorld): void {
  const timeLeft = world.stepLength - world.now
  let busiest = -1
  for (let id = 0; id < world.balls.length; id++) {
    const ball = world.balls[id]!
    if (!ball.active) continue
    // The ball gets the push of the whole step, whenever its halves come. Take back what belongs to the time that did not pass.
    ball.vx -= ball.ax * timeLeft
    ball.vy -= ball.ay * timeLeft
    ball.vz -= ball.az * timeLeft
    if (busiest < 0 || ball.stepContacts > world.balls[busiest]!.stepContacts) busiest = id
  }
  for (const id of world.awake) {
    const mover = world.movers[id]!
    if (mover.drivenByCode) continue
    // The motor must not push for that time either.
    mover.speed += mover.acceleration * (world.now - mover.speedTime)
    mover.speedToCome = mover.acceleration = 0
  }
  world.stepsGivenUp++
  // Without a ball in play, there is none to name.
  if (busiest >= 0) reportStrain(world, busiest)
}

function reportStrain(world: SolverWorld, ballId: number): void {
  const { x, y, z } = world.balls[ballId]!
  world.strained = { ball: ballId, x, y, z }
}

/** At the end of a step: a ball that did not move has no speed. Neither gravity nor the pushes of a jam may add hidden speed or spin to it. */
export function calmHeldBalls(world: SolverWorld): boolean {
  let areThere = false
  for (let i = 0; i < world.balls.length; i++) {
    const ball = world.balls[i]!
    if (!ball.held) continue
    areThere = true
    if (ball.parked) continue
    calmSpin(ball)
    if (ball.wasHeld) {
      ball.vx = ball.vy = ball.vz = 0
      continue
    }
    const speedSquared = ball.vx * ball.vx + ball.vy * ball.vy + ball.vz * ball.vz
    if (speedSquared <= ball.startSpeedSquared) continue
    const share = Math.sqrt(ball.startSpeedSquared / speedSquared)
    ball.vx *= share
    ball.vy *= share
    ball.vz *= share
  }
  return areThere
}

function calmSpin(ball: Ball): void {
  const spinSquared = ball.wx * ball.wx + ball.wy * ball.wy + ball.wz * ball.wz
  if (spinSquared <= ball.startSpinSquared) return
  const share = Math.sqrt(ball.startSpinSquared / spinSquared)
  ball.wx *= share
  ball.wy *= share
  ball.wz *= share
}
