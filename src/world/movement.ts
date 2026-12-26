// Turns the motion of a solid into a mover of the solver, and `q` (degrees, mm) into its position (radians, meters) and back.
import type { Motion, Sensor, Solid } from '../base/api.ts'
import type { Mm, Speed, XY, XYZ } from '../base/units.ts'
import { cos, sin, RADIANS } from '../base/math.ts'
import { EARTH } from '../base/slope.ts'
import { barsOf, heightsOf, trianglesOf } from './geometry.ts'
import type { Axes } from './shapes.ts'
import { pointsOf } from './pieces.ts'
import { FAR } from '../solver/constants.ts'
import { Mover, type Part, type Side } from '../solver/world.ts'
import { awayFrom, cross, dot, lengthOf, plus, times, turned, unit } from '../base/vectors.ts'

const M = 0.001
export const UP: XYZ = [0, 0, 1]
const DOWN: XYZ = [0, 0, -1]
/** Mass of a steel ball in kg. `tipMass` counts in balls. */
export const BALL_KG = 0.08

export interface Movement {
  readonly mover: Mover
  readonly axes: Axes
  /** Size of one unit of `q` in the solver. Below 0 if the solver counts the other way around. */
  readonly scale: number
  /** How far its fastest point moves in meters when the position of the mover changes by 1. */
  readonly lever: number
}

/** A chosen number for a flipper: it feels as heavy as a fifth of a ball. */
const TIP_MASS = 0.2
/** A coil that is off lets a flipper fall back more slowly than it goes up. This share of `up` is chosen. */
const BACK = 0.5

/** What the game or a coil moves. Things that are pushed are no movers, see pushed.ts. */
export function movementOf(solid: Solid | Sensor, motion: Exclude<Motion, { is: 'pushed' }>, fastest: Speed): Movement {
  if (motion.is === 'slide') {
    const x = motion.along
    return driven('slide', axesOf([0, 0, 0], x, unit(cross(x, sideOf(x)))), M, 1)
  }
  if (motion.is === 'carried') {
    const { at } = motion
    return driven('turn', axesOf(at, [1, 0, 0], UP), RADIANS, farEndOf(solid, at, UP) * M)
  }
  const axis = motion.axis ?? UP
  const lever = farEndOf(solid, motion.at, axis) * M
  if (motion.is === 'turn') return driven('turn', axesOf(motion.at, unit(cross(sideOf(axis), axis)), axis), RADIANS, lever)

  // The solver wants the end position above the rest position. Otherwise its axis points the other way.
  const { stops: [rest, end] = [0, 0], tipBrake = 0, hang = 0 } = motion
  const way = end < rest ? -1 : 1
  const z = times(axis, way)
  const movement = driven('turn', axesOf(motion.at, unit(cross(sideOf(z), z)), z), way * RADIANS, lever)
  const { mover } = movement
  const { tipSpeed, tipMass = TIP_MASS } = motion
  const inertia = tipMass * BALL_KG * lever * lever
  const angle = Math.abs(end - rest) * RADIANS
  /** An even push, so that the far end has this speed at the stop. */
  const push = (tip: Speed): number => {
    const turning = tip / lever
    return (inertia * (turning * turning)) / (2 * angle)
  }
  mover.drivenByCode = false
  mover.position = rest * way * RADIANS
  // Without stops, it turns round and round.
  if (motion.stops) {
    mover.low = mover.position
    mover.high = end * way * RADIANS
  }
  mover.isFree = tipBrake > 0 || hang > 0
  mover.brake = (tipBrake * EARTH) / lever
  const [sideX, sideY] = [movement.axes.x, movement.axes.y].map((side) => dot(side, DOWN)) as [number, number]
  // At 0, its weight is as far down as its axis lets it.
  const share = hang > 0 ? hang / lever / lengthOf([sideX, sideY, 0]) : 0
  mover.hangX = sideX * share
  mover.hangY = sideY * share
  mover.inverseInertia = 1 / inertia
  mover.pushOn = tipSpeed ? push(tipSpeed.up) : 0
  mover.pushOff = tipSpeed ? -push(tipSpeed.down ?? tipSpeed.up * BACK) : 0
  // A ball may push it faster than its coil can.
  mover.maxSpeed = fastest / lever
  return movement
}

function driven(kind: 'turn' | 'slide', axes: Axes, scale: number, lever: number): Movement {
  const mover = new Mover()
  const [ox, oy, oz] = times(axes.at, M)
  const {
    x: [xx, xy, xz],
    y: [yx, yy, yz],
    z: [zx, zy, zz],
  } = axes
  Object.assign(mover, { kind, drivenByCode: true, low: -FAR, high: FAR, ox, oy, oz, xx, xy, xz, yx, yy, yz, zx, zy, zz })
  return { mover, axes, scale, lever }
}

const axesOf = (at: XYZ, x: XYZ, z: XYZ): Axes => ({ at, x, y: cross(z, x), z })

/** Any direction that is clearly not `v`. */
const sideOf = (v: XYZ): XYZ => (Math.abs(v[2]) > 0.9 ? [0, 1, 0] : UP)

/** Where a point of the world is for a solid that stands at q, seen from its place at q = 0. `middle` is where a 'carried' or 'pushed' one is. */
export function seenBy(motion: Motion | undefined, point: XYZ, q: number, middle: XY): XYZ {
  if (motion?.is === 'carried') {
    const [x, y] = motion.at
    return turned([point[0] - middle[0] + x, point[1] - middle[1] + y, point[2]], motion.at, UP, -q)
  }
  if (motion?.is === 'pushed') return [point[0] - middle[0] + motion.at[0], point[1] - middle[1] + motion.at[1], point[2]]
  if (!motion || q === 0) return point
  return motion.is === 'slide' ? plus(point, motion.along, -q) : turned(point, motion.at, motion.axis ?? UP, -q)
}

/** Largest distance of the surface from the axis. There, a ball feels `tipSpeed` and `tipMass`. */
function farEndOf(solid: Solid | Sensor, at: XYZ, axis: XYZ): Mm {
  const far = (point: XYZ): Mm => awayFrom(point, at, axis)
  const upright = axis[0] === 0 && axis[1] === 0
  const round = (x: Mm, y: Mm, r: Mm, heights: readonly Mm[]): Mm => {
    if (upright) return far([x, y, 0]) + r
    const rim = Array.from({ length: 64 }, (_, i): XY => [x + r * cos(i * 5.625), y + r * sin(i * 5.625)])
    return Math.max(...heights.flatMap((z) => rim.map((point) => far([...point, z]))))
  }
  const farthest = solid.shapes.map((shape) => {
    if (shape.is === 'road' && shape.pieces) return Math.max(...pointsOf(shape).map(far))
    if (shape.is === 'road' || shape.is === 'floor') return Math.max(...trianglesOf(shape).flat().map(far))
    const heights = heightsOf(shape)
    if (shape.is === 'wall' || shape.is === 'block')
      return Math.max(...barsOf(shape).flatMap(({ a, b, rA, rB }) => [round(...a, rA, heights), round(...b, rB, heights)]))
    const { at: middle, radius, start, sweep } = shape
    const r = shape.thick / 2
    const steps = 256
    const along = Array.from({ length: steps + 1 }, (_, i) => start + (sweep * i) / steps)
    return Math.max(...along.map((q) => round(middle[0] + radius * cos(q), middle[1] + radius * sin(q), r, heights)))
  })
  return Math.max(...farthest)
}

/** Chosen, in meters: more than rounding can move a corner. */
const SPARE = 1e-6

/** The box that its parts need, seen from above: the middle at position 0, from (ox, oy), and half of its sides. If it turns, for all positions. */
export function boxFromAbove(mover: Mover, parts: readonly Part[]): Partial<Mover> {
  const low = [FAR, FAR, FAR]
  const high = [-FAR, -FAR, -FAR]
  let around = 0
  for (const { minX, minY, minZ, maxX, maxY, maxZ } of parts) {
    ;[minX, minY, minZ].forEach((value, i) => (low[i] = Math.min(low[i]!, value)))
    ;[maxX, maxY, maxZ].forEach((value, i) => (high[i] = Math.max(high[i]!, value)))
    around = Math.max(around, lengthOf([Math.max(-minX, maxX), Math.max(-minY, maxY), 0]))
  }
  const own = low.map((value, i) => ({ middle: (value + high[i]!) / 2, half: (high[i]! - value) / 2 })) as [Side, Side, Side]
  const [x, y, z] = own
  /** Along a side of the world. (ofX, ofY, ofZ): how much the axes of the mover go along it. */
  const along = (ofX: number, ofY: number, ofZ: number): readonly [number, number] =>
    mover.kind === 'turn'
      ? [ofZ * z.middle, around * lengthOf([ofX, ofY, 0]) + Math.abs(ofZ) * z.half + SPARE]
      : [
          ofX * x.middle + ofY * y.middle + ofZ * z.middle,
          Math.abs(ofX) * x.half + Math.abs(ofY) * y.half + Math.abs(ofZ) * z.half + SPARE,
        ]
  const [midX, halfX] = along(mover.xx, mover.yx, mover.zx)
  const [midY, halfY] = along(mover.xy, mover.yy, mover.zy)
  return { midX, midY, halfX, halfY, own }
}
