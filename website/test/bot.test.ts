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
  while (!hero.isUp('left') && !hero.isUp('right')) hero.step()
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
  for (let step = 0; step < 60 * STEPS_PER_SECOND && !hero.isAsleep; step++) {
    hero.step()
    assert.ok(!hero.isUp('left') && !hero.isUp('right'))
  }
  assert.ok(hero.isAsleep)
})
