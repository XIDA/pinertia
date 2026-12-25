// Where the words of the first screen stand. The sizes of the texts are those of a real browser, rounded.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { byId, Fake, pageWith } from './fake-page.ts'

const { firstScreen } = await import('../src/table/first-screen.ts')

/** A window of this size, with cards that are so high. The place of the goal, and its distance from the top of the first screen in pixels. */
function goalIn(width: number, height: number, cards: number): { readonly place: string; readonly top: number } {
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
  pageWith((page) => {
    byId('hero').clientWidth = width
    byId('bar').offsetHeight = 56
    byId('cards').offsetHeight = cards
    byId('goal').offsetHeight = 28
    Object.assign(byId('goal').classList, { toggle: (name: string, on: boolean) => on && (place = name) })
    Object.assign(page.stage, { paints: { ink: [{}, {}], coral: [{}, {}], rail: [{}, {}] }, mask: {}, shade: {} })
    return firstScreen(page)
  })
  return { place, top: parseFloat(String(byId('goal').style['top'])) }
}

test('on a short phone, the goal stands with the words below the table, because they take its room', () => {
  for (const [width, height, cards] of [[390, 664, 215], [375, 667, 215], [320, 568, 260]] as const) assert.equal(goalIn(width, height, cards).place, 'below', `${width} x ${height}`)
  const tall = goalIn(390, 844, 215)
  assert.equal(tall.place, '')
  assert.ok(tall.top > 56 && tall.top < 844 - 215, `${tall.top}`)
})
