// When does a ball that flies straight ahead touch a fixed part? The answer is exact, or the search gives up and says so.
// Rule for every kind: a step of the search may stop short of the contact, but never pass it.

import { TOUCH } from './constants.ts'
import { flight, search } from './flight.ts'
import { lengthOf } from './math.ts'
import { alongX, alongY, alongZ, distanceTo, SNUG, surface } from './shapes.ts'
import { staysOnOneSide, timeToCount } from './triangle-time.ts'
import { wayOntoTwisted } from './twisted.ts'
import type { Part } from './world.ts'
import { STEP } from '../base/limits.ts'

export const NO_CONTACT = -1

const NOT_MOVING = 1e-12
const HOLLOW_ROUNDS = 400
const ROUNDED_ROUNDS = 100
/** The smallest way forward in one round, so that the search always ends. */
const LEAST_WAY = 1e-6
/**
 * The smallest leap forward while the nearest place is not on the part. The ball may land on the part and already be in it.
 * Then the search goes back and takes shorter leaps, see SHORTER_LEAP. A leap never goes past the end, because nobody would look there.
 */
export const LEAST_WAY_BESIDE = 1e-4
export const SHORTER_LEAP = 0.25

/** Resting balls may overlap this much. A little less than 0.01 mm, which counts as inside of a solid. */
export const DEEPEST_REST = 8e-6

/** Speed into the surface that still counts as resting. It is so slow that the ball is not too deep at the end of the step. */
export function pressLimitAt(gap: number, limit: number): number {
  return Math.max(1e-9, Math.min(limit, (gap + DEEPEST_REST) / STEP))
}

/** Two balls. The place and speed of one is seen from the other. reach = both radii together. */
export function timeToMeet(
  x: number,
  y: number,
  z: number,
  vx: number,
  vy: number,
  vz: number,
  reach: number,
  limit: number,
): number {
  const b = x * vx + y * vy + z * vz
  if (b >= 0) return NO_CONTACT
  const c = x * x + y * y + z * z - reach * reach
  if (c <= 2 * reach * TOUCH) return b < -pressLimitAt(c / (2 * reach), limit) * reach ? 0 : NO_CONTACT
  const a = vx * vx + vy * vy + vz * vz
  const root = b * b - a * c
  return root < 0 ? NO_CONTACT : c / (-b + Math.sqrt(root))
}

/** Time until the ball of `flight` touches the part, or NO_CONTACT if not within its `most` seconds. */
export function timeToPart(part: Part): number {
  if (part.halfAngle > 0) return timeToBend(part)
  if (part.kind === 'ring') return timeToRing(part)
  if (part.kind === 'cylinder') return timeToCylinder(part)
  if (lengthOf(flight.vx, flight.vy, flight.vz) < NOT_MOVING) return NO_CONTACT
  if (part.kind === 'wire') return timeToWire(part)
  if (part.kind === 'triangle' && staysOnOneSide(part)) return NO_CONTACT
  return timeToRounded(part)
}

function timeToRing(part: Part): number {
  const { x, y, z, vx, vy, vz, radius, most, limit } = flight
  let gap = alongZ(part, x - part.ox, y - part.oy, z - part.oz)
  let v = alongZ(part, vx, vy, vz)
  if (gap < 0) {
    gap = -gap
    v = -v
  }
  gap -= radius
  if (v >= -pressLimitAt(gap, limit)) return NO_CONTACT
  const t = gap <= TOUCH ? 0 : gap / -v
  if (t > most) return NO_CONTACT
  if (!isOnPart(part, x + vx * t, y + vy * t, z + vz * t)) return NO_CONTACT
  return t
}

function isOnPart(part: Part, x: number, y: number, z: number): boolean {
  distanceTo(part, x, y, z)
  return surface.onPart
}

function timeToCylinder(part: Part): number {
  const { x, y, z, vx, vy, vz, radius, most, limit } = flight
  const px = x - part.ox
  const py = y - part.oy
  const pz = z - part.oz
  const lx = alongX(part, px, py, pz)
  const ly = alongY(part, px, py, pz)
  const ux = alongX(part, vx, vy, vz)
  const uy = alongY(part, vx, vy, vz)
  const rr = lx * lx + ly * ly
  const r = Math.sqrt(rr)
  const outward = lx * ux + ly * uy
  const a = ux * ux + uy * uy
  if (a < 1e-18) return NO_CONTACT

  if (part.side !== 'hollow' && r >= part.radius && outward < 0) {
    const reach = part.radius + radius
    const c = rr - reach * reach
    const root = outward * outward - a * c
    let t = NO_CONTACT
    if (c <= 2 * reach * TOUCH) t = outward < -pressLimitAt(c / (2 * reach), limit) * r ? 0 : NO_CONTACT
    else if (root >= 0) t = c / (-outward + Math.sqrt(root))
    if (t >= 0 && t <= most && isOnPart(part, x + vx * t, y + vy * t, z + vz * t)) return t
  }

  if (part.side === 'hollow') {
    if (radius > part.radius + SNUG) return NO_CONTACT // the ball does not fit in
    const reach = Math.max(0, part.radius - radius)
    const c = rr - reach * reach
    const root = outward * outward - a * c
    if (c >= -2 * reach * TOUCH && (outward >= 0 || root < 0)) {
      // Touches the wall already.
      if (r > part.radius) return NO_CONTACT
      const isOn = isOnPart(part, x, y, z)
      if (outward <= pressLimitAt(reach - r, limit) * r && limit > 1e-6) {
        if (!isOn) return timeIntoSnugArc(part)
        // The ball only rests here now. But it flies straight on and the wall bends, so find it again before it is too deep.
        const deepest = reach + DEEPEST_REST
        const t = (-outward + Math.sqrt(Math.max(0, outward * outward - a * (rr - deepest * deepest)))) / a
        return t > 0 && t <= most && isOnPart(part, x + vx * t, y + vy * t, z + vz * t) ? t : NO_CONTACT
      }
      if (isOn) return 0
      return timeIntoSnugArc(part)
    }
    if (root < 0) return NO_CONTACT
    const t = (-outward + Math.sqrt(root)) / a
    if (t >= 0 && t <= most && isOnPart(part, x + vx * t, y + vy * t, z + vz * t)) return t
    return timeIntoSnugArc(part)
  }
  return NO_CONTACT
}

/**
 * A pocket that is as wide as the ball. The arc touches the ball everywhere at once, but only when the middle of the ball comes
 * into the angle of the arc. Then the ball is already in it by a hair, so the way to the wall alone never finds this contact.
 */
function timeIntoSnugArc(part: Part): number {
  const { x, y, z, vx, vy, vz, radius, most } = flight
  if (part.cosHalfAngle <= -1 || part.radius - radius > SNUG) return NO_CONTACT
  const cosine = part.cosHalfAngle
  const sine = Math.sqrt(1 - cosine * cosine)
  const lx = alongX(part, x - part.ox, y - part.oy, z - part.oz)
  const ly = alongY(part, x - part.ox, y - part.oy, z - part.oz)
  const ux = alongX(part, vx, vy, vz)
  const uy = alongY(part, vx, vy, vz)
  const way = ux * ux + uy * uy
  const middle = way > 0 ? -(lx * ux + ly * uy) / way + TOUCH / Math.sqrt(way) : 0
  let first = NO_CONTACT
  for (let side = -1; side <= 1; side += 2) {
    // How far the ball is beside this end of the arc, and how fast that shrinks.
    const beside = side * ly * cosine - lx * sine
    const speed = side * uy * cosine - ux * sine
    if (beside < 0 || speed >= 0) continue
    // One step of the search further, so that the ball is really inside of the angle. In an arc of a little over 180 degrees, it still
    // moves inward there by a hair. Then it presses on the wall only after it has passed the middle.
    const t = Math.max((beside + TOUCH) / -speed, middle)
    if (t > most || (first !== NO_CONTACT && t >= first)) continue
    const qx = lx + ux * t
    const qy = ly + uy * t
    const r = Math.sqrt(qx * qx + qy * qy)
    const pressesOnWall = r + radius > part.radius && qx * ux + qy * uy > 0
    if (r < 2 * SNUG && pressesOnWall && isOnPart(part, x + vx * t, y + vy * t, z + vz * t)) first = t
  }
  return first
}

/** The parts of a bend of a road: its floor, its walls, and its edges. */
function timeToBend(part: Part): number {
  if (part.kind === 'cylinder') {
    const time = timeToCylinder(part)
    return time === NO_CONTACT && part.side === 'hollow' ? timeOntoBend(part) : time
  }
  if (part.kind === 'ring' && part.rise === 0) return timeToRing(part)
  return lengthOf(flight.vx, flight.vy, flight.vz) < NOT_MOVING ? NO_CONTACT : timeToWire(part)
}

/**
 * A ball that rolls onto a bend of a road. The floor before it goes on into the bend without a kink, so the ball touches the bend just where
 * it begins, and may be in it by a hair. The way to the wall alone never finds that, and nobody else would look: the seam itself is no obstacle.
 */
function timeOntoBend(part: Part): number {
  const { x, y, z, vx, vy, vz, radius, most } = flight
  const cosine = Math.max(-1, part.cosHalfAngle)
  const sine = Math.sqrt(1 - cosine * cosine)
  const lx = alongX(part, x - part.ox, y - part.oy, z - part.oz)
  const ly = alongY(part, x - part.ox, y - part.oy, z - part.oz)
  const ux = alongX(part, vx, vy, vz)
  const uy = alongY(part, vx, vy, vz)
  const a = ux * ux + uy * uy
  const outward = lx * ux + ly * uy
  const reach = part.radius - radius
  // A ball that hops a little over the seam comes down on the wall later, and else it is there as soon as it is in the bend.
  const wall = (-outward + Math.sqrt(Math.max(0, outward * outward - a * (lx * lx + ly * ly - reach * reach)))) / a
  let first = NO_CONTACT
  for (let side = -1; side <= 1; side += 2) {
    const beside = side * ly * cosine - lx * sine
    const speed = side * uy * cosine - ux * sine
    if (beside < 0 || speed >= 0) continue
    const t = Math.max((beside + TOUCH) / -speed, wall)
    if (t > most || (first !== NO_CONTACT && t >= first)) continue
    const qx = lx + ux * t
    const qy = ly + uy * t
    const deep = Math.sqrt(qx * qx + qy * qy) - reach
    // The piece before may hold a ball up to DEEPEST_REST deep. Chosen: twice as much is still that ball, and not one behind the wall.
    const isAtWall = deep > -TOUCH && deep < 2 * DEEPEST_REST && qx * ux + qy * uy > 0
    if (isAtWall && isOnPart(part, x + vx * t, y + vy * t, z + vz * t)) first = t
  }
  return first
}

/** Parts without hollows. The surface can only fall away from the ball, so "gap / speed" never passes the contact. */
function timeToRounded(part: Part): number {
  const { x, y, z, vx, vy, vz, radius, most, limit } = flight
  let t = 0
  for (let round = 0; round < ROUNDED_ROUNDS; round++) {
    const gap = distanceTo(part, x + vx * t, y + vy * t, z + vz * t) - radius
    const v = vx * surface.nx + vy * surface.ny + vz * surface.nz
    if (v >= -pressLimitAt(gap, limit)) return NO_CONTACT
    if (gap > TOUCH) t += gap / -v
    else if (surface.onPart) return t
    else {
      // It touches the neighbor here, and this triangle only later.
      t += timeToCount(part, x + vx * t, y + vy * t, z + vz * t)
    }
    if (t > most) return NO_CONTACT
  }
  search.gaveUp = true
  return t
}

/**
 * A bent wire, or a screw surface. It may come closer faster and faster, so "gap / speed" could pass the contact. A screw surface bends by
 * rise / (r * r + rise * rise) at most (M. do Carmo, "Differential Geometry of Curves and Surfaces", on the helicoid), and that is never
 * more than 1 / r, as for a wire.
 * bending is the most that the approach can speed up. The round goes as far as the ball can go even then.
 */
function timeToWire(part: Part): number {
  const { x, y, z, vx, vy, vz, radius, most, limit } = flight
  const speed = lengthOf(vx, vy, vz)
  const leastTime = LEAST_WAY / speed
  let leap = LEAST_WAY_BESIDE / speed
  let leapt = 0
  let t = 0
  for (let round = 0; round < HOLLOW_ROUNDS; round++) {
    const cx = x + vx * t
    const cy = y + vy * t
    const cz = z + vz * t
    const gap = distanceTo(part, cx, cy, cz) - radius
    const v = vx * surface.nx + vy * surface.ny + vz * surface.nz
    let forward = 0
    if (surface.onPart && gap < -LEAST_WAY && leapt > leastTime) {
      t -= leapt
      leap *= SHORTER_LEAP
      leapt = 0
      continue
    }
    leapt = 0
    if (surface.onPart) {
      if (gap <= TOUCH && v < -pressLimitAt(gap, limit)) return t
      const r = distanceFromAxis(part, cx, cy, cz)
      const bending = (2 * speed * speed) / r
      const longest = r / (2 * speed)
      const room = gap > 0 ? gap : 0
      forward = Math.max(Math.min(timeToClose(room, v, bending), longest), room / speed)
    } else {
      forward = (part.rise === 0 ? gapToWireEnd(part, cx, cy, cz, radius) : wayOnto(part, cx, cy, cz, gap)) / speed
      if (forward < leap) forward = leapt = Math.min(leap, most - t)
      if (forward <= 0) return NO_CONTACT
    }
    t += Math.max(forward, leastTime)
    if (t > most) return NO_CONTACT
  }
  search.gaveUp = true
  return t
}

/** Earliest time in which a gap can close: speed v along the normal now (below 0 = closer), and at most `bending` more speed each second. */
export function timeToClose(gap: number, v: number, bending: number): number {
  const root = Math.sqrt(v * v + 2 * bending * gap)
  // Two forms of the same answer. Each one avoids a difference of nearly equal numbers.
  return v >= 0 ? (v + root) / bending : (2 * gap) / (root - v)
}

function distanceFromAxis(part: Part, x: number, y: number, z: number): number {
  const px = x - part.ox
  const py = y - part.oy
  const pz = z - part.oz
  const up = alongZ(part, px, py, pz)
  return Math.sqrt(Math.max(1e-12, px * px + py * py + pz * pz - up * up))
}

function wayOnto(part: Part, x: number, y: number, z: number, gap: number): number {
  const px = x - part.ox
  const py = y - part.oy
  const pz = z - part.oz
  return wayOntoTwisted(part, alongX(part, px, py, pz), alongY(part, px, py, pz), flight.radius, gap + flight.radius)
}

function gapToWireEnd(part: Part, x: number, y: number, z: number, radius: number): number {
  const px = x - part.ox
  const py = y - part.oy
  const pz = z - part.oz
  const endX = part.radius * part.cosHalfAngle
  const endY = part.radius * Math.sqrt(Math.max(0, 1 - part.cosHalfAngle * part.cosHalfAngle))
  const dx = alongX(part, px, py, pz) - endX
  const dy = Math.abs(alongY(part, px, py, pz)) - endY
  const dz = alongZ(part, px, py, pz)
  return lengthOf(dx, dy, dz) - part.wireRadius - radius
}
