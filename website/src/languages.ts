// The languages of the homepage: where each page is, and all of its texts. Only for the build and the tests, because a visitor gets one language.
import { BASE, SITE } from '../site.ts'
import { CHOICE } from './choice.ts'
import de from './locales/de.json' with { type: 'json' }
import en from './locales/en.json' with { type: 'json' }
import es from './locales/es.json' with { type: 'json' }
import fr from './locales/fr.json' with { type: 'json' }
import id from './locales/id.json' with { type: 'json' }
import ja from './locales/ja.json' with { type: 'json' }
import ko from './locales/ko.json' with { type: 'json' }
import ptBR from './locales/pt-BR.json' with { type: 'json' }
import tr from './locales/tr.json' with { type: 'json' }
import zhHans from './locales/zh-Hans.json' with { type: 'json' }
import { Words } from './words.ts'

/** `name` is what its readers call it. `place` is for networks that show a shared link, which want a country, too. */
export const LANGUAGES = [
  { tag: 'en', name: 'English', place: 'en_US', texts: en },
  { tag: 'es', name: 'Español', place: 'es_ES', texts: es },
  { tag: 'zh-Hans', name: '简体中文', place: 'zh_CN', texts: zhHans },
  { tag: 'pt-BR', name: 'Português (Brasil)', place: 'pt_BR', texts: ptBR },
  { tag: 'ja', name: '日本語', place: 'ja_JP', texts: ja },
  { tag: 'de', name: 'Deutsch', place: 'de_DE', texts: de },
  { tag: 'fr', name: 'Français', place: 'fr_FR', texts: fr },
  { tag: 'ko', name: '한국어', place: 'ko_KR', texts: ko },
  { tag: 'tr', name: 'Türkçe', place: 'tr_TR', texts: tr },
  { tag: 'id', name: 'Bahasa Indonesia', place: 'id_ID', texts: id },
] as const
export type Tag = (typeof LANGUAGES)[number]['tag']

/** The part of the address that says the language. English has none. */
export const partOf = (tag: Tag): string => (tag === 'en' ? '' : `${tag.toLowerCase()}/`)
export const pathOf = (tag: Tag): string => `${BASE}/${partOf(tag)}`

/** What the script of the root address knows, see src/components/FirstVisit.astro. Of the tag of a browser, only the `first` part counts: `zh` reads all Chinese, and `pt` all Portuguese, as `matchLocale` of whisper-i18n decides it. */
export const FIRST_VISIT = { home: pathOf('en'), kept: CHOICE, languages: LANGUAGES.map(({ tag }) => ({ tag, first: tag.split('-')[0]!, part: partOf(tag) })) }

const all = new Map(LANGUAGES.map(({ tag, texts }) => [tag, new Words(tag, texts)]))
/** The texts of a page in this language. Any other page is in English. */
export const wordsIn = (tag: string): Words => all.get(tag as Tag) ?? all.get('en')!

/** The same page in all languages, as search engines want to know it. English is for everybody else. */
export const ALTERNATES = [...LANGUAGES.map(({ tag }) => ({ lang: tag as string, url: `${SITE}${pathOf(tag)}` })), { lang: 'x-default', url: `${SITE}${pathOf('en')}` }]
