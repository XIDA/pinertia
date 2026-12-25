// A push at one contact of a joint solve: gives it to both sides, and tells how fast the two sides move past each other there.

import { heldOf } from './moving.ts'
import type { Ball, Contact, Mover, SolverWorld } from './world.ts'

/**
 * An impulse on a contact: `push` along the normal, (rubX, rubY, rubZ) along the surface. Shared, because V8 makes an object of almost
 * every fraction that is given to a function, and this runs many times in each step.
 */
export const impulse = { push: 0, rubX: 0, rubY: 0, rubZ: 0 }

/** Gives `impulse` to the ball. The other side gets the opposite. */
export function applyImpulse(world: SolverWorld, contact: Contact): void {
  const { nx, ny, nz } = contact
  const { push, rubX, rubY, rubZ } = impulse
  const x = push * nx + rubX
  const y = push * ny + rubY
  const z = push * nz + rubZ
  const spins = contact.nest > 0 ? 0 : 1
  const twistX = -spins * (ny * rubZ - nz * rubY)
  const twistY = -spins * (nz * rubX - nx * rubZ)
  const twistZ = -spins * (nx * rubY - ny * rubX)
  addImpulse(world.balls[contact.ball]!, x, y, z, twistX, twistY, twistZ)
  if (contact.other >= 0) {
    const other = world.balls[contact.other]!
    if (!other.held) addImpulse(other, -x, -y, -z, twistX, twistY, twistZ)
    return
  }
  const moverId = world.parts[contact.part]!.mover
  if (moverId < 0) return
  const mover = world.movers[moverId]!
  if (mover.waiting || mover.drivenByCode) return
  mover.solveTurn += x * contact.leverX + y * contact.leverY + z * contact.leverZ
  turnBySolve(mover)
}

/**
 * The speed of a mover from all pushes of this solve together, and never from the last one alone. A stop takes away what presses the part
 * into it. When a later round takes such a push back, the part must not get it as speed: a resting flipper would shoot balls away like that.
 */
function turnBySolve(mover: Mover): void {
  mover.speed = mover.speedBefore - mover.solveTurn * mover.inverseInertia
  mover.holdImpulse = mover.holdBefore
  if (mover.isFree) {
    // Which way does it turn with all pushes of this step? The bearing rubs against that.
    const pushed = mover.holdImpulse + mover.speed / mover.inverseInertia
    mover.holdImpulse = heldOf(mover, pushed)
    mover.speed = (pushed - mover.holdImpulse) * mover.inverseInertia
  } else if ((mover.position >= mover.high && mover.speed > 0) || (mover.position <= mover.low && mover.speed < 0)) {
    mover.speed = 0
  } else if (mover.atStop && mover.holdImpulse > 0 && mover.on === mover.speed < 0) {
    // The motor presses the part against its stop. The ball must first overcome that, also if another one just knocked it away from there.
    const resisting = Math.min(Math.abs(mover.speed) / mover.inverseInertia, mover.holdImpulse)
    mover.holdImpulse -= resisting
    mover.speed += (mover.on ? resisting : -resisting) * mover.inverseInertia
  }
}

function addImpulse(ball: Ball, x: number, y: number, z: number, twistX: number, twistY: number, twistZ: number): void {
  ball.vx += x * ball.inverseMass
  ball.vy += y * ball.inverseMass
  if (!ball.outline) ball.vz += z * ball.inverseMass
  ball.wx += twistX * ball.radius * ball.inverseInertia
  ball.wy += twistY * ball.radius * ball.inverseInertia
  ball.wz += twistZ * ball.radius * ball.inverseInertia
}

/** Result of speedAtTouch(). */
export const touchSpeed = { x: 0, y: 0, z: 0 }

/** The speed of the ball at the place that touches, with its spin, seen from the other side of the contact. */
export function speedAtTouch(world: SolverWorld, contact: Contact): void {
  const { nx, ny, nz } = contact
  const { vx, vy, vz, wx, wy, wz, radius: size } = world.balls[contact.ball]!
  // In a nest, the push acts at the middle of the ball.
  const radius = contact.nest > 0 ? 0 : size
  let x = vx - (wy * nz - wz * ny) * radius
  let y = vy - (wz * nx - wx * nz) * radius
  let z = vz - (wx * ny - wy * nx) * radius
  if (contact.other >= 0) {
    const other = world.balls[contact.other]!
    if (!other.held) {
      x -= other.vx + (other.wy * nz - other.wz * ny) * other.radius
      y -= other.vy + (other.wz * nx - other.wx * nz) * other.radius
      z -= other.vz + (other.wx * ny - other.wy * nx) * other.radius
    }
  } else {
    const { mover: id } = world.parts[contact.part]!
    if (id >= 0 && !world.movers[id]!.waiting) {
      const mover = world.movers[id]!
      x -= mover.speed * contact.leverX + mover.middleVx
      y -= mover.speed * contact.leverY + mover.middleVy
      z -= mover.speed * contact.leverZ
    }
  }
  touchSpeed.x = x
  touchSpeed.y = y
  touchSpeed.z = z
}
