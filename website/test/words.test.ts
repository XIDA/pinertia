// The numbers that are typed into the words of the homepage and the README are true, and the sentence of the wall says what happens.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { STEPS_PER_SECOND } from 'pinertia'
import { engineKilobytes } from '../build/facts.ts'
import en from '../src/locales/en.json' with { type: 'json' }
import { TEN } from '../src/table/crowd.ts'
import { LETTERS } from '../src/table/logo.ts'
import { NORMAL, PRESSES, SHOT_START, shotSolids } from '../src/table/shot.ts'
import { fly, RADIUS, SPEEDS, START, THICK, wallAt, wordsOf } from '../src/table/thin.ts'
import { exact } from '../src/words.ts'
import { english, read as told } from './english.ts'

const page = readFileSync(join(import.meta.dirname, '../src/components/Home.astro'), 'utf8').replace(/\s+/g, ' ')

test('the typed numbers are those of the tables', () => {
  // All others are values, and the page takes them from the tables.
  for (const text of [en.table.balls.add, en.balls.back, en.table.liveBalls]) assert.equal(/\d+/.exec(text)?.[0], String(TEN), text)
  assert.equal(/\d+/.exec(en.table.hit)?.[0], String(LETTERS.length))
})

const ROOT = join(import.meta.dirname, '../..')
const read = (name: string): string => readFileSync(join(ROOT, name), 'utf8')

test('the README says the size of today', async () => {
  const [, said] = /About (\d+) kB after gzip/.exec(read('README.md'))!
  const now = await engineKilobytes(ROOT)
  assert.ok(Math.abs(Number(said) - now) <= 1, `It says ${said} kB, and the engine has ${now} kB.\nFix: write the new number into README.md.`)
})

test('each table that the README names is on the homepage, with the same words', () => {
  const named = [...read('README.md').matchAll(/^- \[\*\*(.+?)\.\*\*\]\(https:\/\/xida\.github\.io\/pinertia\/#(\w+)\)/gm)]
  assert.ok(named.length > 0)
  for (const [, words, id] of named) {
    assert.match(page, new RegExp(`<section class="station[^"]*" id="${id}">`))
    const heading = english.t(`${id as 'wall'}.title`, { thick: THICK, speed: SPEEDS.most }).replaceAll('\u00a0', ' ')
    assert.equal(words, heading, 'Fix: write the heading of the homepage into README.md.')
  }
})

test('the README and the homepage say the same about when to use it', () => {
  const table = /## When to use it\n\n([^]*?)\n\n/.exec(read('README.md'))![1]!
  const rows = [...table.matchAll(/^\| (?!Use |---)(.*?) \| (.*?) \|$/gm)]
  const { fast, parts, same, few, bodies, towers, many, meshes } = en.use
  // One of them goes on with a link to the station with the balls.
  const inPage = [[fast, parts, same, few], [bodies, towers, many.replace(/: that is <a>.*/, ''), meshes]]
  assert.deepEqual([1, 2].map((side) => rows.map((row) => row[side])), inPage)
})

test('the versions that the documents name are those of the package files', () => {
  const node = JSON.parse(read('package.json')).engines.node.replace('>=', '')
  for (const file of ['README.md', 'CONTRIBUTING.md', 'llms.txt']) {
    const named = [...read(file).matchAll(/Node (\d+\.\d+)/g)].map(([, one]) => one)
    assert.ok(named.length > 0 && named.every((one) => one === node), `${file} says Node ${named}, and package.json says ${node}.`)
  }
  const { three } = JSON.parse(read('website/package.json')).dependencies
  for (const file of ['README.md', 'examples/table-three.html']) {
    const named = [...read(file).matchAll(/(?:Three\.js |three@)(\d+\.\d+\.\d+)/g)].map(([, one]) => one)
    assert.ok(named.length > 0 && named.every((one) => one === three), `${file} says Three.js ${named}, and the website has ${three}.`)
  }
})

test('the values in the list of features are those of the stations', () => {
  const [, code] = /<code>\{`(world\.put\(\{[^]*?\n\}\))/.exec(read('website/src/components/Home.astro'))!
  assert.ok(page.includes(`t('features.partsValue', { lines: ${code!.split('\n').length} })`))
})

test('without a script, the station with the balls says what the README says', () => {
  const [, time] = /t\('balls\.result', \{ time: exact\(([\d.]+), 1\) \}\)/.exec(page)!
  const said = english.t('balls.result', { time: exact(Number(time), 1) }).replaceAll('\u00a0', ' ')
  assert.ok(read('README.md').includes(said), said)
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
      const words = told(wordsOf(speed, fly(speed, START, wall), wall))
      const [, flies, moment, behind] = /flies ([\d,]+)\u00a0mm\. The wall stops it after ([\d.]+)\u00a0ms\. A look only at the end of each step would find it (.+)\.$/.exec(words)!
      const near = (said: string, really: number, by: number): void => assert.ok(Math.abs(Number(said.replace(',', '')) - really) <= by, `${width} mm, ${speed} m/s: ${words} Really ${really}`)
      near(flies!, each, 0.501)
      near(moment!, way / speed, 0.006)
      // The first end of a step at which the ball would touch the wall or be behind it.
      const seen = START + Math.ceil(way / each) * each - wall
      if (seen < RADIUS + THICK / 2) assert.equal(behind, 'already in the wall', words)
      else near(/^([\d,]+)\u00a0mm behind the wall$/.exec(behind!)![1]!, seen, 0.501)
    }
  }
})
