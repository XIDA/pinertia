// The homepage in its languages: each text is there, is used, and keeps its values, its markup, and its numbers. Whoever comes for the first time gets their language.
import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { matchLocale } from 'whisper-i18n'
import { faultsOf, fileOf, piecesOf } from '../build/homepages.ts'
import { withNewTabs } from '../build/outside.ts'
import { ALTERNATES, FIRST_VISIT, LANGUAGES, partOf, wordsIn, type Tag } from '../src/languages.ts'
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
  id: ['bar.shot', 'bar.tape', 'bar.loop', 'bar.code'],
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

test('no line breaks between a number and its unit', () => {
  const broken = LANGUAGES.flatMap(({ tag, texts }) => textsOf(texts).filter(([, text]) => /[\d}](?:<\/span>)? (?:ms|mm|m\/s|kB|ko|s|%)(?!\p{L})/u.test(text)).map(([name]) => `${tag}: ${name}`))
  assert.deepEqual(broken, [])
})

test('what else stands in the place of the goal is not longer, because the lights make room for the goal', () => {
  for (const { tag } of LANGUAGES) for (const other of [wordsIn(tag).t('table.wonAgain', { times: 10 }), wordsIn(tag).t('table.demo')]) assert.ok(other.length <= wordsIn(tag).t('table.goal').length, `${tag}: ${other}`)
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
    assert.deepEqual(sentences.filter((text) => !['Enter', 'Arrow', 'Escape', 'Left', 'Right', 'Space'].includes(text) && /^[A-Z][a-z]+(?: [a-z]+|[!.]|$)|[a-z]{2} [a-z]{2,} [a-z]{2}/.test(text)), [], file)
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

/** The small script of the first visit. */
const [, script] = /<script is:inline [^>]*>([^]*?)<\/script>/.exec(read('components/FirstVisit.astro'))!
/** A tiny homepage in this language, with this in it. */
const tiny = (tag: Tag, inside: string, { table } = LANGUAGES.find((one) => one.tag === tag)!.texts): string =>
  `<html lang="${tag}"><head>${tag === 'en' ? `<script>${script}</script>` : ''}<script type="application/json" id="words">${JSON.stringify({ table })}</script><link rel="canonical" href="${ALTERNATES.find(({ lang }) => lang === tag)!.url}">${ALTERNATES.map(({ lang, url }) => `<link rel="alternate" hreflang="${lang}" href="${url}">`).join('')}</head>${inside}</html>`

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
  // The words of the tables stand in a script, where no other check looks.
  assert.equal(change('de', tiny('de', '', LANGUAGES[0].texts)), 'de/index.html: the tables do not have the words of this language')
  assert.equal(change('de', good.get('de/index.html')!.replace(/<script[^>]*id="words">.*?<\/script>/, '')), 'de/index.html: the tables do not have the words of this language')
  // Only the root address leads somebody away.
  assert.equal(change('de', good.get('de/index.html')!.replace('<head>', `<head><script>${script}</script>`)), 'de/index.html: the script of the first visit belongs on the English page, and only there')
  assert.equal(change('en', good.get('index.html')!.replace(`<script>${script}</script>`, '')), 'index.html: the script of the first visit belongs on the English page, and only there')
  assert.deepEqual([...piecesOf('<p title="One">Two&nbsp;<b>three</b></p><pre>code</pre>')].sort(), ['One', 'Two', 'three'])
})

/* The first visit. The small script of the page runs here with a browser that is not there. */
const HOME = '/pinertia/'
/** Where it leads somebody with these languages. Nowhere is undefined. */
function visit({ languages = ['en-US'], from = '', stored, rest = '', type = 'navigate' }: { languages?: readonly string[]; from?: string; stored?: string | null; rest?: string; type?: string }): string | undefined {
  let to: string | undefined
  const page = { documentElement: { style: {} }, referrer: from }
  const [, search, hash] = /^(\?[^#]*)?(#.*)?$/.exec(rest)!
  const location = { origin: 'https://xida.github.io', search: search ?? '', hash: hash ?? '', replace: (address: string) => (to = address) }
  const storage = {
    getItem: (name: string) => {
      if (stored === null) throw new Error('This browser stores nothing.')
      return name === FIRST_VISIT.kept ? (stored ?? null) : null
    },
  }
  new Function(...Object.keys(FIRST_VISIT), 'document', 'location', 'navigator', 'localStorage', 'performance', 'setTimeout', script!)(...Object.values(FIRST_VISIT), page, location, { languages }, storage, { getEntriesByType: (what: string) => (what === 'navigation' ? [{ type }] : []) }, () => {})
  return to
}

test('a first visit leads to the language of the browser, as the library would choose it', () => {
  const tags = LANGUAGES.map(({ tag }) => tag)
  for (const languages of [['de-AT', 'en'], ['en-GB', 'de'], ['pt-PT'], ['pt-BR'], ['zh-CN'], ['zh-Hans-SG'], ['es-419', 'es'], ['ja'], ['ko-KR'], ['tr'], ['id-ID'], ['fr-CA', 'en-CA'], ['nl', 'fr'], ['nl'], ['xx', 'it']]) {
    const best = (matchLocale(languages, tags) || 'en') as Tag
    assert.equal(visit({ languages }), best === 'en' ? undefined : `${HOME}${partOf(best)}`, languages.join())
  }
  assert.equal(visit({ languages: ['zh-TW', 'en'] }), `${HOME}zh-hans/`, 'nearer than English, see DESIGN.md')
  assert.equal(visit({ languages: ['not a language', 'de'] }), `${HOME}de/`)
  assert.equal(visit({ languages: ['de'], rest: '?a=1#balls' }), `${HOME}de/?a=1#balls`, 'nothing of the address is lost')
})

test('the way back to the English page ends at the English page', () => {
  // The menu has kept the other language, and a browser that has dropped the page loads it once more.
  assert.equal(visit({ stored: 'de', type: 'back_forward' }), undefined)
  assert.equal(visit({ languages: ['de'], type: 'back_forward' }), undefined)
  assert.equal(visit({ stored: 'de', type: 'reload' }), `${HOME}de/`)
})

test('a choice comes before the language of the browser, English too', () => {
  assert.equal(visit({ languages: ['de'], stored: 'en' }), undefined)
  assert.equal(visit({ languages: ['de'], stored: 'fr' }), `${HOME}fr/`)
  assert.equal(visit({ languages: ['de'], stored: 'nonsense' }), `${HOME}de/`)
  // Whoever comes from another language of the page has asked for English, also if the browser stores nothing.
  assert.equal(visit({ languages: ['de'], stored: null }), `${HOME}de/`)
  assert.equal(visit({ languages: ['de'], stored: null, from: 'https://xida.github.io/pinertia/de/' }), undefined)
  assert.equal(visit({ languages: ['de'], stored: null, from: 'https://xida.github.io/' }), undefined, 'some browsers say only the server')
  assert.equal(visit({ languages: ['de'], from: 'https://xida.github.io/pinertia/start/' }), `${HOME}de/`)
  assert.equal(visit({ languages: ['de'], from: 'https://example.com/pinertia/de/' }), `${HOME}de/`)
})

/** The menu of the page in this language, in a browser with these languages that has kept this choice. */
async function menuOf(here: Tag, languages: readonly string[], stored?: string | null) {
  let kept = stored
  const link = (hreflang: string, textContent: string) => {
    const hears: ((event: object) => void)[] = []
    // The only attribute that the menu asks for.
    const current = new Map(hreflang === here ? [['aria-current', 'page']] : [])
    return {
      hreflang, textContent, href: '', hash: '', lang: '', hidden: true,
      get ariaCurrent() {
        return current.get('aria-current') ?? null
      },
      hasAttribute: (name: string) => current.has(name),
      setAttribute: (name: string, value: string) => void current.set(name, value),
      removeAttribute: (name: string) => void current.delete(name),
      addEventListener: (type: string, hear: (event: object) => void) => void (type === 'click' && hears.push(hear)),
      /** False if the browser does not follow it. */
      click: (): boolean => {
        let isFollowed = true
        for (const hear of hears) hear({ detail: 1, preventDefault: () => (isFollowed = false) })
        return isFollowed
      },
    }
  }
  const links = LANGUAGES.map(({ tag, name }) => Object.assign(link(tag, name), { href: `${HOME}${partOf(tag)}` }))
  const [auto, name, line] = [link('', ''), { textContent: '', lang: '' }, { hidden: true }]
  Object.assign(auto, { querySelector: () => name, parentElement: line })
  const menu = { open: true, contains: () => true, querySelector: (what: string) => (what === 'summary' ? link('', '') : auto), querySelectorAll: () => links }
  Object.assign(globalThis, { addEventListener() {}, document: { querySelector: () => menu, querySelectorAll: (what: string) => (what.includes('.languages') ? links : []) } })
  const no = () => {
    throw new Error('This browser stores nothing.')
  }
  const storage = { getItem: () => kept ?? null, setItem: (at: string, value: string) => at === FIRST_VISIT.kept && (kept = value), removeItem: (at: string) => at === FIRST_VISIT.kept && (kept = undefined) }
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: stored === null ? { getItem: no, setItem: no, removeItem: no } : storage })
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { languages } })
  await import(`../src/table/menu.ts?${Math.random()}`)
  return { menu, auto, name, line, links, kept: () => kept }
}

test('what the menu keeps is what the next visit reads, in each language', async () => {
  const { links, kept } = await menuOf('en', ['en'])
  for (const link of links) {
    assert.equal(link.click(), link.hreflang !== 'en', 'the page is there already, or it is another one')
    const tag = link.hreflang as Tag
    assert.equal(visit({ languages: [tag === 'de' ? 'fr' : 'de'], stored: kept()! }), tag === 'en' ? undefined : `${HOME}${partOf(tag)}`, tag)
  }
})

test('the first line of the menu follows the browser, and names the language that it finds', async () => {
  for (const [languages, tag, name] of [[['de-AT', 'en'], 'de', 'Deutsch'], [['pt-PT'], 'pt-BR', 'Português (Brasil)'], [['zh-TW'], 'zh-Hans', '简体中文'], [['nl', 'fr'], 'fr', 'Français'], [['nl'], 'en', 'English'], [[], 'en', 'English']] as const) {
    const one = await menuOf('ko', languages, 'ko')
    assert.deepEqual([one.auto.href, one.auto.hreflang, one.name.textContent, one.name.lang], [`${HOME}${partOf(tag)}`, tag, name, tag], languages.join())
    assert.equal(one.line.hidden, false, 'it needs a script, so only the script shows it')
    // The next visit does the same as this line.
    assert.equal(visit({ languages }), tag === 'en' ? undefined : one.auto.href, languages.join())
  }
})

test('the menu marks its first line while nothing else is chosen, and that line forgets a choice', async () => {
  const isMarked = async (...one: Parameters<typeof menuOf>) => (await menuOf(...one)).auto.ariaCurrent === 'page'
  assert.equal(await isMarked('de', ['de']), true)
  assert.equal(await isMarked('de', ['de'], null), true, 'also if the browser stores nothing')
  assert.equal(await isMarked('de', ['de'], 'de'), false, 'chosen by hand')
  assert.equal(await isMarked('de', ['fr']), false, 'somebody has followed a link to the German page')
  const other = await menuOf('ko', ['de'], 'ko')
  assert.equal(other.auto.click(), true)
  assert.equal(other.kept(), undefined)
  assert.equal(visit({ languages: ['de'], stored: other.kept() ?? undefined! }), `${HOME}de/`)
  // The page is in this language already, so nothing has to be loaded.
  const own = await menuOf('de', ['de'], 'de')
  assert.equal(own.auto.click(), false)
  const marked = (): (string | null)[] => [own.auto, ...own.links].filter(({ ariaCurrent }) => ariaCurrent).map(({ textContent }) => textContent)
  assert.deepEqual([own.kept(), own.auto.ariaCurrent, own.menu.open, marked().length], [undefined, 'page', false, 1])
  // And back to a choice of the same language.
  own.menu.open = true
  assert.equal(own.links.find(({ hreflang }) => hreflang === 'de')!.click(), false)
  assert.deepEqual([own.kept(), own.auto.ariaCurrent, own.menu.open, marked()], ['de', null, false, ['Deutsch']])
})
