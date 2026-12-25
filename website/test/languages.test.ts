// The homepage in its languages: each text is there, is used, and keeps its values, its markup, and its numbers.
import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { faultsOf, fileOf, piecesOf } from '../build/homepages.ts'
import { withNewTabs } from '../build/outside.ts'
import { ALTERNATES, LANGUAGES, wordsIn, type Tag } from '../src/languages.ts'
import { exact } from '../src/words.ts'

const SRC = join(import.meta.dirname, '../src')
const read = (name: string): string => readFileSync(join(SRC, name), 'utf8')
/** Each text by its name. A text with several plural forms has one for each form, and they share the name. */
function textsOf(texts: unknown, name = ''): [name: string, text: string][] {
  if (typeof texts === 'string') return [[name, texts]]
  const isPlural = Object.keys(texts as object).every((key) => /^(?:one|other)$/.test(key))
  return Object.entries(texts as object).flatMap(([key, one]) => textsOf(one, isPlural ? name : name ? `${name}.${key}` : key))
}
const english = new Map(textsOf(LANGUAGES[0].texts))
const others = LANGUAGES.filter(({ tag }) => tag !== 'en').map(({ tag, texts }) => ({ tag, texts: textsOf(texts) }))

/** Words that a language shares with English. Each one is a decision, see src/locales/TRANSLATING.md. */
const SAME: Partial<Record<Tag, readonly string[]>> = {
  es: ['bar.code', 'bar.docs'],
  'pt-BR': ['bar.tape', 'bar.code', 'bar.docs'],
  de: ['bar.shot', 'bar.tape'],
  fr: ['bar.shot', 'bar.tape', 'bar.docs'],
  tr: ['bar.code'],
  id: ['bar.tape', 'bar.loop', 'bar.code'],
}

test('no text is still in English, and none is left over or missing', () => {
  for (const { tag, texts } of others) {
    assert.deepEqual([...new Set(texts.map(([name]) => name))].sort(), [...english.keys()].sort(), tag)
    // A text of values, quotes, and units is the same in many languages.
    const same = texts.filter(([name, text]) => english.get(name)!.replaceAll('\u00a0', ' ') === text.replaceAll('\u00a0', ' ') && /\p{L}{2}/u.test(text.replace(/\{\w+\}|\bmm\b|\bms\b|\bkB\b/g, '')))
    assert.deepEqual(same.map(([name]) => name), SAME[tag] ?? [], tag)
  }
})

test('each text keeps its values, its markup, and its numbers', () => {
  const partsOf = (text: string, what: RegExp): string => (text.match(what) ?? []).toSorted().join(' ')
  for (const { tag, texts } of others)
    for (const [name, text] of texts) {
      const from = english.get(name)!
      for (const what of [/\{\w+\}/g, /<[^>]+>/g]) assert.equal(partsOf(text, what), partsOf(from, what), `${tag}: ${name}`)
      // A language may write a number that English has as a word.
      const numbers: readonly string[] = text.replace(/\{\w+\}/g, '').match(/\d+/g) ?? []
      for (const number of from.replace(/\{\w+\}/g, '').match(/\d+/g) ?? []) assert.ok(numbers.includes(number), `${tag}: ${name} has lost the number ${number}`)
      assert.ok(!/ {2}|^\s|\s$|[<>{}](?![^<>{}]*[<>{}])[^]*[<>{}]$/.test(text.replace(/<[^>]+>|\{\w+\}/g, 'x')), `${tag}: ${name}`)
    }
})

test('the words after eight letters are not longer than the goal, because the lights make room for the goal', () => {
  for (const { tag } of LANGUAGES) assert.ok(wordsIn(tag).t('table.wonAgain', { times: 10 }).length <= wordsIn(tag).t('table.goal').length, tag)
})

test('each text is used, and the page has no words of its own', () => {
  const code = globSync('{components,pages,table}/**/*.{astro,ts}', { cwd: SRC }).map(read).join('\n') + readFileSync(join(SRC, '../build/outside.ts'), 'utf8')
  const groups = Object.keys(LANGUAGES[0].texts).join('|')
  /** The name of a text, also one that is put together: then each piece in braces stands for some letters. */
  const used = [/'([^'\n]*)'/g, /`((?:[^`$]|\$\{[^}]*\})*)`/g]
    .flatMap((what) => [...code.matchAll(what)].map(([, name]) => name!))
    .filter((name) => new RegExp(`^(?:${groups})\\.[\\w.$]`).test(name))
    .map((name) => new RegExp(`^${name.replaceAll('.', '\\.').replace(/\$\{[^}]*\}/g, '[A-Za-z]*')}$`))
  assert.ok(used.length > 100)
  assert.deepEqual([...english.keys()].filter((name) => !used.some((one) => one.test(name))), [])

  for (const file of ['Home', 'Command', 'Languages', 'Legal', 'Slider', 'Source', 'Theme']) {
    const template = read(`components/${file}.astro`).replace(/^---[^]*?\n---\n/, '').replace(/<(script|style|code)\b[^]*?<\/\1>/g, '')
    // What stands between two tags, or in a name for a reader of the screen, and is neither a value nor a call.
    const plain = [...template.matchAll(/>([^<>{}=]*)</g), ...template.matchAll(/\s(?:aria-label|title|alt)="([^"]*)"/g)].map(([, text]) => text!.trim())
    assert.deepEqual([...new Set(plain.filter((text) => /[A-Za-z]{2}/.test(text) && !/\w\(/.test(text)))].filter((text) => !['Pinertia', 'API', 'Space', 'XIDA GmbH ·'].includes(text)), [], file)
  }
  // The rules give the name of a text, and no sentence.
  for (const file of globSync('table/*.ts', { cwd: SRC })) {
    const lines = read(file).split('\n').filter((line) => !/^\s*(?:\/\/|\/?\*)|new Error\(|console\./.test(line)).map((line) => line.replace(/\/\/ .*/, ''))
    const sentences = lines.flatMap((line) => [...line.matchAll(/'([^'\n]*)'|`([^`\n]*)`/g)]).map(([, plain, made]) => plain ?? made!)
    assert.deepEqual(sentences.filter((text) => !['Enter', 'Arrow', 'Escape', 'Left', 'Right'].includes(text) && /^[A-Z][a-z]+(?: [a-z]+|[!.]|$)|[a-z]{2} [a-z]{2,} [a-z]{2}/.test(text)), [], file)
  }
})

test('numbers are written as each language does it, and the plural of some languages has two forms', () => {
  const said = (tag: Tag): string => wordsIn(tag).t('table.tape.same', { count: 2400, steps: 2400 })
  assert.match(said('en'), /^2,400 steps/)
  assert.match(said('de'), /^2\.400 Schritte/)
  assert.match(said('fr'), /^2\u202f400 pas/)
  assert.match(wordsIn('de').t('table.tape.same', { count: 1, steps: 1 }), /^1 Schritt /)
  assert.equal(wordsIn('de').t('table.ms', { ms: exact(16.7, 1) }), '16,7\u00a0ms')
  assert.equal(wordsIn('tr').t('table.ms', { ms: exact(16.7, 1) }), '16,7\u00a0ms')
  assert.equal(wordsIn('ja').t('table.ms', { ms: exact(1036, 1) }), '1,036.0\u00a0ms')
})

test('a link that opens a new tab says so in the language of the page', () => {
  const link = '<a href="https://a.b/">x</a>'
  assert.ok(withNewTabs(`<html lang="de">${link}</html>`).includes('(öffnet einen neuen Tab)'))
  assert.ok(withNewTabs(`<html lang="en" dir="ltr">${link}</html>`).includes('(opens in a new tab)'))
})

/** A tiny homepage in this language, with this in it. */
const tiny = (tag: Tag, inside: string): string =>
  `<html lang="${tag}"><head><link rel="canonical" href="${ALTERNATES.find(({ lang }) => lang === tag)!.url}">${ALTERNATES.map(({ lang, url }) => `<link rel="alternate" hreflang="${lang}" href="${url}">`).join('')}</head>${inside}</html>`

test('the check of the finished site finds a page that is not complete', () => {
  const good = new Map(LANGUAGES.map(({ tag }) => [fileOf(tag), tiny(tag, `<p>${wordsIn(tag).t('hero.slogan')}</p><a href="#" lang="de">Deutsch</a><kbd>Space</kbd> API 0.1 mm`)]))
  assert.deepEqual(faultsOf(good), [])
  const change = (tag: Tag, page: string | undefined): string => {
    const pages = new Map(good)
    if (page === undefined) pages.delete(fileOf(tag))
    else pages.set(fileOf(tag), page)
    return faultsOf(pages).join('\n')
  }
  assert.equal(change('ja', undefined), 'ja/index.html is not there')
  const slogan = wordsIn('en').t('hero.slogan')
  assert.match(change('fr', tiny('fr', `<p>${slogan}</p>`)), /^fr\/index\.html: this is still in English: A ball in motion/)
  assert.match(change('fr', tiny('fr', `<button aria-label="${slogan}">x</button>`)), /still in English/)
  assert.match(change('fr', tiny('en', '')), /does not say that it is in fr/)
  assert.match(change('zh-Hans', good.get('zh-hans/index.html')!.replace(/<link rel="alternate" hreflang="ko"[^>]*>/, '')), /the link to the page in ko is not there/)
  assert.deepEqual([...piecesOf('<p title="One">Two&nbsp;<b>three</b></p><pre>code</pre>')].sort(), ['One', 'Two', 'three'])
})
