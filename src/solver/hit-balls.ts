// Two balls hit each other: bounce, friction, and spin. A held ball does not give way.

import { hopToward } from './hops.ts'
import { bouncedSpeed, correctionNow, restSpeedOf } from './impact.ts'
import { dot, lengthOf } from './math.ts'
import type { Ball, SolverWorld } from './world.ts'

/** Tells the game that two balls meet, if they do not only lie on each other. (nx, ny, nz) points from the second to the first. */
export function tellBallHit(world: SolverWorld, firstId: number, secondId: number, nx: number, ny: number, nz: number): void {
  const a = world.balls[firstId]!
  const b = world.balls[secondId]!
  const movesA = a.held ? 0 : 1
  const movesB = b.held ? 0 : 1
  const vn = dot(a.vx * movesA - b.vx * movesB, a.vy * movesA - b.vy * movesB, a.vz * movesA - b.vz * movesB, nx, ny, nz)
  if (vn >= 0) return
  const speed = -(vn + hopTogether(world, a, b, nx, ny, nz) + correctionNow(world, pullBetween(a, b, nx, ny, nz), 0))
  if (speed > restSpeedOf(world, pressedTogether(a, b, nx, ny, nz))) world.onBallHit(firstId, secondId, speed, nx, ny, nz)
}

/** So much of their speed toward each other is only a hop of one of them along a curve. */
const hopTogether = (world: SolverWorld, a: Ball, b: Ball, nx: number, ny: number, nz: number): number =>
  (a.held ? 0 : hopToward(world, a, nx, ny, nz)) + (b.held ? 0 : hopToward(world, b, -nx, -ny, -nz))

/** How strongly the two are pulled apart. A held one does not move, so what pulled it before does not count. */
export function pullBetween(a: Ball, b: Ball, nx: number, ny: number, nz: number): number {
  const movesA = a.held ? 0 : 1
  const movesB = b.held ? 0 : 1
  return dot(a.ax * movesA - b.ax * movesB, a.ay * movesA - b.ay * movesB, a.az * movesA - b.az * movesB, nx, ny, nz)
}

/**
 * How fast the push of a step presses two balls together. Not the difference of the two: the lower ball of a pile already lies on something,
 * so only the push of the upper one is left. In a corner, the walls can turn the whole push of a ball toward the other one.
 */
export function pressedTogether(a: Ball, b: Ball, nx: number, ny: number, nz: number): number {
  const first = a.held ? 0 : Math.max(0, -dot(a.pushedX, a.pushedY, a.pushedZ, nx, ny, nz))
  const second = b.held ? 0 : Math.max(0, dot(b.pushedX, b.pushedY, b.pushedZ, nx, ny, nz))
  const whole = Math.max(pushOn(a), pushOn(b))
  return Math.max(first + second, whole)
}

const pushOn = (ball: Ball): number => (ball.held ? 0 : lengthOf(ball.pushedX, ball.pushedY, ball.pushedZ))

export function hitBalls(world: SolverWorld, firstId: number, secondId: number): void {
  const a = world.balls[firstId]!
  const b = world.balls[secondId]!
  const massA = a.held ? 0 : a.inverseMass
  const massB = b.held ? 0 : b.inverseMass
  if (massA + massB === 0) return
  const inertiaA = a.held ? 0 : a.inverseInertia
  const inertiaB = b.held ? 0 : b.inverseInertia
  const movesA = a.held ? 0 : 1
  const movesB = b.held ? 0 : 1

  const dx = a.x - b.x
  const dy = a.y - b.y
  const dz = a.z - b.z
  const d = lengthOf(dx, dy, dz)
  const apart = d > 1e-14
  const nx = apart ? dx / d : 0
  const ny = apart ? dy / d : 0
  const nz = apart ? dz / d : 1
  const rx = a.vx * movesA - b.vx * movesB
  const ry = a.vy * movesA - b.vy * movesB
  const rz = a.vz * movesA - b.vz * movesB
  const vn = dot(rx, ry, rz, nx, ny, nz)
  if (vn >= 0) return

  const pull = pullBetween(a, b, nx, ny, nz)
  tellBallHit(world, firstId, secondId, nx, ny, nz)
  const restSpeed = restSpeedOf(world, pressedTogether(a, b, nx, ny, nz))
  const incoming = Math.min(0, vn + hopTogether(world, a, b, nx, ny, nz))
  const push =
    (bouncedSpeed(restSpeed, incoming, correctionNow(world, pull, 0), world.ballBounce, 0, a.bounce * b.bounce, 0) - vn) /
    (massA + massB)
  a.vx += push * massA * nx
  a.vy += push * massA * ny
  a.vz += push * massA * nz
  b.vx -= push * massB * nx
  b.vy -= push * massB * ny
  b.vz -= push * massB * nz

  // Both surfaces turn past each other.
  const reachA = movesA * a.radius
  const reachB = movesB * b.radius
  const wx = a.wx * reachA + b.wx * reachB
  const wy = a.wy * reachA + b.wy * reachB
  const wz = a.wz * reachA + b.wz * reachB
  let tx = rx - vn * nx - (wy * nz - wz * ny)
  let ty = ry - vn * ny - (wz * nx - wx * nz)
  let tz = rz - vn * nz - (wx * ny - wy * nx)
  const sliding = lengthOf(tx, ty, tz)
  if (sliding < 1e-12) return
  tx /= sliding
  ty /= sliding
  tz /= sliding
  const easiness = massA + massB + a.radius * a.radius * inertiaA + b.radius * b.radius * inertiaB
  const rubbing = Math.min(sliding / easiness, world.ballFriction * (a.grip * b.grip) * push)
  a.vx -= rubbing * massA * tx
  a.vy -= rubbing * massA * ty
  a.vz -= rubbing * massA * tz
  b.vx += rubbing * massB * tx
  b.vy += rubbing * massB * ty
  b.vz += rubbing * massB * tz
  const cx = ny * tz - nz * ty
  const cy = nz * tx - nx * tz
  const cz = nx * ty - ny * tx
  const twistA = rubbing * a.radius * inertiaA
  const twistB = rubbing * b.radius * inertiaB
  a.wx += twistA * cx
  a.wy += twistA * cy
  a.wz += twistA * cz
  b.wx += twistB * cx
  b.wy += twistB * cy
  b.wz += twistB * cz
}
