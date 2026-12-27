// The keys of the page: those of the flippers, and the space bar. They belong to the table that plays now.
import type { Side } from './hero.ts'
import type { Lead } from './lead.ts'
import { onLeave, pressFor, type Station } from './page.ts'

const SIDES: Readonly<Record<string, readonly Side[]>> = { ArrowLeft: ['left'], ArrowRight: ['right'], a: ['left'], KeyA: ['left'], d: ['right'], KeyD: ['right'] }

/** `first` is the station of the first screen. Nothing hears a key while `isOff` says that no table can be drawn. */
export function onKeys(lead: Lead<Station>, first: Station, isOff: () => boolean): void {
  const held = new Map<string, (event: Event) => void>()
  /** The mouse or a finger has given the focus to what has it now, and not the keyboard. */
  let isByHand = false
  addEventListener('pointerdown', () => (isByHand = true), { capture: true })
  /** What the space bar does here. It belongs to a button, a link, or a slider that the keyboard has reached, and to the page where one sees no table and no main button. */
  const spaceOf = (station: Station, target: Element): ((on: boolean, event: Event) => void) | undefined => {
    const { main, press, part } = station
    const isOnTable = target === part.element && !isByHand
    if (!isOnTable && target !== document.body && !isByHand) return undefined
    const { top, bottom } = main.getBoundingClientRect()
    if (!lead.shows(station) && (top < 0 || bottom > innerHeight)) return undefined
    // The first screen says that it moves both flippers, and so does the name of a table that has the focus.
    if (press && (station === first || isOnTable)) return (on, event) => (['left', 'right'] as const).forEach((side) => press(side, on, event, 'Space'))
    return (on, event) => pressFor(main, on, event)
  }
  addEventListener('keydown', (event) => {
    const { key, code } = event
    const target = event.target as HTMLElement
    if (key === 'Tab' || key === 'Escape') isByHand = false
    // The letter on the key, or its place on other keyboards.
    const sides = SIDES[key] ?? SIDES[key.toLowerCase()] ?? SIDES[code]
    if ((!sides && key !== ' ') || isOff() || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    const station = lead.now
    if (!station) return
    let act: (on: boolean, event: Event) => void
    if (!sides) {
      const does = spaceOf(station, target)
      if (!does) return
      act = does
      event.preventDefault()
      // Some browsers press a button only when the key goes up.
      if (isByHand && target !== document.body) target.blur()
    } else {
      const { press } = station
      if (!press || target.closest('input, textarea, select, pre')) return
      // Further down, letters are off when somebody turns everything off. On a table that has the focus, they are a wish to play it. The first screen names its keys, so they always play.
      if (lead.isPaused && !key.startsWith('Arrow') && target !== station.part.element && station !== first) return
      act = (on, event) => sides.forEach((side) => press(side, on, event, code))
    }
    if (event.repeat || held.has(code)) return
    lead.ask(station)
    act(true, event)
    held.set(code, (event) => act(false, event))
  })
  const letGo = (code: string, event: Event): void => {
    held.get(code)?.(event)
    held.delete(code)
  }
  addEventListener('keyup', (event) => letGo(event.code, event))
  onLeave((event) => [...held.keys()].forEach((code) => letGo(code, event)))
}
