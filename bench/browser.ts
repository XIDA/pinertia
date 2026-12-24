// The same scenes in a page of Chromium with a slowed processor: a simulated phone, and no phone.
// CHROMIUM=<program> node bench/browser.ts [commit] [scene,scene] [times slower, times slower]
// It shows how V8 behaves in a page after a cold start on a slow processor. It does not simulate the slow memory of a phone, its small caches,
// or its heat, so a real phone can be slower where a step reads much memory. Only a comparison of two versions means something.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { stripTypeScriptTypes } from 'node:module'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join, normalize } from 'node:path'
import { compare, head, namesOf, ROOT, unpack, type Column, type Result } from './report.ts'

/** Milliseconds of play for each measurement, beside the start. */
const LASTS = 1200
const COLUMNS: readonly Column[] = [
  ['loading', 'load code ms', 0],
  ['build', 'first build', 0],
  ['cold', 'first 200', 0],
  ['mean', 'step ms', 3],
  ['picture', 'picture', 2],
  ['slow', '1 of 100', 2],
  ['worst', '1 of 1000', 2],
  ['late', '% above 4 ms', 1],
]

const { CHROMIUM } = process.env
if (!CHROMIUM) throw new Error('Set CHROMIUM to the program of a Chromium or Chrome.')
const [commit = '', chosen = '', slower = '4,6'] = process.argv.slice(2)
const names = namesOf(chosen, ['one-ball', 'six-balls', '40-shaken', 'pins-moving'])
const old = unpack(commit)

/** The helpers of the tests ask `process` how long to play. */
const PAGE = '<!doctype html><script>process = { env: {} }</script>'
// The two headers give the page an exact clock.
const headers = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cache-Control': 'no-store' }
const server = createServer(async (request, response) => {
  const path = normalize(new URL(request.url!, 'http://page').pathname)
  if (!path.endsWith('.ts')) return void response.writeHead(200, { ...headers, 'Content-Type': 'text/html' }).end(PAGE)
  const code = stripTypeScriptTypes(await readFile(join(ROOT, path), 'utf8'))
  response.writeHead(200, { ...headers, 'Content-Type': 'text/javascript' }).end(code)
}).listen(0, '127.0.0.1')
await new Promise((done) => server.once('listening', done))
const page = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`

const profile = mkdtempSync(join(tmpdir(), 'bench-'))
const browser = spawn(CHROMIUM, ['--headless', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], {
  stdio: ['ignore', 'ignore', 'pipe'],
})

/** Asks the browser over its debugging protocol. */
type Ask = (method: string, params?: object, sessionId?: string) => Promise<Record<string, any>>
async function connect(): Promise<Ask> {
  const address = await new Promise<string>((found, failed) => {
    let text = ''
    browser.once('exit', () => failed(new Error(`The browser has ended: ${text}`)))
    browser.stderr.on('data', (data) => {
      text += data
      const url = /ws:\/\/\S+/.exec(text)
      if (url) found(url[0])
    })
  })
  const socket = new WebSocket(address)
  await new Promise((done) => socket.addEventListener('open', done, { once: true }))
  const waiting = new Map<number, (answer: { result: Record<string, any>; error?: { message: string } }) => void>()
  socket.addEventListener('message', ({ data }) => {
    const answer = JSON.parse(String(data))
    waiting.get(answer.id)?.(answer)
    waiting.delete(answer.id)
  })
  let last = 0
  return (method, params = {}, sessionId) =>
    new Promise((done, failed) => {
      waiting.set(++last, ({ result, error }) => (error ? failed(new Error(`${method}: ${error.message}`)) : done(result)))
      socket.send(JSON.stringify({ id: last, method, params, sessionId }))
    })
}

/** Each measurement has a new page in a new place, so nothing is warm. */
async function measure(ask: Ask, folder: string, scene: string, rate: number): Promise<Result> {
  const { browserContextId } = await ask('Target.createBrowserContext')
  const { targetId } = await ask('Target.createTarget', { url: 'about:blank', browserContextId })
  const { sessionId } = await ask('Target.attachToTarget', { targetId, flatten: true })
  await ask('Page.navigate', { url: page }, sessionId)
  const isOpen = { expression: `location.href === '${page}' && document.readyState === 'complete'` }
  for (let i = 0; !(await ask('Runtime.evaluate', isOpen, sessionId)).result.value; i++) {
    if (i > 200) throw new Error('The page does not open.')
    await new Promise((done) => setTimeout(done, 20))
  }
  await ask('Emulation.setCPUThrottlingRate', { rate }, sessionId)
  const expression = `import('${page}bench/page.ts').then(({ measure }) => measure('${folder}', '${scene}', ${LASTS}))`
  const run = { expression, awaitPromise: true, returnByValue: true }
  const { result, exceptionDetails } = await ask('Runtime.evaluate', run, sessionId)
  if (exceptionDetails) throw new Error(JSON.stringify(exceptionDetails))
  await ask('Target.disposeBrowserContext', { browserContextId })
  return result.value as Result
}

try {
  const ask = await connect()
  for (const rate of slower.split(',').map(Number)) {
    head(`${rate} x slower`, COLUMNS)
    for (const name of names) await compare(name, old, 1, COLUMNS, (folder) => measure(ask, folder, name, rate))
  }
  await ask('Browser.close')
} finally {
  const ended = new Promise((done) => (browser.exitCode === null ? browser.once('exit', done) : done(null)))
  setTimeout(() => browser.kill(), 3000).unref()
  await ended
  server.close()
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
}
