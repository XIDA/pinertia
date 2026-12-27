// When does a shape touch a part, a ball, or another shape? Like contact-time.ts, a step of the search never passes the contact.

import { TOUCH } from './constants.ts'
import { NO_CONTACT, pressLimitAt, timeToClose, timeToPart } from './contact-time.ts'
import { flight, search } from './flight.ts'
import { timeToCarried } from './contact-time-moving.ts'
import { angle, sinCos } from './math.ts'
import { bar, barNow, keepsWay, levelWith, pieceOfTriangle, staysLevel } from './obstacle.ts'
import { grownBy, nearest, toCorners, type Corners } from './outline.ts'
import { Ball, type Mover, type Part, type SolverWorld } from './world.ts'

/**
 * Two corners can touch one hollow curve at the same moment, so a contact also says which corner it is. MIDDLE: a side, or the only
 * corner. FIRST_END and the number below it: a round end of a bar that turns.
 */
export const found = { corner: -1 }
export const MIDDLE = -1
export const FIRST_END = -2

const ROUNDS = 100
const LEAST_WAY = 1e-6
const TINY_SPEED = 1e-9

/** Time until this shape touches the part, or NO_CONTACT. Sets `found`. It looks at the speed (vx, vy) of the shape. */
export function timeToPartFrom(world: SolverWorld, ball: Ball, part: Part, most: number): number {
  found.corner = MIDDLE
  const shape = ball.outline!
  const mover = part.mover < 0 ? null : world.movers[part.mover]!
  if (part.halfAngle > 0 || (mover && !staysLevel(mover))) return NO_CONTACT
  if (part.kind === 'cylinder') return timeToCurve(world, ball, part, mover, most)
  if (part.kind === 'triangle') {
    if (mover) return NO_CONTACT
    const grown = grownBy(shape, part, () => pieceOfTriangle(part, shape))
    return grown.xs.length ? timeToCorners(grown, shape.r, ball.x, ball.y, ball.vx, ball.vy, most, ball.pressLimit) : NO_CONTACT
  }
  if (part.kind !== 'flipper') return NO_CONTACT
  barNow(world, part)
  const level = levelWith(shape, bar.low, bar.high)
  if (Number.isNaN(level)) return NO_CONTACT
  if (keepsWay(world, part)) {
    const { wayX, wayY } = bar
    const speed = mover && !mover.waiting ? mover.speed : 0
    const vx = ball.vx - (mover ? speed * mover.xx : 0)
    const vy = ball.vy - (mover ? speed * mover.xy : 0)
    const grown = grownBy(shape, part, () => ({ xs: [0, wayX], ys: [0, wayY] }))
    return timeToCorners(grown, shape.r + part.radius, ball.x - bar.x, ball.y - bar.y, vx, vy, most, ball.pressLimit)
  }
  let best = timeOfCorners(world, ball, part, level, most)
  if (shape.xs.length === 1) return best
  for (let end = 0; end < 2; end++) {
    const reach = shape.r + (end ? part.tipRadius : part.radius)
    const time = timeOfCarried(ball, mover, bar.x + end * bar.wayX, bar.y + end * bar.wayY, reach, best < 0 ? most : best)
    if (time < 0 || (best >= 0 && time >= best)) continue
    best = time
    found.corner = FIRST_END - end
  }
  return best
}

/** Each corner is a small ball. The earliest one wins. */
function timeOfCorners(world: SolverWorld, ball: Ball, part: Part, level: number, most: number): number {
  const { xs, ys, r } = ball.outline!
  let best = NO_CONTACT
  for (let i = 0; i < xs.length; i++) {
    const time = timeOfCorner(world, ball, part, ball.x + xs[i]!, ball.y + ys[i]!, level, r, best < 0 ? most : best)
    if (time < 0 || (best >= 0 && time >= best)) continue
    best = time
    found.corner = i
  }
  return best
}

const corner = new Ball()

function timeOfCorner(
  world: SolverWorld,
  ball: Ball,
  part: Part,
  x: number,
  y: number,
  z: number,
  r: number,
  most: number,
): number {
  if (part.mover >= 0) {
    corner.x = x
    corner.y = y
    corner.z = z
    corner.vx = ball.vx
    corner.vy = ball.vy
    corner.radius = r
    corner.pressLimit = ball.pressLimit
    return timeToCarried(world, part, corner, most)
  }
  flight.x = x
  flight.y = y
  flight.z = z
  flight.vx = ball.vx
  flight.vy = ball.vy
  flight.vz = 0
  flight.radius = r
  flight.most = most
  flight.limit = ball.pressLimit
  return timeToPart(part)
}

/** Inside of a curve, only corners can touch it: the line of a side would leave the circle on both ends. Outside, the curve is a round post. */
function timeToCurve(world: SolverWorld, ball: Ball, part: Part, mover: Mover | null, most: number): number {
  const shape = ball.outline!
  let { ox: x, oy: y } = part
  let z = part.oz
  if (mover) {
    middleOf(mover, part)
    x = middle.x
    y = middle.y
    z = middle.z
  }
  const level = levelWith(shape, z + part.low, z + part.high)
  if (Number.isNaN(level)) return NO_CONTACT
  if (part.side !== 'outside') return timeOfCorners(world, ball, part, level, most)
  // A shape without its rounding that is nearer to the middle than the wall lies inside, and the inner side sees it.
  if (toCorners(shape, x - ball.x, y - ball.y) < part.radius) return NO_CONTACT
  const time = timeOfCarried(ball, mover, x, y, shape.r + part.radius, most)
  if (time < 0 || search.gaveUp) return time
  const turn = mover && mover.kind === 'turn' && !mover.waiting ? mover.speed * time : 0
  return isInSweep(part, mover, turn, -nearest.nx, -nearest.ny) ? time : NO_CONTACT
}

const middle = { x: 0, y: 0, z: 0 }

/** The place of a part on its mover, now. Sets `middle`. */
export function middleOf(m: Mover, { ox, oy, oz }: Part): typeof middle {
  let lx = ox
  let ly = oy
  if (m.kind === 'turn') {
    sinCos(m.position)
    lx = ox * angle.cos - oy * angle.sin
    ly = ox * angle.sin + oy * angle.cos
  } else lx += m.position
  middle.x = m.ox + m.xx * lx + m.yx * ly + m.zx * oz
  middle.y = m.oy + m.xy * lx + m.yy * ly + m.zy * oz
  middle.z = m.oz + m.xz * lx + m.yz * ly + m.zz * oz
  return middle
}

/** Does the arc have this direction, when its mover has turned by so much more? */
export function isInSweep(part: Part, mover: Mover | null, turn: number, x: number, y: number): boolean {
  if (!mover) return x * part.xx + y * part.xy >= part.cosHalfAngle
  let lx = mover.xx * x + mover.xy * y
  let ly = mover.yx * x + mover.yy * y
  // The third axis of a slide can lie flat, too. That of a turn is upright here.
  const lz = mover.zx * x + mover.zy * y
  if (mover.kind === 'turn') {
    sinCos(mover.position + turn)
    const { sin, cos } = angle
    const back = lx * cos + ly * sin
    ly = ly * cos - lx * sin
    lx = back
  }
  return lx * part.xx + ly * part.xy + lz * part.xz >= part.cosHalfAngle
}

/**
 * A round thing against the outline of the shape: the end of a bar, or the outer side of an arc. (x, y) is its middle, and it goes with its
 * mover on a line or around a circle. `reach` is its radius and the rounding of the shape together. Leaves `nearest` as seen from the shape.
 */
function timeOfCarried(ball: Ball, m: Mover | null, x: number, y: number, reach: number, most: number): number {
  const shape = ball.outline!
  const moves = m && !m.waiting ? 1 : 0
  const turning = m && m.kind === 'turn' ? m.zz * m.speed * moves : 0
  const sliding = m && m.kind === 'slide' ? m.speed * moves : 0
  const vx = ball.vx - (m ? (m.middleVx + sliding * m.xx) * moves : 0)
  const vy = ball.vy - (m ? (m.middleVy + sliding * m.xy) * moves : 0)
  const aroundX = m && turning ? m.ox : x
  const aroundY = m && turning ? m.oy : y
  const lx = x - aroundX
  const ly = y - aroundY
  const far = Math.sqrt(lx * lx + ly * ly)
  const bending = turning * turning * far
  const leastTime = LEAST_WAY / (Math.abs(turning) * far + Math.sqrt(vx * vx + vy * vy) + TINY_SPEED)
  let t = 0
  for (let round = 0; round < 2 * ROUNDS; round++) {
    sinCos(turning * t)
    const rx = lx * angle.cos - ly * angle.sin
    const ry = lx * angle.sin + ly * angle.cos
    const gap = toCorners(shape, aroundX + rx - ball.x - vx * t, aroundY + ry - ball.y - vy * t) - reach
    const v = (-turning * ry - vx) * nearest.nx + (turning * rx - vy) * nearest.ny
    const limit = pressLimitAt(gap, ball.pressLimit)
    if (gap <= TOUCH && v < -limit) return t
    if (bending === 0 && v >= -limit) return NO_CONTACT
    const room = gap > 0 ? gap : 0
    t += Math.max(bending === 0 ? room / -v : timeToClose(room, v, bending), leastTime)
    if (t > most) return NO_CONTACT
  }
  search.gaveUp = true
  return t
}

/** A point that flies straight on against corners that stand still. It touches them when it is `reach` away. */
function timeToCorners(
  corners: Corners,
  reach: number,
  x: number,
  y: number,
  vx: number,
  vy: number,
  most: number,
  limit: number,
): number {
  let t = 0
  for (let round = 0; round < ROUNDS; round++) {
    const gap = toCorners(corners, x + vx * t, y + vy * t) - reach
    const v = vx * nearest.nx + vy * nearest.ny
    if (v >= -pressLimitAt(gap, limit)) return NO_CONTACT
    if (gap <= TOUCH) return t
    t += gap / -v
    if (t > most) return NO_CONTACT
  }
  search.gaveUp = true
  return t
}

/** Direction from the shape to the point. Set by toBody(). */
export const away = { nx: 0, ny: 0, nz: 0 }

/** Distance from the body of a shape to a point in space, below 0 inside. */
export function toBody(ball: Ball, x: number, y: number, z: number): number {
  const shape = ball.outline!
  const flat = toCorners(shape, x - ball.x, y - ball.y) - shape.r
  const over = z - shape.high
  const under = shape.low - z
  const beyond = over > under ? over : under
  const up = over > under ? 1 : -1
  if (flat > 0 && beyond > 0) {
    const d = Math.sqrt(flat * flat + beyond * beyond)
    away.nx = (nearest.nx * flat) / d
    away.ny = (nearest.ny * flat) / d
    away.nz = (up * beyond) / d
    return d
  }
  const isBeside = flat >= beyond
  away.nx = isBeside ? nearest.nx : 0
  away.ny = isBeside ? nearest.ny : 0
  away.nz = isBeside ? 0 : up
  return isBeside ? flat : beyond
}

/** Time until two of them meet, at least one of them a shape. (vx, vy, vz) is the speed of `a`, seen from `b`. */
export function timeOfPair(a: Ball, b: Ball, vx: number, vy: number, vz: number, limit: number, most: number): number {
  if (!a.outline) return timeOfPair(b, a, -vx, -vy, -vz, limit, most)
  const x = a.x - b.x
  const y = a.y - b.y
  const far = a.radius + b.radius + (Math.abs(vx) + Math.abs(vy)) * most
  if (x * x + y * y > far * far) return NO_CONTACT
  const [shape, other] = [a.outline, b.outline]
  if (other) {
    if (Number.isNaN(levelWith(shape, other.low, other.high))) return NO_CONTACT
    return timeToCorners(
      grownBy(shape, other.grown, () => other),
      shape.r + other.r,
      x,
      y,
      vx,
      vy,
      most,
      limit,
    )
  }
  let t = 0
  for (let round = 0; round < ROUNDS; round++) {
    const gap = toBody(a, b.x - vx * t, b.y - vy * t, b.z - vz * t) - b.radius
    const v = -(vx * away.nx + vy * away.ny + vz * away.nz)
    if (v >= -pressLimitAt(gap, limit)) return NO_CONTACT
    if (gap <= TOUCH) return t
    t += gap / -v
    if (t > most) return NO_CONTACT
  }
  search.gaveUp = true
  return t
}
