// Can the way be true that a solver tells about the inside of a step? For the judge (watch.ts), which believes no solver.
import type { MomentInStep } from './inside-step.ts'
import { STEP } from '../base/limits.ts'

/** A place may be this far from where the speed leads, in mm. The solver pushes balls out of a wall by less. */
const JUMP = 0.05
/** Sums of times are not exact, in seconds. */
export const ROUNDED = 1e-12

/** What is wrong with the way of a ball: it jumps, its time runs back, or it is not there all the time. Balls come and go only between steps. */
export function lieAbout(ball: number, moments: readonly MomentInStep[]): string | undefined {
  for (const [i, end] of moments.entries()) {
    const start = moments[i - 1]
    if (!start) continue
    const lasts = end.after - start.after
    if (lasts < -ROUNDED || end.after > STEP + ROUNDED) return `the time of ball ${ball} runs from ${start.after} to ${end.after}`
    const [from, to, velocity] = [start.balls.get(ball), end.balls.get(ball), end.velocities.get(ball)]
    if (!from) return `ball ${ball} came out of nothing inside of a step`
    if (!to || !velocity) return `ball ${ball} is gone`
    const off = Math.hypot(...to.map((x, axis) => x - from[axis]! - velocity[axis]! * lasts))
    if (!(off <= JUMP)) return `ball ${ball} jumped ${off.toFixed(2)} mm`
  }
  return undefined
}
