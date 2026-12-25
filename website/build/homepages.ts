// Looks at the finished homepage in all of its languages: each page is there, says where the others are, and has no English text left.
import { isDeepStrictEqual } from 'node:util'
import { ALTERNATES, LANGUAGES, partOf, type Tag } from '../src/languages.ts'

/** The file of a homepage in out/. */
export const fileOf = (tag: Tag): string => `${partOf(tag)}index.html`

/** Everything that a page says, piece by piece: its words, and the names for a reader of the screen. Not what says that it is in another language, and no code. */
export function piecesOf(page: string): Set<string> {
  const own = page
    .replace(/<!--[^]*?-->|<(script|style|pre|code|kbd)\b[^]*?<\/\1>/g, '')
    .replace(/<(a|span)\b[^>]*\slang="[^"]*"[^>]*>[^]*?<\/\1>/g, '')
  const words = own.replace(/<[^>]+>/g, '\n').split('\n')
  const names = [...own.matchAll(/\s(?:aria-label|aria-valuetext|title|alt|data-widest|content)="([^"]*)"/g)].flatMap(([, name]) => name!.split(/\n|&#10;/))
  return new Set([...words, ...names].map((piece) => piece.replaceAll('&nbsp;', ' ').replace(/\s+/g, ' ').trim()).filter(Boolean))
}

/** Names that are the same in each language. Numbers and units have no two letters beside each other, except for these. */
const NAMES = /\b(?:Pinertia|API|GitHub|npm|XIDA GmbH|llms\.txt|\w+\.ts|ms|mm|kB|width=device-width|website|summary_large_image)\b|https?:\/\/\S+/g
const isWords = (piece: string): boolean => /\p{L}{2}/u.test(piece.replace(NAMES, ''))

const textsOf = (texts: unknown): string[] => (typeof texts === 'string' ? [texts] : Object.values(texts as object).flatMap(textsOf))

/** What is wrong with these pages, by the names of their files. */
export function faultsOf(pages: ReadonlyMap<string, string>): string[] {
  const faults: string[] = []
  const english = piecesOf(pages.get(fileOf('en')) ?? '')
  // On any other page, it would lead a visitor away from what they have opened.
  for (const [name, page] of pages) if (/location\.replace\(home\b/.test(page) !== (name === fileOf('en'))) faults.push(`${name}: the script of the first visit belongs on the English page, and only there`)
  for (const { tag, texts } of LANGUAGES) {
    const name = fileOf(tag)
    const page = pages.get(name)
    if (page === undefined) {
      faults.push(`${name} is not there`)
      continue
    }
    if (!new RegExp(`<html[^>]* lang="${tag}"`).test(page)) faults.push(`${name} does not say that it is in ${tag}`)
    const own = ALTERNATES.find(({ lang }) => lang === tag)!.url
    if (!page.includes(`<link rel="canonical" href="${own}">`)) faults.push(`${name}: its canonical address is not ${own}`)
    for (const { lang, url } of ALTERNATES) if (!page.includes(`<link rel="alternate" hreflang="${lang}" href="${url}">`)) faults.push(`${name}: the link to the page in ${lang} is not there`)
    const [, spoken = '{}'] = /<script[^>]*\sid="words"[^>]*>([^]*?)<\/script>/.exec(page) ?? []
    if (!isDeepStrictEqual(JSON.parse(spoken), { table: texts.table })) faults.push(`${name}: the tables do not have the words of this language`)
    if (tag === 'en') continue
    // Some words are the same in two languages. Then they stand in the texts of both, and test/languages.test.ts knows each of them.
    const same = new Set(textsOf(texts))
    for (const piece of piecesOf(page)) if (english.has(piece) && isWords(piece) && !same.has(piece)) faults.push(`${name}: this is still in English: ${piece}`)
  }
  return faults
}
