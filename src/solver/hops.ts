// Which curves does a ball follow at the moment, and with which speed did it hop off each of them? See curve.ts.
// A ball often touches something else between two hops: the table, the wall beside a road, or a second curve. So each curve has its own entry.

import { clamp, dot } from './math.ts'
import { gapToPart } from './shape-touch.ts'
import { copySurface, surface } from './shapes.ts'
import { Hop, type Ball, type SolverWorld } from './world.ts'

/**
 * A curve can go on as another part: the next bend of a road, or an arc after a wider one or on top of it. A piece turns by LONGEST_BEND_ANGLE at
 * most. So a ball that comes down on a surface with nearly the same direction, before its hop is over, is still in that hop. Chosen: 18 degrees.
 */
const SAME_CURVE = 0.95

/** The speed with which the ball hopped off this part, or off the curve that goes on here. It comes back with that much, so that is no impact. */
export function comesBackWith({ parts }: SolverWorld, ball: Ball, partId: number, corner: number): number {
  // Off a flat part, it hops only because the part turns.
  if (!parts[partId]!.curved)
    return ball.carrierPart === partId && ball.carrierCorner === corner ? Math.max(0, ball.carrierSpeed) : 0
  let before = 0
  for (const { part, corner: own, speed, nx, ny, nz } of ball.hopsOff) {
    if (part < 0 || own !== corner) continue
    if (part === partId) return speed
    if (dot(nx, ny, nz, surface.nx, surface.ny, surface.nz) > SAME_CURVE) before = Math.max(before, speed)
  }
  return before
}

/** No new object for each touch. */
const kept = { ...surface }
/** Result of hopToward(): so much of it goes to the other side of a channel, on which the ball does not press. At the end of an arc it presses. */
export const across = { speed: 0 }

/**
 * So much of the speed with which the ball comes to something else in the direction -(nx, ny, nz) is only a hop: on its way along a curve, a ball goes
 * away from the wall and back to it a little. In a bent channel as wide as the ball, it touches the other wall in each hop. Keeps `surface`.
 */
export function hopToward(world: SolverWorld, ball: Ball, nx: number, ny: number, nz: number): number {
  let toward = (across.speed = 0)
  // A shape stands in as a ball now, and could not do that a second time for the curve.
  if (ball.outline) return 0
  for (const { part: id, corner, speed } of ball.hopsOff) {
    if (id < 0 || speed === 0 || world.parts[id]!.mover >= 0) continue
    copySurface(surface, kept)
    gapToPart(world, world.parts[id]!, ball, corner)
    const { nx: ax, ny: ay, nz: az } = surface
    copySurface(kept, surface)
    const away = clamp(dot(ball.vx, ball.vy, ball.vz, ax, ay, az), -speed, speed)
    const part = -away * dot(ax, ay, az, nx, ny, nz)
    toward += part
    if (away > 0 && part > 0) across.speed += part
  }
  return Math.max(0, toward)
}

/** Takes the direction from `surface`. */
export function rememberHop(ball: Ball, partId: number, corner: number, speed: number): void {
  const { hopsOff } = ball
  let place: Hop | undefined
  let free = -1
  let isAny = false
  for (let i = 0; i < hopsOff.length; i++) {
    const hop = hopsOff[i]!
    if (hop.part === partId && hop.corner === corner) {
      place = hop
      isAny = true
      break
    }
    if (hop.part < 0) free = i
    else isAny = true
  }
  // After a bounce, also a 0 counts, or the ball would seem to come from the curve before.
  if (speed === 0 && !isAny) return
  if (!place) {
    // At the end, or a loaded game, which has no free places, would hold them in another order.
    place = free < 0 ? new Hop() : hopsOff.splice(free, 1)[0]!
    hopsOff.push(place)
  }
  const { nx, ny, nz } = surface
  place.part = partId
  place.corner = corner
  place.speed = speed
  place.age = 0
  place.nx = nx
  place.ny = ny
  place.nz = nz
}

/** Without `isGone`, all of them. */
export function forgetHops(ball: Ball, isGone?: (part: number) => boolean): void {
  for (const hop of ball.hopsOff) if (!isGone || isGone(hop.part)) hop.part = -1
}

/**
 * At the start of a step. A hop takes half a step at most, see LONGEST_BEND_TIME, so it goes over the start of one step and never of two. Then the ball
 * has left the curve, wherever it is: beyond an open end, a distance says nothing. A ball that remembered such a hop would take the pull
 * of gravity toward another wall for the end of it, get it back as speed along that wall, and stand still there or creep up.
 */
export function forgetEndedHops(ball: Ball): void {
  for (const hop of ball.hopsOff) if (++hop.age > 1) hop.part = -1
}
