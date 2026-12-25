// The table that plays itself: how well it plays, and how it makes room for a visitor.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { STEPS_PER_SECOND } from 'pinertia'
import { Hero, type HeroLayout } from '../src/table/hero.ts'
import { LETTERS } from '../src/table/logo.ts'
import { chanceOf, layoutAt } from './play-hero.ts'

const SIDES = ['left', 'right'] as const

/** Lets the table alone for so many balls. `isIdle`: its flippers never move. */
function alone(layout: HeroLayout, seed: number, balls: number, isIdle = false): { readonly lives: number[]; readonly letters: number; readonly wins: number; readonly presses: number } {
  const hero = new Hero(layout, {}, chanceOf(seed * 7919))
  // Somebody plays, but presses nothing.
  if (isIdle) hero.begin()
  const lives: number[] = []
  let [letters, wins, presses, life, down, up] = [0, 0, 0, 0, 0, 0]
  while (lives.length < balls) {
    hero.unplayed = 0
    hero.step()
    if (hero.phase === 'play') life++
    else if (life > 0) {
      lives.push(life / STEPS_PER_SECOND)
      life = 0
    }
    letters += Math.max(0, hero.down.size - down)
    if (hero.down.size === LETTERS.length && down < LETTERS.length) wins++
    down = hero.down.size
    const now = SIDES.filter((side) => hero.isUp(side)).length
    presses += Math.max(0, now - up)
    up = now
    assert.ok(life < 75 * STEPS_PER_SECOND, 'a ball ends some time')
  }
  return { lives, letters, wins, presses }
}
const middle = (all: readonly number[]): number => all.toSorted((a, b) => a - b)[Math.floor(all.length / 2)]!

test('the table plays itself: a ball stays in play for longer, meets more letters, and is lost in the end', () => {
  for (const [width, height] of [[1440, 900], [2560, 1300], [844, 390], [390, 750], [360, 560]] as const) {
    const layout = layoutAt(width, height)
    const all = (isIdle: boolean) => [1, 2, 3].map((seed) => alone(layout, seed, 12, isIdle))
    const [plays, waits] = [all(false), all(true)]
    const sum = (of: 'letters' | 'wins' | 'presses', from = plays): number => from.reduce((so, one) => so + one[of], 0)
    const [life, short] = [plays, waits].map((some) => middle(some.flatMap(({ lives }) => lives))) as [number, number]
    console.log(`${width} x ${height}: a ball lives ${life.toFixed(1)} s, and ${short.toFixed(1)} s without it. In ${plays.length * 12} balls ${sum('letters')} letters, ${sum('letters', waits)} without it, all of them ${sum('wins')} times, ${sum('presses')} presses`)
    assert.ok(life > 1.4 * short, `${width} x ${height}: ${life} and ${short}`)
    assert.ok(sum('letters') > 1.6 * sum('letters', waits))
    assert.ok(sum('wins') > 0)
    // A finger that hammers looks like a machine.
    assert.ok(sum('presses') < plays.flatMap(({ lives }) => lives).reduce((so, one) => so + one, 0), 'less than one press in a second')
  }
})

test('a press of a visitor ends it at once: the table lets go, the same ball goes on, and only a whole ball without a press brings it back', () => {
  const hero = new Hero(layoutAt(1440, 900), {}, chanceOf(11))
  while (!hero.isUp('left')) hero.step()
  const { id } = hero.world.balls[0]!
  hero.press('right', true)
  hero.begin()
  assert.deepEqual([hero.isUp('left'), hero.isUp('right')], [false, true])
  assert.equal(hero.world.isPowered('left'), true, 'it falls in the next step')
  hero.step()
  assert.deepEqual([hero.world.isPowered('left'), hero.world.isPowered('right')], [false, true])
  assert.equal(hero.world.balls[0]!.id, id)
  hero.press('right', false)
  let balls = 0
  for (let last = hero.phase; balls < 2; last = hero.phase) {
    hero.step()
    if (hero.phase === 'play' && last !== 'play') balls++
    if (balls < 2) assert.ok(!hero.isUp('left') && !hero.isUp('right'), 'the flippers belong to the visitor')
  }
  // The table begins anew, and not with the press that it has not finished.
  while (hero.phase === 'home') hero.step()
  for (let step = 0; !hero.isUp('left') && !hero.isUp('right'); step++) {
    assert.ok(step < 10 * STEPS_PER_SECOND, 'it plays again')
    hero.step()
    if (step < STEPS_PER_SECOND / 10) assert.ok(!hero.isUp('left') && !hero.isUp('right'), 'no ball is near')
  }
})

test('a letter that falls while the first finger is down stays with the visitor, and those of the table come up again', () => {
  let tries = 0
  for (let seed = 1; seed <= 40; seed++) {
    const hero = new Hero(layoutAt(390, 844), {}, chanceOf(seed * 7919))
    while (hero.down.size === 0) {
      hero.unplayed = 0
      hero.step()
    }
    const old = [...hero.down]
    hero.press('left', true)
    hero.press('right', true)
    for (let step = 0; step < STEPS_PER_SECOND && hero.down.size === old.length; step++) hero.step()
    const own = [...hero.down].filter((letter) => !old.includes(letter))
    // The finger goes up. Only then, the page knows that it is no swipe.
    hero.press('left', false)
    hero.press('right', false)
    hero.begin()
    assert.deepEqual([...hero.down], own)
    tries += own.length
  }
  assert.ok(tries > 5, `only ${tries} letters`)
})

test('a long first touch keeps its letter, also when all eight are down until the finger goes up', () => {
  let tries = 0
  for (let seed = 1; seed <= 60 && tries < 4; seed++) {
    const hero = new Hero(layoutAt(390, 844), {}, chanceOf(seed))
    while (hero.down.size < LETTERS.length - 1) {
      hero.unplayed = 0
      hero.step()
    }
    if (hero.down.size === LETTERS.length) continue
    hero.press('left', true)
    hero.press('right', true)
    for (let step = 0; step < 3 * STEPS_PER_SECOND; step++) hero.step()
    if (hero.down.size < LETTERS.length) continue
    tries++
    for (const side of SIDES) hero.press(side, false)
    hero.begin()
    assert.equal(hero.down.size, 1)
    assert.equal(hero.wins, 0)
  }
  assert.ok(tries > 0)
})

test('a flipper that the table holds up stays up when a visitor takes it over', () => {
  for (const side of SIDES) {
    const hero = new Hero(layoutAt(1440, 900), {}, chanceOf(1))
    while (!hero.isUp(side)) hero.step()
    hero.step()
    // The press belongs to a moment inside of a later step.
    hero.press(side, true, 0.008)
    hero.begin()
    for (let step = 0; step < 10; step++) {
      hero.step()
      assert.ok(hero.world.isPowered(side), `step ${step}`)
    }
  }
})

test('its first shot with a ball meets a letter nearly each time, also when it comes back after a visitor', () => {
  for (const [width, height] of [[390, 844], [412, 830], [1440, 900]] as const) {
    let lost = 0
    for (let seed = 1; seed <= 60; seed++) {
      const hero = new Hero(layoutAt(width, height), {}, chanceOf(seed * 7919))
      while (!hero.isUp('left') && !hero.isUp('right')) hero.step()
      // Somebody presses once, and goes away.
      if (seed % 2 === 0) {
        hero.press('left', true)
        hero.begin()
        hero.press('left', false)
        while (hero.isPlayed) hero.step()
      }
      const before = hero.down.size
      while (hero.phase !== 'gone' && hero.down.size === before) hero.step()
      if (hero.phase === 'gone') lost++
    }
    assert.ok(lost <= 4, `${width} x ${height}: ${lost} of 60 balls met no letter`)
  }
})

test('nobody wins with what the table has hit', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const hero = new Hero(layoutAt(1440, 900), {}, chanceOf(seed))
    while (hero.down.size < LETTERS.length - 1) {
      hero.unplayed = 0
      hero.step()
    }
    hero.press('right', true)
    hero.begin()
    assert.equal(hero.down.size, 0)
    for (let step = 0; step < 2 * STEPS_PER_SECOND; step++) hero.step()
    assert.equal(hero.wins, 0)
  }
})

test('the table keeps its hands off for as long as somebody holds a button, also over several balls', () => {
  const hero = new Hero(layoutAt(1440, 900), {}, chanceOf(5))
  hero.press('right', true)
  hero.begin()
  let balls = 0
  const wait = (most: number, isOver: () => boolean): void => {
    for (let last = hero.phase; balls < most && !isOver(); last = hero.phase) {
      hero.step()
      if (hero.phase === 'play' && last !== 'play') balls++
      // A ball may lie on the raised flipper for ever.
      if (hero.phase === 'play' && hero.since > 20) hero.world.push(hero.world.balls[0]!.id, [0, -1, 0])
      assert.ok(!hero.isUp('left'))
    }
  }
  wait(4, () => false)
  assert.ok(hero.isPlayed)
  hero.press('right', false)
  wait(9, () => !hero.isPlayed)
  assert.equal(balls, 6, 'the ball of the last release, one whole ball without a press, and then the table')
})

test('it lets a ball go after half a minute', () => {
  let long = 0
  for (let seed = 1; seed <= 12; seed++) {
    const hero = new Hero(layoutAt(1440, 900), {}, chanceOf(seed))
    let wasUp = false
    for (let step = 0; step < 90 * STEPS_PER_SECOND; step++) {
      hero.unplayed = 0
      hero.step()
      const isUp = hero.isUp('left') || hero.isUp('right')
      if (hero.phase === 'play' && hero.since > 30) {
        long++
        assert.ok(!isUp || wasUp, `a press after ${hero.since} s`)
      }
      wasUp = isUp
    }
  }
  assert.ok(long > 0)
})

test('a finger that only touches the table to scroll neither ends it nor drops a flipper that it holds', () => {
  const hero = new Hero(layoutAt(390, 750), {}, chanceOf(5))
  while (!hero.isUp('left')) hero.step()
  hero.press('left', true)
  for (let step = 0; step < STEPS_PER_SECOND / 2; step++) hero.step()
  assert.equal(hero.world.isPowered('left'), true, 'the finger still holds it')
  hero.press('left', false)
  hero.step()
  assert.ok(!hero.isPlayed)
  while (!hero.isUp('left')) hero.step()
})

test('while everything stands, the table does not play itself', () => {
  const hero = new Hero(layoutAt(1440, 900), {}, chanceOf(3))
  hero.rest()
  hero.isOneByOne = true
  hero.press('left', true)
  hero.press('left', false)
  const last = (): void => {
    for (let step = 0; step < 60 * STEPS_PER_SECOND && !hero.isAsleep; step++) {
      hero.step()
      assert.ok(!hero.isUp('left') && !hero.isUp('right'))
    }
    assert.ok(hero.isAsleep)
  }
  last()
  // A press while the next ball rolls in is for that ball.
  hero.press('left', true)
  hero.press('left', false)
  while (hero.phase !== 'rolling') hero.step()
  hero.press('left', true)
  hero.press('left', false)
  while (hero.phase === 'rolling') hero.step()
  assert.ok(!hero.isAsleep)
  while (hero.phase === 'home') hero.step()
  assert.equal(hero.phase as string, 'play')
  last()
})
