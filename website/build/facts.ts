// Numbers that the homepage says, measured when the site is built. So they are never old.
import { gzipSync } from 'node:zlib'
import { join } from 'node:path'
import { build } from 'vite'

/** What a game loads: the main entry with everything that it needs, as Vite puts it into a bundle, after gzip. */
export async function engineKilobytes(root: string): Promise<number> {
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    root,
    // Of its formats, Vite makes only this one as small as in a finished game.
    build: { write: false, minify: true, lib: { entry: join(root, 'src/index.ts'), formats: ['iife'], name: 'engine' } },
  })
  const outputs = (Array.isArray(result) ? result : [result]) as { output: { type: string; code?: string }[] }[]
  const code = outputs.flatMap(({ output }) => output).map(({ code = '' }) => code).join('')
  if (code.length < 10_000) throw new Error('The bundle of the engine is empty.\nFix: look at build/facts.ts.')
  return Math.round(gzipSync(code, { level: 9 }).length / 1000)
}
