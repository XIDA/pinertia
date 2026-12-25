// Plays the table of the first screen at many sizes, with fast and slow fingers. No ball may get stuck, get lost, or be inside of anything.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { STEPS_PER_SECOND } from 'pinertia'
import { Watch } from 'pinertia/testing'
import { Hero, heroLayout, type HeroLayout } from '../src/table/hero.ts'
import { LETTERS } from '../src/table/logo.ts'

/** The same numbers from 0 to 1 for the same seed. */
export function chanceOf(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 48271) % 2147483647
    return state / 2147483647
  }
}

export const WIDE = [[1440, 900], [1920, 950], [1024, 768], [1366, 650], [3440, 1300], [844, 390], [667, 375], [2560, 1300], [600, 500], [568, 256], [400, 300], [3440, 1000], [1920, 400]] as const
export const TALL = [[390, 750], [360, 560], [412, 830], [820, 1100], [768, 954], [1000, 1000], [320, 568], [320, 480], [320, 360], [280, 653]] as const

/** The table in a window of this size, as the page asks for it. `large`: how many times larger the visitor has made the text. `menu`: the height of the menu. `goal`: half of the width of the words below the lights. */
export function layoutAt(width: number, height: number, large = 1, menu = 56 * large, goal?: number): HeroLayout {
  const isWide = width / height >= 1.15
  // The least height, the menu, and the text as in src/styles/home.css. On a small phone, the text needs more lines.
  const least = (isWide ? 22 : 30) * 16 * large
  return heroLayout({ width, height: Math.max(height, least), isWide, menu, text: (width < 370 ? 250 : 205) * large, ...(goal !== undefined && { goal }) })
}

/** One finger for both flippers. It presses when a ball comes near, but it misses some balls. As on the page, each press says that somebody plays: after a ball that nobody has touched, the table counts no win until then. */
function finger(hero: Hero, chance: () => number): () => void {
  const { layout } = hero
  let isAwake = true
  let isDown = false
  hero.begin()
  return () => {
    const ball = hero.world.balls[0]
    if (!ball || ball.y > layout.pivot[1] + 60) isAwake = chance() > 0.3
    const isNear = ball && isAwake && hero.phase === 'play' && ball.y < layout.pivot[1] + 25 && ball.y > layout.pivot[1] - 40 && ball.vy < 0
    for (const side of ['left', 'right'] as const) hero.press(side, Boolean(isNear && (side === 'left' ? ball.x < 8 : ball.x > -8)))
    if (isNear && !isDown) hero.begin()
    isDown = Boolean(isNear)
  }
}

/** Two tests for each window. */
export function playAt(windows: readonly (readonly [number, number])[], large = 1, menu?: number): void {
  for (const [width, height] of windows) {
    const layout = layoutAt(width, height, large, menu)
    const name = `${width} x ${height}${large === 1 ? '' : `, text ${large} times as large`}`

    test(`a window of ${name}: no ball is ever inside of anything`, () => {
      const chance = chanceOf(7919)
      const hero = new Hero(layout, {}, chance)
      const watch = new Watch(hero.world)
      const play = finger(hero, chance)
      for (let step = 0; step < 12 * STEPS_PER_SECOND; step++) {
        play()
        // The judge knows no letter that is down, so it looks only while all of them stand.
        if (hero.down.size > 0) hero.step()
        else hero.step(() => assert.equal(watch.step(), undefined, `step ${step}`))
      }
    })

    test(`a window of ${name}: a ball never gets stuck or lost, and all letters can be hit`, () => {
      let wins = 0
      let longest = 0
      let where = ''
      for (let seed = 1; seed <= 12; seed++) {
        const chance = chanceOf(seed * 7919)
        const hero = new Hero(layout, {}, chance)
        const play = finger(hero, chance)
        // Steps in which the ball met no letter and no flipper. Rails and bumpers alone are no game.
        let idle = 0
        for (let step = 0; step < 60 * STEPS_PER_SECOND; step++) {
          play()
          hero.step()
          const ball = hero.world.balls[0]
          if (ball) assert.ok(Math.abs(ball.x) < layout.width / 2 + 1 && ball.y < layout.ceiling + 1, `a ball is at ${ball.x}, ${ball.y}`)
          idle = hero.phase === 'play' && !hero.world.hits.some(({ solid }) => /^(left|right)$/.test(solid) || LETTERS.some((letter) => letter === solid)) ? idle + 1 : 0
          if (idle > longest) [longest, where] = [idle, `seed ${seed}, step ${step}, at ${ball?.x.toFixed(0)}, ${ball?.y.toFixed(0)}`]
        }
        wins += hero.wins
      }
      console.log(`${name}: all letters hit ${wins} times, and at most ${(longest / STEPS_PER_SECOND).toFixed(1)} s without a letter or a flipper`)
      assert.ok(longest < 8 * STEPS_PER_SECOND, `stuck for ${longest} steps: ${where}`)
      assert.ok(wins > 0, 'nobody can hit all letters')
    })
  }
}
