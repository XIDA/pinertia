// Rough bounds of a solid for the judge (watch.ts), so that far solids need no exact distance.
import type { Motion, RoadPiece, Shape, Solid } from '../base/api.ts'
import type { XYZ } from '../base/units.ts'
import { FINEST_MOTOR_TICK } from '../solver/constants.ts'
import { sectionsOf } from './reference.ts'

type PieceRoad = Extract<Shape, { is: 'road'; pieces: readonly RoadPiece[] }>
type Wall = Extract<Shape, { is: 'wall' }>
type Hinge = Extract<Motion, { is: 'hinge' }>

/** Points around a road in pieces. A bend goes out of the box around them by less than 1 mm for each 100 mm of its radius. */
const around = (road: PieceRoad): XYZ[] =>
  sectionsOf(road).flatMap((section) => Array.from({ length: 33 }, (_, i) => section(i / 32)).flat())
const bulge = ({ pieces, side }: PieceRoad): number =>
  Math.max(...pieces.map((piece) => ('up' in piece ? (piece.radius + side) / 100 : 0)))

/** How far the surface moves for 1 mm or 1 degree, at most. */
export function reachOf({ motion, shapes }: Solid): number {
  if (!motion) return 0
  if (motion.is === 'slide' || motion.is === 'pushed') return 1
  const far = shapes.flatMap((shape) => {
    if (shape.is === 'arc')
      return [Math.hypot(shape.at[0] - motion.at[0], shape.at[1] - motion.at[1]) + shape.radius + shape.thick / 2]
    const points = shape.is === 'road' && shape.pieces ? around(shape) : shape.is === 'floor' ? shape.outline : shape.is === 'block' ? shape.corners : shape.path // prettier-ignore
    return points.map(([x, y]: readonly [number, number, number?]) => Math.hypot(x - motion.at[0], y - motion.at[1]) + 60)
  })
  return (Math.max(...far) * Math.PI) / 180
}

/**
 * A coil pushes a flipper evenly, but the solver does it in portions, one for each motor tick, while a ball lies on it, and a touch gives the ball the speed of the
 * middle of the portion. A ball that leaves in this portion went a little too fast or too slowly, and gets its true speed when the next one has passed
 * without a touch. This is the most that it can be for a ball with its middle there, in mm per second: half of a portion of an even push over the way
 * between both stops, at whose end the tip has its `tipSpeed`. Nearer to the axis it is less. And a ball that goes along a flipper that turns is pushed also
 * by the turning, with 2 * turning * speed, as the flipper sees that speed. `speed` is in mm per second, and `turning` in radians per second.
 */
export function portionOf({ motion, shapes }: Solid): (point: XYZ, speed: number, turning: number) => number {
  if (motion?.is !== 'hinge' || !motion.tipSpeed || !motion.stops) return () => 0
  const [x, y, z] = motion.at
  const [u, v, w] = motion.axis ?? [0, 0, 1]
  const fromAxis = ([px, py, pz]: XYZ): number => {
    const [a, b, c] = [px - x, py - y, pz - z]
    return Math.hypot(b * w - c * v, c * u - a * w, a * v - b * u)
  }
  // Its middle line, so that the tip is a little nearer and the push a little stronger than they are.
  const ends = shapes.flatMap((shape) => (shape.is === 'wall' ? shape.path.flatMap(([px, py]): XYZ[] => [[px, py, shape.bottom ?? 0], [px, py, shape.top]]) : [])) // prettier-ignore
  const far = Math.max(0, ...ends.map(fromAxis))
  const { up, down = 0 } = motion.tipSpeed
  const sweep = (Math.abs(motion.stops[1] - motion.stops[0]) * Math.PI) / 180
  const push = (Math.max(up, down) * 1000) ** 2 / (2 * sweep * far)
  return (point, speed, turning) => {
    const away = fromAxis(point)
    return FINEST_MOTOR_TICK * ((push * Math.min(1, away / far)) / 2 + turning * (speed + turning * away))
  }
}

/** Distance to a box around a still solid, or to a ball around a hinge. The real distance is never smaller. */
export function outsideOf({ shapes, motion }: Solid): (point: XYZ) => number {
  if (motion?.is === 'hinge') {
    const far = Math.max(...shapes.map((shape) => (shape.is === 'wall' ? reachFrom(motion, shape) : Infinity)))
    return ([x, y]) => Math.hypot(x - motion.at[0], y - motion.at[1]) - far
  }
  if (motion) return () => 0
  const [low, high]: [number[], number[]] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]] // prettier-ignore
  const add = (x: number, y: number, from: number, to: number, r: number): void =>
    [
      [x, x],
      [y, y],
      [from, to],
    ].forEach(([a, b], i) => {
      // prettier-ignore
      low[i] = Math.min(low[i]!, a! - (i < 2 ? r : 0))
      high[i] = Math.max(high[i]!, b! + (i < 2 ? r : 0))
    })
  for (const shape of shapes) {
    if (shape.is === 'arc') add(...shape.at, shape.bottom ?? 0, shape.top, shape.radius + shape.thick / 2)
    else if (shape.is === 'wall')
      for (const [x, y] of shape.path) add(x, y, shape.bottom ?? 0, shape.top, Math.max(shape.thick, shape.thickEnd ?? 0) / 2)
    else if (shape.is === 'floor') for (const [x, y, z = shape.z!] of shape.outline) add(x, y, z, z, 0)
    else if (shape.is === 'road' && shape.pieces)
      for (const [x, y, z] of around(shape)) add(x, y, z - bulge(shape), z + bulge(shape), bulge(shape))
    else if (shape.is === 'block') for (const [x, y] of shape.corners) add(x, y, shape.bottom ?? 0, shape.top, shape.round)
    // The edge of a sharp bend lies up to three half widths beside the path, and a steep road has walls up to twice as high.
    else for (const [x, y, z] of shape.path) add(x, y, z, z + 2 * shape.side, shape.width * 1.5)
  }
  return (point) => Math.hypot(...point.map((x, i) => Math.max(0, low[i]! - x, x - high[i]!)))
}

/** Seen from above. A hinge that leans may bring its height to the side. */
function reachFrom({ at: [x, y, z], axis }: Hinge, { path, thick, thickEnd = thick, bottom = 0, top }: Wall): number {
  const high = axis && Math.hypot(axis[0], axis[1]) > 0 ? Math.max(Math.abs(bottom - z), Math.abs(top - z)) : 0
  return Math.max(...path.map((point) => Math.hypot(point[0] - x, point[1] - y, high))) + Math.max(thick, thickEnd) / 2
}
