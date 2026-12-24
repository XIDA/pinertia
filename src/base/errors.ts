// Every error that the engine throws on purpose. This is the only file that throws, so none can miss its code.

/** Each reason for an error, for a program that reacts to it. A name never gets another meaning. */
export const ERROR_CODES = [
  /** A field has a wrong name, is missing, or holds something that does not work. */
  'bad-input',
  /** No ball or solid has this id. */
  'unknown-id',
  /** The place is taken by a solid or a ball. */
  'place-taken',
  /** The world has as many balls as `maxBalls` allows. */
  'too-many-balls',
  /** A solid would have to move faster than `limits.solidSpeed`. */
  'too-fast',
  /** The solid has another motion than this call needs. */
  'wrong-motion',
  /** The solid must be switched off before this call. */
  'not-off',
  /** `decide` or `force` called something that changes the world. */
  'change-in-step',
  /** `decide` or `force` gave an answer that does not work. */
  'bad-answer',
  /** An earlier error stopped a step in the middle, and only `load` helps. */
  'unfinished-step',
  /** The save is broken, or belongs to other solids or to another `behavior`. */
  'wrong-save',
  /** A number got lost inside of the engine. */
  'lost-number',
] as const

/** Why the engine refused a call, or stopped a step. A code never gets another meaning. */
export type ErrorCode = (typeof ERROR_CODES)[number]

/** Every error that the engine throws on purpose. Its `message` names the solid or the ball, and ends with a line that starts with `Fix:`. */
export class PinertiaError extends Error {
  override readonly name = 'PinertiaError'
  /** For a program that reacts to it. */
  readonly code: ErrorCode

  constructor(code: ErrorCode, message: string) {
    super(message)
    this.code = code
  }
}

/** Stops with the name of the solid or ball, what is wrong, and how to repair it. */
export function no(code: ErrorCode, who: string, what: string, fix: string): never {
  throw new PinertiaError(code, `${who}: ${what}.\nFix: ${fix}.`)
}
