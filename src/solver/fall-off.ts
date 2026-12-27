// A ball rolled off the edge of something. When was that, and how fast does it fall now?

import { stops } from './ask-game.ts'
import { FAR, REMEMBER } from './constants.ts'
import { gapOfPart, gapToBall, isFar } from './contacts.ts'
import { bendingFromTurn } from './curve.ts'
import { findPartsAround } from './grid.ts'
import { dot, lengthOf } from './math.ts'
import { gapNow, lever, leverAt, seenFromPoint, seenSpeed, turnToAxis, turnToTip } from './moving.ts'
import type { Outline } from './outline.ts'
import { surface } from './shapes.ts'
import type { Ball, Contact, Part, SolverWorld } from './world.ts'

/** Up to this speed away from a side, in m/s, a ball rolls on it. A hop at a seam is no more. */
const NO_JUMP = 1e-4
/** Chosen: what lies so nearly across does not hold a ball that falls off a side, such as the table under one that leaves a wall, or the ball that fell just before. */
const ACROSS = 0.05
/** Chosen: just behind the edge, a ball has fallen by less than a tenth of its radius. One that is lower hits the edge from beside it. */
const STILL_ABOVE = 0.9
/** The cosine of the angle between two parts that lie in one line, up to rounding. */
const STRAIGHT = 1 - 1e-9

/** The direction away from the side on which the ball rolled. */
const side = { x: 0, y: 0, z: 0 }
/** From the place where this side ends, or from the middle of its round end, to the middle of the ball. */
const from = { x: 0, y: 0, z: 0 }

/**
 * Until the end of the step, the solver took the ball as if it still lay on the side: at the start of the step, that takes the push of gravity away, and
 * the other half comes at the start of the next one. So the fall would begin half a step after its true start, or before it, wherever in the step the
 * edge was. Now the ball gets the speed of a fall that began at the edge. Call it just after gapOfPart() or gapToBall(), with that gap. isOld: did it lie there
 * at the start of the step?
 */
export function fallOff(world: SolverWorld, contact: Contact, gap: number, isOld: boolean): void {
  const first = world.balls[contact.ball]!
  const other = contact.other < 0 ? null : world.balls[contact.other]!
  const id = first.outline ? contact.other : contact.ball
  const ball = first.outline ? other : first
  const shape = first.outline ? first : other
  // Off another ball, it goes without an edge.
  if (!ball || !ball.active || ball.held || ball.outline || (shape && !shape.outline)) return
  if (ball.ax === 0 && ball.ay === 0 && ball.az === 0) return
  let { vx, vy, vz } = ball
  const part = shape ? null : world.parts[contact.part]!
  const mover = part && part.mover >= 0 ? world.movers[part.mover]! : null
  if (shape) {
    vx -= shape.vx
    vy -= shape.vy
    vz -= shape.vz
    if (!lookFromShape(ball, shape, shape.outline!, vx, vy)) return
  } else {
    const { kind, zx, zy, zz } = part!
    // Nearly each bounce off a floor ends here, before anything has to be measured: what lies above it goes up, and what lies below it goes down.
    if (kind === 'triangle' && !mover) {
      const out = dot(vx, vy, vz, zx, zy, zz)
      if (Math.abs(out) > NO_JUMP && out * dot(ball.ax, ball.ay, ball.az, zx, zy, zz) < 0) return
    }
    if (mover) {
      // A motor or a ball can change its speed at any moment, and nobody knows it at the edge. There, an error would be much larger than a lump of gravity.
      if (!mover.drivenByCode && !mover.atStop) return
      leverAt(mover, ball.x, ball.y, ball.z)
      seenFromPoint(mover, lever.x, lever.y, lever.z, vx, vy, vz)
      vx = seenSpeed.x
      vy = seenSpeed.y
      vz = seenSpeed.z
    }
    // Now it goes through.
    if (gap === FAR && !stops(ball, part!)) return
    if (kind === 'cylinder') {
      // It only hops along the arc.
      if (gap < FAR) return
      lookFromArc(world, part!, gapNow(world, part!, ball.x, ball.y, ball.z, 0))
    } else if (kind === 'triangle' || kind === 'flipper') {
      const last = gap < FAR ? part! : findLast(world, ball, part!)
      lookFromSide(world, last, gap < FAR ? gap + ball.radius : gapNow(world, last, ball.x, ball.y, ball.z, 0))
    } else return
  }
  const { x: nx, y: ny, z: nz } = side
  const above = dot(from.x, from.y, from.z, nx, ny, nz)
  if (above < STILL_ABOVE * ball.radius) return
  // From the edge to the ball, along the side.
  const x = from.x - above * nx
  const y = from.y - above * ny
  const z = from.z - above * nz
  const past = lengthOf(x, y, z)
  const speed = past > 1e-9 ? dot(vx, vy, vz, x, y, z) / past : 0
  if (speed <= 0 || past > 2 * speed * world.stepLength) return
  const pull = dot(ball.ax, ball.ay, ball.az, nx, ny, nz)
  // A slower ball rolls around the edge.
  if (speed * speed < -pull * above) return
  let falls = pull
  if (mover && mover.kind === 'turn') {
    surface.nx = nx
    surface.ny = ny
    surface.nz = nz
    falls -= bendingFromTurn(mover, ball)
  }
  const isArc = part?.kind === 'cylinder'
  // From a straight side that does not press on it, a ball goes without an edge.
  if (!isArc && falls >= 0) return
  // In one step, the side bends away from the way of the ball by so much speed.
  const bends = (Math.abs(falls - pull) + (isArc ? (speed * speed) / Math.abs(part.radius - above) : 0)) * world.stepLength
  const out = dot(vx, vy, vz, nx, ny, nz)
  // Something threw it up.
  if (out > NO_JUMP + bends) return
  // It fell on the edge from above. Only a ball that lay on the side before could have begun to roll around the edge.
  const around = isOld ? speed * Math.sqrt((2 * REMEMBER) / above) - 2 * Math.min(pull, 0) * world.stepLength : NO_JUMP
  if (out < -around - bends) return
  // Along a bend, it goes in hops, and is that far away from what it follows next.
  if (isHeld(world, id, REMEMBER + bends * world.stepLength, vx, vy, vz)) return
  const more = falls * (past / speed) - pull * ball.owed - out
  ball.vx += more * nx
  ball.vy += more * ny
  ball.vz += more * nz
}

/** Where this part ends, a neighbor goes on. If that one goes on straight, the ball may have rolled over it, too, and off its edge, all in this step. */
function findLast(world: SolverWorld, ball: Ball, part: Part): Part {
  let least = gapNow(world, part, ball.x, ball.y, ball.z, 0)
  const { nx, ny, nz } = surface
  let last = part
  const isFlat = part.kind === 'triangle'
  findPartsAround(world, ball, least)
  for (const id of part.mover < 0 ? ball.near : world.movers[part.mover]!.parts) {
    const other = world.parts[id]!
    if (other.kind !== part.kind || (part.mover < 0 && isFar(ball, other, least)) || !stops(ball, other)) continue
    const along = isFlat
      ? dot(part.zx, part.zy, part.zz, other.zx, other.zy, other.zz)
      : dot(part.xx, part.xy, part.xz, other.xx, other.xy, other.xz)
    if (Math.abs(along) < STRAIGHT) continue
    const far = gapNow(world, other, ball.x, ball.y, ball.z, 0)
    // Not the other side of a lane.
    if (far >= least || !surface.onPart || dot(nx, ny, nz, surface.nx, surface.ny, surface.nz) <= 0) continue
    least = far
    last = other
  }
  return last
}

function setFrom(far: number): void {
  from.x = far * surface.nx
  from.y = far * surface.ny
  from.z = far * surface.nz
}

/** Off the straight side of a wall over its round end, or off a face over its edge. `far`: from there to the middle of the ball. */
function lookFromSide(world: SolverWorld, part: Part, far: number): void {
  if (part.kind === 'triangle' || surface.bend === 0) {
    setFrom(far)
    turnToAxis(world, part)
    side.x = surface.nx
    side.y = surface.ny
    side.z = surface.nz
    return
  }
  setFrom(1 / surface.bend)
  const { nx, ny, nz } = surface
  turnToLength(world, part)
  const along = dot(nx, ny, nz, surface.nx, surface.ny, surface.nz)
  const x = nx - along * surface.nx
  const y = ny - along * surface.ny
  const z = nz - along * surface.nz
  const across = Math.max(lengthOf(x, y, z), 1e-12)
  // The side is tilted, because one end can be thinner than the other.
  const tilt = !part.length ? 0 : (part.radius - part.tipRadius) / part.length
  const straight = Math.sqrt(1 - tilt * tilt)
  side.x = tilt * surface.nx + (straight * x) / across
  side.y = tilt * surface.ny + (straight * y) / across
  side.z = tilt * surface.nz + (straight * z) / across
}

/** Sets the normal in `surface` to the x axis of the part, as it is now. */
function turnToLength(world: SolverWorld, part: Part): void {
  if (part.mover >= 0) return turnToTip(world.movers[part.mover]!, part)
  surface.nx = part.xx
  surface.ny = part.xy
  surface.nz = part.xz
}

/** Over the end of an arc. `far`: from the wall to the middle of the ball. */
function lookFromArc(world: SolverWorld, part: Part, far: number): void {
  const out = part.side === 'hollow' ? -1 : 1
  setFrom(far)
  const { nx, ny, nz } = surface
  turnToLength(world, part)
  const along = out * dot(nx, ny, nz, surface.nx, surface.ny, surface.nz)
  const x = out * nx - along * surface.nx
  const y = out * ny - along * surface.ny
  const z = out * nz - along * surface.nz
  const across = Math.max(lengthOf(x, y, z), 1e-12)
  const cos = part.cosHalfAngle
  const sin = Math.sqrt(1 - cos * cos)
  side.x = cos * surface.nx + (sin * x) / across
  side.y = cos * surface.ny + (sin * y) / across
  side.z = cos * surface.nz + (sin * z) / across
  from.x += part.radius * (out * nx - side.x)
  from.y += part.radius * (out * ny - side.y)
  from.z += part.radius * (out * nz - side.z)
  side.x *= out
  side.y *= out
  side.z *= out
}

/** Over a corner of something that balls push. It rolled on the side along which it goes. */
function lookFromShape(ball: Ball, shape: Ball, { xs, ys, r }: Outline, vx: number, vy: number): boolean {
  const gap = gapToBall(ball, shape)
  setFrom(gap + ball.radius + r)
  // Its lid has no edge that a ball could go around.
  if (surface.nz !== 0) return false
  const cornerX = ball.x - shape.x - from.x
  const cornerY = ball.y - shape.y - from.y
  let least = Infinity
  for (let i = 0; i < xs.length; i++) {
    const next = i + 1 === xs.length ? 0 : i + 1
    const isAt = (corner: number): boolean => lengthOf(xs[corner]! - cornerX, ys[corner]! - cornerY, 0) < 1e-7
    if (!isAt(i) && !isAt(next)) continue
    const x = xs[next]! - xs[i]!
    const y = ys[next]! - ys[i]!
    const length = lengthOf(x, y, 0)
    const into = Math.abs(vx * y - vy * x) / length
    if (into >= least) continue
    least = into
    side.x = y / length
    side.y = -x / length
    side.z = 0
  }
  return least < Infinity
}

/** Most edges are only seams, and the ball rolls on. (vx, vy, vz): its speed, seen from the side. */
function isHeld(world: SolverWorld, ballId: number, room: number, vx: number, vy: number, vz: number): boolean {
  const ball = world.balls[ballId]!
  for (const contact of world.contacts) {
    if (contact.ball !== ballId && contact.other !== ballId) continue
    if (contact.part >= 0) {
      if (gapOfPart(world, ball, contact) < room && holds(world.parts[contact.part]!, vx, vy, vz)) return true
    } else if (
      gapToBall(ball, world.balls[contact.ball === ballId ? contact.other : contact.ball]!) < room &&
      holds(null, vx, vy, vz)
    )
      return true
  }
  const reach = ball.radius + room
  findPartsAround(world, ball, reach)
  for (const id of ball.near) {
    const part = world.parts[id]!
    if (isFar(ball, part, reach) || !stops(ball, part)) continue
    if (gapNow(world, part, ball.x, ball.y, ball.z, ball.radius) < room && surface.onPart && holds(part, vx, vy, vz)) return true
  }
  return false
}

/** Does what is that near, with its normal in `surface`, bear the ball? */
function holds(part: Part | null, vx: number, vy: number, vz: number): boolean {
  if (dot(surface.nx, surface.ny, surface.nz, side.x, side.y, side.z) <= ACROSS) return false
  // Behind the middle of a round end, it goes down. Each end of an arc has one as its own part.
  return !(part?.kind === 'flipper' && surface.bend > 0 && dot(surface.nx, surface.ny, surface.nz, vx, vy, vz) > 0)
}
