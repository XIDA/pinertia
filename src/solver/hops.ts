// Which curves does a ball follow at the moment, and with which speed did it hop off each of them? See curve.ts.
// A ball often touches something else between two hops: the table, the wall beside a road, or a second curve. So each curve has its own entry.

import { LONGEST_BEND_TIME } from './constants.ts'
import { dot } from './math.ts'
import { gapToPart } from './shape-touch.ts'
import { surface } from './shapes.ts'
import type { Ball, SolverWorld } from './world.ts'

/**
 * One curved part, the corner of a shape that follows it, and the outgoing speed of the last piece and its direction. Part -1: free for the next curve.
 * all: that speed together with what a bounce gave. The ball flies as high as this.
 */
export class Hop {
  part = -1
  corner = -1
  speed = 0
  all = 0
  nx = 0
  ny = 0
  nz = 0
}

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

/** Takes the direction from `surface`. */
export function rememberHop(ball: Ball, partId: number, corner: number, speed: number, all: number): void {
  let place: Hop | undefined
  let isAny = false
  for (const hop of ball.hopsOff) {
    if (hop.part === partId && hop.corner === corner) {
      place = hop
      isAny = true
      break
    }
    if (hop.part < 0) place = hop
    else isAny = true
  }
  // After a bounce, also a 0 counts, or the ball would seem to come from the curve before.
  if (speed === 0 && !isAny) return
  if (!place) ball.hopsOff.push((place = new Hop()))
  const { nx, ny, nz } = surface
  place.part = partId
  place.corner = corner
  place.speed = speed
  place.all = all
  place.nx = nx
  place.ny = ny
  place.nz = nz
}

/** Without `isGone`, all of them. */
export function forgetHops(ball: Ball, isGone?: (part: number) => boolean): void {
  for (const hop of ball.hopsOff) if (!isGone || isGone(hop.part)) hop.part = -1
}

/** At the start of a step. A piece of a curve cannot take the ball further off the wall than this. Beyond it, the ball flies freely. */
export function forgetEndedHops(world: SolverWorld, ball: Ball): void {
  for (const hop of ball.hopsOff) {
    if (hop.part < 0) continue
    const most = 0.5 * LONGEST_BEND_TIME * hop.all + 1e-5
    if (hop.speed === 0 || gapToPart(world, world.parts[hop.part]!, ball, hop.corner) > most) hop.part = -1
  }
}
