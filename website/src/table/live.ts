// Two values in the list of features come from this device and this visit: what ten balls cost here, and the last hit on the first screen.
import type { Clock } from './clock.ts'
import { costOfTen, costWords } from './crowd.ts'
import { find, say } from './page.ts'

/** The ball has hit this letter with this speed in m/s. */
export const sayHit = (letter: string, speed: number): void => say(find('live-hit'), `letter ${letter[0]}, ${speed.toFixed(1)} m/s`)

/** Plays ten balls without a picture, in small pieces, when the visitor comes near the list. */
export function sayCost(clock: Clock): void {
  const watcher = new IntersectionObserver(([entry]) => {
    if (!entry!.isIntersecting) return
    watcher.disconnect()
    const cost = costOfTen()
    clock.work((isLate) => {
      const ms = cost(isLate)
      if (ms !== undefined) say(find('live-balls'), `10 balls: ${costWords(ms)}`)
      return ms !== undefined
    })
  })
  watcher.observe(find('features'))
}
