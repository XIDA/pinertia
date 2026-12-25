// Where the site stands.
export const SITE = 'https://xida.github.io'
/** GitHub Pages names a project page like its repository, in the same letters. */
export const BASE = '/pinertia'
export const REPOSITORY = 'https://github.com/XIDA/pinertia'
export const PACKAGE = 'https://www.npmjs.com/package/pinertia'
/** The commit of this site, so that a link to a line of the source stays right. On a computer of your own, it is the newest one. */
export const COMMIT = process.env['GITHUB_SHA'] ?? 'main'
/** The size of public/share.png in pixels, as GitHub asks for it. Everything important lies inside of the middle 90%, because some networks cut the edges. */
export const SHARE = { width: 1280, height: 640 } as const
/** The attributes of the tags that name this picture. `says` is for whoever does not see it. */
export const shareTags = (says: string): Record<string, string>[] => [
  { property: 'og:image', content: `${SITE}${BASE}/share.png` },
  { property: 'og:image:width', content: String(SHARE.width) },
  { property: 'og:image:height', content: String(SHARE.height) },
  { property: 'og:image:alt', content: says },
  { name: 'twitter:image:alt', content: says },
]
