// An older version knows some fields by another name. So that it can play the same games as this one, its worlds take the names of this version, too.
import type { Solid, Touch, World } from '../src/index.ts'
import type { Create } from './scenes.ts'

/** For `createWorld` of any version. Does nothing if it knows the names. */
export function withItsNames(create: Create): void {
  const world = create()
  if (knows(world, { is: 'hinge', at: [0, 0, 0], tipBrake: 0.1 })) return
  const { prototype } = world.constructor as { prototype: World }
  const { put, step } = prototype
  prototype.put = function (solid) {
    return put.call(this, solid.motion ? ({ ...solid, motion: inOldNames(solid.motion) } as Solid) : solid)
  }
  prototype.step = function () {
    step.call(this)
    const touches = this.touches as readonly (Touch & { readonly by: string })[]
    // Most steps have none, and then it costs nothing.
    if (touches.length > 0)
      Object.assign(this, { touches: touches.map(({ by: otherTag, ...touch }) => ({ ...touch, otherTag })) })
  }
}

function knows(world: World, motion: object): boolean {
  try {
    world.put({ id: 'it', shapes: [{ is: 'wall', path: [[0, 0], [9, 0]], thick: 2, top: 9 }], motion, bounce: 0, grip: 0 } as unknown as Solid) // prettier-ignore
    return true
  } catch {
    return false
  }
}

function inOldNames(motion: NonNullable<Solid['motion']>): object {
  if (motion.is === 'pushed') {
    const { mass: weight, ...others } = motion
    return { ...others, weight }
  }
  if (motion.is !== 'hinge' || motion.tipBrake === undefined) return motion
  const { tipBrake: brake, ...others } = motion
  return { ...others, brake }
}
