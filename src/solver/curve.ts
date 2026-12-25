// Following a hollow curve or a turning flipper.
// There the ball needs a steady push. Between two contacts it flies straight, so it follows the curve in a row of short straight
// pieces. It leaves each piece's start with a small outgoing speed, and arrives at the next one with the same speed inward.

import { FINEST_MOTOR_TICK, LONGEST_BEND_ANGLE, LONGEST_BEND_TIME } from './constants.ts'
import { clamp, dot } from './math.ts'
import { distanceNow, lever, turnToTip } from './moving.ts'
import { alongZ, surface } from './shapes.ts'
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

/** So far above a turning part, in m, a ball ends a motor tick, or it would touch the part again just before that. Twice as much changes nothing. */
const RIDES_AT = 3e-6

/**
 * Outgoing speed for the next piece, 0 where nothing bends.
 * (rx, ry, rz) is the speed of the ball seen from the touched point. `surface` holds the normal at the contact and keeps it. gap: between both.
 * Below 0 on the round end of a part that turns: the ball comes nearer first, as far as there is a gap, and is as far away again when the piece ends.
 */
export function outgoingSpeed(
  world: SolverWorld,
  part: Part,
  ball: Ball,
  gap: number,
  rx: number,
  ry: number,
  rz: number,
): number {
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
        // Without a coil, no motor tick follows in which the ball gets the rest.
        if (mover.pushOn === 0)
          return clamp(bendingOfTurn * Math.min(world.stepLength, FINEST_MOTOR_TICK) * 0.5, 0, MOST_TURN_PUSH)
        // The ball rolls away over the round end of a flipper, so it needs less push there.
        if (surface.bend > 0) bendingOfTurn -= surface.bend * speedAcross(part)
        // Less than the turn needs would be too little: the part has this speed until the next tick, and would touch the ball at once again.
        const faster = mover.on
          ? Math.max(0, stillToCome(world, mover) * dot(lever.x, lever.y, lever.z, surface.nx, surface.ny, surface.nz))
          : 0
        const push = 0.5 * bendingOfTurn * (world.nextMotorTick - world.now) + faster
        if (bendingOfTurn < 0) return Math.max(push, -Math.sqrt(-2 * bendingOfTurn * Math.max(0, gap)))
        // The error of a tick is a tiny way. Without the last part, these would add up until the ball no longer lies on the part.
        // A flipper that hardly turns lifts nothing.
        return Math.min(push, MOST_TURN_PUSH) + Math.min(push, (RIDES_AT - Math.max(0, gap)) / (2 * FINEST_MOTOR_TICK))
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

/**
 * Seconds until the ball rolls over the edge from the straight side of a flipper to a round end. `toTip` is the way to that end at the tip. Call it
 * after outgoingSpeed().
 */
export function timeToRoundEnd(mover: Mover, part: Part, toTip: number): number {
  const { nx, ny, nz } = surface
  const { vx, vy, vz } = middle
  turnToTip(mover, part)
  const tilt = dot(surface.nx, surface.ny, surface.nz, nx, ny, nz)
  const forward = dot(surface.nx, surface.ny, surface.nz, vx, vy, vz)
  Object.assign(surface, { nx, ny, nz })
  const straight = Math.sqrt(1 - tilt * tilt)
  const speed = (forward - tilt * dot(vx, vy, vz, nx, ny, nz)) / straight
  return speed > 0 ? toTip / speed : (toTip - part.length * straight) / speed
}

/** The square of the speed of `middle` around the axis of a flipper. */
function speedAcross(part: Part): number {
  const { vx, vy, vz } = middle
  const out = dot(vx, vy, vz, surface.nx, surface.ny, surface.nz)
  const up = alongZ(part, vx, vy, vz)
  return vx * vx + vy * vy + vz * vz - out * out - up * up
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

/**
 * Speed along the surface that a ball needs now, so that it slides by nothing in the middle of the piece until the next motor tick. Seen from the
 * turning part, the straight way of the ball bends along the surface, too. Without this, a ball that rolls on it lags behind by half a tick.
 */
export const slip = { x: 0, y: 0, z: 0 }

/** From the middle of the tick, whose speed the part has, to the middle of the rest of the tick, the motor still adds this much. */
const stillToCome = (world: SolverWorld, mover: Mover): number =>
  mover.acceleration * ((world.now + world.nextMotorTick) * 0.5 - mover.speedTime)

/** Sets `slip` for a touch now. radius: of the ball. Call it with the speeds from before the hit, after outgoingSpeed(). */
export function slipFromTurn(world: SolverWorld, mover: Mover, ball: Ball, radius: number): void {
  slipToMiddle(mover, ball, radius, (world.nextMotorTick - world.now) * 0.5)
  const { nx, ny, nz } = surface
  const across = dot(lever.x, lever.y, lever.z, surface.nx, surface.ny, surface.nz)
  const more = stillToCome(world, mover)
  slip.x += more * (lever.x - across * nx)
  slip.y += more * (lever.y - across * ny)
  slip.z += more * (lever.z - across * nz)
}

/** Sets `slip` for a middle that comes after `half` seconds. */
export function slipToMiddle(mover: Mover, ball: Ball, radius: number, half: number): void {
  slip.x = slip.y = slip.z = 0
  if (mover.pushOn === 0 || mover.speed === 0 || mover.waiting) return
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
  // Its spin keeps its direction, and the part turns away from it: the spin across the axis of the part.
  const sx = radius * w * (ball.wy * zz - ball.wz * zy)
  const sy = radius * w * (ball.wz * zx - ball.wx * zz)
  const sz = radius * w * (ball.wx * zy - ball.wy * zx)
  // Coriolis and centrifugal acceleration, and that of the touching point by the spin.
  const ax = -2 * w * (zy * vz - zz * vy) + w * w * (dx - along * zx) - (sy * nz - sz * ny)
  const ay = -2 * w * (zz * vx - zx * vz) + w * w * (dy - along * zy) - (sz * nx - sx * nz)
  const az = -2 * w * (zx * vy - zy * vx) + w * w * (dz - along * zz) - (sx * ny - sy * nx)
  const across = dot(ax, ay, az, nx, ny, nz)
  slip.x = -half * (ax - across * nx)
  slip.y = -half * (ay - across * ny)
  slip.z = -half * (az - across * nz)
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
