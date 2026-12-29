// Turns the links of the documents in the repository into links of the site.
import { posix } from 'node:path'
import { BASE, REPOSITORY, SITE } from '../site.ts'

/** The documents that are a page of the site as a whole. */
export const DOCUMENTS = [
  { file: 'docs/2d.md', path: '2d', description: '2D ball games run on the same engine as 3D ones. Why there is no second one for them, what we tried, and what each try brought.' },
  { file: 'docs/brand.md', path: 'brand', description: 'The logo, the icon, the colors, and the badge of Pinertia, ready to copy for your game, your site, or a text about it.' },
  { file: 'CHANGELOG.md', path: 'changelog', description: 'What each version of Pinertia brought: what is new, what breaks, what is repaired, and what got worse, with the numbers of both versions side by side.' },
] as const
/** A file of the repository on GitHub begins like this. */
const HERE = `${REPOSITORY}/blob/main/`

/** As GitHub names a heading. */
export const slugOf = (title: string): string =>
  title
    .toLowerCase()
    .replace(/[^\w\- ]/g, '')
    .replaceAll(' ', '-')

/**
 * The same text with its links changed: a part of the guide has its own page, and other files are on GitHub.
 * `folder` is where the document lies, `guide` has the address of each heading of the guide, and `own` gives the address of a heading of the document itself.
 */
export function withLinks(text: string, folder: string, guide: ReadonlyMap<string, string>, own: (anchor: string) => string): string {
  return text.replace(/\]\(([^)\s]+)\)/g, (whole, link: string) => {
    if (link.startsWith(`${SITE}${BASE}/`)) return `](${link.slice(SITE.length)})`
    const isHere = link.startsWith(HERE)
    if (/^https?:/.test(link) && !isHere) return whole
    const [name = '', anchor = ''] = (isHere ? link.slice(HERE.length) : link).split('#')
    if (name === '') return `](${own(anchor)})`
    const file = isHere ? name : posix.join(folder, name)
    if (file === 'docs/guide.md') {
      const url = guide.get(anchor || 'units-and-axes')
      if (!url) throw new Error(`A link goes to #${anchor}, which is no part of the guide.\nFix: name a heading of docs/guide.md.`)
      return `](${url})`
    }
    // As plain text, as an agent reads it.
    if (file === 'llms.txt') return `](${BASE}/${file})`
    const page = DOCUMENTS.find((one) => one.file === file)
    if (page) return `](${BASE}/${page.path}/${anchor && `#${anchor}`})`
    return `](${HERE}${file}${anchor && `#${anchor}`})`
  })
}

/** The first sentence without its marks, for search engines. */
export function firstSentence(text: string): string {
  const line = text.replace(/^```[^]*?^```/gm, '').split('\n').find((one) => /^[A-Z*`]/.test(one)) ?? ''
  const plain = line.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*`]/g, '')
  return /^.*?[.:](?= |$)/.exec(plain)?.[0].replace(/:$/, '.') ?? plain
}
