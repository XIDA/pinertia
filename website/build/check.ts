// Looks at the finished site in out/: each link inside of the site leads to one place, and so does each one to a file of the repository. Each module of a script is there.
// Nothing comes from another server, and the homepage stays small, and is complete in each language.
// Run after the build: npm run check. A test gives a folder of its own.
import { existsSync, globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { LANGUAGES } from '../src/languages.ts'
import { engineKilobytes } from './facts.ts'
import { faultsOf, fileOf as fileOfHome } from './homepages.ts'
import { isExample } from './outside.ts'
import { BASE, REPOSITORY, SITE } from '../site.ts'

const OUT = process.argv[2] ?? join(import.meta.dirname, '../out')
const ROOT = join(import.meta.dirname, '../..')
const faults: string[] = []
const pages = new Map(globSync('**/*.html', { cwd: OUT }).map((name) => [name.replaceAll('\\', '/'), readFileSync(join(OUT, name), 'utf8')]))
const idsOf = new Map<string, Set<string>>()

for (const [name, text] of pages) {
  const ids = new Set<string>()
  for (const [, id] of text.matchAll(/\sid="([^"]+)"/g)) {
    if (ids.has(id!)) faults.push(`${name}: two things are called ${id}, and a link finds only the first one`)
    ids.add(id!)
  }
  idsOf.set(name, ids)
}

/** The file behind an address of the site, or undefined. */
function fileOf(path: string): string | undefined {
  if (!path.startsWith(`${BASE}/`)) return undefined
  const name = decodeURIComponent(path.slice(BASE.length + 1))
  const file = name === '' || name.endsWith('/') ? `${name}index.html` : name
  return existsSync(join(OUT, file)) ? file : undefined
}

/** Everything that this tag of a page loads or leads to, also each size of a picture. */
const addressesOf = (tag: string): string[] => [
  ...[...tag.matchAll(/\s(?:href|src)="([^"]*)"/g)].map(([, one]) => one!),
  ...[...tag.matchAll(/\ssrcset="([^"]*)"/g)].flatMap(([, all]) => all!.split(',').map((one) => one.trim().split(' ')[0]!)),
  ...(tag.includes('og:image"') ? [/content="([^"]*)"/.exec(tag)![1]!] : []),
]

let links = 0
const others = new Set<string>()
for (const [page, text] of pages) {
  const here = new URL(`${SITE}${BASE}/${page.replace(/index\.html$/, '')}`)
  for (const [tag] of text.matchAll(/<(?:a|link|script|img|iframe|source|meta)\s[^>]*>/g)) {
    for (const address of addressesOf(tag)) {
      if ((page === '404.html' && tag.includes('canonical')) || /^(?:data|mailto):/.test(address)) continue
      const to = new URL(address.replaceAll('&amp;', '&'), here)
      if (to.origin !== SITE) {
        if (!tag.startsWith('<a') && !/rel="(?:canonical|sitemap)"/.test(tag)) faults.push(`${page}: ${address} is loaded from another server`)
        if (tag.startsWith('<a') && !tag.includes('target="_blank"') && !isExample(page)) faults.push(`${page}: ${address} leaves the site, but not in a new tab`)
        // The newest state, or the commit of this site.
        const own = /^\/(?:blob|edit|tree)\/(?:main|[0-9a-f]{40})\/([^#]+)/.exec(to.href.startsWith(REPOSITORY) ? to.href.slice(REPOSITORY.length) : '')?.[1]
        if (!own) others.add(to.href)
        else if (existsSync(join(ROOT, own))) links++
        else faults.push(`${page}: ${address} is no file of the repository`)
        continue
      }
      links++
      const file = fileOf(to.pathname)
      const anchor = decodeURIComponent(to.hash.slice(1))
      if (!file) faults.push(`${page}: ${address} leads nowhere`)
      else if (anchor && idsOf.has(file) && !idsOf.get(file)!.has(anchor)) faults.push(`${page}: ${address} has no such place`)
    }
  }
}
/* An app may show nothing of a shared link but this title. */
for (const [page, text] of pages) {
  const [, title] = /<meta property="og:title" content="([^"]*)"/.exec(text) ?? []
  if (title !== undefined && !title.includes('Pinertia')) faults.push(`${page}: a shared link says only "${title}", and not of what`)
}
/* Files of the repository link to the site, too. */
for (const name of ['README.md', 'llms.txt', 'docs/guide.md'])
  for (const [, path, anchor] of readFileSync(join(ROOT, name), 'utf8').matchAll(new RegExp(`${SITE}(${BASE}/[^#)\\s"]*)#?([^)\\s"]*)`, 'g'))) {
    links++
    const file = fileOf(path!)
    if (!file || (anchor && !idsOf.get(file)?.has(anchor))) faults.push(`${name}: ${path}${anchor && `#${anchor}`} leads nowhere`)
  }
/** The scripts and lists of scripts that stand in a page itself. */
const inside = [...pages].map(([page, text]) => [page, [...text.matchAll(/<(script|style)\b[^>]*>([^]*?)<\/\1>/g)].map(([, , one]) => one!).join('\n')] as const)
for (const [page, text] of inside)
  for (const [found] of text.matchAll(/["'`]https?:\/\/[^"'`\s]+/g)) faults.push(`${page}: ${found.slice(1)} is in a script, and may be loaded from another server`)
for (const name of globSync('**/*.{css,js}', { cwd: OUT })) {
  const text = readFileSync(join(OUT, name), 'utf8')
  for (const [found] of text.matchAll(/(?:url\(["']?|@import ["']|from ?["']|import\(["'])https?:\/\/[^"')]+/g)) faults.push(`${name}: ${found} is loaded from another server`)
}

/** The modules that a script asks for. */
const modulesOf = (text: string): string[] =>
  [...text.matchAll(/(?:^|[;}\n])\s*(?:import|export)\b(?:[^"'`;()]*?\bfrom)?\s*["']([^"'\s]+)["']|\bimport\s*\(\s*["'`]([^"'`\s$]+)["'`]\s*\)/g)].map(([, name, later]) => (name ?? later)!)
let modules = 0
const askFor = (page: string, address: string): void => {
  modules++
  if (!fileOf(new URL(address, `${SITE}${BASE}/${page}`).pathname)) faults.push(`${page}: the module ${address} is not there`)
}
for (const [page, text] of pages) {
  const [, list = '{}'] = /<script type="importmap">([^]*?)<\/script>/.exec(text) ?? []
  const { imports = {} } = JSON.parse(list) as { imports?: Record<string, string> }
  for (const address of Object.values(imports)) askFor(page, address)
  for (const [, script] of text.matchAll(/<script type="module">([^]*?)<\/script>/g))
    for (const name of modulesOf(script!)) {
      if (/^[./]/.test(name)) askFor(page, name)
      else if (!imports[name]) faults.push(`${page}: nobody says where the module ${name} is`)
    }
}
for (const name of globSync('{examples,dist,_astro}/**/*.js', { cwd: OUT }))
  for (const address of modulesOf(readFileSync(join(OUT, name), 'utf8'))) {
    const file = name.replaceAll('\\', '/')
    if (/^[./]/.test(address)) askFor(file, address)
    // It cannot know which page uses it, and what the list of that page has.
    else faults.push(`${file}: nobody says where the module ${address} is`)
  }

/* What a visitor of the homepage gets, as DESIGN.md counts it: the page with its styles, all of its scripts, and the fonts for its letters. Each language counts for itself. */
/** The most that a homepage may have without the engine, in kB. Chosen, see DESIGN.md. The engine has a limit of its own in test/size.test.ts, so neither of the two can hide behind the other. */
const MOST = 250
/** Scripts that come only when the visitor is near their table, or presses the button for the debug drawing, and the most kB of all of them. Chosen. */
const LATER = ['wall-station', 'tape-station', 'loop-station', 'crowd-station', 'code-station', 'flat-station', 'debug']
const MOST_LATER = 20
/** Letters that are only in the second file of each font. The font files say so themselves. */
const EXTRA = /[\u0100-\u0130\u0132-\u0151\u0154-\u024f]/
function sizeOf(home: string): { readonly page: number; readonly scripts: number; readonly fonts: number; readonly extra: number; readonly later: number } {
  const seen = new Set<string>()
  const parts = { page: gzipSync(home).length, scripts: 0, fonts: 0, extra: 0, later: 0 }
  const waiting = new Set<string>()
  let script: 'scripts' | 'later' = 'scripts'
  const add = (name: string): void => {
    if (seen.has(name)) return
    if (script === 'scripts' && LATER.includes(name.split('.')[0]!)) return void waiting.add(name)
    seen.add(name)
    const file = readFileSync(join(OUT, '_astro', name))
    if (name.endsWith('.woff2')) return void (name.includes('-ext-') ? EXTRA.test(home) && (parts.extra += file.length) : (parts.fonts += file.length))
    parts[name.endsWith('.js') ? script : 'page'] += gzipSync(file).length
    for (const [, other] of file.toString().matchAll(/([\w.-]+\.(?:js|css|woff2))/g)) if (existsSync(join(OUT, '_astro', other!))) add(other!)
  }
  for (const [, name] of home.matchAll(/\/_astro\/([\w.-]+)/g)) add(name!)
  script = 'later'
  for (const name of waiting) add(name)
  if (waiting.size !== LATER.length) faults.push(`index.html: only ${[...waiting].join(', ') || 'nothing'} comes later, and not ${LATER.join(', ')}`)
  return parts
}
if (pages.get('index.html')?.includes('/_astro/')) {
  faults.push(...faultsOf(pages))
  const kB = (bytes: number): number => Math.round(bytes / 1000)
  const engine = await engineKilobytes(ROOT)
  for (const { tag } of LANGUAGES) {
    const { page, scripts, fonts, extra, later } = sizeOf(pages.get(fileOfHome(tag)) ?? '')
    const all = kB(page + scripts + fonts)
    console.log(`The homepage in ${tag} has ${all} kB: ${kB(scripts)} for the scripts, of which the engine is ${engine}, ${kB(fonts)} for the fonts, and ${kB(page)} for the page. ${kB(later)} kB come only later.${extra ? ` And ${kB(extra)} kB for the letters that English does not have.` : ''}`)
    if (all - engine > MOST) faults.push(`The homepage in ${tag} has ${all - engine} kB without the engine, and ${MOST} is the most. Fix: make it smaller, or decide it again in DESIGN.md.`)
    if (kB(later) > MOST_LATER) faults.push(`The scripts that come later have ${kB(later)} kB, and ${MOST_LATER} is the most.`)
  }
}

if (pages.size === 0) faults.push('There is no site in out/. Fix: run `npm run build`.')
if (faults.length > 0) {
  console.error(faults.join('\n'))
  process.exit(1)
}
console.log(`${pages.size} pages: all ${links} links inside of the site and the repository work, and all ${modules} modules are there. Nobody looked at these ${others.size}:\n  ${[...others].toSorted().join('\n  ')}`)
