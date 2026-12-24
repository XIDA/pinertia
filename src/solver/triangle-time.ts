// When does the ball of `flight` come to a triangle, beside its neighbors? The search itself is in contact-time.ts.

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
  const alongA = alongX(part, x - part.ox, y - part.oy, z - part.oz)
  const alongB = alongY(part, x - part.ox, y - part.oy, z - part.oz)
  const speedA = alongX(part, vx, vy, vz)
  const speedB = alongY(part, vx, vy, vz)
  const { sideXX: aa, sideYY: bb, sideXY: ab } = part
  const area = aa * bb - ab * ab
  // As in toTriangle(): over the face, all three are 0 or more.
  const u = (bb * alongA - ab * alongB) / area
  const v = (aa * alongB - ab * alongA) / area
  const speedU = (bb * speedA - ab * speedB) / area
  const speedV = (aa * speedB - ab * speedA) / area
  return Math.max(timeToZero(u, speedU), timeToZero(v, speedV), timeToZero(1 - u - v, -speedU - speedV))
}

const timeToZero = (below: number, speed: number): number => (below >= 0 ? 0 : speed > 0 ? -below / speed : Infinity)

/** The earliest time so far, and the place from which it counts. See timeToCount(). */
const from = { x: 0, y: 0, z: 0, hair: 0, first: 0 }

/** For lookAtWays(): from the point where the ways begin to the ball. Three fractions for each call would be garbage. */
const off = { x: 0, y: 0, z: 0 }

/**
 * The ball touches a neighbor of this triangle at this place. Time until the triangle itself counts: when the ball comes over its face, or
 * before that to an edge or corner that no neighbor holds there. The face alone is not enough: a ball that slides from the corner of a
 * neighbor along an open edge would go into it.
 * The straight end of a bend has no face, and else it is the same.
 */
export function timeToCount(part: Part, x: number, y: number, z: number): number {
  // A hair further, because the exact time can end one rounding before the edge. The rest of the way is then too short to change the
  // time, and the ball would stand there for ever.
  from.hair = TOUCH / lengthOf(flight.vx, flight.vy, flight.vz)
  from.x = x
  from.y = y
  from.z = z
  from.first = part.kind === 'line' ? Infinity : timeToFace(part, x, y, z) + from.hair
  if (part.kind === 'line') lookAtLine(part)
  else lookBesideFace(part)
  return from.first
}

function lookAtLine(part: Part): void {
  const [px, py, pz] = [from.x - part.ox, from.y - part.oy, from.z - part.oz]
  lookAtEnds(part, alongX(part, px, py, pz), alongX(part, flight.vx, flight.vy, flight.vz), part.length)
  part.beside.forEach((ways, place) => {
    const far = place === 2 ? part.length : 0
    off.x = px - far * part.xx
    off.y = py - far * part.xy
    off.z = pz - far * part.xz
    lookAtWays(part, ways)
  })
}

/** What is nearest changes only where the ball passes the end of an edge, and who holds it only where it leaves the ways of a neighbor. */
function lookBesideFace(part: Part): void {
  const { vx, vy, vz } = flight
  const { sideXX: aa, sideYY: bb, sideXY: ab } = part
  const [px, py, pz] = [from.x - part.ox, from.y - part.oy, from.z - part.oz]
  const alongA = alongX(part, px, py, pz)
  const alongB = alongY(part, px, py, pz)
  const speedA = alongX(part, vx, vy, vz)
  const speedB = alongY(part, vx, vy, vz)
  lookAtEnds(part, alongA, speedA, aa)
  lookAtEnds(part, alongB, speedB, bb)
  lookAtEnds(part, alongB - alongA + aa - ab, speedB - speedA, aa + bb - 2 * ab)
  for (let place = 0; place < part.beside.length; place++) {
    const ways = part.beside[place]!
    // Seen from a corner that lies there: edge 0 and 1 begin at corner 3, edge 2 at corner 4.
    const isAtA = place === 2 || place === 4
    const isAtB = place === 5
    off.x = px - (isAtA ? part.xx : isAtB ? part.yx : 0)
    off.y = py - (isAtA ? part.xy : isAtB ? part.yy : 0)
    off.z = pz - (isAtA ? part.xz : isAtB ? part.yz : 0)
    lookAtWays(part, ways)
  }
}

function lookAtWays(part: Part, ways: readonly number[]): void {
  const { vx, vy, vz } = flight
  for (let i = 0; i < ways.length; i += 3) {
    const beside = off.x * ways[i]! + off.y * ways[i + 1]! + off.z * ways[i + 2]!
    const speed = vx * ways[i]! + vy * ways[i + 1]! + vz * ways[i + 2]!
    // To the place where neither side is nearer. Both hold it from SURELY before that, but on a flat seam the ball would feel the edge.
    if (beside > SURELY && speed < 0) lookThere(part, beside / -speed)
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
