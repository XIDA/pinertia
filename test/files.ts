// Reads the files of the package for the tests that watch its shape.
import { globSync, readFileSync } from 'node:fs'
import { join, posix } from 'node:path'

export const ROOT = join(import.meta.dirname, '..')

export interface SourceFile {
  /** From the root, for example 'src/base/units.ts'. */
  readonly name: string
  readonly text: string
}

export const sources = (): SourceFile[] =>
  globSync('src/**/*.ts', { cwd: ROOT })
    .map((name) => name.replaceAll('\\', '/'))
    .sort()
    .map((name) => ({ name, text: readFileSync(join(ROOT, name), 'utf8') }))

/** Without comments and without the words in texts, but with the code inside of `${}`. Every line keeps its number. */
export function codeOf(text: string): string {
  const lines = (part: string): string => part.replace(/[^\n]/g, '')
  return text.replace(/\/\*[^]*?\*\/|\/\/[^\n]*|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\[^]|[^`\\])*`/g, (part) => {
    if (part[0] === '/') return lines(part)
    if (part[0] !== '`') return "''"
    const inside = [...part.matchAll(/\$\{([^{}]*)\}/g)].map(([, code]) => code)
    return `(${inside.join(' ; ')})${lines(part)}`
  })
}

/** The files that this one imports, from the root. A name without a dot at its start, such as 'node:fs', stays as it is. */
export function importsOf({ name, text }: SourceFile): string[] {
  const code = text.replace(/\/\*[^]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  return [...code.matchAll(/\b(?:from|import|import\()\s*(['"])([^'"\n]+)\1/g)].map(([, , from = '']) =>
    from.startsWith('.') ? posix.normalize(posix.join(posix.dirname(name), from)) : from,
  )
}
