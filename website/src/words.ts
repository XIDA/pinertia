// Texts in one language. The build, the tables in the browser, and the tests all use this.
import { createWhisper, formatNumber, type WhisperKey } from 'whisper-i18n'

/** A number that always has so many digits after its point. */
export interface Exact {
  readonly number: number
  readonly digits: number
}
export const exact = (number: number, digits: number): Exact => ({ number, digits })

/** What stands in the place of a name in a text. A number is written as the language does it. Only `count` stays as it is: it chooses the plural form. */
export type Values = Readonly<Record<string, string | number | Exact>>

/** The texts that the tables need in the browser. */
export type TableKey = Extract<WhisperKey, `table.${string}`>

/** Something that a table has to say, in no language yet: whole sentences, by the name of their text. */
export interface Sentence {
  readonly key: TableKey
  readonly values?: Values
}

export class Words<Key extends WhisperKey = WhisperKey> {
  readonly language: string
  private readonly whisper = createWhisper()

  constructor(language: string, texts: Readonly<Record<string, unknown>>) {
    this.language = language
    this.whisper.addDictionary(language, texts)
    // The texts are there already, so nothing has to wait.
    void this.whisper.init({ fallback: language })
  }

  number(value: number | Exact): string {
    if (typeof value === 'number') return formatNumber(value, undefined, this.language)
    const { number, digits } = value
    return formatNumber(number, { minimumFractionDigits: digits, maximumFractionDigits: digits }, this.language)
  }

  t(key: Key, values: Values = {}): string {
    const shown = Object.entries(values).map(([name, value]) => [name, name === 'count' || typeof value === 'string' ? value : this.number(value)])
    return this.whisper.t(key, Object.fromEntries(shown))
  }

  /** One sentence after the other. The full stop of Chinese and Japanese has its space in itself. */
  tell(sentences: readonly Sentence[]): string {
    return sentences.map(({ key, values }) => this.t(key as unknown as Key, values)).reduce((all, next) => `${all}${/[。！？]$/.test(all) ? '' : ' '}${next}`)
  }
}
