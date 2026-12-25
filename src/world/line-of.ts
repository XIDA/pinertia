// The finished line of a road, for everybody who draws it or goes on where it ends. So nobody has to build the engine's geometry again.
import type { Road, RoadPoint } from '../base/api.ts'
import type { Degrees, Mm } from '../base/units.ts'
import { distance, RADIANS } from '../base/math.ts'
import { no } from '../base/errors.ts'
import { angleOf } from '../solver/math.ts'
import { checkRoad } from './check.ts'
import { risesOf, roadEdges, type PathRoad } from './geometry.ts'
import { awayAt, FINE, leftOf, stopsOf, wayAt } from './pieces.ts'

/** Chosen, in mm. Less gives only more points, in the end more than the memory holds. */
const LEAST_OFF: Mm = 1e-4

/**
 * The finished line of a road, which only a 3D world has, to draw it or to go on where it ends: points along the middle of its floor, from its start to its end. Straight lines between them, also between the edges and between the upper
 * ends of the walls, are nowhere farther than `off` from the road on which the balls roll. The last point is where the next road starts.
 */
export function lineOf(road: Road, off: Mm = FINE): RoadPoint[] {
  if (road?.is !== 'road') no('bad-input', 'lineOf', 'it got no road', "give a shape with is: 'road'")
  checkRoad('The road', road)
  if (!Number.isFinite(off) || off < LEAST_OFF) no('bad-input', 'lineOf', `\`off\` is ${off}`, `use at least ${LEAST_OFF}, in mm`)
  if (road.path) return alongPath(road)
  const { angle } = road
  const left = leftOf(road)
  return stopsOf(road, off).map((stop) => ({
    ...stop,
    at: [...stop.at],
    angle,
    along: wayAt(road, stop.slope),
    left,
    up: awayAt(road, stop.slope),
  }))
}

function alongPath(road: PathRoad): RoadPoint[] {
  const { path } = road
  const rises = risesOf(road)
  const slopes = path
    .slice(1)
    .map((to, i): Degrees => angleOf(to[2] - path[i]![2], distance([to[0], to[1]], [path[i]![0], path[i]![1]])) / RADIANS)
  return roadEdges(road).map(([left, right], i) => {
    const width = distance([left[0], left[1]], [right[0], right[1]])
    // In a bend, the line across halves it, and so does the slope.
    const slope = (slopes[Math.max(0, i - 1)]! + slopes[Math.min(slopes.length - 1, i)]!) / 2
    const angle = angleOf(right[0] - left[0], left[1] - right[1]) / RADIANS
    return {
      at: [...path[i]!],
      angle,
      slope,
      width,
      along: wayAt({ angle }, slope),
      left: leftOf({ angle }),
      up: [0, 0, rises[i]!],
    }
  })
}
