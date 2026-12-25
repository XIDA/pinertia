// A link that leaves the site opens in a new tab, and says so. One place for all pages: it looks at the finished site.
import { globSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { SITE } from '../site.ts'
import { wordsIn } from '../src/languages.ts'

/** Changes each link of a page that goes to another server. A reader for the screen says an `aria-label` in place of the words, so the warning must stand there. */
export const withNewTabs = (page: string): string => {
  // In the language of the page.
  const says = wordsIn(/<html[^>]*? lang="([^"]+)"/.exec(page)?.[1] ?? 'en').t('page.newTab')
  return page.replace(/<a (?=[^>]*\bhref="(https?:[^"]+)")([^>]*)>([^]*?)<\/a>/g, (whole, address: string, rest: string, words: string) => {
    if (new URL(address).origin === SITE || rest.includes('target=')) return whole
    const isNamed = rest.includes('aria-label="')
    return `<a target="_blank" ${isNamed ? rest.replace(/aria-label="[^"]*/, (name) => `${name} ${says}`) : rest}>${words}${isNamed ? '' : `<span class="sr-only"> ${says}</span>`}</a>`
  })
}

/** The raw examples stay as they are in the repository. */
export const isExample = (name: string): boolean => /^examples[\\/](?!index\.html)/.test(name)

/** All pages in this folder. */
export function openOutsideInNewTabs(folder: string): void {
  for (const name of globSync('**/*.html', { cwd: folder }).filter((name) => !isExample(name))) {
    const file = join(folder, name)
    writeFileSync(file, withNewTabs(readFileSync(file, 'utf8')))
  }
}
