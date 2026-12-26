// Writes the parts of llms.txt that come from somewhere else: the description, the install, and the public names with their types. All other parts are written by hand
// in llms.txt itself. The names come from the reader of the API pages, so both always say the same. Run: npm run llms
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { read, Writer, type Entry } from './api.ts'

/** What a link is enough for. An error says itself how to repair it, and a version here would only grow old. */
const ELSEWHERE = ['limits', 'ErrorCode', 'PinertiaError', 'version', 'behavior']

/** The types of a 2D world. They are those of 3D with fewer numbers, so one sentence says what a list of 3,000 letters would. */
const isOf2D = ({ name, sources }: Entry): boolean => /2D$/.test(name) || sources![0]!.fileName === 'base/api-2d.ts'

/** A piece of the API pages without its links. Who writes a game may give a list that is not `readonly`, and `Missing`, a type that api.ts keeps for itself, means never. What a `?` marks may be undefined anyway. */
const plain = (html: string): string => html.replace(/<[^>]+>/g, '').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&').replaceAll('readonly ', '').replaceAll('Missing<Solid[Name]>', 'never').replace(/ \| undefined$/, '')

/** What must be there comes first. */
function fieldsOf(writer: Writer, fields: readonly Entry[]): string {
  const own = fields.filter(({ type }) => type?.type !== 'intrinsic' || type.name !== 'undefined')
  const [needed, others] = [false, true].map((isOptional) => own.filter(({ flags }) => Boolean(flags.isOptional) === isOptional)) as [Entry[], Entry[]]
  return `{ ${[...needed, ...others].map(({ name, flags, type }) => `${name}${flags.isOptional ? '?' : ''}: ${plain(writer.type(type))}`).join(', ')} }`
}

function linesOf(writer: Writer, entry: Entry): string[] {
  const { name, signatures, children, type, kind, extendedTypes = [] } = entry
  const callsOf = (one: Entry): string[] => (one.signatures ?? []).map((own) => `${one.name}${plain(writer.parameters(own))}: ${plain(writer.type(own.type))}`)
  if (signatures) return callsOf(entry)
  if (children) {
    const own = children.filter((one) => !one.inheritedFrom && !one.overwrites && one.name !== 'constructor')
    const fields = own.filter((one) => !one.signatures)
    if (fields.length === own.length) return [`${name} = ${[...extendedTypes.map((one) => plain(writer.type(one))), ...(fields.length > 0 ? [fieldsOf(writer, fields)] : [])].join(' & ')}`]
    const maker = children.find((one) => one.name === 'constructor')?.signatures?.[0]
    return [maker ? `new ${name}${plain(writer.parameters(maker))}` : name, ...fields.map((one) => `  ${one.name}: ${plain(writer.type(one.type))}`), ...own.flatMap(callsOf).map((line) => `  ${line}`)]
  }
  const objects = type?.type === 'union' ? type.types : [type]
  if (objects.every((one) => one?.type === 'reflection' && one.declaration.children))
    return objects.map((one) => `${name} = ${fieldsOf(writer, one?.type === 'reflection' ? (one.declaration.children ?? []) : [])}`)
  return [`${name}${kind === 32 ? ':' : ' ='} ${plain(writer.type(type))}`]
}

/** The whole file as it should be now. */
export async function llmsOf(root: string): Promise<string> {
  const textOf = (name: string): string => readFileSync(join(root, name), 'utf8').replaceAll('\r\n', '\n')
  const { description } = JSON.parse(textOf('package.json')) as { description: string }
  const install = /\n### Install\n\n([^]+?)\n\n#/.exec(textOf('README.md'))
  if (!install) throw new Error('The README has no part "Install".\nFix: look at website/build/llms.ts.')
  const entries = await read(root)
  const writer = new Writer(entries)
  const namesIn = (isIn: (file: string) => boolean): string =>
    entries
      .filter((one) => isIn(one.sources![0]!.fileName) && !ELSEWHERE.includes(one.name) && !isOf2D(one))
      .flatMap((one) => linesOf(writer, one))
      .join('\n')
  const parts: Record<string, string> = {
    Install: install[1]!,
    'Names and types': `\`?\` marks what may be missing. What the world gives is read-only: a ball changes only by calls such as \`place\` and \`push\`, and \`gravity\` only as a whole. Not here: ${ELSEWHERE.map((name) => `\`${name}\``).join(', ')}. In 2D, names end with \`2D\`, such as \`World2D\` and \`Ball2D\`: \`XYZ\` is \`XY\`, \`spin\` a number, also of a \`Ball2D\`, solids and balls have a \`layer?\`, questions take a \`ball\` or \`{ layer?, ball? }\`, and \`fit\` takes \`{ layer?, from? }\` for \`from\`. From \`pinertia\`:\n\n\`\`\`text\n${namesIn((file) => /^(base|world)\//.test(file))}\n\`\`\`\n\nFrom \`pinertia/play\`:\n\n\`\`\`text\n${namesIn((file) => file === 'play.ts')}\n\`\`\`\n\nFrom \`pinertia/crowds\`:\n\n\`\`\`text\n${namesIn((file) => file === 'crowds.ts')}\n\`\`\`\n\nFrom \`pinertia/debug\`:\n\n\`\`\`text\n${namesIn((file) => file === 'debug.ts')}\n\`\`\``,
  }
  let text = textOf('llms.txt')
  const old = /^> .*?(?= It only calculates)/m
  if (!old.test(text)) throw new Error('llms.txt has no description that ends before "It only calculates".\nFix: write it so again, or look at website/build/llms.ts.')
  text = text.replace(old, () => `> ${description}`)
  for (const [title, words] of Object.entries(parts)) {
    const place = new RegExp(`(\\n## ${title}\\n\\n)[^]*?(?=\\n## )`)
    if (!place.test(text)) throw new Error(`llms.txt has no part "${title}".\nFix: write this heading into it again.`)
    text = text.replace(place, (_, head: string) => `${head}${words}\n`)
  }
  return text
}

if (import.meta.main) {
  const root = join(import.meta.dirname, '../..')
  writeFileSync(join(root, 'llms.txt'), await llmsOf(root))
}
