// A link that leaves the site opens in a new tab, and says so. One place for all pages: it looks at the finished site.
import { globSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { SITE } from '../site.ts'

const IN_WORDS = '<span class="sr-only"> (opens in a new tab)</span>'

/** Changes each link of a page that goes to another server. */
export const withNewTabs = (page: string): string =>
  page.replace(/<a (?=[^>]*\bhref="(https?:[^"]+)")([^>]*)>([^]*?)<\/a>/g, (whole, address: string, rest: string, words: string) =>
    new URL(address).origin === SITE || rest.includes('target=') ? whole : `<a target="_blank" ${rest}>${words}${IN_WORDS}</a>`,
  )

/** All pages in this folder. The examples stay as they are in the repository. */
export function openOutsideInNewTabs(folder: string): void {
  for (const name of globSync('**/*.html', { cwd: folder, exclude: ['examples/**'] })) {
    const file = join(folder, name)
    writeFileSync(file, withNewTabs(readFileSync(file, 'utf8')))
  }
}
