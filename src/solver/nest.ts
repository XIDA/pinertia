// A ball that is too large for a round hole lies on the whole rim at once, like an egg in its cup: a nest.
// The solver keeps one contact for each part. With a push to one side only, the ball would sink into the other side, or fall from
// side to side without end. The whole rim together can push in every direction of a cone. That is the same as a push along the axis
// of the hole with strong friction, but this "friction" holds the middle of the ball, so it does not spin it.

import { angle, dot, sinCos } from './math.ts'
import { lever, leverAt, turnToAxis } from './moving.ts'
import { surface } from './shapes.ts'
import type { Ball, Mover, Part, SolverWorld } from './world.ts'

/** A ball may come to rest when it is slower than its weight makes it in so many steps. */
const SLOW_STEPS = 2

/**
 * Result of findNest(). strength: of the friction, 0 where the contact is an ordinary one at the nearest place of the rim.
 * rests: the ball is slow, and its weight presses it into the hole. (vx, vy, vz): then the speed that it must lose.
 */
export const nest = { strength: 0, rests: false, vx: 0, vy: 0, vz: 0 }

/** Looks at the contact that `surface` describes. In a nest, turns the normal to the axis of the hole. */
export function findNest(world: SolverWorld, part: Part, ball: Ball): void {
  nest.strength = 0
  nest.rests = false
  if (surface.nest === 0) return
  const { nx, ny, nz } = surface
  turnToAxis(world, part)
  if (canRest(world, part, ball)) nest.rests = true
  else if (!surface.isWholeRim) {
    surface.nx = nx
    surface.ny = ny
    surface.nz = nz
    return
  }
  nest.strength = surface.nest
}

/** Now the normal in `surface` is the axis. */
function canRest(world: SolverWorld, part: Part, ball: Ball): boolean {
  const { ax, ay, az } = ball
  const { nx, ny, nz } = surface
  const pull = dot(ax, ay, az, ax, ay, az)
  const down = -dot(ax, ay, az, nx, ny, nz)
  const holds = surface.nest * down
  if (down <= 0 || pull - down * down > holds * holds) return false
  nest.vx = ball.vx
  nest.vy = ball.vy
  nest.vz = ball.vz
  if (part.mover >= 0 && !world.movers[part.mover]!.waiting) {
    speedToGoAlong(world.movers[part.mover]!, ball, world.stepLength - world.now)
    nest.vx -= goAlong.x
    nest.vy -= goAlong.y
    nest.vz -= goAlong.z
  }
  const slow = SLOW_STEPS * world.stepLength
  return dot(nest.vx, nest.vy, nest.vz, nest.vx, nest.vy, nest.vz) < pull * slow * slow
}

const goAlong = { x: 0, y: 0, z: 0 }

/**
 * The straight way of a ball that lies in a moving hole, and is at the same place of the hole again after this time.
 * With the speed of the hole now, a ball in a turning hole would leave the round way and touch the rim again and again.
 */
function speedToGoAlong(mover: Mover, ball: Ball, time: number): void {
  leverAt(mover, ball.x, ball.y, ball.z)
  const { x, y, z } = lever
  let straight = mover.speed
  let inward = 0
  const turn = mover.speed * time
  if (mover.kind === 'turn' && turn !== 0) {
    sinCos(turn)
    straight = angle.sin / time
    inward = (1 - angle.cos) / time
  }
  goAlong.x = straight * x + inward * (mover.zy * z - mover.zz * y) + mover.middleVx
  goAlong.y = straight * y + inward * (mover.zz * x - mover.zx * z) + mover.middleVy
  goAlong.z = straight * z + inward * (mover.zx * y - mover.zy * x)
}
