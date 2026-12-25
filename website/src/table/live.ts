// Three values in the list of features come from this device and this visit: what ten balls cost here, how fast it plays a game, and the last hit on the first screen.
import { STEPS_PER_SECOND } from 'pinertia'
import type { Clock } from './clock.ts'
import { costOfTen, FRAME, ownTick } from './crowd.ts'
import { find, say } from './page.ts'
import { LENGTH, type Tape } from './tape.ts'

/** The ball has hit this letter with this speed in m/s. */
export const sayHit = (letter: string, speed: number): void => say(find('live-hit'), `letter ${letter[0]}, ${speed.toFixed(1)} m/s`)

/** Plays ten balls, and then the first game of the tape, both without a picture and in small pieces, when the visitor comes near the list. */
export function sayTimes(clock: Clock, tape: Tape): void {
  const watcher = new IntersectionObserver(([entry]) => {
    if (!entry!.isIntersecting) return
    watcher.disconnect()
    // With a very coarse clock, the words of the page stay.
    if (ownTick() > 2) return
    const cost = costOfTen()
    clock.work((isLate) => {
      const known = cost(isLate)
      // It says rather too much than too little.
      if (known) say(find('live-balls'), `10 take ${Math.ceil(((known.ms + known.error) / FRAME) * 100)}% of a frame`)
      return known !== undefined
    })
    let spent: number | undefined
    clock.work((isLate) => {
      // The station was faster, and has played it already.
      if (spent === undefined && tape.now > 0) return true
      const start = performance.now()
      const isDone = tape.play(isLate)
      spent = (spent ?? 0) + performance.now() - start
      if (isDone) say(find('live-game'), `${LENGTH / STEPS_PER_SECOND} s played in ${Math.max(0.01, Math.ceil(spent / 10) / 100).toFixed(2)} s`)
      return isDone
    })
  })
  watcher.observe(find('features'))
}
