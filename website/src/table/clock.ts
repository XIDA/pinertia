// One clock for all tables of the page. Only a table that is on the screen runs, and when none has something to do, nothing is drawn.
import { Pace } from './pace.ts'
import type { Stage } from './stage.ts'

/** After a longer break than this, in seconds, the game goes on without a rush. */
const BREAK = 0.1
/** So long, in ms, a job may work after each frame. */
const PIECE = 7

/** A table on the page. */
export interface Part {
  readonly element: HTMLElement
  /** Its game goes on by this time, in seconds. */
  go(seconds: number): void
  /** Puts everything where it is now, so many seconds after the last frame. */
  show(seconds: number): void
  /** It has something to do. */
  readonly isAwake: boolean
  /** Its result stays for so many ms before the next round, and not as long as those of the others. */
  readonly stays?: number | undefined
  /** It may take so much time that the frames come late. That says nothing about the picture, so nobody makes it simpler for that. */
  readonly isHeavy?: boolean
}

/** Works until `isLate`, and returns true when all is done. */
export type Job = (isLate: () => boolean) => boolean

export class Clock {
  /** Nothing can be drawn now, so nothing runs. */
  isOff = false
  /** This table may move now. */
  runs: (part: Part) => boolean = () => true
  /** Hears of each frame before it, and of one more when nothing moves any more. */
  onFrame: (() => void) | undefined
  /** Up to here, the time is counted: the last frame, or the start of the clock. Infinity while it rests. */
  private last = Infinity
  private isRunning = false
  /** Somebody has asked for one more frame while this one is made. */
  private isAsked = false
  /** Each table, and the part of the page with its buttons. */
  private readonly parts = new Map<Part, Element>()
  private readonly visible = new Set<Element>()
  private readonly watcher: IntersectionObserver
  private readonly stage: Stage
  private readonly pace: Pace
  private readonly jobs: Job[] = []

  constructor(stage: Stage) {
    this.stage = stage
    this.pace = new Pace(stage)
    this.watcher = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) isIntersecting ? this.visible.add(target) : this.visible.delete(target)
      this.wake()
    })
    addEventListener('scroll', () => this.wake(), { passive: true })
    document.addEventListener('visibilitychange', () => this.wake())
  }

  /** The table runs while something of this `area` is on the screen, so also when one sees only its buttons. */
  add(part: Part, area: Element = part.element): void {
    this.parts.set(part, area)
    // The next picture may come before the browser says what is on the screen. A flipper would lie flat in it.
    part.show(0)
    this.watcher.observe(area)
  }

  /** Does a long job in small pieces, so that the frames go on. */
  work(job: Job): void {
    this.jobs.push(job)
    this.wake()
  }

  /** So many seconds after the last frame something happened, for example a press of a key. Less than 0 if the browser tells it late. A clock that rests starts at this moment. */
  since(event: Event): number {
    this.wake(event)
    // While nothing can be drawn, no time passes.
    return this.last === Infinity ? 0 : Math.min((event.timeStamp - this.last) / 1000, BREAK)
  }

  /** Something has changed: at least one more frame is needed. The time starts at the moment of the `event`, or with the next frame. */
  wake(event?: Event): void {
    if (this.isOff || document.hidden) return
    if (event && this.last === Infinity) this.last = event.timeStamp
    this.isAsked = true
    if (this.isRunning) return
    this.isRunning = true
    requestAnimationFrame(this.frame)
  }

  /** Draws everything once more as it is, for a page that has just changed its size. A table that is built again for that may not be on the screen yet. */
  redraw(): void {
    for (const part of this.parts.keys()) part.show(0)
    this.stage.draw()
  }

  private readonly frame = (now: number): void => {
    // A press can be a little later than the frame that it asks for. The time never goes back.
    const from = this.last === Infinity ? now : this.last
    const passed = Math.max(0, now - from) / 1000
    const seconds = Math.min(passed, BREAK)
    this.last = Math.max(now, from)
    this.onFrame?.()
    const { jobs, isAsked } = this
    const up = [...this.parts].flatMap(([part, area]) => (this.visible.has(area) ? [part] : []))
    this.isAsked = false
    const moving = up.filter((part) => part.isAwake && this.runs(part))
    for (const part of moving) part.go(seconds)
    // A table that stands still looks the same, if nobody has asked for a new frame.
    for (const part of isAsked ? up : moving) part.show(seconds)
    this.stage.draw()
    if (passed > 0 && jobs.length === 0 && !moving.some(({ isHeavy }) => isHeavy)) this.pace.add(passed)
    const end = performance.now() + PIECE
    const isLate = (): boolean => performance.now() >= end
    while (jobs.length > 0 && !isLate()) if (jobs[0]!(isLate)) jobs.shift()
    if ((jobs.length > 0 || moving.length > 0 || this.isAsked) && !document.hidden && !this.isOff) requestAnimationFrame(this.frame)
    else {
      this.isRunning = false
      this.last = Infinity
    }
  }
}
