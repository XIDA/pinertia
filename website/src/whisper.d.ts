// The keys of all texts come from the English file. So a mistyped one is an error of the types.
import type en from './locales/en.json'

declare module 'whisper-i18n' {
  interface Register {
    dictionary: typeof en
  }
}
