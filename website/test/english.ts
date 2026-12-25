// What a table says, as an English visitor reads it.
import { wordsIn } from '../src/languages.ts'
import type { Sentence } from '../src/words.ts'

export const english = wordsIn('en')
export const read = (sentences: readonly Sentence[]): string => english.tell(sentences)
