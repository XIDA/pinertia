// Following a hollow curve or a turning flipper.
// There the ball needs a steady push. Between two contacts it flies straight, so it follows the curve in a row of short straight
// pieces. It leaves each piece's start with a small outgoing speed, and arrives at the next one with the same speed inward.

import { LONGEST_BEND_ANGLE, LONGEST_BEND_TIME } from './constants.ts'
import { dot } from './math.ts'
import { distanceNow } from './moving.ts'
import { surface } from './shapes.ts'
import type { Ball, Mover, Part, SolverWorld } from './world.ts'

/** Way to the second place that shows how the surface bends. */
const PROBE = 1e-4
/**
 * Finer on a turning part: there the bends of surface and turn can almost cancel out, and an error in the small rest starts a flood
 * of tiny contacts.
 */
const FINE_PROBE = 1e-6
/** A turning flat part may never push the ball off faster than this. */
const MOST_TURN_PUSH = 0.5

/** The speed of the ball along the curve in the last outgoingSpeed(), 0 if only the turn of the part bends its way. */
export const onCurve = { speed: 0 }

/**
 * Outgoing speed for the next piece, 0 where nothing bends.
 * (rx, ry, rz) is the speed of the ball seen from the touched point. `surface` holds the normal at the contact and keeps it.
 */
export function outgoingSpeed(world: SolverWorld, part: Part, ball: Ball, rx: number, ry: number, rz: number): number {
  onCurve.speed = 0
  let bendingOfTurn = 0
  let longest = Math.min(world.stepLength, LONGEST_BEND_TIME)
  if (part.mover >= 0) {
    const mover = world.movers[part.mover]!
    const turns = mover.kind === 'turn' && mover.speed !== 0 && !mover.waiting
    if (!turns && !part.curved) return 0
    if (turns) {
      bendingOfTurn = bendingFromTurn(mover, ball)
      // The surface bends for the middle of the ball. On a turning part, that has another speed than the touched point.
      rx = middle.vx
      ry = middle.vy
      rz = middle.vz
      if (!part.curved) {
        return bendingOfTurn > 0
          ? Math.min(bendingOfTurn * Math.min(world.stepLength, world.tickLength) * 0.5, MOST_TURN_PUSH)
          : 0
      }
      longest = Math.min(longest, LONGEST_BEND_ANGLE / Math.abs(mover.speed))
    }
  } else if (!part.curved) return 0

  const { nx, ny, nz } = surface
  const v = dot(rx, ry, rz, nx, ny, nz)
  const tx = rx - v * nx
  const ty = ry - v * ny
  const tz = rz - v * nz
  const speedSquared = tx * tx + ty * ty + tz * tz
  if (speedSquared < 1e-12) return bendingOfTurn > 0 ? bendingOfTurn * longest * 0.5 : 0
  const speed = Math.sqrt(speedSquared)
  onCurve.speed = speed

  // How fast does the normal turn on the way? That is the bend of the surface.
  const probeTime = (bendingOfTurn !== 0 ? FINE_PROBE : PROBE) / speed
  distanceNow(world, part, ball.x + tx * probeTime, ball.y + ty * probeTime, ball.z + tz * probeTime)
  const bendingOfSurface = -((surface.nx - nx) * tx + (surface.ny - ny) * ty + (surface.nz - nz) * tz) / probeTime
  const bending = bendingOfTurn + bendingOfSurface
  let push = 0
  if (bending > 0) {
    // Only the bend of the surface limits the piece here. The bend of the turn has set `longest` already: a ball that turns with the
    // part hardly moves on it, and would get endless tiny pieces.
    let time = bendingOfSurface * longest > LONGEST_BEND_ANGLE * speed ? (LONGEST_BEND_ANGLE * speed) / bendingOfSurface : longest
    // Near the end of the curve, take shorter pieces: else the ball gets a push for a curve that is not there.
    // The piece turns by its angle a, but this place only by atan(a), which is less by up to 1.4 percent. A bend of a road goes on into
    // something else, and there the rest would be an impact. And the last hop must be low, or it goes over the first millimeters of that:
    // ten halves make it a thousandth of the longest one. Chosen.
    const isBend = part.halfAngle > 0
    const beyond = isBend ? 1.02 : 1
    const rounds = isBend ? 10 : 6
    for (let i = 0; i < rounds; i++) {
      const far = time * beyond
      distanceNow(world, part, ball.x + tx * far, ball.y + ty * far, ball.z + tz * far)
      if (surface.onPart) break
      time *= 0.5
    }
    surface.onPart = true
    push = bending * time * 0.5
  }
  surface.nx = nx
  surface.ny = ny
  surface.nz = nz
  return push
}

/** The next bend of a road goes on where the last one ended, so what the ball followed there is no impact here. `last` is the part that it followed. */
export const goesOnFrom = (world: SolverWorld, last: number, part: number): boolean =>
  last === part || (last >= 0 && world.parts[part]!.halfAngle > 0 && world.parts[last]!.halfAngle > 0)

/** A faster ball hops higher than TOUCH anyway. */
const MOST_HOP_SPEED = 1e-3

/**
 * Between two ticks of the motor, a ball on a moving part hops off with `speed` and comes back just as fast. The hop is often lower than
 * TOUCH. Then the search would already find the contact at the top of the hop, and each tick would need twice as many contacts.
 */
export function letHopEnd(ball: Ball, speed: number): void {
  ball.pressLimit = Math.max(ball.pressLimit, Math.min(1.02 * speed, MOST_HOP_SPEED))
}

/** Speed of the middle of the ball, seen from the turning part. Set by bendingFromTurn(). */
const middle = { vx: 0, vy: 0, vz: 0 }

/** Seen from a turning part, the straight way of the ball is bent. */
function bendingFromTurn(mover: Mover, ball: Ball): number {
  const { nx, ny, nz } = surface
  const { zx, zy, zz } = mover
  const w = mover.speed
  const dx = ball.x - mover.ox
  const dy = ball.y - mover.oy
  const dz = ball.z - mover.oz
  const along = dx * zx + dy * zy + dz * zz
  const vx = ball.vx - mover.middleVx - w * (zy * dz - zz * dy)
  const vy = ball.vy - mover.middleVy - w * (zz * dx - zx * dz)
  const vz = ball.vz - w * (zx * dy - zy * dx)
  middle.vx = vx
  middle.vy = vy
  middle.vz = vz
  const crossing = nx * (zy * vz - zz * vy) + ny * (zz * vx - zx * vz) + nz * (zx * vy - zy * vx)
  const outward = nx * (dx - along * zx) + ny * (dy - along * zy) + nz * (dz - along * zz)
  return 2 * w * crossing - w * w * outward
}

/**
 * Following a curve costs no speed: changes the speed along the surface so that the ball keeps its energy, although its speed along the normal
 * changed. `rest`: what the square of that speed lost more than by the bounce alone. Returns the factor minus 1.
 */
export function keepEnergy(speedAlongSquared: number, rest: number): number {
  if (!(speedAlongSquared > 0)) return 0
  return Math.sqrt(Math.max(0, 1 + rest / speedAlongSquared)) - 1
}
