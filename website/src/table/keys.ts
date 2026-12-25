// The keys of the flippers. They belong to the table that plays now.
import type { Side } from './hero.ts'
import type { Lead } from './lead.ts'
import type { Station } from './page.ts'

const SIDES: Readonly<Record<string, readonly Side[]>> = { ArrowLeft: ['left'], ArrowRight: ['right'], a: ['left'], KeyA: ['left'], d: ['right'], KeyD: ['right'], ' ': ['left', 'right'] }

/** `first` is the station of the first screen. Nothing hears a key while `isOff` says that no table can be drawn. */
export function onKeys(lead: Lead<Station>, first: Station, isOff: () => boolean): void {
  const held = new Map<string, (event: Event) => void>()
  addEventListener('keydown', (event) => {
    const { key, code, target } = event
    // The letter on the key, or its place on other keyboards.
    const sides = SIDES[key] ?? SIDES[key.toLowerCase()] ?? SIDES[code]
    if (!sides || isOff() || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if ((target as Element).closest('input, textarea, select, pre')) return
    const station = lead.now
    if (!station?.press) return
    // The space bar belongs to the page and to its buttons. Only on the first screen, whose words say so, and on a table that has the focus, it is for both flippers.
    const isOnTable = target === station.part.element
    if (key === ' ' && !isOnTable && !(station === first && target === document.body)) return
    // Letters must be off when somebody turns everything off. On a table that has the focus, they are a wish to play it.
    if (lead.isPaused && !key.startsWith('Arrow') && !isOnTable) return
    if (key === ' ') event.preventDefault()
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
  addEventListener('blur', (event) => [...held.keys()].forEach((code) => letGo(code, event)))
}
