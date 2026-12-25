// Where the words of the first screen stand. The sizes of the texts are those of a real browser, rounded.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import en from '../src/locales/en.json' with { type: 'json' }
import { byId, Fake, pageWith } from './fake-page.ts'
import { Hero } from '../src/table/hero.ts'
import { Lead } from '../src/table/lead.ts'
import { chanceOf } from './play-hero.ts'

const { firstScreen } = await import('../src/table/first-screen.ts')

/** The table that has made the last step, and how many balls have left the P. */
const seen: { hero: Hero | undefined; shots: number } = { hero: undefined, shots: 0 }
const step = Hero.prototype.step
Hero.prototype.step = function (this: Hero, advance?: () => unknown): void {
  const before = this.phase
  step.call(this, advance)
  if (before !== 'play' && this.phase === 'play') seen.shots++
  seen.hero = this
}

/** The first screen in a window of this size, with cards that are so high. */
function screenIn(width: number, height: number, cards: number, isStill = false) {
  const place = { now: '' }
  // The table of the page takes its chance from here. So each run plays the same game.
  Math.random = chanceOf(1)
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
  const press = (side: 'left' | 'right', on: boolean, code?: string): void => made.station.press!(side, on, { type: on ? 'keydown' : 'keyup', timeStamp: 0 } as Event, code)
  /** So many seconds pass, but not more than until nothing moves any more. */
  const wait = (seconds: number): number => {
    let passed = 0
    for (; passed < seconds && made.station.part.isAwake; passed += 1 / 60) {
      made.station.part.go(1 / 60)
      made.station.part.show(1 / 60)
    }
    return passed
  }
  /** The angles in which the two flippers are drawn, in degrees. After them come only the ball and the plate. */
  const angles = (): number[] => made.station.part.group.children[0]!.children.slice(-4, -2).map(({ rotation }) => Math.round((rotation.z * 180) / Math.PI))
  Object.assign(seen, { hero: undefined, shots: 0 })
  return { ...made, place, press, wait, angles }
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

test('the table plays on by itself for as long as somebody is there, and rests after three balls when nobody is', () => {
  const { station } = screenIn(1440, 900, 200)
  let now = 0
  let calls: { at: number; act: () => void }[] = []
  const lead = new Lead({ now: () => now, scrolled: 0, height: 900, isBusy: false, see: () => ({ from: 0, to: 900, high: 900 }), later: (act, ms) => void calls.push({ at: now + ms, act }) }, false)
  lead.add(station)
  /** So many frames, or until so many balls were shot and nothing moves any more. */
  const play = (seconds: number, isOver: () => boolean, isThere: boolean): void => {
    for (const end = now + seconds * 1000; now < end && !isOver(); now += 1000 / 60) {
      if (isThere) lead.hear()
      const due = calls.filter(({ at }) => at <= now)
      calls = calls.filter(({ at }) => at > now)
      for (const { act } of due) act()
      lead.look()
      if (station.part.isAwake && lead.runs(station)) {
        station.part.go(1 / 60)
        station.part.show(1 / 60)
      }
    }
  }
  play(300, () => seen.shots === 5, true)
  assert.equal(seen.shots, 5, 'after three balls, it goes on')
  // The visitor goes away. After a minute, no new round starts.
  play(300, () => false, false)
  assert.equal(station.part.isAwake, false)
  const { shots } = seen
  play(100, () => false, false)
  assert.equal(seen.shots, shots)
  play(5, () => seen.shots > shots, true)
  assert.equal(seen.shots, shots + 1, 'somebody comes back')
})

test('the names of the keys show what is pressed: the space bar only itself, and not the two arrows', () => {
  const { station, page, press } = screenIn(1440, 900, 180)
  page.isStill = true
  const hero = byId('hero')
  /** The rows that look pressed now. */
  const down = (): string => {
    station.part.show(0)
    return [...rows].filter(([, isDown]) => isDown).map(([name]) => name).join(' ')
  }
  const rows = new Map<string, boolean>()
  for (const name of ['left', 'right', 'both']) hero.querySelector(`[data-side='${name}']`)!.classList.toggle = (_?: string, on?: boolean) => void rows.set(name, on!)
  const steps = [
    ['left', true, 'ArrowLeft', 'left'],
    ['right', true, 'KeyD', 'left right'],
    ['left', false, 'ArrowLeft', 'right'],
    ['right', false, 'KeyD', ''],
    ['both', true, 'Space', 'both'],
    ['left', true, 'KeyA', 'left both'],
    ['both', false, 'Space', 'left'],
    ['left', false, 'KeyA', ''],
  ] as const
  for (const [side, on, code, seen] of steps) {
    for (const one of side === 'both' ? (['left', 'right'] as const) : [side]) press(one, on, code)
    assert.equal(down(), seen, `${code} goes ${on ? 'down' : 'up'}`)
  }
})

test('while everything stands, a flipper comes down when it is let go, and then nothing is drawn any more', () => {
  for (const sides of [['left'], ['right'], ['left', 'right']] as const) {
    const { station, press, wait, angles } = screenIn(1440, 900, 200, true)
    assert.equal(station.part.isAwake, false, 'a ball lies in the P')
    station.part.show(0)
    const rest = angles()
    assert.deepEqual(rest, [-28, 28])
    for (const side of sides) press(side, true)
    // The ball is lost, and the next one lies in the P. The keys are still down.
    const passed = wait(120)
    assert.ok(passed > 1 && passed < 120)
    assert.equal(angles().filter((angle) => !rest.includes(angle)).length, sides.length, 'they are drawn as they are held')
    for (const side of sides) press(side, false)
    assert.equal(station.part.isAwake, true)
    const way = wait(5)
    assert.ok(way > 0.02 && way < 1, `on its way for ${way} s`)
    assert.deepEqual(angles(), rest)
  }
})

test('a window that changes its size while everything stands keeps a ball', () => {
  const { station, page } = screenIn(1440, 900, 200)
  for (let frame = 0; frame < 200; frame++) station.part.go(1 / 60)
  // The button that stops everything.
  page.isStill = true
  page.clock.runs = () => false
  const balls = (): number => station.part.group.children[0]!.children.filter(({ visible, scale }) => visible && scale.x > 5).length
  // The second time, the table sleeps already.
  for (const width of [1200, 1000]) {
    byId('hero').clientWidth = width
    station.resize!()
    station.part.show(0)
    assert.equal(balls(), 1)
    assert.equal(station.part.isAwake, false)
  }
  page.clock.runs = () => true
  Object.assign(seen, { hero: undefined })
  station.next()
  station.part.go(1 / 60)
  assert.equal(seen.hero!.world.balls.length, 1)
})

test('a window that changes its size with "reduce motion" takes neither the shot nor the flipper from somebody who plays', () => {
  // At once, and in the middle of the ball.
  for (const seconds of [0, 0.45, 1.5]) {
    const { station, press, wait, angles } = screenIn(1440, 900, 200, true)
    station.part.show(0)
    const rest = angles()
    press('left', true)
    wait(seconds)
    byId('hero').clientWidth = 1200
    station.resize!()
    assert.equal(station.part.isAwake, true)
    seen.shots = 0
    wait(5)
    assert.equal(seen.shots, 1, `after ${seconds} s: the new ball is theirs`)
    assert.equal(angles().filter((angle) => !rest.includes(angle)).length, 1, 'the button is still down')
    wait(120)
    assert.equal(seen.shots, 1)
    assert.equal(station.part.isAwake, false, 'the next ball waits for a press of its own')
  }
})
