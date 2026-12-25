// Texts with markup in them, for the build.
import type { WhisperKey } from 'whisper-i18n'
import type { Values, Words } from './words.ts'

const escaped = (text: string): string => text.replace(/[&<>"]/g, (one) => `&#${one.charCodeAt(0)};`)

/** Where a link leads. Everything outside of the homepage is in English, and home.css shows it. */
export const to = (address: string): { readonly href: string; readonly hreflang?: 'en' } => (address.startsWith('#') ? { href: address } : { href: address, hreflang: 'en' })

/** A text for `set:html`. An `<a>` in it leads to `address`. Its values are only text. */
export function rich(words: Words, key: WhisperKey, values: Values = {}, address = ''): string {
  const safe = Object.fromEntries(Object.entries(values).map(([name, value]) => [name, typeof value === 'string' ? escaped(value) : value]))
  const link = Object.entries(to(address)).map(([name, value]) => ` ${name}="${escaped(value)}"`).join('')
  // As a function, because a `$` in a text would be a command.
  return words.t(key, safe).replace('<a>', () => `<a${link}>`)
}
