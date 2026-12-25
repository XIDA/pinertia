// An older version knows some fields by another name. So that it can play the same games as this one, its worlds take the names of this version, too.
import type { PushedHit, Solid, World } from '../src/index.ts'
import type { Create } from './scenes.ts'

type Motion = NonNullable<Solid['motion']>

/** The newest one first. */
const NAMES = [
  { is: 'hinge', name: 'tipMass', old: 'tipWeight' },
  { is: 'hinge', name: 'tipBrake', old: 'brake' },
  { is: 'pushed', name: 'mass', old: 'weight' },
] as const

/** For `createWorld` of any version. Does nothing if it knows the names. */
export function withItsNames(create: Create): void {
  const world = create()
  const knows = (name: string): boolean => canPut(world, { is: 'hinge', at: [0, 0, 0], [name]: 0.1 })
  if (knows('tipMass')) return
  // `tipMass` and `pushedHits` came together, and before them `tipBrake`, `mass`, and `otherTag`.
  const others = knows('tipBrake') ? NAMES.slice(0, 1) : NAMES
  const { prototype } = world.constructor as { prototype: World }
  const { put } = prototype
  prototype.put = function (solid) {
    return put.call(this, solid.motion ? ({ ...solid, motion: inOldNames(solid.motion, others) } as Solid) : solid)
  }
  Object.defineProperty(prototype, 'pushedHits', {
    get(this: { readonly touches: readonly (PushedHit & { readonly by?: string })[] }): readonly PushedHit[] {
      // Most steps have none, and then it costs nothing.
      if (this.touches.length === 0) return this.touches
      return this.touches.map(({ by, otherTag = by!, ...hit }) => ({ ...hit, otherTag }))
    },
  })
}

function canPut(world: World, motion: object): boolean {
  try {
    world.put({ id: 'it', shapes: [{ is: 'wall', path: [[0, 0], [9, 0]], thick: 2, top: 9 }], motion, bounce: 0, grip: 0 } as unknown as Solid) // prettier-ignore
    return true
  } catch {
    return false
  }
}

function inOldNames(motion: Motion, names: readonly (typeof NAMES)[number][]): object {
  const own = names.filter(({ is }) => is === motion.is)
  return Object.fromEntries(
    Object.entries(motion).map(([name, value]) => [own.find((one) => one.name === name)?.old ?? name, value]),
  )
}
