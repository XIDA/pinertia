// For what is made around a world, such as `Play` and `Watch`: did it get one?
import type { World2D } from './api-2d.ts'
import type { World } from './api.ts'
import { no } from './errors.ts'

export function checkWorld(who: string, given: World | World2D | undefined): void {
  if (!Array.isArray(given?.balls))
    no('bad-input', who, 'it got no world', `give it what \`createWorld\` returned: \`new ${who}(world)\``)
}
