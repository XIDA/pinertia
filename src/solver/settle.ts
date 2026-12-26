// At the end of a step: overlaps are pushed apart, contacts that have opened are forgotten, and a ball that rolled off an edge gets its fall.

import { stops } from './ask-game.ts'
import { REMEMBER } from './constants.ts'
import { NO_CONTACT, timeToMeet, timeToPart } from './contact-time.ts'
import { gapOfPart, gapToBall, goesThrough, isFar, isThere, keepContacts, ROUNDING } from './contacts.ts'
import { flight, lookAlong } from './flight.ts'
import { findPartsAround } from './grid.ts'
import { dot, lengthOf } from './math.ts'
import { gapNow } from './moving.ts'
import { passes, roomForShape } from './shape-room.ts'
import { timeOfPair } from './shape-time.ts'
import { surface } from './shapes.ts'
import type { Ball, Contact, Part, SolverWorld } from './world.ts'

/** An overlap that a game might see. Counted in SolverWorld.overlaps. */
const VISIBLE_OVERLAP = 1e-4
/** The most that one step pushes a ball out. Faster would look like a shot. */
const MOST_PUSH_OUT = 1e-3
/** Up to this speed away from a floor, in m/s, a ball rolls on it. A hop at a seam is no more. */
const NO_JUMP = 1e-4
/** A ball that is farther away than this cannot stop it. */
const FAR_ENOUGH = 2 * MOST_PUSH_OUT

/** At the end of a step: pushes overlaps out and forgets contacts that have opened. */
export const settleContacts = (world: SolverWorld): void => keepContacts(world, pushOut)

/** Tiny overlaps come from rounding or from a jam. Pushes the ball out, but never into something else. Does the contact last? */
function pushOut(world: SolverWorld, contact: Contact): boolean {
  contact.isOld = true
  const ball = world.balls[contact.ball]!
  if (!ball.active || (contact.other >= 0 && !isThere(world.balls[contact.other]!))) return false
  const gap = contact.part >= 0 ? gapOfPart(world, ball, contact) : gapToBall(ball, world.balls[contact.other]!)
  if (gap > (ball.inPile ? -ROUNDING : -1e-9)) {
    if (gap < REMEMBER) return true
    if (contact.part >= 0 && !ball.outline && !ball.held) fallOff(world, contact.ball, world.parts[contact.part]!)
    return false
  }
  if (gap < -VISIBLE_OVERLAP) world.overlaps++
  const { nx, ny, nz } = surface
  let way = Math.min(-gap * 0.5, MOST_PUSH_OUT)
  if (ball.outline) {
    const across = Math.sqrt(nx * nx + ny * ny)
    // It goes only across the table. A ball that lies on it has to go up by itself.
    if (across < 0.5) return true
    way = roomForShape(world, ball, nx / across, ny / across, way, ROUNDING)
    ball.x += (nx / across) * way
    ball.y += (ny / across) * way
    return true
  }

  const reach = ball.radius + way
  findPartsAround(world, ball, reach)
  lookAlong(ball, nx, ny, nz, way, ROUNDING)
  for (const id of ball.near) {
    const part = world.parts[id]!
    if (isFar(ball, part, reach) || !stops(ball, part)) continue
    const free = timeToPart(part)
    if (free >= 0 && free < flight.most) flight.most = free
  }
  way = flight.most
  for (const j of world.there) {
    const other = world.balls[j]!
    const reach = ball.radius + other.radius
    // Only for speed: most balls of a pile are too far away.
    if (Math.abs(ball.x - other.x) > reach + FAR_ENOUGH || Math.abs(ball.y - other.y) > reach + FAR_ENOUGH) continue
    if (j === contact.ball || !isThere(other) || goesThrough(ball, j)) continue
    if (other.outline && passes(ball, other)) continue
    const free = other.outline
      ? timeOfPair(ball, other, nx, ny, nz, ROUNDING, way)
      : timeToMeet(ball.x - other.x, ball.y - other.y, ball.z - other.z, nx, ny, nz, reach, ROUNDING)
    if (free !== NO_CONTACT && free < way) way = free
  }
  if (world.movers.length > 0) way = Math.min(way, roomToMovingParts(world, ball, nx, ny, nz))
  ball.x += nx * way
  ball.y += ny * way
  ball.z += nz * way
  return true
}

/** Something threw it up, or it is much faster than a fall. */
const isNoFall = (pull: number, out: number, longest: number): boolean => pull >= 0 || out > NO_JUMP || out < pull * longest

/**
 * The ball rolled off the edge of a floor or a road in this step. Until its end, the solver took it as if it still lay there, so gravity would begin to
 * pull it half a step after that, wherever in the step the edge was. Now it gets the speed of a fall that began at the edge.
 */
function fallOff(world: SolverWorld, ballId: number, part: Part): void {
  if (part.kind !== 'triangle' || part.mover >= 0) return
  const ball = world.balls[ballId]!
  const pullUp = dot(ball.ax, ball.ay, ball.az, part.zx, part.zy, part.zz)
  const outUp = dot(ball.vx, ball.vy, ball.vz, part.zx, part.zy, part.zz)
  const longest = 2 * world.stepLength
  // Nearly each bounce ends here, before anything has to be measured.
  if (isNoFall(pullUp, outUp, longest) && isNoFall(-pullUp, -outUp, longest)) return
  const far = gapNow(world, part, ball.x, ball.y, ball.z, 0)
  const above = far * dot(surface.nx, surface.ny, surface.nz, part.zx, part.zy, part.zz)
  const side = above < 0 ? -1 : 1
  const nx = side * part.zx
  const ny = side * part.zy
  const nz = side * part.zz
  const pull = side * pullUp
  const out = side * outUp
  if (isNoFall(pull, out, longest)) return
  // From the edge to the ball, along the floor.
  const x = far * surface.nx - above * part.zx
  const y = far * surface.ny - above * part.zy
  const z = far * surface.nz - above * part.zz
  const way = lengthOf(x, y, z)
  const speed = dot(ball.vx, ball.vy, ball.vz, x, y, z) / Math.max(way, ROUNDING)
  // A slower ball rolls around the edge. In the last step, the edge may still have held one that was already over it.
  if (speed * speed < -pull * ball.radius || way > 2 * speed * world.stepLength || liesOnSomething(world, ballId)) return
  const more = pull * (way / speed - ball.owed) - out
  ball.vx += more * nx
  ball.vy += more * ny
  ball.vz += more * nz
}

/** Most edges of triangles are only seams, and the ball rolls on. */
function liesOnSomething(world: SolverWorld, ballId: number): boolean {
  const ball = world.balls[ballId]!
  for (const contact of world.contacts)
    if (
      (contact.ball === ballId || contact.other === ballId) &&
      (contact.part < 0
        ? gapToBall(ball, world.balls[contact.ball === ballId ? contact.other : contact.ball]!)
        : gapOfPart(world, ball, contact)) < REMEMBER
    )
      return true
  const reach = ball.radius + REMEMBER
  findPartsAround(world, ball, reach)
  for (const id of ball.near) {
    const part = world.parts[id]!
    if (isFar(ball, part, reach) || !stops(ball, part)) continue
    if (gapNow(world, part, ball.x, ball.y, ball.z, ball.radius) < REMEMBER && surface.onPart) return true
  }
  return false
}

/** How far may the ball go along (nx, ny, nz) before it can touch a moving part? */
function roomToMovingParts(world: SolverWorld, ball: Ball, nx: number, ny: number, nz: number): number {
  let room = MOST_PUSH_OUT
  for (const { parts } of world.movers) {
    for (const id of parts) {
      const part = world.parts[id]!
      if (!stops(ball, part)) continue
      const gap = gapNow(world, part, ball.x, ball.y, ball.z, ball.radius)
      const goesThere = nx * surface.nx + ny * surface.ny + nz * surface.nz < -1e-6
      if (goesThere && gap < room) room = Math.max(0, gap)
    }
  }
  return room
}
