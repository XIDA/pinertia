// At the end of a step: overlaps are pushed apart, contacts that have opened are forgotten, and a ball that rolled off an edge gets its fall.

import { stops } from './ask-game.ts'
import { REMEMBER } from './constants.ts'
import { NO_CONTACT, timeToMeet, timeToPart } from './contact-time.ts'
import { gapOfPart, gapToBall, goesThrough, isFar, isLeft, isThere, keepContacts, ROUNDING } from './contacts.ts'
import { fallOff } from './fall-off.ts'
import { flight, lookAlong } from './flight.ts'
import { findPartsAround } from './grid.ts'
import { gapNow } from './moving.ts'
import { passes, roomForShape } from './shape-room.ts'
import { timeOfPair } from './shape-time.ts'
import { surface } from './shapes.ts'
import type { Ball, Contact, SolverWorld } from './world.ts'

/** An overlap that a game might see. Counted in SolverWorld.overlaps. */
const VISIBLE_OVERLAP = 1e-4
/** The most that one step pushes a ball out. Faster would look like a shot. */
const MOST_PUSH_OUT = 1e-3
/** A ball that is farther away than this cannot stop it. */
const FAR_ENOUGH = 2 * MOST_PUSH_OUT

/** At the end of a step: pushes overlaps out and forgets contacts that have opened. */
export const settleContacts = (world: SolverWorld): void => keepContacts(world, pushOut)

/** Tiny overlaps come from rounding or from a jam. Pushes the ball out, but never into something else. Does the contact last? */
function pushOut(world: SolverWorld, contact: Contact): boolean {
  const wasOld = contact.isOld
  contact.isOld = true
  const ball = world.balls[contact.ball]!
  if (!ball.active || (contact.other >= 0 && !isThere(world.balls[contact.other]!))) return false
  const gap = contact.part >= 0 ? gapOfPart(world, ball, contact) : gapToBall(ball, world.balls[contact.other]!)
  if (gap > (ball.inPile ? -ROUNDING : -1e-9)) {
    if (gap < REMEMBER) return true
    fallOff(world, contact, gap, wasOld)
    return false
  }
  if (gap < -VISIBLE_OVERLAP) world.overlaps++
  const { nx, ny, nz } = surface
  const way = Math.min(-gap * 0.5, MOST_PUSH_OUT)
  if (ball.outline) {
    const across = Math.sqrt(nx * nx + ny * ny)
    // It goes only across the table. A ball that lies on it has to go up by itself.
    if (across < 0.5) return true
    const room = roomForShape(world, ball, nx / across, ny / across, way, ROUNDING)
    ball.x += (nx / across) * room
    ball.y += (ny / across) * room
    return true
  }
  const rest = way - pushBall(world, contact.ball, nx, ny, nz, way)
  // It may stand at a wall, or in a row that does. No speed parts what a crowd has left, so then the other one goes.
  if (rest > 0 && contact.other >= 0) {
    const other = world.balls[contact.other]!
    if (isLeft(ball, other) && canGo(other)) pushBall(world, contact.other, -nx, -ny, -nz, rest)
  }
  return true
}

const canGo = ({ active, held, outline }: Ball): boolean => active && !held && !outline

/** As far as there is room, and at most `way`. How far did it go? */
function pushBall(world: SolverWorld, id: number, nx: number, ny: number, nz: number, way: number): number {
  const ball = world.balls[id]!
  const reach = ball.radius + way
  findPartsAround(world, ball, reach)
  lookAlong(ball, nx, ny, nz, way, ROUNDING)
  for (const near of ball.near) {
    const part = world.parts[near]!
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
    if (j === id || !isThere(other) || goesThrough(ball, j)) continue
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
  return way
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
