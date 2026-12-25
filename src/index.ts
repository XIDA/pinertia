// The entry of the package. Only what stands here is public.
export type * from './base/api.ts'
export type * from './base/units.ts'
export { PinertiaError, type ErrorCode } from './base/errors.ts'
export { limits, STEPS_PER_SECOND } from './base/limits.ts'
export { slope } from './base/slope.ts'
export { behavior, version } from './base/version.ts'
export { createWorld } from './world/running-world.ts'
export { lineOf } from './world/line-of.ts'
