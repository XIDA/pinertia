// Three values in the list of features come from this device and this visit: what ten balls cost here, how fast it plays a game, and the last hit on the first screen.
import { STEPS_PER_SECOND } from 'pinertia'
import type { Clock, Job } from './clock.ts'
import { COARSE, costOfTen, FRAME, ownTick } from './crowd.ts'
import { find, say } from './page.ts'
import { LENGTH, type Tape } from './tape.ts'

/** The ball has hit this letter with this speed in m/s. */
export const sayHit = (letter: string, speed: number): void => say(find('live-hit'), `letter ${letter[0]}, ${speed.toFixed(1)} m/s`)

/** Plays the first game of the tape without a picture, and says how fast that was. Whoever needs it first begins, the list or the table of the tape. After that, the tape belongs to the visitor, so nobody plays it a second time. */
export function firstGame(tape: Tape, tick = ownTick): Job {
  let isDone = false
  let spent = 0
  return (isLate) => {
    if (isDone) return true
    const start = performance.now()
    isDone = tape.play(isLate)
    spent += performance.now() - start
    if (isDone && tick() <= COARSE) say(find('live-game'), `${LENGTH / STEPS_PER_SECOND} s played in ${Math.max(0.01, Math.ceil(spent / 10) / 100).toFixed(2)} s`)
    return isDone
  }
}

/** Plays ten balls, and then the `first` game of the tape, when the visitor comes near the list. */
export function sayTimes(clock: Clock, first: Job, tick = ownTick): void {
  const watcher = new IntersectionObserver(([entry]) => {
    if (!entry!.isIntersecting) return
    watcher.disconnect()
    // With a very coarse clock, the words of the page stay.
    if (tick() > COARSE) return
    const cost = costOfTen()
    clock.work((isLate) => {
      const known = cost(isLate)
      // It says rather too much than too little.
      if (known) say(find('live-balls'), `10 take ${Math.ceil(((known.ms + known.error) / FRAME) * 100)}% of a frame`)
      return known !== undefined
    })
    clock.work(first)
  })
  watcher.observe(find('features'))
}
