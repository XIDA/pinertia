// The numbers that are typed into the words of the homepage and the README are true, and the sentence of the wall says what happens.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { STEPS_PER_SECOND } from 'pinertia'
import { engineKilobytes } from '../build/facts.ts'
import { FAR, IDEAL } from '../src/table/loop.ts'
import { NORMAL, PRESSES, SHOT_START, shotSolids } from '../src/table/shot.ts'
import { fly, RADIUS, SPEEDS, START, THICK, wallAt, wordsOf } from '../src/table/thin.ts'

const page = readFileSync(join(import.meta.dirname, '../src/pages/index.astro'), 'utf8').replaceAll('&nbsp;', ' ').replace(/\s+/g, ' ')

test('the typed numbers are those of the tables', () => {
  assert.ok(page.includes(`<h2>A wall of ${THICK} mm stops a ball at ${SPEEDS.most} m/s</h2>`))
  assert.ok(page.includes(`in steps of 1/${STEPS_PER_SECOND} of a second`))
  assert.ok(page.includes(`${(IDEAL / FAR).toFixed(1)} times as high as the radius`))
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
    const [, heading] = new RegExp(`<section [^>]*id="${id}">.*?<h2>(.*?)</h2>`).exec(page) ?? []
    assert.equal(words, heading, 'Fix: write the heading of the homepage into README.md.')
  }
})

test('the README and the homepage say the same about when to use it', () => {
  const table = /## When to use it\n\n([^]*?)\n\n/.exec(read('README.md'))![1]!
  const rows = [...table.matchAll(/^\| (?!Use |---)(.*?) \| (.*?) \|$/gm)]
  const inPage = [...page.matchAll(/<h3>Use (?:Pinertia|another engine) when<\/h3> <ul>(.*?)<\/ul>/g)].map(([, list]) =>
    // One of them goes on with a link to the numbers in the README.
    [...list!.matchAll(/<li>(.*?)(?:: that is <a.*?)?<\/li>/g)].map(([, words]) => words),
  )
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
  const [, code] = /<code>\{`(world\.put\(\{[^]*?\n\}\))/.exec(read('website/src/pages/index.astro'))!
  assert.ok(page.includes(`'a flipper in ${code!.split('\n').length} lines'`))
  assert.ok(page.includes(`\`${THICK} mm at \${SPEEDS.most} m/s\``))
})

test('without a script, the station with the balls says what the README says', () => {
  const said = /id="balls-result"[^>]*>([^<]+)</.exec(page)![1]!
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
      const words = wordsOf(speed, fly(speed, START, wall), wall)
      const [, flies, moment, behind] = /flies ([\d,]+) mm\. The wall stops it after ([\d.]+) ms\. A look only at the end of each step would find it (.+)\.$/.exec(words)!
      const near = (said: string, really: number, by: number): void => assert.ok(Math.abs(Number(said.replace(',', '')) - really) <= by, `${width} mm, ${speed} m/s: ${words} Really ${really}`)
      near(flies!, each, 0.501)
      near(moment!, way / speed, 0.006)
      // The first end of a step at which the ball would touch the wall or be behind it.
      const seen = START + Math.ceil(way / each) * each - wall
      if (seen < RADIUS + THICK / 2) assert.equal(behind, 'already in the wall', words)
      else near(/^([\d,]+) mm behind the wall$/.exec(behind!)![1]!, seen, 0.501)
    }
  }
})
