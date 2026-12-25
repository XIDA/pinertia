// Where the words of the first screen stand. The sizes of the texts are those of a real browser, rounded.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import en from '../src/locales/en.json' with { type: 'json' }
import { byId, Fake, pageWith } from './fake-page.ts'

const { firstScreen } = await import('../src/table/first-screen.ts')

/** The first screen in a window of this size, with cards that are so high. */
function screenIn(width: number, height: number, cards: number, isStill = false) {
  const place = { now: '' }
  Object.assign(globalThis, {
    matchMedia: () => ({ matches: width / height <= 1.15, addEventListener() {} }),
    getComputedStyle: () => ({ minHeight: `${Math.max(height, width / height <= 1.15 ? 480 : 320)}px`, fontSize: '16px' }),
  })
  const lights = new Fake('svg')
  Object.assign(document, {
    fonts: { status: 'loaded' },
    querySelector: () => lights,
    createRange: () => ({ selectNodeContents() {}, getBoundingClientRect: () => ({ width: 100, bottom: 100 }) }),
  })
  const made = pageWith((page) => {
    byId('hero').clientWidth = width
    byId('bar').offsetHeight = 56
    byId('cards').offsetHeight = cards
    byId('goal').offsetHeight = 28
    Object.assign(byId('goal').classList, { toggle: (name: string, on: boolean) => on && (place.now = name) })
    Object.assign(page.stage, { paints: { ink: [{}, {}], coral: [{}, {}], rail: [{}, {}] }, mask: {}, shade: {} })
    Object.assign(page, { isStill })
    return firstScreen(page)
  })
  const press = (side: 'left' | 'right', on: boolean): void => made.station.press!(side, on, { type: on ? 'keydown' : 'keyup', timeStamp: 0 } as Event)
  /** So many seconds pass, but not more than until nothing moves any more. */
  const wait = (seconds: number): number => {
    let passed = 0
    for (; passed < seconds && made.station.part.isAwake; passed += 1 / 60) {
      made.station.part.go(1 / 60)
      made.station.part.show(1 / 60)
    }
    return passed
  }
  return { ...made, place, press, wait }
}

/** A window of this size, with cards that are so high. The place of the goal, its distance from the top of the first screen in pixels, and how often something is written into it when the window gets wider while somebody plays. */
function goalIn(width: number, height: number, cards: number): { readonly place: string; readonly top: number; readonly written: number } {
  const { station, page, place, press } = screenIn(width, height, cards)
  const [goal, top] = [byId('goal'), parseFloat(String(byId('goal').style['top']))]
  // While the table plays itself, no reader for the screen says what stands there.
  assert.deepEqual([goal.innerHTML, goal.ariaLive], [en.table.demo, 'off'])
  // While everything stands, nothing plays, and it says so at once.
  for (const isStill of [true, false]) {
    page.isStill = isStill
    station.part.show(0)
    assert.equal(goal.innerHTML, isStill ? en.table.goal : en.table.demo)
  }
  press('left', true)
  press('left', false)
  assert.deepEqual([goal.innerHTML, goal.ariaLive], [en.table.goal, 'polite'])
  let written = 0
  for (const name of ['textContent', 'innerHTML']) Object.defineProperty(goal, name, { set: () => written++ })
  byId('hero').clientWidth = width + 100
  station.resize!()
  return { place: place.now, top, written }
}

test('on a short phone, the goal stands with the words below the table, because they take its room', () => {
  for (const [width, height, cards] of [[390, 664, 215], [375, 667, 215], [320, 568, 260]] as const) assert.equal(goalIn(width, height, cards).place, 'below', `${width} x ${height}`)
  const tall = goalIn(390, 844, 215)
  assert.equal(tall.place, '')
  assert.ok(tall.top > 56 && tall.top < 844 - 215, `${tall.top}`)
})

test('a window that changes its size does not write the goal again, because a reader for the screen would say it again', () => {
  for (const [width, height, cards] of [[390, 844, 215], [1440, 900, 200]] as const) assert.equal(goalIn(width, height, cards).written, 0, `${width} x ${height}`)
})

test('the table rests after its balls, and goes on when somebody is there', () => {
  const { station, wait } = screenIn(1440, 900, 200)
  for (let round = 0; round < 2; round++) {
    assert.ok(station.part.isAwake)
    const passed = wait(300)
    assert.ok(passed > 5 && passed < 300, `it plays for ${passed} s`)
    station.next()
  }
})

test('while everything stands, a flipper comes down when it is let go, and then nothing is drawn any more', () => {
  for (const sides of [['left'], ['right'], ['left', 'right']] as const) {
    const { station, press, wait } = screenIn(1440, 900, 200, true)
    assert.equal(station.part.isAwake, false, 'a ball lies in the P')
    for (const side of sides) press(side, true)
    // The ball is lost, and the next one lies in the P. The keys are still down.
    const passed = wait(120)
    assert.ok(passed > 1 && passed < 120)
    for (const side of sides) press(side, false)
    assert.equal(station.part.isAwake, true)
    const way = wait(5)
    assert.ok(way > 0.02 && way < 1, `on its way for ${way} s`)
  }
})

test('a window that changes its size while everything stands keeps a ball', () => {
  const { station, page } = screenIn(1440, 900, 200)
  for (let frame = 0; frame < 200; frame++) station.part.go(1 / 60)
  page.isStill = true
  byId('hero').clientWidth = 1200
  const balls = (): number => station.part.group.children[0]!.children.filter(({ visible, scale }) => visible && scale.x > 5).length
  station.resize!()
  station.part.show(0)
  assert.equal(balls(), 1)
  assert.equal(station.part.isAwake, false)
})
