// A press on a command copies it, and says what has happened.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import './fake-page.ts'

// It reads its words from the page as soon as it is loaded.
const { copyOn } = await import('../src/table/copy.ts')

function command() {
  const status = { textContent: '' }
  const parent = { dataset: {} as Record<string, string>, querySelector: () => status }
  let hear: () => Promise<void> = async () => {}
  const button = { hidden: true, dataset: { copy: 'npm install pinertia' }, parentElement: parent, addEventListener: (_: string, act: () => Promise<void>) => (hear = act) }
  return { button, parent, status, press: () => hear() }
}

test('a press copies the command, and it says so only for a moment', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { button, parent, status, press } = command()
  const copied: string[] = []
  copyOn(button as unknown as HTMLElement, { copy: async (text) => void copied.push(text), mark() {} })
  assert.equal(button.hidden, false, 'without a script, nobody sees a button that does nothing')
  await press()
  assert.deepEqual([copied, parent.dataset['copy'], status.textContent], [['npm install pinertia'], 'done', 'Copied'])
  t.mock.timers.tick(2000)
  assert.deepEqual([parent.dataset['copy'], status.textContent], [undefined, ''])
})

test('when the browser does not allow it, the page says what to do, also after an earlier press that worked', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { button, parent, status, press } = command()
  let isAllowed = true
  const marked: unknown[] = []
  copyOn(button as unknown as HTMLElement, {
    copy: async () => {
      if (!isAllowed) throw new Error('no')
    },
    mark: (words) => marked.push(words),
  })
  await press()
  isAllowed = false
  await press()
  t.mock.timers.tick(5000)
  assert.equal(parent.dataset['copy'], 'failed')
  assert.match(status.textContent, /by hand/)
  assert.equal(marked.length, 1)
  t.mock.timers.tick(5000)
  assert.deepEqual([parent.dataset['copy'], status.textContent], ['failed', ''], 'the words can still be marked')
})

test('the answer to an older press changes nothing', async () => {
  const { button, parent, press } = command()
  const answers: (() => void)[] = []
  copyOn(button as unknown as HTMLElement, { copy: () => new Promise((_, no) => answers.push(() => no(new Error('late')))), mark() {} })
  const first = press()
  const second = press()
  answers[0]!()
  await first
  assert.equal(parent.dataset['copy'], undefined)
  answers[1]!()
  await second
  assert.equal(parent.dataset['copy'], 'failed')
})
