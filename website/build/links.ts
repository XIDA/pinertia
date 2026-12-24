// Turns the links of the documents in the repository into links of the site.
import { posix } from 'node:path'
import { BASE, REPOSITORY, SITE } from '../site.ts'

/** As GitHub names a heading. */
export const slugOf = (title: string): string =>
  title
    .toLowerCase()
    .replace(/[^\w\- ]/g, '')
    .replaceAll(' ', '-')

/**
 * The same text with its links changed: a part of the guide has its own page, and other files are on GitHub.
 * `folder` is where the document lies, and `own` gives the address of a heading of the document itself.
 */
export function withLinks(text: string, folder: string, parts: ReadonlySet<string>, own: (anchor: string) => string): string {
  return text.replace(/\]\(([^)\s]+)\)/g, (whole, link: string) => {
    if (link.startsWith(`${SITE}${BASE}/`)) return `](${link.slice(SITE.length)})`
    if (/^https?:/.test(link)) return whole
    const [name = '', anchor = ''] = link.split('#')
    if (name === '') return `](${own(anchor)})`
    const file = posix.join(folder, name)
    if (file === 'docs/guide.md') {
      if (anchor && !parts.has(anchor)) throw new Error(`A link goes to #${anchor}, which is no part of the guide.\nFix: name a part of docs/guide.md.`)
      return `](${BASE}/guide/${anchor || 'units-and-axes'}/)`
    }
    return `](${REPOSITORY}/blob/main/${file}${anchor && `#${anchor}`})`
  })
}

/** The first sentence without its marks, for search engines. */
export function firstSentence(text: string): string {
  const line = text.replace(/^```[^]*?^```/gm, '').split('\n').find((one) => /^[A-Z*`]/.test(one)) ?? ''
  const plain = line.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*`]/g, '')
  return /^.*?[.:](?= |$)/.exec(plain)?.[0].replace(/:$/, '.') ?? plain
}
