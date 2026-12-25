// Balls in a pile come nearer to each other all the time, much slower than anybody hears. Each such touch in the middle of a step would need its own
// joint solve of the whole pile. So the solve at the start of the step already knows them, and lets each pair come together, but not further.

import { stops } from './ask-game.ts'
import { goesThrough, rememberContact } from './contacts.ts'
import { pressedTogether, pullBetween } from './hit-balls.ts'
import { restSpeedAt, restSpeedOf } from './impact.ts'
import { dot, lengthOf } from './math.ts'
import { gapToPart } from './shape-touch.ts'
import { surface } from './shapes.ts'
import type { Ball, SolverWorld } from './world.ts'

/** Remembers a contact for each pair of balls that is so near and so slow. Returns false if there is none. */
export function foreseeTouches(world: SolverWorld): boolean {
  const { there, balls, contacts } = world
  const known = contacts.length
  for (let i = 0; i < there.length; i++) {
    const ball = balls[there[i]!]!
    if (!isFree(ball)) continue
    if (ball.inPile) foreseeWalls(world, ball, there[i]!)
    for (let k = 0; k < i; k++) {
      const other = balls[there[k]!]!
      if ((ball.inPile || other.inPile) && isFree(other) && meetsSoon(world, ball, other) && !goesThrough(ball, there[k]!))
        rememberContact(world, there[i]!, -1, there[k]!)
    }
  }
  return contacts.length > known
}

function foreseeWalls(world: SolverWorld, ball: Ball, id: number): void {
  const reach = ball.radius + world.noBounceSpeed * world.stepLength
  for (const near of ball.near) {
    const part = world.parts[near]!
    const isFar =
      part.minX > ball.x + reach ||
      part.maxX < ball.x - reach ||
      part.minY > ball.y + reach ||
      part.maxY < ball.y - reach ||
      part.minZ > ball.z + reach ||
      part.maxZ < ball.z - reach
    if (isFar || part.answersRests || !stops(ball, part)) continue
    const gap = gapToPart(world, part, ball, -1)
    const { onPart, nx, ny, nz } = surface
    const speed = -dot(ball.vx, ball.vy, ball.vz, nx, ny, nz)
    const pull = dot(ball.ax, ball.ay, ball.az, nx, ny, nz)
    if (onPart && isSoonAndSlow(world, gap, speed, pull, restSpeedAt(world, ball, pull))) rememberContact(world, id, near, -1)
  }
}

/**
 * Only a touch that is a rest: it does not bounce, and the game hears nothing of it. So nobody misses its time or its speed. speed: toward each other,
 * as the solver holds it. pull: away from each other.
 */
function isSoonAndSlow({ stepLength }: SolverWorld, gap: number, speed: number, pull: number, restSpeed: number): boolean {
  const time = gap / speed
  const half = 0.5 * stepLength
  return speed > 0 && time < stepLength && speed + Math.max(pull * half, -pull * (time - half)) < restSpeed
}

const isFree = (ball: Ball): boolean => ball.active && !ball.held && !ball.outline

function meetsSoon(world: SolverWorld, ball: Ball, other: Ball): boolean {
  const x = ball.x - other.x
  const y = ball.y - other.y
  const reach = ball.radius + other.radius + world.noBounceSpeed * world.stepLength
  if (Math.abs(x) > reach || Math.abs(y) > reach) return false
  const z = ball.z - other.z
  const far = lengthOf(x, y, z)
  if (far > reach || far === 0) return false
  const [nx, ny, nz] = [x / far, y / far, z / far]
  const speed = -((ball.vx - other.vx) * nx + (ball.vy - other.vy) * ny + (ball.vz - other.vz) * nz)
  return isSoonAndSlow(
    world,
    far - ball.radius - other.radius,
    speed,
    pullBetween(ball, other, nx, ny, nz),
    restSpeedOf(world, pressedTogether(ball, other, nx, ny, nz)),
  )
}
