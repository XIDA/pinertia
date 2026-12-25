// The numbers of the engine that a game may need. All but `STEP` are chosen, and none is a measured value of a real table.
import type { Seconds, Speed } from './units.ts'

/** So often `World.step` has to be called for one second of play. */
export const STEPS_PER_SECOND: number = 240
/** How long one step lasts, calculated from it. */
export const STEP: Seconds = 1 / STEPS_PER_SECOND

/** Speeds in m/s at which the engine stops or falls silent. They are fixed. */
export const limits = Object.freeze({
  /**
   * No solid moves faster by itself. An `aim` or `carry` that needs more is an error with the code 'too-fast', and a `tipSpeed` above it is one
   * with the code 'bad-input'.
   */
  solidSpeed: 12,
  /** In a world with a 'carried' solid, no bounce of a moving solid makes a ball faster than this, or than it was. */
  thrownSpeed: 25,
  /** Slower than this, nothing bounces, and `hits`, `pushedHits`, and `ballHits` are silent, unless a `kick` or `decide` sends the ball away faster. */
  restSpeed: 0.05,
} as const satisfies Readonly<Record<string, Speed>>)

export const REST_SPEED: Speed = limits.restSpeed
