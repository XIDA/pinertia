// What has no room in the bar is in its menu, and the menu never leaves the window. The script is the one that runs in the page, on a bar whose things have given widths.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'

const script = /<script is:inline>([\s\S]*)<\/script>/.exec(readFileSync(new URL('../src/components/FitBar.astro', import.meta.url), 'utf8'))![1]!

/** One thing of the bar. It knows only what the script asks for. */
class Thing {
  readonly names = new Set<string>()
  readonly classList = { add: (name: string) => this.names.add(name), remove: (name: string) => this.names.delete(name) }
  readonly attributes = new Map<string, string>()
  open = false
  filled = 0
  readonly hears = new Map<string, () => void>()
  readonly own: number
  readonly children: Thing[]
  readonly hash: string
  constructor(own: number, children: Thing[] = [], hash = '') {
    this.own = own
    this.children = children
    this.hash = hash
  }
  setAttribute = (name: string, value: string): unknown => this.attributes.set(name, value)
  removeAttribute = (name: string): unknown => this.attributes.delete(name)
  hasAttribute = (name: string): boolean => this.attributes.has(name)
  addEventListener = (type: string, hear: () => void): unknown => this.hears.set(type, hear)
  dispatchEvent = (): number => this.filled++
  isThere = (): boolean => !this.hasAttribute('data-over')
  /** With small letters, it needs a tenth less, as in the style. */
  wide = (letters: number): number => (this.isThere() ? this.own * letters + this.children.reduce((sum, one) => sum + one.wide(letters), 0) : 0)
}

function barOf({ window: wide, names, hash = '' }: { window: number; names: readonly number[]; hash?: string }) {
  const parts = names.map((wide, i) => new Thing(wide, [], `#${i}`))
  const [mark, version, docs, more] = [new Thing(44), new Thing(60), new Thing(50), new Thing(44)]
  const bar = new Thing(0, [mark, new Thing(0, parts), version, docs, more])
  const root = new Thing(0)
  const things = [...parts, docs]
  let watch = (): void => {}
  const seen: Thing[] = []
  Object.assign(bar, {
    querySelector: (name: string) => (name === '.docs' ? docs : version),
    querySelectorAll: (name: string) => name === '.parts a' ? parts : [version, ...things].filter((one) => one.hasAttribute('data-over')),
    getBoundingClientRect: () => ({ right: wide }),
  })
  const endOf = (one: Thing): number => bar.children.slice(0, bar.children.indexOf(one) + 1).reduce((sum, child) => sum + child.wide(bar.names.has('tight') ? 0.9 : 1), 0)
  for (const one of bar.children) Object.assign(one, { getBoundingClientRect: () => ({ right: endOf(one) }) })
  const page = {
    document: { documentElement: root, getElementById: (id: string) => ({ bar, more })[id] },
    location: { hash },
    getComputedStyle: () => ({ paddingRight: '0px' }),
    Event: class {},
    ResizeObserver: class {
      constructor(hear: () => void) {
        watch = hear
      }
      observe = (one: Thing): unknown => seen.push(one)
    },
  }
  // Safari 15 does not have them, and without this script nobody gets out of a narrow bar.
  runInNewContext(`for (const name of ['toSorted', 'toReversed', 'toSpliced', 'findLast', 'with']) delete Array.prototype[name];${script}`, page)
  const check = (what: string): void => {
    const over = things.filter((one) => one.hasAttribute('data-over'))
    assert.ok(endOf(more) <= wide + 0.5, `${what}: the end of the bar is at ${endOf(more)}`)
    if (over.length > 0 || bar.names.has('tight')) assert.ok(version.hasAttribute('data-over'), `${what}: the version goes first`)
    else if (version.hasAttribute('data-over')) assert.ok(endOf(more) + version.own > wide, `${what}: the version has room`)
    const widest = Math.max(0, ...over.map(({ own }) => own))
    if (widest > 0) assert.ok(endOf(more) + widest * 0.9 > wide, `${what}: all of it has room, but something is behind the dots`)
  }
  return { bar, root, parts, version, docs, more, seen, check, resize: (now: number) => ((wide = now), watch()), part: () => bar.hears.get('part')!() }
}

const LANGUAGES = [[60, 45, 65, 50, 55, 65, 55], [65, 60, 65, 75, 65, 110, 80], [80, 35, 50, 60, 35, 90, 40]] // prettier-ignore

test('everything has room or is in the menu, at each width and for each part of the page', () => {
  for (const names of LANGUAGES)
    for (let window = 150; window < 1300; window += 7) {
      const { bar, root, parts, docs, check, part } = barOf({ window, names })
      check(`first screen, ${window} px`)
      // The documentation goes only when no part is left, or only the one that one sees.
      if (docs.hasAttribute('data-over')) assert.ok(parts.every((one) => one.hasAttribute('data-over')), `${window} px`)
      root.setAttribute('data-past', '')
      for (const here of parts) {
        for (const one of parts) one.removeAttribute('aria-current')
        here.setAttribute('aria-current', 'true')
        part()
        check(`part ${parts.indexOf(here)}, ${window} px`)
        if (parts.some((one) => one.isThere())) assert.ok(here.isThere(), `${window} px: the part that one sees is the last one to go`)
        if (docs.hasAttribute('data-over')) assert.ok(parts.every((one) => one === here || one.hasAttribute('data-over')), `${window} px`)
      }
      if (window > 1100) assert.ok(!bar.names.has('tight'), `${window} px: large letters where there is room`)
    }
})

test('the bar is fitted again when the window or the letters change, and an open menu gets new lines and stays open', () => {
  const { bar, version, more, seen, check, resize } = barOf({ window: 390, names: LANGUAGES[0]! })
  assert.ok([bar, ...bar.children].every((one) => seen.includes(one)), 'it hears of all of them')
  check('a phone')
  more.open = true
  resize(320)
  check('narrower')
  assert.ok(more.open && more.filled > 0)
  resize(1400)
  check('wide')
  assert.ok(!bar.names.has('tight') && version.isThere(), 'the letters are large again, and the version is back')
  assert.ok(more.open, 'the menu has more than what has no room')
})

test('an address that leads to a part shows the bar of that part from the start', () => {
  const { root, parts } = barOf({ window: 390, names: LANGUAGES[0]!, hash: '#5' })
  assert.ok(root.hasAttribute('data-past') && parts[5]!.isThere() && parts[5]!.hasAttribute('aria-current'))
  assert.ok(barOf({ window: 390, names: LANGUAGES[0]!, hash: '#features' }).root.hasAttribute('data-past'), 'the list of features is below the first screen, too')
  assert.ok(!barOf({ window: 390, names: LANGUAGES[0]! }).root.hasAttribute('data-past'))
})
