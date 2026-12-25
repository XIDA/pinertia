// The licenses of everything on the site that is not our own, as their authors wrote them.
import { globSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from './api.ts'

/** What a visitor gets. Tools that only build the site send nothing to anybody. */
const OTHERS = [
  { name: 'three', title: 'Three.js', what: 'It draws the 3D pictures.' },
  { name: 'whisper-i18n', title: 'whisper-i18n', what: 'It puts the numbers into the texts of the homepage, in each language.' },
  { name: '@fontsource-variable/atkinson-hyperlegible-next', title: 'Atkinson Hyperlegible Next', what: 'The font of the words.' },
  { name: '@fontsource-variable/atkinson-hyperlegible-mono', title: 'Atkinson Hyperlegible Mono', what: 'The font of the code.' },
  { name: '@astrojs/starlight', title: 'Starlight', what: 'The look of the documentation.' },
  { name: 'astro', title: 'Astro', what: 'It builds the pages.' },
  { name: 'pagefind', title: 'Pagefind', what: 'The search.' },
  { name: 'astro-expressive-code', title: 'Expressive Code', what: 'The colors of the code.' },
] as const

/** What others have built into their own packages without its license. The texts are in build/licenses. */
const INSIDE = [
  { file: 'earcut.txt', title: 'Earcut', what: 'A part of Three.js, by Mapbox. Version 3.0.2, under the license ISC, from <https://github.com/mapbox/earcut>.' },
  { file: 'unicons.txt', title: 'Unicons', what: 'Icons in Starlight, by IconScout. From <https://github.com/Iconscout/unicons>.' },
  { file: 'svelte.txt', title: 'Svelte', what: "A part of Pagefind's search window. Version 3, under the license MIT, from <https://github.com/sveltejs/svelte>." },
  { file: 'bcp-47.txt', title: 'bcp-47', what: "A part of Pagefind's search window, by Titus Wormer. Under the license MIT, from <https://github.com/wooorm/bcp-47>." },
  {
    file: 'is-decimal.txt',
    title: 'is-alphabetical, is-alphanumerical, and is-decimal',
    what: "Parts of Pagefind's search window, by Titus Wormer. Under the license MIT, from <https://github.com/wooorm/is-alphabetical>, <https://github.com/wooorm/is-alphanumerical>, and <https://github.com/wooorm/is-decimal>.",
  },
] as const

const shown = (text: string): string => `\n\n\`\`\`text wrap\n${text.trim()}\n\`\`\``

export function licensesPage(folder: string): Page {
  const parts = OTHERS.map(({ name, title, what }) => {
    const own = join(folder, 'node_modules', name)
    const { version, license } = JSON.parse(readFileSync(join(own, 'package.json'), 'utf8')) as { version: string; license: string }
    // One file, or a folder with several.
    const files = globSync('LICEN[SC]E*', { cwd: own }).flatMap((one) => (statSync(join(own, one)).isFile() ? [one] : globSync(`${one}/*`, { cwd: own })))
    if (files.length === 0) throw new Error(`${name} has no license file.\nFix: look at build/licenses.ts.`)
    const text = files.map((one) => shown(readFileSync(join(own, one), 'utf8'))).join('')
    return `## ${title}\n\n${what} Version ${version}, under the license ${license}.${text}`
  })
  const inside = INSIDE.map(({ file, title, what }) => `## ${title}\n\n${what}${shown(readFileSync(join(folder, 'build/licenses', file), 'utf8'))}`)
  return {
    path: 'licenses',
    title: 'Licenses of this site',
    description: 'The licenses of the libraries and fonts that this site uses.',
    body: `Pinertia itself needs no other package. This site uses the following ones. All of them come from this server.\n\n${[...parts, ...inside].join('\n\n')}\n\n## Names of others\n\nnpm is a registered trademark of npm, Inc. GitHub is a trademark of GitHub, Inc. Their names and the mark of GitHub stand here only for the links that lead there.`,
  }
}
