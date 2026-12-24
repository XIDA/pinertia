// Does one step and tells every place to which the solver moved the balls and the moving solids on the way. For tests of the engine and of games.
// The solver moves everything in straight pieces from event to event, so nothing is hidden between two moments: a ball flies straight
// at an even speed, and `q` changes evenly. Hits between two balls, which `hits` never names, are moments too.
import type { World } from '../base/api.ts'
import type { Seconds, XY, XYZ } from '../base/units.ts'
import { RunningWorld } from '../world/running-world.ts'
import { no } from '../base/errors.ts'

/** A game may put its own calls in place of those that save, because it saves more than the world. */
export type PlayingWorld = Omit<World, 'save' | 'load'>

/** Where everything is at one moment inside of a step. */
export interface MomentInStep {
  /** Time since the start of the step. */
  readonly after: Seconds
  /** Middle of each ball, by its id. */
  readonly balls: ReadonlyMap<number, XYZ>
  /** With which each ball came here, in mm per second. So a judge can check that the places are true. */
  readonly velocities: ReadonlyMap<number, XYZ>
  /** Where each solid is that can move, by its id. */
  readonly q: ReadonlyMap<string, number>
  /** Middle of each 'carried' or 'pushed' solid, by its id. */
  readonly middles?: ReadonlyMap<string, XY>
  /** With which each of these middles came here, in mm per second. */
  readonly speeds?: ReadonlyMap<string, XY>
}

/** The first moment is the start, and the last one is what everybody sees after the step. */
export function insideStep(world: PlayingWorld): readonly MomentInStep[] {
  if (!(world instanceof RunningWorld))
    no('bad-input', 'insideStep', 'this is no world of this engine', 'give what `createWorld` returned')
  const solver = world['solver']
  const balls = world['ballList']
  const moving = [...world['solidList'].all].filter(({ solid }) => solid.motion)
  const roaming = moving.filter(({ solid }) => solid.motion?.is === 'carried' || solid.motion?.is === 'pushed')
  const moments: MomentInStep[] = []
  const add = (after: Seconds): void => {
    const places = new Map<number, XYZ>()
    const velocities = new Map<number, XYZ>()
    for (const { id } of world.balls) {
      const { x, y, z, vx, vy, vz } = balls.get(id)
      const { held } = solver.balls[balls.placeOf(id)]!
      places.set(id, [x, y, z])
      velocities.set(id, held ? [0, 0, 0] : [vx * 1000, vy * 1000, vz * 1000])
    }
    const q = new Map(moving.map((placed) => [placed.solid.id, placed.q]))
    const middles = new Map(roaming.map((placed) => [placed.solid.id, placed.middle]))
    const speeds = new Map(
      roaming.map(({ solid: { id } }) => {
        const [x, y] = world.where(id).velocity
        return [id, [x * 1000, y * 1000] as const]
      }),
    )
    moments.push({ after, balls: places, velocities, q, middles, speeds })
  }
  const start = solver.time
  add(0)
  // A press in the middle of a step cuts it into pieces, and the solver counts the time of each piece from 0.
  solver.onMoved = () => add(world['before'] + solver.now)
  try {
    world.step()
  } finally {
    solver.onMoved = null
  }
  add(solver.time - start)
  return moments
}
