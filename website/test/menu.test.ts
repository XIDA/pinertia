// The menu at the end of the bar: it has the links without room, a link closes it, and what only changes something leaves it open.
import assert from 'node:assert/strict'
import { test } from 'node:test'

/** One thing of the page, with only what src/table/bar.ts asks of it. */
class Thing {
  open = false
  id = ''
  lines: Thing[] = []
  link: Thing | undefined
  readonly names = new Map<string, string>()
  private readonly hears = new Map<string, (event: object) => void>()
  readonly href: string
  constructor(href = '') {
    this.href = href
  }
  get hash() { return this.href }
  closest = (what: string): Thing | null => (what === 'section' || this.href ? this : null)
  contains = (other: Thing): boolean => other !== elsewhere
  hasAttribute = (name: string): boolean => this.names.has(name)
  setAttribute = (name: string, value: string): unknown => this.names.set(name, value)
  removeAttribute = (name: string): unknown => this.names.delete(name)
  toggleAttribute = (name: string, on: boolean): unknown => (on ? this.names.set(name, '') : this.names.delete(name))
  addEventListener = (type: string, hear: (event: object) => void): unknown => this.hears.set(type, hear)
  dispatchEvent = (): void => {}
  hear = (type: string, event: object = {}): unknown => this.hears.get(type)?.(event)
  append = (one: Thing): unknown => (this.link = one)
  replaceChildren = (...lines: Thing[]): unknown => (this.lines = lines)
  cloneNode = (): Thing => Object.assign(new Thing(this.href), { names: new Map(this.names) })
  focus = (): unknown => (page.activeElement = this)
  blur = (): unknown => (page.activeElement = elsewhere)
}
const elsewhere = new Thing()
const links = ['#shot', '#wall', '#tape'].map((href) => new Thing(href))
const [bar, more, over, summary, root, first, footer] = Array.from({ length: 7 }, () => new Thing()) as [Thing, Thing, Thing, Thing, Thing, Thing, Thing]
const page = { activeElement: elsewhere, documentElement: root, createElement: () => new Thing(), querySelector: (what: string): Thing => ({ '#bar': bar, '#hero': first, footer })[what] ?? new Thing(what) }
Object.assign(bar, { querySelector: () => more, querySelectorAll: (what: string) => (what === '.parts a' ? links : links.filter((one) => one.hasAttribute('data-over'))) })
Object.assign(more, { querySelector: (what: string) => (what === '#over' ? over : summary) })
const windowHears = new Map<string, (event: object) => void>()
Object.assign(globalThis, {
  document: page,
  addEventListener: (type: string, hear: (event: object) => void) => windowHears.set(type, hear),
  IntersectionObserver: class { observe(): void {} },
})
await import('../src/table/bar.ts')
const has = (): string[] => over.lines.map(({ link }) => `${link!.href}${link!.hasAttribute('aria-current') ? ' now' : ''}`)

test('it has the links that have no room, and the one that one sees is marked, also after that has changed', () => {
  for (const one of links.slice(1)) one.setAttribute('data-over', '')
  links[1]!.setAttribute('aria-current', 'true')
  more.open = true
  more.hear('toggle')
  assert.deepEqual(has(), ['#wall now', '#tape'])
  assert.ok(over.lines.every(({ link }) => !link!.hasAttribute('data-over')), 'or nobody sees them there')
  const before = over.lines
  more.hear('toggle')
  assert.equal(over.lines, before, 'the same lines keep the focus')
  links[1]!.removeAttribute('aria-current')
  links[2]!.setAttribute('aria-current', 'true')
  more.hear('toggle')
  assert.deepEqual(has(), ['#wall', '#tape now'])
})

test('a link closes it, and light and dark leaves it open', () => {
  more.open = true
  page.activeElement = more
  more.hear('click', { target: new Thing(), detail: 1 })
  assert.ok(more.open, 'a button')
  more.hear('click', { target: new Thing('#wall'), detail: 1 })
  assert.ok(!more.open && page.activeElement === elsewhere, 'the space bar belongs to the flippers after the mouse')
  more.open = true
  page.activeElement = more
  more.hear('click', { target: new Thing('#wall'), detail: 0 })
  assert.ok(!more.open && page.activeElement === summary, 'the keyboard goes on from the dots')
})
