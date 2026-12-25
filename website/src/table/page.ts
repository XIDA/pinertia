// What all tables of the homepage share: the canvas, the clock, and the ways in which a visitor touches something.
import type { Group } from 'three'
import type { Clock, Part } from './clock.ts'
import type { Side } from './hero.ts'
import type { Place, Stage } from './stage.ts'

export interface Page {
  readonly stage: Stage
  readonly clock: Clock
  /** Nothing moves by itself: the visitor has pressed the pause, or asks for less motion. */
  readonly isStill: boolean
}

/** A table with everything around it that one can press. */
export interface Station {
  readonly part: Part & { readonly group: Group }
  /** Where its table stands in the window. */
  corner(box: DOMRect): Place
  /** Plays its next round by itself. Until somebody has touched the station, each round has other values, so that one sees what the controls do. */
  next(): void
  /** The window has another size. */
  resize?(): void
  /** The button of a flipper. `who` holds it: a key, or a finger. */
  press?(side: Side, on: boolean, event: Event, who?: unknown): void
}

export const find = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T
/** The visitor asks for less motion, so nothing moves by itself. */
export const isCalm = matchMedia('(prefers-reduced-motion: reduce)')
/** Somebody has a hand on a slider of this station, or is about to. So no value changes by itself. */
export const isHeld = (id: string): boolean => find(id).querySelector('.controls:hover, input:focus') !== null
export const inWords = new Intl.NumberFormat('en-US').format

/** The place of a table that fills its box from the left to the right. */
export const inArea = ({ left, right, high }: { left: number; right: number; high: number }) => (box: DOMRect): Place => {
  const pixels = box.width / (right - left)
  return { x: box.left - left * pixels, y: box.top + high * pixels, pixels }
}

/** A slider with its value in words beside it. */
export class Slider {
  readonly input: HTMLInputElement
  private readonly words: HTMLElement
  private readonly say: (value: number) => string
  /** The finger that drags it. Another one on the page does not count. */
  private finger: number | undefined
  /** `end` has not heard yet of the last change. */
  private isOpen = false

  /** `say` puts a value into words. */
  constructor(id: string, say: (value: number) => string) {
    this.input = find<HTMLInputElement>(id)
    this.words = find(`${id}-value`)
    this.say = say
    this.input.addEventListener('pointerdown', (event) => { this.finger ??= event.pointerId })
    for (const type of ['keydown', 'pointercancel']) this.input.addEventListener(type, () => { this.finger = undefined })
  }

  get value(): number {
    return Number(this.input.value)
  }

  /** Moves the thumb, and says the value in other `words` if it is not exactly one of the slider. */
  set(value: number, words = this.say(value)): void {
    this.input.value = String(value)
    this.words.textContent = words
    this.input.setAttribute('aria-valuetext', words)
  }

  /** `move` hears each change, and `end` the last one. A key ends at once, and a finger when it lets go. */
  on(move: (value: number) => void, end: (value: number, isDragged: boolean) => void): void {
    const finish = (): void => {
      if (!this.isOpen) return
      this.isOpen = false
      end(this.value, this.finger !== undefined)
    }
    this.input.addEventListener('input', () => {
      this.isOpen = true
      this.set(this.value)
      move(this.value)
    })
    this.input.addEventListener('change', finish)
    addEventListener('pointerup', ({ pointerId }) => {
      if (pointerId !== this.finger) return
      setTimeout(() => {
        // A drag that ends where it began is no `change` for the browser.
        finish()
        this.finger = undefined
        // The arrow keys belong to the flippers again. Somebody who came with the keyboard stays here.
        this.input.blur()
      })
    })
  }
}

/** Buttons, and tables, that do the same with a click. */
export const tapOn = (all: readonly HTMLElement[], act: () => void): void => all.forEach((one) => one.addEventListener('click', act))

/** A tap that one hears only when the finger has gone already. So the flipper goes up for a moment. */
export function tap(press: NonNullable<Station['press']>, side: Side, event: Event): void {
  press(side, true, event, 'tap')
  setTimeout(() => press(side, false, new Event('up'), 'tap'), 150)
}

/** The left half of a table is the left flipper, and the right half the other one. A mouse holds it, and a finger taps. So a swipe only scrolls. */
export function onSides(table: HTMLElement, press: NonNullable<Station['press']>): void {
  const sideOf = ({ clientX }: MouseEvent): Side => {
    const { left, width } = table.getBoundingClientRect()
    return clientX < left + width / 2 ? 'left' : 'right'
  }
  let held: Side | undefined
  let isMouse = false
  table.addEventListener('pointerdown', (event) => {
    isMouse = event.pointerType === 'mouse'
    if (isMouse && event.button === 0) press((held = sideOf(event)), true, event, 'mouse')
  })
  for (const type of ['pointerup', 'pointercancel', 'blur'])
    addEventListener(type, (event) => {
      if (held) press(held, false, event, 'mouse')
      held = undefined
    })
  table.addEventListener('click', (event) => isMouse || tap(press, sideOf(event), event))
}

/** A button that counts from the moment when it goes down, by a finger, the mouse, or the keyboard, as long as it is held. After a `pointercancel`, the finger only wanted to scroll. */
export function onHold(button: HTMLElement, act: (on: boolean, event: Event) => void): void {
  let isOn = false
  const set = (on: boolean, event: Event): void => {
    if (on === isOn) return
    isOn = on
    act(on, event)
  }
  button.addEventListener('pointerdown', (event) => event.button === 0 && set(true, event))
  for (const type of ['pointerup', 'pointercancel', 'pointerleave', 'blur']) button.addEventListener(type, (event) => set(false, event))
  button.addEventListener('keydown', (event) => {
    if ((event.key !== ' ' && event.key !== 'Enter') || event.repeat) return
    event.preventDefault()
    set(true, event)
  })
  button.addEventListener('keyup', (event) => {
    if (event.key !== ' ' && event.key !== 'Enter') return
    event.preventDefault() // some browsers click only now
    set(false, event)
  })
  // A reader for the screen clicks without a press, so the button stays down for a moment.
  button.addEventListener('click', (event) => {
    if (event.detail !== 0 || isOn) return
    set(true, event)
    setTimeout(() => set(false, event), 150)
  })
}
