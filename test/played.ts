// A solver that is only played back, so that a test can say exactly what it does wrong. For the tests of the judge (watch.ts).
import type { Crossing, World, Solid, XYZ } from '../src/index.ts'
import type { MomentInStep } from '../src/testing/inside-step.ts'
import { R, STEP } from './support.ts'
import { Watch } from '../src/testing/watch.ts'

type Balls = Readonly<Record<number, readonly [x: number, y: number, z: number, radius?: number]>>
interface Shown {
  readonly balls: Balls
  /** Of the solid that moves. */ readonly q?: number
}
/** Inside of a step. `share` counts from 0 to 1. The speed fits to the way, unless `velocity` says something else, in mm per second. */
interface Via extends Shown {
  readonly share: number
  readonly velocity?: XYZ
}
export interface Played extends Shown {
  readonly via?: readonly Via[]
  /** What the solver records as its last place. Without it, the place where the balls really are. */
  readonly told?: Balls
  readonly strained?: boolean
  /** What the solver let the ball through. */
  readonly passes?: readonly Pick<Crossing, 'solid' | 'after'>[]
}

/** The first moment is the start, and each further one is a step or a change of a ball. */
export function played(
  solids: readonly Solid[],
  ...steps: readonly Played[]
): { readonly physics: World; readonly watch: Watch } {
  let now = steps[0]!
  let next = 1
  const physics = {
    solids,
    isOn: () => true,
    get balls() {
      return Object.entries(now.balls).map(([id, [x, y, z, radius = R]]) => ({
        id: Number(id),
        x,
        y,
        z,
        vx: 0,
        vy: 0,
        vz: 0,
        radius,
        tag: '',
        ignores: [],
      }))
    },
    get crossings() {
      return (now.passes ?? []).map((pass) => ({ what: 'pass', ball: 1, ...pass }))
    },
    get strained() {
      return now.strained ? {} : null
    },
    freed: [],
    gravity: [0, 0, -9.81],
    drag: 0,
    moved: () => now.q ?? 0,
    change: () => ((now = steps[next++]!), true),
  } as unknown as World
  const moving = solids.filter(({ motion }) => motion).map(({ id }) => id)
  const inside = (): MomentInStep[] => {
    let last: Via = { share: 0, ...now }
    now = steps[next++]!
    return [...(now.via ?? []), { share: 1, balls: now.told ?? now.balls, q: now.q ?? 0 }].map((via: Via): MomentInStep => {
      const lasts = (via.share - last.share) * STEP
      const velocities = Object.entries(via.balls).map(([id, [x, y, z]]): [number, XYZ] => {
        // A ball may come out of nothing, which is wrong, too.
        const from = last.balls[Number(id)] ?? [x, y, z]
        const speed = (to: number, i: 0 | 1 | 2): number => (lasts > 0 ? (to - from[i]) / lasts : 0)
        return [Number(id), via.velocity ?? [speed(x, 0), speed(y, 1), speed(z, 2)]]
      })
      last = via
      const places = Object.entries(via.balls).map(([id, [x, y, z]]): [number, XYZ] => [Number(id), [x, y, z]])
      return {
        after: via.share * STEP,
        balls: new Map(places),
        velocities: new Map(velocities),
        q: new Map(moving.map((id) => [id, via.q ?? 0])),
      }
    })
  }
  return { physics, watch: new Watch(physics, { inside }) }
}
