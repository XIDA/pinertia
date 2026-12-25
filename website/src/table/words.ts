// The words of the tables in the language of the page. The build has put them into the page, so nothing has to be loaded.
import { Words, type TableKey } from '../words.ts'

export const words = new Words<TableKey>(document.documentElement.lang, JSON.parse(document.getElementById('words')!.textContent) as Record<string, unknown>)
