// The shapes: how far is a point from the surface, and in which direction?
// This is the one function that a new kind of part needs. bounds.ts needs its box, and contact-time.ts only a faster way, if there is one.
//
// Sizes that each kind uses (all in the frame of the part):
//   triangle  its x and y axes are its two sides (any length). Both faces are solid.
//   flipper   round ends: radius at the axle, tipRadius at x = length; flat top and bottom at z = +-halfZ
//   cylinder  round wall around z: radius, from low to high, cosHalfAngle, side. 'outside': innerRadius is the other side of the wall
//   ring      flat piece of a ring: innerRadius to outerRadius, cosHalfAngle
//   wire      round wire that is bent to a circle: radius, wireRadius (half of its thickness), cosHalfAngle
//   line      from its place along x, as long as `length`, without thickness
// With a `rise`, a ring or a wire is a screw, see twisted.ts. With lowRise and highRise, the edges of a cylinder are.

import { angleOf, clamp, lengthOf } from './math.ts'
import { toTwisted, twist } from './twisted.ts'
import type { Frame, Part } from './world.ts'

/** Shorter than this, a way has no direction. */
const TINY = 1e-14

/**
 * Result of distanceTo(): the direction from the surface to the point, and if the nearest place really lies on the part.
 * bend: 1 / the distance from the middle of a round end of a flipper, else 0.
 * toBend: so far, in m, a ball that touches the straight side of a flipper is from the round end at the tip, else 0.
 * nest: above 0 near the middle of a hole, see nest.ts. isWholeRim: so near that the normal is the axis of the hole.
 */
export const surface = { nx: 0, ny: 0, nz: 0, onPart: true, nest: 0, isWholeRim: false, bend: 0, toBend: 0 }

/** Twenty times as fast as Object.assign(). */
export function copySurface(from: typeof surface, to: typeof surface): void {
  to.nx = from.nx
  to.ny = from.ny
  to.nz = from.nz
  to.onPart = from.onPart
  to.nest = from.nest
  to.isWholeRim = from.isWholeRim
  to.bend = from.bend
  to.toBend = from.toBend
}

/** The point that distanceTo() looks at, seen from the part: from its place, and except for a triangle along its axes. Shared like `surface`. */
const point = { x: 0, y: 0, z: 0 }

export function alongX(frame: Frame, x: number, y: number, z: number): number {
  return x * frame.xx + y * frame.xy + z * frame.xz
}

export function alongY(frame: Frame, x: number, y: number, z: number): number {
  return x * frame.yx + y * frame.yy + z * frame.yz
}

export function alongZ(frame: Frame, x: number, y: number, z: number): number {
  return x * frame.zx + y * frame.zy + z * frame.zz
}

/**
 * How far from the axis of the frame. The height along it does not count, not even in the last bit: it is taken away before anything is squared, so the
 * same thing on a high table plays like on a low one.
 */
export function awayFromAxis(frame: Frame, x: number, y: number, z: number): number {
  const height = alongZ(frame, x, y, z)
  return lengthOf(x - height * frame.zx, y - height * frame.zy, z - height * frame.zz)
}

/** Distance from the surface to the point. Below 0: inside the part. */
export function distanceTo(part: Part, x: number, y: number, z: number): number {
  const px = x - part.ox
  const py = y - part.oy
  const pz = z - part.oz
  surface.onPart = true
  surface.nest = 0
  surface.isWholeRim = false
  surface.bend = surface.toBend = 0
  if (part.kind === 'triangle') {
    point.x = px
    point.y = py
    point.z = pz
    return toTriangle(part)
  }
  point.x = alongX(part, px, py, pz)
  point.y = alongY(part, px, py, pz)
  point.z = alongZ(part, px, py, pz)
  switch (part.kind) {
    case 'flipper':
      return toFlipper(part, px, py, pz)
    case 'cylinder':
      return toCylinder(part)
    case 'ring':
      return part.rise === 0 ? toRing(part) : toScrew(part)
    case 'wire':
      return part.rise === 0 ? toWire(part) : toScrew(part)
    case 'line':
      return toLine(part, px, py, pz)
  }
}

function setNormal(x: number, y: number, z: number): void {
  surface.nx = x
  surface.ny = y
  surface.nz = z
}

/** Sets the normal from a direction in the frame of the part. */
function setLocalNormal(part: Part, x: number, y: number, z: number): void {
  surface.nx = part.xx * x + part.yx * y + part.zx * z
  surface.ny = part.xy * x + part.yy * y + part.zy * z
  surface.nz = part.xz * x + part.yz * y + part.zz * z
}

/** Length of the way from the nearest point, which is also the normal. */
function awayFrom(part: Part, dx: number, dy: number, dz: number): number {
  const d = lengthOf(dx, dy, dz)
  if (d > TINY) setNormal(dx / d, dy / d, dz / d)
  else setNormal(part.zx, part.zy, part.zz)
  return d
}

/** See lookBeside(). `beside` has the ways for the line, for its start, and for its end. The other side of a seam has them, too, and the surface that ends here. */
function toLine(part: Part, px: number, py: number, pz: number): number {
  const at = clamp(point.x, 0, part.length)
  lookBeside(part, at, px, py, pz)
  return toLocal(part, at, 0, 0)
}

/** Does this place of a line, or of the middle line of a bar, count, or does a neighbor go on from there? */
function lookBeside(part: Part, at: number, px: number, py: number, pz: number): void {
  if (part.beside.length === 0) return
  const ways = part.beside[at <= 0 ? 1 : at >= part.length ? 2 : 0]!
  surface.onPart = howFarBeside(ways, px - at * part.xx, py - at * part.xy, pz - at * part.xz) <= SURELY
}

/** The same from a place in the frame of the part to `point`. */
function toLocal(part: Part, x: number, y: number, z: number): number {
  const dx = point.x - x
  const dy = point.y - y
  const dz = point.z - z
  const d = lengthOf(dx, dy, dz)
  if (d > TINY) setLocalNormal(part, dx / d, dy / d, dz / d)
  else setNormal(part.zx, part.zy, part.zz)
  return d
}

function toScrew(part: Part): number {
  toTwisted(part, point.x, point.y, point.z)
  surface.onPart = twist.onPart
  return toLocal(part, twist.x, twist.y, twist.z)
}

function toTriangle(part: Part): number {
  const { x: px, y: py, z: pz } = point
  // Seen along the normal, the point lies at corner + u * side A + v * side B.
  const u = px * part.shareXx + py * part.shareXy + pz * part.shareXz
  const v = px * part.shareYx + py * part.shareYy + pz * part.shareYz
  if (u >= 0 && v >= 0 && u + v <= 1) {
    const height = alongZ(part, px, py, pz)
    if (height < 0) setNormal(-part.zx, -part.zy, -part.zz)
    else setNormal(part.zx, part.zy, part.zz)
    return Math.abs(height)
  }
  return toEdges(part)
}

/** Not above the face of a triangle: the nearest of its three edges counts. */
function toEdges(part: Part): number {
  const { x: px, y: py, z: pz } = point
  const onA = clamp(alongX(part, px, py, pz) / part.sideXX, 0, 1)
  let dx = px - onA * part.xx
  let dy = py - onA * part.xy
  let dz = pz - onA * part.xz
  let nearest = dx * dx + dy * dy + dz * dz
  let place = onA <= 0 ? 3 : onA >= 1 ? 4 : 0
  const onB = clamp(alongY(part, px, py, pz) / part.sideYY, 0, 1)
  const bx = px - onB * part.yx
  const by = py - onB * part.yy
  const bz = pz - onB * part.yz
  const farB = bx * bx + by * by + bz * bz
  if (farB < nearest) {
    dx = bx
    dy = by
    dz = bz
    nearest = farB
    place = onB <= 0 ? 3 : onB >= 1 ? 5 : 1
  }
  // The third edge goes from the end of side A to the end of side B.
  const wayX = part.yx - part.xx
  const wayY = part.yy - part.xy
  const wayZ = part.yz - part.xz
  let cx = px - part.xx
  let cy = py - part.xy
  let cz = pz - part.xz
  const onC = clamp((cx * wayX + cy * wayY + cz * wayZ) / (wayX * wayX + wayY * wayY + wayZ * wayZ), 0, 1)
  cx -= onC * wayX
  cy -= onC * wayY
  cz -= onC * wayZ
  if (cx * cx + cy * cy + cz * cz < nearest) {
    dx = cx
    dy = cy
    dz = cz
    place = onC <= 0 ? 4 : onC >= 1 ? 5 : 2
  }
  if (part.beside.length === 0) return awayFrom(part, dx, dy, dz)
  const beside = howFarBeside(part.beside[place]!, dx, dy, dz)
  surface.onPart = beside <= SURELY
  const d = awayFrom(part, dx, dy, dz)
  const height = alongZ(part, px, py, pz)
  if (beside > 0 && d * d - height * height < MOST_BESIDE * MOST_BESIDE) {
    // A neighbor goes on here, in the same plane, or it would be surely nearer. So the ball touches the face of both, and not the edge.
    const side = height < 0 ? -1 : 1
    setNormal(side * part.zx, side * part.zy, side * part.zz)
  }
  return d
}

/** Meters, for triangles up to 1 m, and in larger ones as many times more, see seams.ts. Closer to a seam than this, both sides count. So rounding can never make each side leave the ball to the other. */
export const SURELY = 1e-7

/** So far from a seam (m), a ball touches the face and not the edge. Chosen: ten times SURELY, for triangles up to 10 m. In a very narrow piece of a larger one, the direction of the edge is more exact than that of the face. */
const MOST_BESIDE = 10 * SURELY

/**
 * How far does the point lie on the side of a neighbor of this edge or corner? Beyond SURELY, the neighbor is surely nearer: it holds the same place
 * and goes on from there, so it is, if one of its ways goes toward the point. Then the edge is only a seam in one surface, and its normal would push the
 * ball aside. This holds for each angle between the two, and nothing jumps: the contact that counts is always the nearest one.
 */
function howFarBeside(ways: readonly number[], dx: number, dy: number, dz: number): number {
  let most = -1
  for (let i = 0; i < ways.length; i += 3) most = Math.max(most, dx * ways[i]! + dy * ways[i + 1]! + dz * ways[i + 2]!)
  return most
}

function toFlipper(part: Part, px: number, py: number, pz: number): number {
  const { x: lx, y: ly, z: lz } = point
  // First the outline, seen from above. The straight side is tilted, because the tip is thinner than the axle.
  const length = part.length
  const tilt = !part.length ? 0 : (part.radius - part.tipRadius) / length
  const straight = Math.sqrt(1 - tilt * tilt)
  const ay = Math.abs(ly)
  const signY = ly < 0 ? -1 : 1
  const along = lx * straight - ay * tilt
  let gx = 0
  let gy = 0
  let outline = 0
  if (along <= 0) {
    lookBeside(part, 0, px, py, pz)
    const d = Math.sqrt(lx * lx + ay * ay)
    if (d > TINY) {
      gx = lx / d
      gy = ay / d
    } else gy = 1
    outline = d - part.radius
  } else if (along >= length * straight) {
    lookBeside(part, length, px, py, pz)
    const ex = lx - length
    const d = Math.sqrt(ex * ex + ay * ay)
    if (d > TINY) {
      gx = ex / d
      gy = ay / d
    } else gx = 1
    outline = d - part.tipRadius
  } else {
    gx = tilt
    gy = straight
    outline = lx * tilt + ay * straight - part.radius
  }
  // Then the flat top and bottom.
  const height = Math.abs(lz) - part.halfZ
  const signZ = lz < 0 ? -1 : 1
  if (height <= 0 && (outline >= height || outline > 0)) {
    if (!length || gx !== tilt) surface.bend = 1 / (outline + (along <= 0 ? part.radius : part.tipRadius))
    else surface.toBend = length * straight - along
    setLocalNormal(part, gx, gy * signY, 0)
    return outline
  }
  if (height <= 0 || outline <= 0) {
    setLocalNormal(part, 0, 0, signZ)
    return height
  }
  const d = Math.sqrt(outline * outline + height * height)
  setLocalNormal(part, (gx * outline) / d, (gy * signY * outline) / d, (signZ * height) / d)
  return d
}

/** Is the direction (lx, ly) inside the angle of a round part? */
function inAngle(part: Part, lx: number, r: number): boolean {
  return lx >= part.cosHalfAngle * r
}

function isInBend(part: Part, lx: number, ly: number, lz: number): boolean {
  const at = angleOf(ly, lx)
  return lz >= part.low + part.lowRise * at && lz <= part.high + part.highRise * at
}

function toCylinder(part: Part): number {
  const { x: lx, y: ly, z: lz } = point
  const r = Math.sqrt(lx * lx + ly * ly)
  const inverse = r > TINY ? 1 / r : 0
  const wrongSide = (part.side === 'hollow' && r > part.radius) || (part.side === 'outside' && r < part.radius)
  const isInHeight = part.halfAngle === 0 ? lz >= part.low && lz <= part.high : isInBend(part, lx, ly, lz)
  surface.onPart = inAngle(part, lx, r) && isInHeight && !wrongSide
  if (part.side === 'hollow') {
    setLocalNormal(part, -lx * inverse, -ly * inverse, 0)
    return part.radius - r
  }
  setLocalNormal(part, lx * inverse, ly * inverse, 0)
  return r - part.radius
}

/** A ball fills a round pocket that is wider or smaller than the ball by less than this. */
export const SNUG = 1e-5
/** The same for a closed tube, where the ball has no way out. */
const SNUG_TUBE = 5e-5

/** Does the ball fill this round wall, so that it can only move along its axis, or out of the open side? */
export function fills(part: Part, radius: number): boolean {
  if (part.kind !== 'cylinder' || part.side !== 'hollow') return false
  return part.radius - radius < (part.cosHalfAngle <= -1 ? SNUG_TUBE : SNUG)
}

/**
 * A ball that fills a tube or a pocket touches it everywhere. So the wall pushes against the way of the ball, wherever that goes.
 * With a push to one side only, the ball would circle in its tiny room, with hundreds of contacts in each step.
 * (vx, vy, vz) is the speed of the ball. Turns the normal in `surface`. Only for fixed parts.
 */
export function pushAgainstWay(part: Part, vx: number, vy: number, vz: number): void {
  const up = alongZ(part, vx, vy, vz)
  const x = vx - up * part.zx
  const y = vy - up * part.zy
  const z = vz - up * part.zz
  const speed = lengthOf(x, y, z)
  // On its way out of the open side of a pocket, nothing holds the ball.
  if (speed > 1e-9 && inAngle(part, alongX(part, x, y, z), speed)) setNormal(-x / speed, -y / speed, -z / speed)
}

function toRing(part: Part): number {
  const { x: lx, y: ly, z: lz } = point
  const r = Math.sqrt(lx * lx + ly * ly)
  surface.onPart = inAngle(part, lx, r) && r >= part.innerRadius && r <= part.outerRadius
  setLocalNormal(part, 0, 0, lz < 0 ? -1 : 1)
  return Math.abs(lz)
}

/** Closer to the axis than this, the ball touches the whole rim of a hole at once. A push to one side would press it into the other side. */
const WHOLE_RIM = 1e-5
/** Closer than this, the ball may come to rest in the hole, see nest.ts. Nobody can see how far it is from the middle. */
const NEST = 1e-4

function toWire(part: Part): number {
  const { x: lx, y: ly, z: lz } = point
  const r = Math.sqrt(lx * lx + ly * ly)
  const outward = r - part.radius
  const d = Math.sqrt(outward * outward + lz * lz)
  // The open side of an arc holds nothing. Its ends still hold the ball as far as the line between them.
  if (r < NEST && part.cosHalfAngle < 0) {
    surface.nest = (Math.min(1, -part.cosHalfAngle) * part.radius) / Math.max(Math.abs(lz), TINY)
    surface.isWholeRim = r < WHOLE_RIM
  }
  surface.onPart = inAngle(part, lx, r) || surface.isWholeRim
  if (r < WHOLE_RIM) setLocalNormal(part, 0, 0, lz < 0 ? -1 : 1)
  else {
    const inverse = d > TINY ? 1 / (r * d) : 0
    setLocalNormal(part, lx * outward * inverse, ly * outward * inverse, d > TINY ? lz / d : 0)
  }
  return d - part.wireRadius
}
