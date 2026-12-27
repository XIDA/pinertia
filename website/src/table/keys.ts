// The keys of the flippers. They belong to the table that plays now.
import type { Side } from './hero.ts'
import type { Lead } from './lead.ts'
import { onLeave, type Station } from './page.ts'

const SIDES: Readonly<Record<string, readonly Side[]>> = { ArrowLeft: ['left'], ArrowRight: ['right'], a: ['left'], KeyA: ['left'], d: ['right'], KeyD: ['right'], ' ': ['left', 'right'] }

/** `first` is the station of the first screen. Nothing hears a key while `isOff` says that no table can be drawn. */
export function onKeys(lead: Lead<Station>, first: Station, isOff: () => boolean): void {
  const held = new Map<string, (event: Event) => void>()
  /** The mouse or a finger has given the focus to what has it now, and not the keyboard. A click without a press comes from a key, or from a reader for the screen. */
  let isByHand = false
  addEventListener('click', ({ detail }) => (isByHand = detail > 0), { capture: true })
  addEventListener('keydown', (event) => {
    const { key, code, target } = event
    if (key === 'Tab' || key === 'Escape') isByHand = false
    // The letter on the key, or its place on other keyboards.
    const sides = SIDES[key] ?? SIDES[key.toLowerCase()] ?? SIDES[code]
    if (!sides || isOff() || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if ((target as Element).closest('input, textarea, select, pre')) return
    const station = lead.now
    if (!station?.press) return
    // The space bar belongs to the page and to its buttons. Only on the first screen, whose words say so, and on a table that has the focus, it is for both flippers. There, a button that was only clicked does not keep it.
    const isOnTable = target === station.part.element
    if (key === ' ' && !isOnTable && !(station === first && (target === document.body || isByHand))) return
    // Further down, letters are off when somebody turns everything off. The first screen names its keys, so they always play.
    if (lead.isPaused && !key.startsWith('Arrow') && !isOnTable && station !== first) return
    if (key === ' ') {
      event.preventDefault()
      // Some browsers press a button only when the key goes up.
      if (isByHand && target !== document.body) (target as HTMLElement).blur()
    }
    if (event.repeat || held.has(code)) return
    lead.ask(station)
    for (const side of sides) station.press(side, true, event, code)
    held.set(code, (event) => sides.forEach((side) => station.press!(side, false, event, code)))
  })
  const letGo = (code: string, event: Event): void => {
    held.get(code)?.(event)
    held.delete(code)
  }
  addEventListener('keyup', (event) => letGo(event.code, event))
  onLeave((event) => [...held.keys()].forEach((code) => letGo(code, event)))
}
