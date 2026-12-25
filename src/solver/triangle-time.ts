// When does the ball of `flight` come to a triangle, or to the end of a line or bar, beside its neighbors? The search itself is in contact-time.ts.

import { TOUCH } from './constants.ts'
import { flight } from './flight.ts'
import { lengthOf } from './math.ts'
import { alongX, alongY, alongZ, distanceTo, SURELY, surface } from './shapes.ts'
import type { Part } from './world.ts'

/** Quick answer for most triangles: the ball does not reach the plane of the triangle. */
export function staysOnOneSide(part: Part): boolean {
  const { x, y, z, vx, vy, vz, radius, most } = flight
  const height = alongZ(part, x - part.ox, y - part.oy, z - part.oz)
  const v = alongZ(part, vx, vy, vz)
  if (height > radius + TOUCH) return v >= 0 || height + v * most > radius
  return height < -radius - TOUCH && (v <= 0 || height + v * most < -radius)
}

/** Time until the ball of `flight` is over the face of a triangle, from this place beside it. Infinity if it does not go there. */
function timeToFace(part: Part, x: number, y: number, z: number): number {
  const { vx, vy, vz } = flight
  const [px, py, pz] = [x - part.ox, y - part.oy, z - part.oz]
  const { shareXx, shareXy, shareXz, shareYx, shareYy, shareYz } = part
  // As in toTriangle(): over the face, all three are 0 or more.
  const u = px * shareXx + py * shareXy + pz * shareXz
  const v = px * shareYx + py * shareYy + pz * shareYz
  const speedU = vx * shareXx + vy * shareXy + vz * shareXz
  const speedV = vx * shareYx + vy * shareYy + vz * shareYz
  return Math.max(timeToZero(u, speedU), timeToZero(v, speedV), timeToZero(1 - u - v, -speedU - speedV))
}

const timeToZero = (below: number, speed: number): number => (below >= 0 ? 0 : speed > 0 ? -below / speed : Infinity)

/** The earliest time so far, and the place from which it counts. See timeToCount(). */
const from = { x: 0, y: 0, z: 0, hair: 0, first: 0 }

/**
 * The ball touches a neighbor of this triangle at this place. Time until the triangle itself counts: when the ball comes over its face, or
 * before that to an edge or corner that no neighbor holds there. The face alone is not enough: a ball that slides from the corner of a
 * neighbor along an open edge would go into it.
 * The straight end of a bend and a bar have no face here, and else it is the same. A bar never asks from beside its flat sides, because there it counts.
 */
export function timeToCount(part: Part, x: number, y: number, z: number): number {
  // A hair further, because the exact time can end one rounding before the edge. The rest of the way is then too short to change the
  // time, and the ball would stand there for ever.
  from.hair = TOUCH / lengthOf(flight.vx, flight.vy, flight.vz)
  from.x = x
  from.y = y
  from.z = z
  from.first = part.kind === 'triangle' ? timeToFace(part, x, y, z) + from.hair : Infinity
  lookBesideFace(part)
  return from.first
}

/** What is nearest changes only where the ball passes the end of an edge, and who holds it only where it leaves the ways of a neighbor. */
function lookBesideFace(part: Part): void {
  const { vx, vy, vz } = flight
  const [px, py, pz] = [from.x - part.ox, from.y - part.oy, from.z - part.oz]
  const alongA = alongX(part, px, py, pz)
  const alongB = alongY(part, px, py, pz)
  const speedA = alongX(part, vx, vy, vz)
  const speedB = alongY(part, vx, vy, vz)
  const isLine = part.kind !== 'triangle'
  lookAtEnds(part, alongA, speedA, isLine ? part.length : part.sideXX)
  if (!isLine) {
    lookAtEnds(part, alongB, speedB, part.sideYY)
    // The third edge, as in toTriangle().
    const [wayX, wayY, wayZ] = [part.yx - part.xx, part.yy - part.xy, part.yz - part.xz]
    const alongC = (px - part.xx) * wayX + (py - part.xy) * wayY + (pz - part.xz) * wayZ
    lookAtEnds(part, alongC, vx * wayX + vy * wayY + vz * wayZ, wayX * wayX + wayY * wayY + wayZ * wayZ)
  }
  // The side of a triangle is as long as itself, and that of a line is 1 long.
  const long = isLine ? part.length : 1
  for (let place = 0; place < part.beside.length; place++) {
    const ways = part.beside[place]!
    // Seen from a corner that lies there: edge 0 and 1 begin at corner 3, edge 2 at corner 4. A line has its edge, its start, and its end.
    const isAtA = place === 2 || place === 4
    const isAtB = place === 5
    const dx = px - (isAtA ? long * part.xx : isAtB ? part.yx : 0)
    const dy = py - (isAtA ? long * part.xy : isAtB ? part.yy : 0)
    const dz = pz - (isAtA ? long * part.xz : isAtB ? part.yz : 0)
    for (let i = 0; i < ways.length; i += 3) {
      const beside = dx * ways[i]! + dy * ways[i + 1]! + dz * ways[i + 2]!
      const speed = vx * ways[i]! + vy * ways[i + 1]! + vz * ways[i + 2]!
      // To the place where neither side is nearer. Both hold it from SURELY before that, but on a flat seam the ball would feel the edge.
      if (beside > SURELY && speed < 0) lookThere(part, beside / -speed)
    }
  }
}

/** The two ends of an edge. along: 0 at one end, `length` at the other. */
function lookAtEnds(part: Part, along: number, speed: number, length: number): void {
  if (speed === 0) return
  lookThere(part, -along / speed)
  lookThere(part, (length - along) / speed)
}

function lookThere(part: Part, time: number): void {
  const at = time + from.hair
  // On a flat seam, both are the same moment. Then the way over the face counts, so that rounding decides nothing.
  if (!(time > 0) || at >= from.first - from.hair || at > flight.most) return
  distanceTo(part, from.x + flight.vx * at, from.y + flight.vy * at, from.z + flight.vz * at)
  if (surface.onPart) from.first = at
}
