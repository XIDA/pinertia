// The tables speak the language of the page, and no English word is left in what they say.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LANGUAGES, wordsIn } from '../src/languages.ts'
import { byId, Fake, fire, pageWith, texts, wait } from './fake-page.ts'

// The tables read their language and their texts as soon as they are loaded. German has other words, other points in its numbers, and longer sentences.
const { tag, texts: own } = LANGUAGES.find(({ tag }) => tag === 'de')!
document.documentElement.lang = tag
byId('words').textContent = JSON.stringify({ table: own.table })
const { shotStation } = await import('../src/table/shot-station.ts')
const { codeStation } = await import('../src/table/code-station.ts')
const { tapeStation } = await import('../src/table/tape-station.ts')
const { wallStation } = await import('../src/table/wall-station.ts')
const { loopStation } = await import('../src/table/loop-station.ts')
const { crowdStation } = await import('../src/table/crowd-station.ts')
const { LoopTable } = await import('../src/table/loop.ts')
const { Tape } = await import('../src/table/tape.ts')
const { firstGame, sayHit, sayTimes } = await import('../src/table/live.ts')
const { copyOn } = await import('../src/table/copy.ts')
const words = wordsIn(tag)

/** Each English text with any value in it, without those that German has, too. */
const english = Object.entries(flat(LANGUAGES[0].texts.table)).filter(([name, text]) => /\p{L}{3}/u.test(text.replace(/\{\w+\}/g, '')) && flat(own.table)[name] !== text)
function flat(all: object, before = ''): Record<string, string> {
  return Object.assign({}, ...Object.entries(all).map(([name, one]) => (typeof one === 'string' ? { [`${before}${name}`]: one } : flat(one as object, `${before}${name}.`))))
}
const patterns = english.map(([, text]) => new RegExp(text.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\w+\}/g, '.*').replace(/.*/, '(?<!\\p{L})$&(?!\\p{L})'), 'u'))
const isGerman = (): void => {
  const all = texts().filter((text) => !text.startsWith('{'))
  for (const text of all) for (const pattern of patterns) assert.doesNotMatch(text, pattern)
}
const click = (id: string): void => {
  for (const type of ['pointerdown', 'pointerup', 'click']) fire(byId(id), type)
}
const said = (id: string): string => byId(id).textContent

test('every station says everything in the language of the page', () => {
  pageWith(shotStation)
  isGerman()
  click('shot-go')
  assert.equal(said('shot-go'), words.t('table.shot.flip'))
  wait(1020)
  click('shot-go')
  isGerman()
  assert.match(said('shot-result'), /^Du hast nach \d+,\d\u00a0ms|^Du hast nach 1\.0\d\d,\d\u00a0ms/)
  wait(8000)
  isGerman()

  pageWith(wallStation)
  click('wall-go')
  wait(2000)
  isGerman()
  assert.match(said('wall-result'), /^In einem Schritt fliegt diese Kugel [\d.]+\u00a0mm\. Die Wand stoppt sie nach \d+,\d\d\u00a0ms\./)
  click('wall-many')
  wait(20_000)
  isGerman()

  const played = new Tape()
  played.play()
  pageWith((page) => tapeStation(page, played))
  click('tape-go')
  wait(3000)
  click('tape-left')
  wait(500)
  isGerman()
  assert.equal(said('tape-result'), words.t('table.tape.changed'))

  pageWith((page) => ((byId('loop-slider').value = '209'), loopStation(page, new LoopTable())))
  click('loop-go')
  wait(3000)
  isGerman()
  assert.match(said('loop-result'), /^Aus 209\u00a0mm/)

  pageWith(codeStation)
  byId('slide-length').value = '60'
  fire(byId('slide-length'), 'input')
  wait(2000)
  isGerman()
  assert.match(said('code-result'), /^Die Kugel/)

  pageWith(crowdStation)
  click('balls-go')
  wait(2000)
  isGerman()
  assert.match(said('balls-result'), /^20 Kugeln brauchen .*\u00a0ms von den 16,7\u00a0ms eines Bildes\. Übrig für das Zeichnen und dein Spiel: \d\d\u00a0%\.$/)
  click('balls-pile')
  isGerman()
  assert.equal(said('balls-pile'), words.t('table.balls.kick'))
})

test('the list of features and the buttons for copying do, too', async () => {
  const { page } = pageWith(shotStation)
  sayTimes(page.clock, firstGame(new Tape()))
  page.clock.wake()
  wait(4000)
  sayHit('t', 1.26)
  isGerman()
  assert.match(said('live-game'), /^10\u00a0s in \d+,\d\d\u00a0s gespielt$/)
  assert.equal(said('live-hit'), 'Buchstabe t, 1,3\u00a0m/s')

  const status = new Fake()
  let press = async (): Promise<void> => {}
  const button = { hidden: true, dataset: { copy: 'npm install pinertia' }, parentElement: { dataset: {}, querySelector: () => status }, addEventListener: (_: string, act: () => Promise<void>) => (press = act) }
  copyOn(button as unknown as HTMLElement, { copy: () => Promise.reject(new Error('no')), mark() {} })
  await press()
  assert.equal(status.textContent, words.t('table.notCopied'))
})
