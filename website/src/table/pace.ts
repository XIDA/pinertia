// Finds the best picture that a device can draw in time. The game itself never changes.
/** A picture that can be simpler: level 0 is the best one. */
export interface Levels {
  readonly level: number
  readonly simplest: number
  setLevel(level: number): void
}

/** So many pictures make one measurement, and their middle counts. So one slow picture means nothing. */
const PICTURES = 40
/** Slower than this, in seconds, a picture comes too late for a screen that shows 60 in a second. */
const LATE = 0.024
/** After so many tries, the level stays. */
const TRIES = 3

/**
 * When the pictures come late, it tries the simplest one. If that is no faster, then the screen itself is slow, as on a phone that saves power,
 * and the best picture comes back for good. If it is faster, the picture gets better again step by step, as long as it keeps up.
 */
export class Pace {
  private readonly times: number[] = []
  private state: 'watch' | 'try' | 'climb' | 'done' = 'watch'
  private before = 0
  private tries = 0
  private readonly picture: Levels

  constructor(picture: Levels) {
    this.picture = picture
  }

  /** So long after the last one, a picture was drawn. */
  add(seconds: number): void {
    const { picture, times } = this
    if (this.state === 'done') return
    times.push(seconds)
    if (times.length < PICTURES) return
    const middle = times.sort((a, b) => a - b)[PICTURES / 2]!
    times.length = 0
    if (this.state === 'watch') {
      if (middle < LATE) return
      this.state = 'try'
      this.before = middle
      picture.setLevel(picture.simplest)
    } else if (this.state === 'try') {
      if (middle > this.before * 0.85) return this.finish(0)
      this.state = 'climb'
      this.before = middle
      picture.setLevel(picture.level - 1)
    } else if (middle > this.before * 1.2) this.finish(picture.level + 1)
    else if (picture.level > 0) picture.setLevel(picture.level - 1)
    else if (++this.tries === TRIES) this.finish(0)
    else this.state = 'watch'
  }

  private finish(level: number): void {
    this.state = 'done'
    this.picture.setLevel(level)
  }
}
