// Just enough of a browser to press buttons, swipe, and drag sliders without one. The frames come when the test says so.
import { MeshPhongMaterial } from 'three'
import en from '../src/locales/en.json' with { type: 'json' }
import { Clock } from '../src/table/clock.ts'
import type { Page, Station } from '../src/table/page.ts'
import type { Stage } from '../src/table/stage.ts'

type Hear = (event: object) => void
export interface Details {
  readonly at?: number
  readonly [name: string]: unknown
}

/** Each look at the clock comes so many ms after the last one. So a step costs the same on each computer, and a slow one ends no try. Chosen: much less than half of a frame for all steps in it. */
const QUICK = 0.01
let [time, cost] = [0, QUICK]
performance.now = () => (time += cost)

/** From now on, each step of the engine takes so many ms, until the test is over. */
export function costs(ms: number, test: () => void): void {
  cost = ms
  try {
    test()
  } finally {
    cost = QUICK
  }
}

/** An element. It makes what a script looks for in it. */
export class Fake {
  readonly dataset: Record<string, string> = {}
  readonly style: Record<string, unknown> = { setProperty() {} }
  readonly children: Fake[] = []
  readonly tag: string
  private readonly names: Record<string, string> = {}
  private readonly hears = new Map<string, Hear[]>()
  /** What `closest` and `querySelector` find. */
  readonly found: Record<string, Fake | null> = { '.controls:hover, input:focus': null }
  parentElement: Fake | null = null
  textContent = ''
  innerHTML = ''
  value = ''
  checked = false
  ariaLive = ''
  clientWidth = 800
  clientHeight = 130
  offsetHeight = 0
  readonly classList = { toggle() {}, add() {}, remove() {} }

  constructor(tag = 'div') {
    this.tag = tag
  }
  addEventListener(type: string, hear: Hear): void {
    this.hears.set(type, [...(this.hears.get(type) ?? []), hear])
  }
  hear(event: { readonly type: string }): void {
    for (const one of this.hears.get(event.type) ?? []) one(event)
  }
  setAttribute(name: string, value: string): void {
    this.names[name] = value
  }
  getAttribute(name: string): string | null {
    return this.names[name] ?? null
  }
  toggleAttribute(name: string, on: boolean): void {
    if (on) this.names[name] = ''
    else delete this.names[name]
  }
  append(child: Fake): void {
    this.children.push(child)
  }
  replaceChildren(): void {
    this.children.length = 0
  }
  querySelector(what: string): Fake | null {
    const [, name] = /data-name="([^"]+)"/.exec(what) ?? []
    if (name) return this.children.find(({ dataset }) => dataset['name'] === name) ?? null
    return (this.found[what] ??= what in this.found ? null : new Fake())
  }
  /** Those of its own children with this tag. */
  querySelectorAll(tag: string): Fake[] {
    return this.children.filter((one) => one.tag === tag)
  }
  contains(other: Fake): boolean {
    return other === this || this.children.includes(other)
  }
  closest(what: string): Fake | null {
    return what.split(', ').includes(this.tag) ? this : null
  }
  getBoundingClientRect(): object {
    return { left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600 }
  }
  blur(): void {}
  /** As a script does it: nobody has pressed, so there is no `detail`. */
  click(): void {
    fire(this, 'click', { detail: 0 })
  }
  before(): void {}
  prepend(): void {}
}

const elements = new Map<string, Fake>()
/** The element with this id. */
export const byId = (id: string): Fake => {
  if (!elements.has(id)) elements.set(id, new Fake(/-(go|many|left|right)$/.test(id) ? 'button' : 'div'))
  return elements.get(id)!
}
/** One of the two buttons of a demo. Each page here has two demos. */
export const demoButton = (does: 'debug' | 'pause', demo = 0): Fake => {
  const one = byId(`${does} of demo ${demo}`)
  one.parentElement ??= byId(`buttons of demo ${demo}`)
  return one
}
/** Everything that the page says now. */
export const texts = (): string[] => [...elements.values()].flatMap(({ textContent, innerHTML }) => [textContent, innerHTML]).filter(Boolean)
// The tables read their texts from the page as soon as they are loaded.
byId('words').textContent = JSON.stringify({ table: en.table })
const everywhere = new Fake('window')
/** The window, too, but it hears before the thing itself. */
const first = new Fake('window')
export const body = new Fake('body')
let frames: ((now: number) => void)[] = []
/** The time of the last frame, in ms. */
export let now = 0
Object.assign(globalThis, {
  innerHeight: 600,
  document: { hidden: false, body, documentElement: { lang: 'en' }, addEventListener() {}, getElementById: byId, querySelectorAll: (what: string) => ['debug', 'pause'].flatMap((does) => (what === `[data-does='${does}']` ? [0, 1].map((demo) => demoButton(does as 'debug', demo)) : [])), createElementNS: (_: string, tag: string) => new Fake(tag) },
  matchMedia: () => ({ matches: false, addEventListener() {} }),
  addEventListener: (type: string, hear: Hear, how?: { readonly capture?: boolean }) => (how?.capture ? first : everywhere).addEventListener(type, hear),
  requestAnimationFrame: (frame: (now: number) => void) => frames.push(frame),
  IntersectionObserver: class {
    private readonly tell: (entries: object[]) => void
    constructor(tell: (entries: object[]) => void) {
      this.tell = tell
    }
    observe(target: object): void {
      this.tell([{ target, isIntersecting: true }])
    }
    disconnect(): void {}
  },
})

/** Something happens to an element, and then the whole window hears of it. `at` is the time in ms: now, if nothing else is said. */
export function fire(target: Fake, type: string, details: Details = {}): { isPrevented: boolean } {
  const event = {
    type, target, timeStamp: details.at ?? now, button: 0, detail: 1, pointerId: 1, pointerType: 'mouse', clientX: 0, isPrevented: false,
    preventDefault() { this.isPrevented = true },
    isStopped: false,
    stopPropagation() { this.isStopped = true },
    ...details,
  }
  first.hear(event)
  target.hear(event)
  if (!event.isStopped) everywhere.hear(event)
  return event
}

/** Frames come for so many ms, one each `every` ms. */
export function wait(ms: number, every = 16): void {
  for (const end = now + ms; now < end; ) {
    now += every
    const all = frames
    frames = []
    for (const frame of all) frame(now)
  }
}

const paint = [{}, {}, {}]
/** A page with one station on it, which always may move. */
export function pageWith(make: (page: Page) => Station): { readonly station: Station; readonly page: Page & { isStill: boolean } } {
  elements.clear()
  frames = []
  const stage = { ball: new MeshPhongMaterial(), stripe: new MeshPhongMaterial(), paints: { ink: paint, coral: paint, rail: paint }, level: 0, simplest: 1, setLevel() {}, draw() {} } as unknown as Stage
  const page = { stage, clock: new Clock(stage), isStill: false, ask() {} }
  const station = make(page)
  page.clock.add(station.part)
  return { station, page }
}
