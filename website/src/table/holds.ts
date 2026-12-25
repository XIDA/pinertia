// Who holds which flipper.
import type { Side } from './hero.ts'

/** Several keys and fingers can hold the same flipper. It goes down only when the last one lets go. */
export class Holds {
  private readonly by = { left: new Set<unknown>(), right: new Set<unknown>() } as const

  /** Nobody holds anything. */
  get isFree(): boolean {
    return Object.values(this.by).every((own) => own.size === 0)
  }

  /** `who` holds this side now, or not any more. Returns true if the flipper has to move. */
  set(side: Side, on: boolean, who: unknown): boolean {
    const own = this.by[side]
    const wasHeld = own.size > 0
    if (on) own.add(who)
    else own.delete(who)
    return own.size > 0 !== wasHeld
  }

  /** `who` holds this side, and with `isAlone`, nobody else does. */
  has(side: Side, who: unknown, isAlone = false): boolean {
    return this.by[side].has(who) && !(isAlone && this.by[side].size > 1)
  }

  clear(): void {
    for (const own of Object.values(this.by)) own.clear()
  }
}
