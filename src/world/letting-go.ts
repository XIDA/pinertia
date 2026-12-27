// A carried solid that squeezes a ball lets it pass after a quarter of a second, until the two are apart. Without this, both wait for ever.
import type { World } from '../base/api.ts'
import type { Mm, XYZ } from '../base/units.ts'
import { EmptyList } from '../base/empty-list.ts'
import { STEPS_PER_SECOND } from '../base/limits.ts'
import type { Balls } from './balls.ts'
import type { Pushed } from './pushed.ts'
import type { PlacedSolid, Solids } from './solids.ts'
import { letPass } from '../solver/ask-game.ts'

/** Steps in which it squeezes a ball. A step in which it does not takes one away again, because a ball can jump between it and a wall. */
export const PATIENCE = STEPS_PER_SECOND / 4

/** By the id of the solid. */
export type SavedWaits = [string, number][]

export class LettingGo {
  private readonly solids: Solids
  private readonly balls: Balls
  private readonly pushed: Pushed
  private readonly touching: Mm
  private readonly none = new EmptyList()
  private waits = new Map<string, number>()

  get isWaiting(): boolean {
    return this.waits.size > 0
  }

  constructor(solids: Solids, balls: Balls, pushed: Pushed, touching: Mm) {
    this.solids = solids
    this.balls = balls
    this.pushed = pushed
    this.touching = touching
  }

  /** After each step, with the solids that waited in it. Nothing changes in a world without a carried solid. */
  look(waited: ReadonlySet<string>): World['freed'] {
    if (waited.size === 0 && this.waits.size === 0) return this.none.get()
    for (const [id, steps] of this.waits) {
      if (waited.has(id)) continue
      if (steps > 1) this.waits.set(id, steps - 1)
      else this.waits.delete(id)
    }
    const freed: { ball: number; solid: string }[] = []
    for (const id of waited) {
      const placed = this.solids.get(id)
      const { motion } = placed.solid
      if (motion?.is !== 'carried' || motion.letsGo === false) continue
      // It stays impatient for a while, so that it does not stand still once more for each ball of a crowd.
      const steps = Math.min(PATIENCE, (this.waits.get(id) ?? 0) + 1)
      this.waits.set(id, steps)
      if (steps === PATIENCE) freed.push(...this.free(placed))
    }
    return freed
  }

  forget(id: string): void {
    this.waits.delete(id)
  }

  save(): SavedWaits {
    return [...this.waits]
  }

  load(waits: SavedWaits): void {
    this.waits = new Map(waits)
  }

  /** Only balls that the solver holds: one that merely lies at the solid is not squeezed. */
  private free(placed: PlacedSolid): { ball: number; solid: string }[] {
    const squeezed = this.balls.jammed().filter((id) => {
      const { x, y, z, radius } = this.balls.get(id)
      const at: XYZ = [x, y, z]
      return placed.gap(at) - radius < this.touching && !this.balls.passedBy(id).includes(placed.number)
    })
    for (const id of squeezed) this.balls.letPass(id, placed.number)
    for (const other of this.pushed.squeezed())
      if (this.pushed.touchesPart(other, placed, this.touching)) letPass(other.body!, placed.number)
    return squeezed.map((ball) => ({ ball, solid: placed.solid.id }))
  }
}
