// The options of the judges: a name that nobody reads is an error, as in `createWorld`.
import { no } from '../base/errors.ts'
import { checkObject } from '../world/check.ts'

export function checkOptions(who: string, given: object, known: readonly string[]): void {
  checkObject(who, 'its second value', given)
  for (const [name, value] of Object.entries(given)) {
    if (!known.includes(name)) no('bad-input', who, `it has no option "${name}"`, `use only ${known.join(', ')}`)
    if (typeof value === 'number' && !(value >= 0)) no('bad-input', who, `"${name}" is ${value}`, 'use 0 or more')
  }
}
