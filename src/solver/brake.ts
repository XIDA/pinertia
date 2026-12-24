// The loss while rolling: cloth and grass hold a ball back that rolls or spins on them. Without it, a ball on a level floor rolls for ever.
// The surface pushes with `push`, and its brake can turn the ball back with at most 7/5 x brake x push x radius. It never turns a ball around.

import { dot, lengthOf } from './math.ts'
import { surface } from './shapes.ts'
import type { Ball, Contact, Ground, Part } from './world.ts'

/**
 * A rolling ball turns, too, so 2/7 of what the brake takes comes from its spin. A `brake` says how much slower the ball gets, so the brake
 * must turn it back 7/5 as hard.
 */
const TURNS_TOO = 7 / 5

/** How hard the ground under the ball turns it back, as a share of its push. The friction must slow the ball together with its spin, so without grip nothing does. */
export function brakeUnder(ball: Ball, part: Part): number {
  return TURNS_TOO * Math.min((groundUnder(ball, part) ?? part).brake, part.friction * ball.grip)
}

/** The ground that was put first counts. */
function groundUnder(ball: Ball, part: Part): Ground | null {
  for (const ground of part.grounds) if (isOn(ground, ball.x, ball.y)) return ground
  return null
}

/** Is the point on the same side of all edges? */
function isOn({ corners }: Ground, x: number, y: number): boolean {
  let side = 0
  for (let i = 0; i < corners.length; i += 2) {
    const next = (i + 2) % corners.length
    const ax = corners[i]!
    const ay = corners[i + 1]!
    const turn = (corners[next]! - ax) * (y - ay) - (corners[next + 1]! - ay) * (x - ax)
    if (turn * side < 0) return false
    if (turn !== 0) side = turn
  }
  return true
}

/** Ball on one surface, right after the friction: it rolls and goes on rolling, only slower. most: brakeUnder() x push. grip: friction that is left. */
export function brakeRolling(ball: Ball, most: number, grip: number): void {
  const { nx, ny, nz } = surface
  const { radius, inverseMass, inverseInertia } = ball
  const spin = dot(ball.wx, ball.wy, ball.wz, nx, ny, nz)
  const onSpot = spin * shareLost(Math.abs(spin), most * radius * inverseInertia)
  const wx = ball.wx - spin * nx
  const wy = ball.wy - spin * ny
  const wz = ball.wz - spin * nz
  const rolling = lengthOf(wx, wy, wz) * radius
  const heavy = radius * radius * inverseInertia
  // The friction must slow the ball together with its spin, so the brake is never stronger than the friction.
  const slower = Math.min((most * inverseMass * heavy) / (inverseMass + heavy), grip * inverseMass)
  const share = shareLost(rolling, slower)
  ball.vx -= share * radius * (wy * nz - wz * ny)
  ball.vy -= share * radius * (wz * nx - wx * nz)
  ball.vz -= share * radius * (wx * ny - wy * nx)
  ball.wx -= share * wx + onSpot * nx
  ball.wy -= share * wy + onSpot * ny
  ball.wz -= share * wz + onSpot * nz
}

const shareLost = (speed: number, most: number): number => (speed > most ? most / speed : 1)

/**
 * A ball that turns on the spot turns slower, and never the other way. brake: what brakeUnder() already did in this push.
 * The touch is small, so no surface can hold the turn harder than its friction could.
 */
export function brakeSpin(ball: Ball, part: Part, nx: number, ny: number, nz: number, push: number, brake: number): void {
  const spin = dot(ball.wx, ball.wy, ball.wz, nx, ny, nz)
  if (spin === 0) return
  const most =
    (TURNS_TOO * Math.min(groundUnder(ball, part)?.spinBrake ?? part.spinBrake, part.friction * ball.grip) - brake) * push
  if (most <= 0) return
  const lost = spin * shareLost(Math.abs(spin), most * ball.radius * ball.inverseInertia)
  ball.wx -= lost * nx
  ball.wy -= lost * ny
  ball.wz -= lost * nz
}

/** One round of a joint solve. The sum of all rounds stays below `most`, as for the friction. Returns the change of the speed. */
export function brakeInSolve(ball: Ball, contact: Contact, most: number): number {
  const { nx, ny, nz } = contact
  const easiness = ball.radius * ball.inverseInertia
  let x = contact.turnX - ball.wx / easiness
  let y = contact.turnY - ball.wy / easiness
  let z = contact.turnZ - ball.wz / easiness
  const spin = dot(x, y, z, nx, ny, nz)
  x -= spin * nx
  y -= spin * ny
  z -= spin * nz
  const rolling = lengthOf(x, y, z)
  const share = rolling > most ? most / rolling : 1
  const onSpot = Math.max(-most, Math.min(most, spin))
  x = x * share + onSpot * nx
  y = y * share + onSpot * ny
  z = z * share + onSpot * nz
  const change = lengthOf(x - contact.turnX, y - contact.turnY, z - contact.turnZ) * easiness
  turnTo(ball, contact, x, y, z)
  return change * ball.radius
}

/** Sets the sum of all rounds, and gives the ball what is new. */
export function turnTo(ball: Ball, contact: Contact, x: number, y: number, z: number): void {
  const easiness = ball.radius * ball.inverseInertia
  ball.wx += (x - contact.turnX) * easiness
  ball.wy += (y - contact.turnY) * easiness
  ball.wz += (z - contact.turnZ) * easiness
  contact.turnX = x
  contact.turnY = y
  contact.turnZ = z
}
