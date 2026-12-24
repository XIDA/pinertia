// An empty list that a world gives away again and again, so that most steps make no garbage.

/** Each owner has its own one. It is not frozen, because a loop over a frozen list makes garbage. If a game filled it, the next one is new. */
export class EmptyList {
  private list: never[] = []

  get(): never[] {
    if (this.list.length > 0) this.list = []
    return this.list
  }
}
