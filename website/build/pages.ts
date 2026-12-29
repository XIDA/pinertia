// Writes everything of the site that is made from the repository: the API from the comments in the source, the guide, and the examples.
// Nothing of it is committed. Run: npm run pages
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { build } from 'vite'
import { apiPages, type Page } from './api.ts'
import { brandFiles } from './brand.ts'
import { engineKilobytes } from './facts.ts'
import { documentPages, guidePages, startPage } from './guide.ts'
import { licensesPage } from './licenses.ts'
import { BASE, REPOSITORY } from '../site.ts'

const HERE = join(import.meta.dirname, '..')
const ROOT = join(HERE, '..')
const DOCS = join(HERE, 'src/content/docs')
const PUBLIC = join(HERE, 'public')

/** `source` is the file of the repository that one changes to change the page, if it is only one. */
function write(page: Page, order: number, source?: string): void {
  const file = join(DOCS, `${page.path === 'api' ? 'api/index' : page.path}.md`)
  mkdirSync(dirname(file), { recursive: true })
  const head = [
    `title: ${JSON.stringify(page.title)}`,
    `description: ${JSON.stringify(page.description)}`,
    `editUrl: ${source ? `${REPOSITORY}/edit/main/${source}` : false}`,
    `sidebar: { order: ${order} }`,
    // Each version has the same small headings, so only the versions stand in the list beside the text.
    ...(page.path === 'changelog' ? ['tableOfContents: { maxHeadingLevel: 2 }'] : []),
  ]
  writeFileSync(file, `---\n${head.join('\n')}\n---\n\n${page.body.replaceAll('%BASE%', BASE)}\n`)
}

const [api, guide, kilobytes] = [await apiPages(ROOT), guidePages(ROOT), await engineKilobytes(ROOT)]
for (const folder of ['api', 'guide']) rmSync(join(DOCS, folder), { recursive: true, force: true })
api.forEach((page, i) => write(page, i))
guide.forEach((page, i) => write(page, i + 1, 'docs/guide.md'))
write(startPage(ROOT), 0, 'README.md')
write(licensesPage(HERE), 0)
documentPages(ROOT).forEach((page, i) => write(page, i, page.file))
mkdirSync(join(HERE, 'src/made'), { recursive: true })
writeFileSync(join(HERE, 'src/made/facts.json'), `${JSON.stringify({ kilobytes })}\n`)

// The examples run on the site as they are in the repository, with the built engine and Three.js beside them.
for (const folder of ['examples', 'dist']) rmSync(join(PUBLIC, folder), { recursive: true, force: true })
cpSync(join(ROOT, 'dist'), join(PUBLIC, 'dist'), { recursive: true, filter: (name) => !name.endsWith('.d.ts') })
mkdirSync(join(PUBLIC, 'examples'), { recursive: true })
for (const name of readdirSync(join(ROOT, 'examples')).filter((one) => !one.endsWith('.mjs'))) {
  const text = readFileSync(join(ROOT, 'examples', name), 'utf8')
  // No file from another server.
  writeFileSync(join(PUBLIC, 'examples', name), text.replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/three@[\d.]+\/build\//, '../dist/three/'))
}
const THREE = join(HERE, 'node_modules/three')
await build({
  configFile: false,
  logLevel: 'warn',
  root: HERE,
  publicDir: false,
  build: {
    outDir: join(PUBLIC, 'dist/three'),
    chunkSizeWarningLimit: 1000,
    // As one small file, with all of its names.
    rollupOptions: { input: join(THREE, 'build/three.module.js'), preserveEntrySignatures: 'strict', output: { entryFileNames: 'three.module.js', postBanner: '/* Three.js, under the MIT license: see LICENSE beside this file. */' } },
  },
})
cpSync(join(THREE, 'LICENSE'), join(PUBLIC, 'dist/three/LICENSE'))

rmSync(join(PUBLIC, 'brand'), { recursive: true, force: true })
mkdirSync(join(PUBLIC, 'brand'), { recursive: true })
for (const [name, data] of await brandFiles(ROOT)) writeFileSync(join(PUBLIC, 'brand', name), data)

cpSync(join(ROOT, 'llms.txt'), join(PUBLIC, 'llms.txt'))
console.log(`${api.length} pages of the API, ${guide.length} of the guide, and the engine has ${kilobytes} kB`)
