// Makes pages from the documents of the repository: one for each part of docs/guide.md, and the first steps from README.md.
// The words stay as they are. Only what a page needs from the ones before it is added.
import { readFileSync } from 'node:fs'
import { join, posix } from 'node:path'
import ts from 'typescript'
import type { Page } from './api.ts'
import { DRAWINGS } from './drawings.ts'
import { DOCUMENTS, firstSentence, slugOf, withLinks } from './links.ts'
import { BASE, SITE } from '../site.ts'

/** The parts of a document, each from one `##` to the next. */
export function partsOf(text: string): Map<string, string> {
  const parts = text.split(/^## /m).slice(1)
  return new Map(parts.map((part) => [part.slice(0, part.indexOf('\n')).trim(), part.slice(part.indexOf('\n') + 1).trim()]))
}

/** The names that a program makes at its outer level, and the solids that it puts into the world. */
const madeIn = (code: string): string[] => [
  ...[...code.matchAll(/^import \{([^}]+)\}/gm)].flatMap(([, names]) => names!.split(',').map((name) => name.trim())),
  ...[...code.matchAll(/^(?:const|let|function) (\w+)/gm)].map(([, name]) => name!),
  ...[...code.matchAll(/^world\.put\(\{\s*id: ('\w+')/gm)].map(([, id]) => id!),
]

/** The names that a program uses but does not make itself, and the solids that it asks the world for. TypeScript knows which name belongs to which function. As a file of JavaScript, `world.force = null` would count as making `world`. */
function usedIn(code: string): Set<string> {
  const file = ts.createSourceFile('part.ts', code, ts.ScriptTarget.Latest, true)
  const host = { ...ts.createCompilerHost({}), getSourceFile: (name: string) => (name === file.fileName ? file : undefined) }
  const checker = ts.createProgram([file.fileName], { noLib: true, noResolve: true, types: [] }, host).getTypeChecker()
  const used = new Set([...code.matchAll(/^[^/]*\bworld\.\w+\(('\w+')/gm)].map(([, id]) => id!))
  const look = (node: ts.Node): void => {
    const { parent } = node
    const isName = parent && ((ts.isPropertyAccessExpression(parent) && parent.name === node) || (ts.isPropertyAssignment(parent) && parent.name === node) || (ts.isBindingElement(parent) && parent.propertyName === node))
    if (ts.isIdentifier(node) && !isName && !checker.resolveName(node.text, node, ts.SymbolFlags.Value, false)) used.add(node.text)
    ts.forEachChild(node, look)
  }
  look(file)
  return used
}

/** All code of the guide is one program. So each page says what it uses from the ones before it. */
export function needsOf(parts: ReadonlyMap<string, string>): Map<string, string> {
  const madeBy = new Map<string, string>()
  const needs = new Map<string, string>()
  for (const [title, text] of parts) {
    const code = [...text.matchAll(/^```js\n([^]*?)^```/gm)].map(([, one]) => one!).join('\n')
    const own = madeIn(code)
    const used = usedIn(code)
    const from = new Map<string, string[]>()
    for (const [name, maker] of madeBy) if (!own.includes(name) && used.has(name)) from.set(maker, [...(from.get(maker) ?? []), `\`${name.replaceAll("'", '')}\``])
    const each = [...from].map(([maker, names]) => `${new Intl.ListFormat('en-US').format(names)} from [${maker}](${BASE}/guide/${slugOf(maker)}/)`)
    if (each.length > 0) needs.set(title, `*All code of this guide is one program. This part uses ${new Intl.ListFormat('en-US').format(each)}.*`)
    for (const name of own) if (!madeBy.has(name)) madeBy.set(name, title)
  }
  return needs
}

/** The text of a part with its drawings, which only the site has. */
function withDrawings(title: string, text: string): string {
  return (DRAWINGS[title] ?? []).reduce((all, { before, figures }) => {
    const at = all.indexOf(`\n${before}`)
    if (at < 0) throw new Error(`docs/guide.md has no line "${before}" in "${title}".\nFix: change DRAWINGS in website/build/drawings.ts.`)
    return `${all.slice(0, at)}\n<div class="drawings">${figures(text).join('')}</div>\n${all.slice(at)}`
  }, text)
}

/** The address of each heading of the guide. A part has its own page, and a smaller heading stands on the page of its part. */
export function urlsOf(parts: ReadonlyMap<string, string>): Map<string, string> {
  return new Map(
    [...parts].flatMap(([title, text]) => {
      const page = `${BASE}/guide/${slugOf(title)}/`
      return [[slugOf(title), page], ...[...text.matchAll(/^### (.+)$/gm)].map(([, own]) => [slugOf(own!), `${page}#${slugOf(own!)}`])] as [string, string][]
    }),
  )
}

const guideOf = (root: string): Map<string, string> => partsOf(readFileSync(join(root, 'docs/guide.md'), 'utf8'))

export function guidePages(root: string): Page[] {
  const parts = guideOf(root)
  const urls = urlsOf(parts)
  const urlOf = (anchor: string): string => urls.get(anchor) ?? `#${anchor}`
  const needs = needsOf(parts)
  for (const title of Object.keys(DRAWINGS)) if (!parts.has(title)) throw new Error(`docs/guide.md has no part "${title}".\nFix: change DRAWINGS in website/build/drawings.ts.`)
  return [...parts].map(([title, text]) => ({
    path: `guide/${slugOf(title)}`,
    title,
    description: firstSentence(text),
    body: withLinks(withDrawings(title, text), 'docs', urls, urlOf).replace(/^```js/m, (start) => (needs.has(title) ? `${needs.get(title)}\n\n${start}` : start)),
  }))
}

/** The parts of the README that help at the start. */
const FIRST = ['Quick start', 'While the game runs', 'With other engines and libraries', 'When to use it', 'For AI agents']

export function startPage(root: string): Page {
  const parts = partsOf(readFileSync(join(root, 'README.md'), 'utf8'))
  const text = FIRST.map((title) => {
    const part = parts.get(title)
    if (!part) throw new Error(`README.md has no part "${title}".\nFix: change FIRST in website/build/guide.ts.`)
    // The first part gives the page its name, so its own headings move up.
    return title === FIRST[0] ? part.replace(/^###/gm, '##') : `## ${title}\n\n${part}`
  }).join('\n\n')
  return {
    path: 'start',
    title: 'First steps',
    description: 'Install Pinertia, run the first example in Node, and play it in a browser.',
    body: withLinks(text, '.', urlsOf(guideOf(root)), (anchor) => `#${anchor}`),
  }
}

/** A document that is one page as a whole. Its first heading is the title. */
export function documentPages(root: string): (Page & { readonly file: string })[] {
  const urls = urlsOf(guideOf(root))
  return DOCUMENTS.map(({ file, path, description }) => {
    const [, title, body] = /^# (.+)\n([^]*)$/.exec(readFileSync(join(root, file), 'utf8'))!
    // Code stays as it is: somebody copies it.
    const parts = body!.trim().split(/(^```[^]*?^```)/m)
    return { file, path, title: title!, description, body: parts.map((part) => (part.startsWith('```') ? part : downloads(ownPictures(withLinks(part, posix.dirname(file), urls, (anchor) => `#${anchor}`))))).join('') }
  })
}

/** A file of the brand is there to be saved, and not to be looked at. Many links are called "SVG", so a reader for the screen says the name of the file, too. */
const downloads = (text: string): string =>
  text.replace(/\[([^\]]+)\]\((\S+\/(?:brand\/|(?=share\.))([\w-]+\.(?:svg|png|ico)))\)/g, (_, words: string, address: string, file: string) => `<a href="${address}" download aria-label="${words}: ${file}">${words}</a>`)

/** Pictures of this site by their short address. On GitHub, the system chooses between light and dark, and here the button in the bar does. */
function ownPictures(text: string): string {
  return text
    .replace(/<picture><source [^>]*srcset="([^"]+)"><img src="([^"]+)"([^>]*)><\/picture>/g, (_, dark: string, light: string, rest: string) => `<img class="dark:sl-hidden" src="${light}"${rest}><img class="light:sl-hidden" src="${dark}"${rest}>`)
    .replaceAll(`src="${SITE}`, 'src="')
}
