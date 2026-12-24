// Makes `world.ballbounce = 0.9` an error. Plain JavaScript would make a new field of it, and nobody would hear of the mistake.
import { no } from '../base/errors.ts'

/** What stands behind the methods of the world. The language only asks here for a name that the world does not have, so all others stay fast. */
const nobody: object = new Proxy(
  {},
  {
    set: (_, name) =>
      no(
        'bad-input',
        'The world',
        `it has no field "${String(name)}"`,
        'set one of `gravity`, `ballBounce`, `ballFriction`, and `force`, and keep what belongs to your game somewhere else',
      ),
  },
)

/** After this, nothing can get a field that this class does not have. A game may still put its own function in place of a method. */
export const refuseOtherNames = (kind: { readonly prototype: object }): unknown => Object.setPrototypeOf(kind.prototype, nobody)
