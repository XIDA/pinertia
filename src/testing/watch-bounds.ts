// Rough bounds of a solid for the judge (watch.ts), so that far solids need no exact distance.
import type { Shape, Solid } from '../base/api.ts'
import type { XYZ } from '../base/units.ts'

/** How far the surface moves for 1 mm or 1 degree, at most. */
export function reachOf({ motion, shapes }: Solid): number {
  if (!motion) return 0
  if (motion.is === 'slide' || motion.is === 'pushed') return 1
  const far = shapes.flatMap((shape) => {
    if (shape.is === 'arc')
      return [Math.hypot(shape.at[0] - motion.at[0], shape.at[1] - motion.at[1]) + shape.radius + shape.thick / 2]
    const points = shape.is === 'floor' ? shape.outline : shape.is === 'block' ? shape.corners : shape.path
    return points.map(([x, y]) => Math.hypot(x - motion.at[0], y - motion.at[1]) + 60)
  })
  return (Math.max(...far) * Math.PI) / 180
}

/** Distance to a box around a still solid, or to a ball around a hinge. The real distance is never smaller. */
export function outsideOf({ shapes, motion }: Solid): (point: XYZ) => number {
  if (motion?.is === 'hinge') {
    const far = Math.max(...shapes.map((shape) => (shape.is === 'wall' ? reachFrom(motion.at, shape) : Infinity)))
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
    else if (shape.is === 'floor') for (const [x, y] of shape.outline) add(x, y, shape.z, shape.z, 0)
    else if (shape.is === 'block') for (const [x, y] of shape.corners) add(x, y, shape.bottom ?? 0, shape.top, shape.round)
    // The edge of a sharp bend lies up to three half widths beside the path.
    else for (const [x, y, z] of shape.path) add(x, y, z, z + shape.side, shape.width * 1.5)
  }
  return (point) => Math.hypot(...point.map((x, i) => Math.max(0, low[i]! - x, x - high[i]!)))
}

/** Also right for a hinge that leans, because it counts the height. */
const reachFrom = ([x, y, z]: XYZ, { path, thick, bottom = 0, top }: Extract<Shape, { is: 'wall' }>): number =>
  Math.max(...path.map((point) => Math.hypot(point[0] - x, point[1] - y, Math.max(Math.abs(bottom - z), Math.abs(top - z))))) +
  thick / 2
