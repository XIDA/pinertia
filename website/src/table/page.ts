// What all tables of the homepage share: the canvas, the clock, and the ways in which a visitor touches something.
import type { World, World2D } from 'pinertia'
import type { DebugKind } from 'pinertia/debug'
import type { Play } from 'pinertia/play'
import type { Group } from 'three'
import type { Clock, Part } from './clock.ts'
import type { Side } from './hero.ts'
import type { Place, Stage } from './stage.ts'

export interface Page {
  readonly stage: Stage
  readonly clock: Clock
  /** Nothing moves by itself: the visitor has pressed the pause, or asks for less motion. */
  readonly isStill: boolean
  /** Somebody plays this table, so it moves, also while everything else stands. */
  ask(part: Part): void
}

/** The game behind a picture, for the debug drawing. Its lines stand in this group. */
export interface Game {
  readonly from: World | World2D | Play | Play<World2D>
  readonly is2D?: boolean
  readonly group: Group
  /** While it sinks into the page or stands up, all of it has only this share of its height. */
  readonly high?: number
  /** Only these lines say something here. */
  readonly kinds?: readonly DebugKind[]
  /** So many balls are there, if they can be many. */
  readonly balls?: number
}

/** A table with everything around it that one can press. */
export interface Station {
  readonly part: Part & { readonly group: Group }
  /** Its main button. The space bar presses it. On the first screen, it is the list of the keys, and the space bar moves both flippers. */
  readonly main: HTMLElement
  /** The game that one sees now. */
  game(): Game
  /** Where its table stands in the window. */
  corner(box: DOMRect): Place
  /** Plays its next round by itself. Until somebody has touched the station, each round has other values, so that one sees what the controls do. */
  next(): void
  /** The window has another size. */
  resize?(): void
  /** Nothing may move any more, so nothing waits for a press of the visitor either. */
  stop?(): void
  /** The button of a flipper. `who` holds it: a key, or a finger. */
  press?(side: Side, on: boolean, event: Event, who?: unknown): void
}

export const find = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T
/** The visitor asks for less motion, so nothing moves by itself. */
export const isCalm = matchMedia('(prefers-reduced-motion: reduce)')

/** Puts words into the page, but only new ones: a reader for the screen may say each change. */
export function say(element: HTMLElement, words: string): void {
  if (element.textContent !== words) element.textContent = words
}

/** The rounds of a station until somebody has touched it. */
export class Show {
  /** The visitor has chosen a value, so it stays. */
  isChosen = false
  private rounds = 0
  private readonly id: string

  constructor(id: string) {
    this.id = id
  }

  /** The value of the next round. There is none if somebody has a hand on a slider of this station, or is about to. */
  next(values: readonly number[]): number | undefined {
    if (this.isChosen || find(this.id).querySelector('.controls:hover, input:focus')) return undefined
    return values[this.rounds++ % values.length]
  }
}

/** The place of a table that fills its box from the left to the right. */
export const inArea = ({ left, right, high }: { left: number; right: number; high: number }) => (box: DOMRect): Place => {
  const pixels = box.width / (right - left)
  return { x: box.left - left * pixels, y: box.top + high * pixels, pixels }
}

/** A slider with its value in words beside it. */
export class Slider {
  /** All sliders that a finger drags now. */
  static readonly dragged = new Set<Slider>()
  readonly input: HTMLInputElement
  private readonly words: HTMLElement
  private readonly say: (value: number) => string
  /** The finger that drags it. Another one on the page does not count. */
  private finger: number | undefined
  /** `end` has not heard yet of the last change. */
  private isOpen = false
  /** Hears when a finger takes the thumb, and when it lets go. */
  onHold: ((on: boolean) => void) | undefined

  /** `say` puts a value into words. */
  constructor(id: string, say: (value: number) => string) {
    this.input = find<HTMLInputElement>(id)
    this.words = find(`${id}-value`)
    this.say = say
    this.input.addEventListener('pointerdown', (event) => this.drag(this.finger ?? event.pointerId))
    this.input.addEventListener('pointercancel', ({ pointerId }) => pointerId === this.finger && this.drag(undefined))
    this.input.addEventListener('keydown', () => this.drag(undefined))
    onLeave(() => this.drag(undefined))
  }

  private drag(finger: number | undefined): void {
    if (finger === this.finger) return
    this.finger = finger
    this.onHold?.(finger !== undefined)
    if (finger === undefined) Slider.dragged.delete(this)
    else Slider.dragged.add(this)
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
        this.drag(undefined)
        // The arrow keys belong to the flippers again. Somebody who came with the keyboard stays here.
        this.input.blur()
      })
    })
  }
}

/** Buttons, and tables, that do the same with a click. */
export const tapOn = (all: readonly HTMLElement[], act: () => void): void => all.forEach((one) => one.addEventListener('click', act))

/** Another window, or another tab, hears how a finger or a key goes up. So whatever is held lets go. */
export const onLeave = (act: (event: Event) => void): void => ['blur', 'visibilitychange'].forEach((type) => addEventListener(type, act))

/** A tap that one hears only when the finger has gone already. So the flipper goes up for a moment. */
function tap(press: NonNullable<Station['press']>, side: Side, event: Event): void {
  press(side, true, event, 'tap')
  setTimeout(() => press(side, false, new Event('up'), 'tap'), 150)
}

/** The left half of a table is the left flipper, and the right half the other one. A mouse holds it. A finger holds it only while `isPlaying` says so. Else it taps, so that a swipe only scrolls. */
export function onSides(table: HTMLElement, press: NonNullable<Station['press']>, isPlaying: () => boolean = () => false): void {
  const sideOf = ({ clientX }: MouseEvent): Side => {
    const { left, width } = table.getBoundingClientRect()
    return clientX < left + width / 2 ? 'left' : 'right'
  }
  const isOther = ({ target }: Event): boolean => (target as Element).closest('a, button, .command') !== null
  const held = new Map<number, Side>()
  let isTap = true
  const letGo = (event: Event, pointer = (event as PointerEvent).pointerId): void => {
    const side = held.get(pointer)
    if (held.delete(pointer)) press(side!, false, event, pointer)
  }
  table.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || isOther(event)) return
    isTap = event.pointerType !== 'mouse' && !isPlaying()
    if (isTap) return
    letGo(event)
    held.set(event.pointerId, sideOf(event))
    press(sideOf(event), true, event, event.pointerId)
  })
  table.addEventListener('click', (event) => {
    if (isTap && !isOther(event)) tap(press, sideOf(event), event)
  })
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, (event) => letGo(event))
  onLeave((event) => [...held.keys()].forEach((pointer) => letGo(event, pointer)))
}

/** The buttons that somebody can hold, and what holds them for a key that stands on no button. */
const holders = new WeakMap<HTMLElement, (on: boolean, event: Event) => void>()
/** A key presses this button, or lets it go, as if it stood on it. */
export function pressFor(button: HTMLElement, on: boolean, event: Event): void {
  const hold = holders.get(button)
  if (hold) hold(on, event)
  // Any other button counts one press.
  else if (on) button.click()
}

/** A button that counts from the moment when it goes down, by a finger, the mouse, or the keyboard, until the same one lets go. After a `pointercancel`, the finger only wanted to scroll. */
export function onHold(button: HTMLElement, act: (on: boolean, event: Event) => void): void {
  /** The pointer or the key that holds it. */
  let hand: unknown
  const press = (who: unknown, event: Event): void => {
    if (hand !== undefined) return
    hand = who
    act(true, event)
  }
  const letGo = (who: unknown, event: Event): void => {
    if (hand === undefined || who !== hand) return
    hand = undefined
    act(false, event)
  }
  holders.set(button, (on, event) => (on ? press : letGo)('key', event))
  button.addEventListener('pointerdown', (event) => event.button === 0 && press(event.pointerId, event))
  for (const type of ['pointerup', 'pointercancel', 'pointerleave'] as const) button.addEventListener(type, (event) => letGo(event.pointerId, event))
  button.addEventListener('blur', (event) => letGo(hand, event))
  onLeave((event) => letGo(hand, event))
  button.addEventListener('keydown', (event) => {
    if ((event.key !== ' ' && event.key !== 'Enter') || event.repeat) return
    event.preventDefault()
    press(event.key, event)
  })
  button.addEventListener('keyup', (event) => {
    if (event.key !== ' ' && event.key !== 'Enter') return
    event.preventDefault() // some browsers click only now
    letGo(event.key, event)
  })
  // A reader for the screen clicks without a press, so the button stays down for a moment.
  button.addEventListener('click', (event) => {
    if (event.detail !== 0 || hand !== undefined) return
    press('click', event)
    setTimeout(() => letGo('click', event), 150)
  })
}
