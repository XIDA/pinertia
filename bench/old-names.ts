// An older version knows some fields by another name. So that it can play the same games as this one, its worlds take the names of this version, too.
import type { Solid, Touch, World } from '../src/index.ts'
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
  // `tipBrake`, `mass`, and `otherTag` came together.
  const others = knows('tipBrake') ? NAMES.slice(0, 1) : NAMES
  const { prototype } = world.constructor as { prototype: World }
  const { put, step } = prototype
  prototype.put = function (solid) {
    return put.call(this, solid.motion ? ({ ...solid, motion: inOldNames(solid.motion, others) } as Solid) : solid)
  }
  if (others.length === 1) return
  prototype.step = function () {
    step.call(this)
    const touches = this.touches as readonly (Touch & { readonly by: string })[]
    // Most steps have none, and then it costs nothing.
    if (touches.length > 0)
      Object.assign(this, { touches: touches.map(({ by: otherTag, ...touch }) => ({ ...touch, otherTag })) })
  }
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
