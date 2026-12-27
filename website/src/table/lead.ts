// Decides which table plays: only one at a time, the one that the visitor looks at or has just touched. And when it plays its next round by itself.

/** What it has to know of a table. */
export interface Leader {
  /** It moves. If `isOver`, the round has shown everything already, so the next one does not wait until it stands still. Its result may stay for longer than those of the others: `stays` in ms. */
  readonly part: { readonly isAwake: boolean; readonly isOver?: boolean; readonly stays?: number | undefined }
  /** Plays its next round by itself. */
  next(): void
  /** It has to stand still now. */
  stop?(): void
}

/** What it asks the page. A test gives its own. */
export interface Sight<T> {
  /** The time in ms. */
  now(): number
  /** How far the page is scrolled, and how high the window is, in pixels. */
  readonly scrolled: number
  readonly height: number
  /** Somebody holds a slider, so no round starts. */
  readonly isBusy: boolean
  /** From where to where one sees this table, or its whole part of the page with the controls, in pixels from the upper edge of the window, and how high it is. */
  see(one: T, isWhole: boolean): { readonly from: number; readonly to: number; readonly high: number }
  /** Calls it after so many ms. */
  later(act: () => void, ms: number): void
}

/** A result stays for so many ms before the next round. A table that comes to the middle starts sooner, but not while somebody only scrolls past. Chosen. */
const [REST, FIRST] = [1500, 400]
/** After so many ms without any sign of a visitor, no new round starts. Chosen. */
const AWAY = 60_000

export class Lead<T extends Leader> {
  /** Nothing plays by itself. A table that somebody asks plays only what they asked for. */
  isPaused: boolean
  /** The visitor has pressed the button that stops everything, so it stays like that when they do not ask for less motion any more. */
  isStopped: boolean
  private readonly tables: T[] = []
  private readonly sight: Sight<T>
  /** The one that was chosen last. */
  private table: T | undefined
  /** The last one that somebody touched, and how far the page was scrolled then. It leads until they scroll on. */
  private asked: { readonly table: T; readonly scrolled: number } | undefined
  private sign: number
  /** Since when a table rests. */
  private readonly rests = new Map<T, number>()
  /** At this time, it looks again. */
  private due = Infinity

  constructor(sight: Sight<T>, isCalm: boolean, isStopped = false) {
    this.sight = sight
    this.isPaused = isCalm || isStopped
    this.isStopped = isStopped
    this.sign = sight.now()
  }

  add(table: T): void {
    this.tables.push(table)
  }

  /** The table that plays now. */
  get now(): T | undefined {
    const table = this.choose()
    if (table && table !== this.table) this.rests.set(table, this.sight.now() - REST + FIRST)
    return (this.table = table)
  }

  private choose(): T | undefined {
    const { sight, asked } = this
    const isSeen = (one: T, isWhole: boolean): boolean => {
      const { from, to } = sight.see(one, isWhole)
      return to > from
    }
    if (asked && Math.abs(sight.scrolled - asked.scrolled) < sight.height / 4 && isSeen(asked.table, true)) return asked.table
    this.asked = undefined
    // It was allowed to move only as long as somebody was with it.
    if (this.isPaused) asked?.table.stop?.()
    let least = Infinity
    let best: T | undefined
    for (const one of this.tables) {
      if (!this.shows(one)) continue
      const { from, to } = sight.see(one, false)
      const far = Math.abs(from + to - sight.height)
      if (far < least) [least, best] = [far, one]
    }
    // Between two tables, the last one goes on.
    return best ?? (this.table && isSeen(this.table, false) ? this.table : undefined)
  }

  /** One sees most of this table. */
  shows(table: T): boolean {
    const { from, to, high } = this.sight.see(table, false)
    // A table that is higher than the window is never seen as a whole.
    return to - from >= Math.min(high, this.sight.height) * 0.6
  }

  /** It may move now. */
  runs(table: T): boolean {
    return this.table === table && (!this.isPaused || this.asked?.table === table)
  }

  /** Something moves, or will move by itself. So the button says "pause". */
  get isRunning(): boolean {
    return !this.isPaused || (this.asked !== undefined && this.runs(this.asked.table) && this.asked.table.part.isAwake)
  }

  /** The button that stops everything, or lets it go on. */
  toggle(): void {
    this.isStopped = this.isRunning
    this.pause(this.isStopped)
  }

  /** The wish for less motion has come, or is gone. */
  calm(isCalm: boolean): void {
    this.pause(isCalm || this.isStopped)
  }

  private pause(isPaused: boolean): void {
    this.isPaused = isPaused
    this.asked = undefined
    if (isPaused) for (const one of this.tables) one.stop?.()
    // Somebody waits for it, so it starts at once.
    if (this.table) this.rests.set(this.table, -Infinity)
    this.look()
  }

  /** Somebody has touched this table, its button, or its slider. */
  ask(table: T): void {
    this.asked = { table, scrolled: this.sight.scrolled }
    this.table = table
    this.rests.set(table, this.sight.now())
    this.hear()
  }

  /** Somebody is there. */
  hear(): void {
    const wasAway = this.isAway
    this.sign = this.sight.now()
    if (wasAway) this.look()
  }

  private get isAway(): boolean {
    return this.sight.now() - this.sign > AWAY
  }

  /** Chooses the table, and starts its next round if it is time. Call it before each frame, and once more when nothing moves any more. */
  look(): void {
    const table = this.now
    if (!table || this.isPaused) return
    if (table.part.isAwake && !table.part.isOver) {
      this.rests.delete(table)
      return
    }
    const now = this.sight.now()
    if (this.sight.isBusy || !this.rests.has(table)) this.rests.set(table, now)
    const wait = this.rests.get(table)! + (table.part.stays ?? REST) - now
    if (wait <= 0) {
      if (this.isAway) return
      this.rests.set(table, now)
      table.next()
    } else if (now + wait < this.due) {
      const due = (this.due = now + wait)
      this.sight.later(() => {
        // Another table may have been earlier.
        if (due !== this.due) return
        this.due = Infinity
        this.look()
      }, wait)
    }
  }
}
