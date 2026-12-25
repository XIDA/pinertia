// Where the words of the first screen stand. The sizes of the texts are those of a real browser, rounded.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import en from '../src/locales/en.json' with { type: 'json' }
import { byId, Fake, pageWith } from './fake-page.ts'

const { firstScreen } = await import('../src/table/first-screen.ts')

/** A window of this size, with cards that are so high. The place of the goal, its distance from the top of the first screen in pixels, and how often something is written into it when the window gets wider while somebody plays. */
function goalIn(width: number, height: number, cards: number): { readonly place: string; readonly top: number; readonly written: number } {
  let place = ''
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
  const { station, page } = pageWith((page) => {
    byId('hero').clientWidth = width
    byId('bar').offsetHeight = 56
    byId('cards').offsetHeight = cards
    byId('goal').offsetHeight = 28
    Object.assign(byId('goal').classList, { toggle: (name: string, on: boolean) => on && (place = name) })
    Object.assign(page.stage, { paints: { ink: [{}, {}], coral: [{}, {}], rail: [{}, {}] }, mask: {}, shade: {} })
    return firstScreen(page)
  })
  const [goal, top] = [byId('goal'), parseFloat(String(byId('goal').style['top']))]
  // While the table plays itself, no reader for the screen says what stands there.
  assert.deepEqual([goal.innerHTML, goal.ariaLive], [en.table.demo, 'off'])
  // While everything stands, nothing plays, and it says so at once.
  for (const isStill of [true, false]) {
    page.isStill = isStill
    station.part.show(0)
    assert.equal(goal.innerHTML, isStill ? en.table.goal : en.table.demo)
  }
  station.press!('left', true, { type: 'keydown', timeStamp: 0 } as Event)
  station.press!('left', false, { type: 'keyup', timeStamp: 0 } as Event)
  assert.deepEqual([goal.innerHTML, goal.ariaLive], [en.table.goal, 'polite'])
  let written = 0
  for (const name of ['textContent', 'innerHTML']) Object.defineProperty(goal, name, { set: () => written++ })
  byId('hero').clientWidth = width + 100
  station.resize!()
  return { place, top, written }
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
