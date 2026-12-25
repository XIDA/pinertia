// Runs inside of `npm version`: npm has just written the new number into package.json and package-lock.json, and this writes it everywhere else.
import { readFileSync, writeFileSync } from 'node:fs'

const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }

function write(file: string, old: RegExp, now: string): void {
  const text = readFileSync(file, 'utf8')
  if (!old.test(text)) throw new Error(`${file} has no version.\nFix: write it there as \`${now}\`.`)
  writeFileSync(file, text.replace(old, now))
}
write('src/base/version.ts', /version = '[^']*'/, `version = '${version}'`)
write('README.md', /pinertia-\d[\w.-]*\.tgz/g, `pinertia-${version}.tgz`)
