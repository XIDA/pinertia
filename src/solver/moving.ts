// Parts on movers: from the world into the mover and back.
// A carried part is described in the frame of its mover at position 0. So the world point is turned back, not the part forward.

import { angle, clamp, dot, sinCos } from './math.ts'
import { alongX, alongY, alongZ, awayFromAxis, distanceTo, surface } from './shapes.ts'
import type { Mover, Part, SolverWorld } from './world.ts'

/** Result of leverAt(): the speed of the point when the mover has speed 1. */
export const lever = { x: 0, y: 0, z: 0 }

/** The point of the last intoMover() or distanceToCarried(), seen from the mover. */
export const seen = { x: 0, y: 0, z: 0 }

/** Sets `seen`, and `angle` for a mover that turns. */
export function intoMover(mover: Mover, position: number, x: number, y: number, z: number): void {
  const dx = x - mover.ox
  const dy = y - mover.oy
  const dz = z - mover.oz
  const lx = alongX(mover, dx, dy, dz)
  const ly = alongY(mover, dx, dy, dz)
  seen.z = alongZ(mover, dx, dy, dz)
  if (mover.kind === 'slide') {
    seen.x = lx - position
    seen.y = ly
    return
  }
  sinCos(position)
  seen.x = lx * angle.cos + ly * angle.sin
  seen.y = ly * angle.cos - lx * angle.sin
}

/** `angle` must be that of the position of the mover, as intoMover() leaves it. */
function turnNormalOut(mover: Mover): void {
  let lx = surface.nx
  let ly = surface.ny
  const lz = surface.nz
  if (mover.kind === 'turn') {
    lx = surface.nx * angle.cos - surface.ny * angle.sin
    ly = surface.nx * angle.sin + surface.ny * angle.cos
  }
  surface.nx = mover.xx * lx + mover.yx * ly + mover.zx * lz
  surface.ny = mover.xy * lx + mover.yy * ly + mover.zy * lz
  surface.nz = mover.xz * lx + mover.yz * ly + mover.zz * lz
}

/** Turns the normal in `surface` to the axis of the part, on the side where the normal was. */
export function turnToAxis(world: SolverWorld, part: Part): void {
  const { nx, ny, nz } = surface
  surface.nx = part.zx
  surface.ny = part.zy
  surface.nz = part.zz
  if (part.mover >= 0) {
    sinCos(world.movers[part.mover]!.position)
    turnNormalOut(world.movers[part.mover]!)
  }
  if (dot(nx, ny, nz, surface.nx, surface.ny, surface.nz) >= 0) return
  surface.nx = -surface.nx
  surface.ny = -surface.ny
  surface.nz = -surface.nz
}

/** Sets the normal in `surface` to the length of the part, as it is now: for a flipper, from its axle to its tip. No mover: it stands still. */
export function turnToTip(mover: Mover | null, part: Part): void {
  surface.nx = part.xx
  surface.ny = part.xy
  surface.nz = part.xz
  if (!mover) return
  sinCos(mover.position)
  turnNormalOut(mover)
}

export function leverAt(mover: Mover, x: number, y: number, z: number): void {
  if (mover.kind === 'slide') {
    lever.x = mover.xx
    lever.y = mover.xy
    lever.z = mover.xz
    return
  }
  const dx = x - mover.ox
  const dy = y - mover.oy
  const dz = z - mover.oz
  lever.x = mover.zy * dz - mover.zz * dy
  lever.y = mover.zz * dx - mover.zx * dz
  lever.z = mover.zx * dy - mover.zy * dx
}

/** Result of seenFromPoint(). */
export const seenSpeed = { x: 0, y: 0, z: 0 }

/**
 * A speed, seen from a point of the mover. Everything that needs the speed of a touched point asks here, so that nobody forgets that the
 * middle of the mover can move too. (leverX, leverY, leverZ) is the result of leverAt() for that point.
 */
export function seenFromPoint(
  mover: Mover,
  leverX: number,
  leverY: number,
  leverZ: number,
  vx: number,
  vy: number,
  vz: number,
): void {
  seenSpeed.x = vx
  seenSpeed.y = vy
  seenSpeed.z = vz
  if (mover.waiting) return
  seenSpeed.x = vx - mover.speed * leverX - mover.middleVx
  seenSpeed.y = vy - mover.speed * leverY - mover.middleVy
  seenSpeed.z = vz - mover.speed * leverZ
}

/** Does one of its stops hold it against a push or a speed of this sign? */
const isStopped = ({ position, low, high }: Mover, way: number): boolean =>
  (way > 0 && position >= high) || (way < 0 && position <= low)

/** What the bearing and the stops of a free mover can take of this turning impulse. A stop takes all that presses the part into it. */
export function heldOf(mover: Mover, impulse: number): number {
  return isStopped(mover, impulse) ? impulse : clamp(impulse, -mover.mostHeld, mover.mostHeld)
}

/** Does it stand still until the next motor tick? */
export const standsStill = (mover: Mover): boolean =>
  mover.waiting || (mover.speed === 0 && mover.middleVx === 0 && mover.middleVy === 0)

/** Moves it on to this time, as moveToNext() in step.ts does it for a ball. The caller asks if it waits. */
export function moveOn(mover: Mover, now: number, time: number, isLast: boolean): void {
  const { line, speed, middleVx, middleVy } = mover
  if (line.speed !== speed || line.vx !== middleVx || line.vy !== middleVy) {
    if (isLast) {
      mover.position += speed * (time - now)
      mover.ox += middleVx * (time - now)
      mover.oy += middleVy * (time - now)
      return
    }
    line.position = mover.position
    line.x = mover.ox
    line.y = mover.oy
    line.speed = speed
    line.vx = middleVx
    line.vy = middleVy
    line.since = now
  }
  const way = time - line.since
  mover.position = line.position + speed * way
  mover.ox = line.x + middleVx * way
  mover.oy = line.y + middleVy * way
}

/** Distance to a carried part when its mover is at this position. */
export function distanceToCarried(part: Part, mover: Mover, position: number, x: number, y: number, z: number): number {
  intoMover(mover, position, x, y, z)
  const d = distanceTo(part, seen.x, seen.y, seen.z)
  turnNormalOut(mover)
  return d
}

/** Distance to any part, where it is now. Sets `surface`. */
export function distanceNow(world: SolverWorld, part: Part, x: number, y: number, z: number): number {
  if (part.mover < 0) return distanceTo(part, x, y, z)
  const mover = world.movers[part.mover]!
  return distanceToCarried(part, mover, mover.position, x, y, z)
}

/** Room between a ball at this place and the part. */
export function gapNow(world: SolverWorld, part: Part, x: number, y: number, z: number, radius: number): number {
  return distanceNow(world, part, x, y, z) - radius
}

/** How round the part is at the place of the last distanceToCarried(): the radius for the safe limit in contact-time-moving.ts. */
export function roundnessThere(part: Part): number {
  return Math.max(1e-5, awayFromAxis(part, seen.x - part.ox, seen.y - part.oy, seen.z - part.oz))
}
