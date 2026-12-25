// The numbers that are typed into the words of the homepage are those of its tables, and the sentence of the wall says what happens.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { STEPS_PER_SECOND } from 'pinertia'
import { FAR, IDEAL } from '../src/table/loop.ts'
import { NORMAL, PRESSES, SHOT_START, shotSolids } from '../src/table/shot.ts'
import { fly, RADIUS, SPEEDS, START, THICK, wallAt, wordsOf } from '../src/table/thin.ts'

const page = readFileSync(join(import.meta.dirname, '../src/pages/index.astro'), 'utf8').replaceAll('&nbsp;', ' ').replace(/\s+/g, ' ')

test('the typed numbers are those of the tables', () => {
  assert.ok(page.includes(`<h2>A wall of ${THICK} mm stops a ball at ${SPEEDS.most} m/s</h2>`))
  assert.ok(page.includes(`in steps of 1/${STEPS_PER_SECOND} of a second`))
  assert.ok(page.includes(`${(IDEAL / FAR).toFixed(1)} times as high as the radius`))
})

test('the code on the page makes the flipper and the shot of the first station', () => {
  const [, source] = /<code>\{`(.*?)`\}<\/code>/.exec(page)!
  const code = source!
    .replace(/`\}<b id="[\w-]+">\{NORMAL\.(\w+)\}<\/b>\{`/g, (_, name: keyof typeof NORMAL) => String(NORMAL[name]))
    .replace("${SHOT_START.join(', ')}", SHOT_START.join(', '))
    .replaceAll('${PRESSES.normal}', String(PRESSES.normal))
    // The lines are one line here, so the comment needs an end of its own.
    .replace(/\/\/ (.*? later\.)/, '/* $1 */;')
  const calls: unknown[] = []
  const world = Object.fromEntries(['put', 'add', 'power'].map((name) => [name, (...all: unknown[]) => calls.push([name, ...all])]))
  new Function('world', code.replace('}) world.add', '}); world.add'))(world)
  assert.deepEqual(calls, [
    ['put', shotSolids().find(({ id }) => id === 'flipper')],
    ['add', { at: [...SHOT_START] }],
    ['power', 'flipper', true, PRESSES.normal],
  ])
})

test('the sentence of the wall is true at every speed of the slider', () => {
  for (const width of [330, 800, 1400]) {
    const wall = wallAt(width)
    for (let speed = SPEEDS.least; speed <= SPEEDS.most; speed++) {
      // Nothing slows this ball down, so its way to the wall is one division.
      const [way, each] = [wall - RADIUS - THICK / 2 - START, (speed * 1000) / STEPS_PER_SECOND]
      const words = wordsOf(speed, fly(speed, START, wall), wall)
      const [, flies, step, moment, behind] = /flies ([\d,]+) mm\. It hits the wall in step (\d+), ([\d.]+) ms after the start of the step\. With a look only at the end of each step, it would be (.+)\.$/.exec(words)!
      const near = (said: string, really: number, by: number): void => assert.ok(Math.abs(Number(said.replace(',', '')) - really) <= by, `${width} mm, ${speed} m/s: ${words} Really ${really}`)
      near(flies!, each, 0.501)
      const time = (Number(step) - 1) * (1000 / STEPS_PER_SECOND) + Number(moment)
      near(String(time), way / speed, 0.006)
      // The first end of a step at which the ball would touch the wall or be behind it.
      const seen = START + Math.ceil(way / each) * each - wall
      if (seen < RADIUS + THICK / 2) assert.equal(behind, 'found this time, already in the wall', words)
      else near(/^([\d,]+) mm behind the wall$/.exec(behind!)![1]!, seen, 0.501)
    }
  }
})
