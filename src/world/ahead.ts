// What does a ball hit on a straight way? The search of the solver answers, so it is what the ball would do. It changes nothing.
import type { Ahead } from '../base/api.ts'
import type { Mm, XYZ } from '../base/units.ts'
import type { Balls } from './balls.ts'
import { distanceTo } from './distance.ts'
import type { PlacedSolid, Solids } from './solids.ts'
import { NO_CONTACT, timeToMeet, timeToPart } from '../solver/contact-time.ts'
import { lookAlong, search } from '../solver/flight.ts'
import { timeToCarried } from '../solver/contact-time-moving.ts'
import { isOutOfReach } from '../solver/near-movers.ts'
import { gapNow } from '../solver/moving.ts'
import { timeOfPair } from '../solver/shape-time.ts'
import { meet, meeting } from '../solver/shape-touch.ts'
import { surface } from '../solver/shapes.ts'
import { Ball, Part, type Area, type SolverWorld } from '../solver/world.ts'
import { lengthOf, plus, times } from '../base/vectors.ts'

const M = 0.001
/** Slower than this into a surface is no hit. The ball looks with 1 m/s, so it is a sine: a ball that rolls on a floor does not hit it. */
const LEAST = 1e-9
/** So far, in meters, a search that gave up goes on at least. On the border of two triangles it can give up without any way, and would never end. */
const LEAST_ON = 1e-6

/** `passes`: the solids that let this ball through now. `but`: a ball that does not count. */
export function lookAhead(
  world: SolverWorld,
  solids: Solids,
  balls: Balls,
  from: XYZ,
  by: XYZ,
  radius: Mm,
  passes: readonly number[],
  but?: number,
): Ahead | null {
  const length = lengthOf(by) * M
  if (length === 0) return null
  // It flies with 1 m/s, so a time is a way in meters.
  const way = times(by, M / length)
  const ball = new Ball()
  const [x, y, z] = times(from, M)
  Object.assign(ball, { x, y, z, vx: way[0], vy: way[1], vz: way[2], radius: radius * M, pressLimit: LEAST })

  let first = length
  let piece: Part | Ball | null = null
  let solid: PlacedSolid | null = null
  let other: number | null = null
  for (const placed of solids.all) {
    if (!placed.isObstacle || passes.includes(placed.number)) continue
    // A pushed solid has a body in the place of parts.
    const { body, partIds, moverId } = placed
    let area: Area | null = null
    let out = 0
    for (let i = 0; i < (body ? 1 : partIds.length); i++) {
      const one = body ?? world.parts[partIds[i]!]!
      // One that ends exactly here counts, too.
      if (!body && isOutOfReach(moverId < 0 ? (one as Part) : world.movers[moverId]!, ball, first + 1e-6)) continue
      if (one instanceof Part && one.filled !== area) {
        area = one.filled
        out = area ? wayOut(world, one, area, ball, first) : 0
      }
      const time = out < first ? timeTo(world, one, ball, first, out) : NO_CONTACT
      if (time === NO_CONTACT || (time >= first && (piece || time > first))) continue
      first = time
      piece = one
      solid = placed
    }
  }
  for (const { id, x, y, z, radius: size } of balls.seen) {
    if (id === but || (but !== undefined && balls.goesThrough(but, id))) continue
    const time = timeToMeet(ball.x - x * M, ball.y - y * M, ball.z - z * M, ball.vx, ball.vy, ball.vz, (radius + size) * M, LEAST)
    if (time === NO_CONTACT || time > first) continue
    first = time
    other = id
  }
  if (!piece && other === null) return null
  const at = plus(from, way, first / M)
  const away = other === null ? awayFrom(world, piece!, at, radius) : awayFromBall(balls, other, at)
  return {
    solid: other === null ? solid!.solid.id : null,
    ball: other,
    share: first / length,
    at,
    place: plus(at, away, -radius),
    away,
  }
}

/**
 * The way out of a filled solid is searched in steps of at least this share of the whole way, and of 1 m if that is longer, or a long way would step
 * over a narrow dent. Chosen: 0.1 mm for all ways from 1 m on. A ball that glides along a side needs so many steps until its end.
 */
const LEAST_SHARE = 1e-4

/** So far does a ball go that starts inside of this filled area, until it has left it. The way out of a body is no hit, but what comes after it is, also another arm of the same body. */
function wayOut(world: SolverWorld, side: Part, { corners }: Area, ball: Ball, most: number): number {
  const gap = distanceTo([{ is: 'block', corners, round: side.radius, bottom: -Infinity, top: Infinity }])
  const { xx, xy, position } = world.movers[side.mover] ?? { xx: 0, xy: 0, position: 0 }
  const at = (gone: number): number => gap([ball.x + ball.vx * gone - xx * position, ball.y + ball.vy * gone - xy * position, 0])
  const least = Math.min(most, 1) * LEAST_SHARE
  let gone = 0
  if (at(0) >= 0) return 0
  // It cannot leave before it has gone as far as it is in.
  while (gone < most && at(gone) < ball.radius) gone += Math.max(ball.radius - at(gone), least)
  return Math.min(gone, most)
}

/** Like the search in a step, but a search that gives up goes on from there, because nobody asks again. What moves stands still. `gone`: it starts so far on its way. */
function timeTo(world: SolverWorld, piece: Part | Ball, ball: Ball, most: number, gone: number): number {
  const { x, y, z } = ball
  const mover = piece instanceof Ball ? undefined : world.movers[piece.mover]
  const waits = mover?.waiting
  if (mover) mover.waiting = true
  let time = NO_CONTACT
  if (gone > 0) goOn(ball, x, y, z, gone)
  for (;;) {
    search.gaveUp = false
    if (piece instanceof Ball) time = timeOfPair(ball, piece, ball.vx, ball.vy, ball.vz, LEAST, most - gone)
    else if (mover) time = timeToCarried(world, piece, ball, most - gone)
    else {
      lookAlong(ball, ball.vx, ball.vy, ball.vz, most - gone, LEAST)
      time = timeToPart(piece)
    }
    if (time === NO_CONTACT || !search.gaveUp) break
    gone += Math.max(time, LEAST_ON)
    goOn(ball, x, y, z, gone)
  }
  if (mover) mover.waiting = waits!
  Object.assign(ball, { x, y, z })
  return time === NO_CONTACT ? time : gone + time
}

function goOn(ball: Ball, x: number, y: number, z: number, way: number): void {
  ball.x = x + ball.vx * way
  ball.y = y + ball.vy * way
  ball.z = z + ball.vz * way
}

function awayFrom(world: SolverWorld, piece: Part | Ball, at: XYZ, radius: Mm): XYZ {
  const [x, y, z] = times(at, M)
  if (piece instanceof Ball) {
    meet(Object.assign(new Ball(), { x, y, z, radius: radius * M }), piece)
    return [meeting.nx, meeting.ny, meeting.nz]
  }
  gapNow(world, piece, x, y, z, radius * M)
  return [surface.nx, surface.ny, surface.nz]
}

function awayFromBall(balls: Balls, id: number, at: XYZ): XYZ {
  const { x, y, z } = balls.get(id)
  const way = plus(at, [x, y, z], -1)
  return times(way, 1 / lengthOf(way))
}
