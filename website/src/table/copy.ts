// A press on a command copies it, and the command says so for a moment.
import { words } from './words.ts'

/** So long it says so, and so long it says that it could not, in ms. Chosen. */
const [SAYS, READS] = [2000, 8000]

/** What a press does in the browser: it copies, and if it may not, it marks the words. */
const OWN = {
  copy: (text: string): Promise<void> => navigator.clipboard.writeText(text),
  mark: (words: Element): void => getSelection()?.selectAllChildren(words),
}

export function copyOn(button: HTMLElement, { copy, mark } = OWN): void {
  const { dataset } = button.parentElement!
  const status = button.parentElement!.querySelector('.status')!
  let ends: ReturnType<typeof setTimeout> | undefined
  /** The number of the last press. The answer to an older one comes too late. */
  let presses = 0
  const show = (state: 'done' | 'failed' | undefined, text: string): void => {
    if (state) dataset['copy'] = state
    else delete dataset['copy']
    status.textContent = text
  }
  button.addEventListener('click', async () => {
    const press = ++presses
    let isDone = true
    try {
      await copy(button.dataset['copy']!)
    } catch {
      isDone = false
    }
    if (press !== presses) return
    clearTimeout(ends)
    if (isDone) {
      show('done', words.t('table.copied'))
      ends = setTimeout(() => show(undefined, ''), SAYS)
      return
    }
    // The browser does not allow it. Now the button is only as large as its icon, so that one can also mark the words again.
    show('failed', words.t('table.notCopied'))
    mark(button.parentElement!.querySelector('code')!)
    ends = setTimeout(() => (status.textContent = ''), READS)
  })
  button.hidden = false
}
