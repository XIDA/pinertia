// Writes the API pages from the comments in the source of the engine. TypeDoc reads them, and this file only lays them out.
import { Application, Converter, type JSONOutput, type LogLevel } from 'typedoc'
import { join } from 'node:path'
import { isPropertySignature, type Node, type TypeNode } from 'typescript'
import { ERROR_CODES } from '../../src/base/errors.ts'
import { COMMIT, REPOSITORY } from '../site.ts'
import { API_PAGES, WORLD_PARTS } from './api-pages.ts'

export type Entry = JSONOutput.DeclarationReflection
type Signature = JSONOutput.SignatureReflection
type Type = JSONOutput.SomeType
type Words = JSONOutput.CommentDisplayPart[]

export interface Page {
  readonly path: string
  readonly title: string
  readonly description: string
  readonly body: string
}

/** Reads all entries of the package. A public name without a comment stops the build. */
export async function read(root: string): Promise<Entry[]> {
  const app = await Application.bootstrapWithPlugins({
    entryPoints: ['src/index.ts', 'src/play.ts', 'src/debug.ts', 'src/crowds.ts', 'src/testing.ts'].map((name) => join(root, name).replaceAll('\\', '/')),
    tsconfig: join(root, 'website/tsconfig.engine.json'),
    excludePrivate: true,
    excludeExternals: true,
    readme: 'none',
    sort: ['source-order'],
    logLevel: 'Error' as unknown as LogLevel,
  })
  // TypeScript forgets that a number is a `Speed` or in `Seconds`, but a reader needs the unit. So take each type as it is written.
  const written = (node: Node | undefined): TypeNode | undefined => {
    const type = node && 'type' in node ? (node.type as TypeNode | undefined) : undefined
    return type?.getText().includes('{') ? undefined : type
  }
  app.converter.on(Converter.EVENT_CREATE_DECLARATION, (context, reflection) => {
    const node = context.getSymbolFromReflection(reflection)?.declarations?.[0]
    const type = node && isPropertySignature(node) ? written(node) : undefined
    if (type && reflection.type) reflection.type = context.converter.convertType(context, type)
  })
  app.converter.on(Converter.EVENT_CREATE_SIGNATURE, (context, signature, node) => {
    const result = written(node)
    if (result) signature.type = context.converter.convertType(context, result)
    signature.parameters?.forEach((parameter, i) => {
      const type = written(node?.parameters[i])
      if (type) parameter.type = context.converter.convertType(context, type)
    })
  })
  const project = await app.convert()
  if (!project) throw new Error('TypeDoc cannot read the source. Fix: run `npm run types` in the repository.')
  const { children = [] } = app.serializer.projectToObject(project, root.replaceAll('\\', '/') as never)
  return children.flatMap((entry) => entry.children ?? [])
}

const escape = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
/** As Starlight names a heading. */
const anchor = (name: string): string => name.toLowerCase().replaceAll(' ', '-')
/** The place of a field of an object. */
const idOf = (object: string, field: string): string => `${object}-${field}`.toLowerCase().replace(/[^\w-]/g, '-')

/** The names of the arguments of a call, and of those that a function takes which it returns. */
const argumentsOf = ({ parameters = [], type }: Signature): string[] => [
  ...parameters.map(({ name }) => name),
  ...(type?.type === 'reflection' ? (type.declaration.signatures ?? []).flatMap(argumentsOf) : []),
]

/** The fields of an object that is written where it is used, also when it stands in a list or may be missing. */
function fieldsOf(type: Type | undefined): readonly Entry[] {
  if (type?.type === 'union') return type.types.flatMap(fieldsOf)
  if (type?.type === 'typeOperator') return fieldsOf(type.target)
  if (type?.type === 'array') return fieldsOf(type.elementType)
  return type?.type === 'reflection' && !type.declaration.signatures ? (type.declaration.children ?? []) : []
}

/** A field that this object never has. It is only written so that TypeScript tells two objects apart. */
const isNever = ({ type }: Entry): boolean => type?.type === 'intrinsic' && type.name === 'undefined'

/** A name for each object. Two of the same kind differ by a field that the other one never has. */
const namesOf = (kinds: readonly string[], objects: readonly (readonly Entry[])[]): string[] =>
  kinds.map((kind, i) => {
    const others = objects.filter((_, k) => k !== i && kinds[k] === kind).flat()
    if (others.length === 0) return kind
    const own = objects[i]!.find((field) => !isNever(field) && others.some((other) => isNever(other) && other.name === field.name))
    return own ? `${kind} with ${own.name}` : `${kind} without ${objects[i]!.find(isNever)?.name}`
  })

export class Writer {
  readonly entries: ReadonlyMap<string, Entry>
  /** Where each public name is, without the base of the site. */
  private readonly places = new Map<string, string>()
  /** The same for each field and call, as `Hit.at` and `World.step`. */
  private readonly members = new Map<string, string>()
  /** What stands for a kind of world in a name such as `Play<W>`. */
  private readonly kinds: ReadonlyMap<string, Type>
  readonly missing: string[] = []
  /** Comments whose tags are on a page. */
  private readonly seen = new Set<JSONOutput.Comment>()
  /** Names of fields and arguments. Alone, such a name does not mean the call or field of the world that has the same name. */
  private readonly common: ReadonlySet<string>

  constructor(entries: readonly Entry[]) {
    this.entries = new Map(entries.map((entry) => [entry.name, entry]))
    this.kinds = new Map(entries.flatMap(({ typeParameters = [] }) => typeParameters).flatMap(({ name, type }) => (type ? [[name, type]] : [])))
    this.common = new Set(entries.flatMap((entry) => [entry, ...(entry.name === 'World' ? [] : (entry.children ?? []))]).flatMap((one) => [one.name, ...(one.signatures ?? []).flatMap(argumentsOf)]))
    for (const { path, names } of pagesOf(entries))
      for (const name of names) {
        this.places.set(name, name === 'World' ? `${path}/` : `${path}/#${anchor(name)}`)
        for (const member of this.entries.get(name)?.children ?? [])
          this.members.set(`${name}.${member.name}`, `${path}/#${name === 'World' || member.signatures ? anchor(member.name) : idOf(name, member.name)}`)
      }
  }

  link(name: string, text = name): string {
    const place = this.places.get(name)
    return place ? `<a href="%BASE%/${place}">${escape(text)}</a>` : escape(text)
  }

  /** The words of a comment. A name of the API in backticks becomes a link, but not one of the `others`, which mean something else here. */
  words(parts: Words | undefined, where: string, others: ReadonlySet<string> = this.common): string {
    const text = (parts ?? [])
      .map(({ kind, text }) => (kind === 'code' ? this.code(text.replace(/^`+|`+$/g, ''), others) : escape(text)))
      .join('')
      .replace(/\s*\n\s*/g, ' ')
      .trim()
    if (!text) this.missing.push(where)
    return text
  }

  private code(text: string, others: ReadonlySet<string>): string {
    const [first] = text.split('.') as [string]
    const place = this.members.get(text) ?? (others.has(text) ? undefined : this.members.get(`World.${text}`)) ?? this.places.get(first)
    return `<code>${place ? `<a href="%BASE%/${place}">${escape(text)}</a>` : escape(text)}</code>`
  }

  type(type: Type | undefined, isInner = false): string {
    if (!type) return 'void'
    switch (type.type) {
      case 'intrinsic':
        return type.name
      case 'literal':
        return typeof type.value === 'string' ? `'${escape(type.value)}'` : String(type.value)
      case 'reference': {
        const kind = this.kinds.get(type.name)
        if (type.refersToTypeParameter && kind) return this.type(kind)
        // A word for the compiler alone, about where a type is taken from.
        if (type.name === 'NoInfer') return this.type(type.typeArguments![0], isInner)
        const more = type.typeArguments?.map((one) => this.type(one)).join(', ')
        return this.link(type.name) + (more ? `&lt;${more}&gt;` : '')
      }
      case 'typeOperator':
        return `${type.operator} ${this.type(type.target, true)}`
      case 'array':
        return `${this.type(type.elementType, true)}[]`
      case 'tuple':
        return `[${(type.elements ?? []).map((one) => this.type(one)).join(', ')}]`
      case 'namedTupleMember':
        return `${type.name}${type.isOptional ? '?' : ''}: ${this.type(type.element)}`
      case 'union': {
        const text = type.types.map((one) => this.type(one, true)).join(' | ')
        return isInner ? `(${text})` : text
      }
      case 'intersection':
        return type.types.map((one) => this.type(one, true)).join(' &amp; ')
      case 'query':
        return `typeof ${this.type(type.queryType)}`
      case 'indexedAccess':
        return `${this.type(type.objectType, true)}[${this.type(type.indexType)}]`
      case 'reflection': {
        const { signatures, children = [] } = type.declaration
        if (signatures?.[0]) {
          const text = `${this.parameters(signatures[0])} =&gt; ${this.type(signatures[0].type)}`
          return isInner ? `(${text})` : text
        }
        return `{ ${children.map((one) => `${one.name}${one.flags.isOptional ? '?' : ''}: ${this.type(one.type)}`).join('; ')} }`
      }
      case 'mapped':
        return `{ [${type.parameter} in ${this.type(type.parameterType)}]${type.optionalModifier === '+' ? '?' : ''}: ${this.type(type.templateType)} }`
      // It hangs on the kind of the world, and a reader knows which one that is.
      case 'conditional':
        return `${this.type(type.falseType)} | ${this.type(type.trueType)}`
      default:
        throw new Error(`No way to write the type "${type.type}". Fix: add it to website/build/api.ts.`)
    }
  }

  parameters({ parameters = [] }: Signature): string {
    const each = parameters.map(({ name, flags, type, defaultValue }) => {
      const mark = flags.isOptional || defaultValue !== undefined ? '?' : ''
      const words = this.type(type)
      // A call that takes its object apart has no name for it, so its type gives one.
      const own = name === '__namedParameters' ? words.replace(/<[^>]*>/g, '').match(/\w+/)![0].toLowerCase() : name
      return `${own}${mark}: ${words}`
    })
    return `(${each.join(', ')})`
  }

  /** The line that shows how something is written. A search finds it before the pages that only speak of it. */
  shown(html: string): string {
    return `<pre class="shown" data-pagefind-weight="8"><code>${html}</code></pre>`
  }

  /** The words of a whole name, with the way to its place in the source. */
  private about({ name, sources }: Pick<Entry, 'name' | 'sources'>, comment: JSONOutput.Comment | undefined, others?: ReadonlySet<string>, where = name): string {
    const [place] = sources ?? []
    if (!place) throw new Error(`Nobody knows where ${where} is written. Fix: look at website/build/api.ts.`)
    // TypeDoc names a file from the folder that all files have in common.
    const address = `${REPOSITORY}/blob/${COMMIT}/src/${place.fileName}#L${place.line}`
    return `<p>${this.words(comment?.summary, where, others)} <a class="source" href="${address}" aria-label="Source of ${where}">Source</a></p>${this.tags(comment)}`
  }

  /** The errors that a call throws, and its example. */
  private tags(comment: JSONOutput.Comment | undefined): string {
    const { blockTags = [] } = comment ?? {}
    if (!comment || !blockTags.every(({ tag }) => tag === '@throws' || tag === '@example')) return ''
    this.seen.add(comment)
    return blockTags
      .map(({ tag, content }) => {
        if (tag === '@example') return `\n\n${content.map(({ text }) => text).join('').trim()}`
        const words = content.map(({ kind, text }) => {
          const code = text.replaceAll('`', '')
          if (kind !== 'code') return escape(text)
          return ERROR_CODES.some((one) => one === code) ? `<code><a href="%BASE%/guide/errors/">${code}</a></code>` : this.code(code, this.common)
        })
        return `\n\n<p class="throws">Throws ${words.join('').replace(/\s*\n\s*/g, ' ').trim()}</p>`
      })
      .join('')
  }

  /** The tags of comments that no page shows. Ask after all pages are written. */
  lost(): string[] {
    const lost: string[] = []
    const look = (one: unknown, name = ''): void => {
      // What a 2D world has as it is stands on the page of `World`.
      if (!one || typeof one !== 'object' || ('inheritedFrom' in one && one.inheritedFrom)) return
      const own = 'name' in one && typeof one.name === 'string' ? one.name : name
      if ('comment' in one && one.comment) {
        const comment = one.comment as JSONOutput.Comment
        const tags = [...(comment.blockTags ?? []).map(({ tag }) => tag), ...(comment.modifierTags ?? [])]
        if (tags.length > 0 && !this.seen.has(comment)) lost.push(`${own}: ${tags.join(', ')}`)
      }
      for (const inner of Object.values(one)) look(inner, own)
    }
    look([...this.entries.values()])
    return lost
  }

  /** The fields of an object, each with its type and its words. */
  fields(children: readonly Entry[], where: string, id = where): string {
    const rows = children.map((field) => {
      const { name, flags, type, comment } = field
      const inside = fieldsOf(type)
      const own = idOf(id, name)
      const words = this.words(comment?.summary, `${where}.${name}`)
      const more = inside.length > 0 ? this.fields(inside, `${where}.${name}`, own) : ''
      const kind = inside.length > 0 ? 'object' : this.type(type)
      const mark = flags.isOptional ? '<span class="optional">optional</span>' : ''
      // The whole name, as `limits.solidSpeed`, is there for the search.
      return `<div><dt id="${own}" title="${where}.${name}" data-pagefind-index-attrs="title" data-pagefind-weight="8"><code>${name}</code> <code class="type">${kind}</code> ${mark}</dt> <dd>${words} ${more}</dd></div>`
    })
    return `<dl class="fields">${rows.join(' ')}</dl>`
  }

  /** A type that is one of several objects, told apart by `is` or by their first field. Each gets its own heading. */
  private variants(entry: Entry): string | undefined {
    const { type, name } = entry
    if (type?.type !== 'union') return undefined
    const objects = type.types.map((one) => (one.type === 'reflection' ? (one.declaration.children ?? []) : []))
    const types = objects.map((fields) => fields.find((field) => field.name === 'is')?.type)
    const isKind = types.every((kind) => kind?.type === 'literal')
    if (!isKind && !objects.every((fields) => fields.length > 0)) return undefined
    const kinds = types.map((kind, i) => (isKind ? String((kind as JSONOutput.LiteralType).value) : objects[i]![0]!.name))
    const names = namesOf(kinds, objects)
    const links = names.map((one, i) => `<a href="#${anchor(one)}">'${kinds[i]}'${one.slice(kinds[i]!.length)}</a>`).join(' | ')
    const parts = names.map((one, i) => {
      const fields = objects[i]!.filter((field) => field.name !== 'is' && !isNever(field))
      const words = this.words(type.elementSummaries?.[i], `${name} '${one}'`)
      return `#### ${one}\n\n<p>${words}</p>\n\n${this.fields(fields, `${name} '${one}'`, `${name}-${one}`)}`
    })
    return `${this.shown(isKind ? `{ is: ${links}, … }` : `type ${name} = ${this.type(type)}`)}\n\n${parts.join('\n\n')}`
  }

  /** One name of the API with its words. `of` is what a call belongs to, so that a search for `world.power` finds it. */
  entry(entry: Entry, heading = '###', of = ''): string {
    const { name, children = [], signatures, type } = entry
    const parts = [`${heading} ${name}`]
    const words = (own: { comment?: JSONOutput.Comment }, others?: ReadonlySet<string>): string => this.about(entry, own.comment, others)
    if (signatures?.[0]) {
      for (const one of signatures) parts.push(this.shown(`${of}${name}${this.parameters(one)}: ${this.type(one.type)}`), words(one, of === 'world.' ? new Set(argumentsOf(one)) : undefined))
    } else if (children.length > 0) {
      const { extendedTypes = [] } = entry
      // Which fields it leaves out is no news: they stand below with their own types.
      const whole = (one: Type): string => (one.type === 'reference' && one.name === 'Omit' ? this.type(one.typeArguments![0]) : this.type(one))
      const from = extendedTypes.map(whole).join(', ')
      parts.push(words(entry))
      if (from) parts.push(`<p class="extends">With all fields of ${from}, and:</p>`)
      const own = children.filter((one) => !one.inheritedFrom && !one.overwrites && one.name !== 'constructor')
      const [maker] = children.find((one) => one.name === 'constructor')?.signatures ?? []
      if (maker && !maker.inheritedFrom && name !== 'PinertiaError') parts.push(this.shown(`new ${name}${this.parameters(maker)}`), `<p>${this.words(maker.comment?.summary, `new ${name}`)}</p>`)
      const calls = own.filter((one) => one.signatures)
      const fields = own.filter((one) => !one.signatures)
      if (fields.length > 0) parts.push(this.fields(fields, name))
      for (const call of calls) parts.push(this.entry(call, '####', `${name.toLowerCase()}.`))
    } else {
      const variants = this.variants(entry)
      parts.push(words(entry))
      if (variants) parts.push(variants)
      else if (name === 'ErrorCode') {
        // The type is worked out from a list, and its codes stand in the guide with their repair.
        parts.push(this.shown(`type ErrorCode = ${ERROR_CODES.map((code) => `'${code}'`).join(' | ')}`))
        parts.push('<p>The guide has <a href="%BASE%/guide/errors/">each code with its repair</a>.</p>')
      }
      else if (type?.type === 'reflection') parts.push(this.fields(type.declaration.children ?? [], name))
      else if (type?.type === 'union') {
        parts.push(this.shown(`type ${name} = ${this.type(type)}`))
        const inside = fieldsOf(type)
        if (inside.length > 0) parts.push(this.fields(inside, name))
      } else if (entry.kind === 32) {
        const [inside] = type?.type === 'reference' ? (type.typeArguments ?? []) : []
        // A frozen object: what counts are its fields.
        if (inside?.type === 'reflection') parts.push(this.fields(inside.declaration.children ?? [], name))
        else parts.push(this.shown(`${name}: ${entry.defaultValue && entry.defaultValue !== '...' ? escape(entry.defaultValue) : this.type(type)}`))
      }
      else parts.push(this.shown(`type ${name} = ${this.type(type)}`))
    }
    return parts.join('\n\n')
  }

  /** The world has many calls, so they stand in groups. A new one that is in no group yet comes last. */
  world(): string {
    const world = this.entries.get('World')!
    const members = world.children ?? []
    const known = new Set(WORLD_PARTS.flatMap(({ names }) => names))
    const parts = [
      ...WORLD_PARTS,
      { title: 'More', words: '', names: members.map(({ name }) => name).filter((name) => !known.has(name)) },
    ]
    const groups = parts
      .filter(({ names }) => names.length > 0)
      .map(({ title, words, names }) => {
        const each = names.map((name) => {
          const member = members.find((one) => one.name === name)
          if (!member) throw new Error(`World has no "${name}". Fix: change website/build/api-pages.ts.`)
          if (member.signatures) return this.entry(member, '###', 'world.')
          const mark = member.flags.isReadonly ? 'readonly ' : ''
          const fields = fieldsOf(member.type)
          const more = fields.length > 0 ? this.fields(fields, `World.${name}`) : ''
          return `### ${name}\n\n${this.shown(`${mark}world.${name}: ${this.type(member.type)}`)}\n\n${this.about(member, member.comment, new Set(fields.map((field) => field.name)), `World.${name}`)}\n\n${more}`
        })
        return `## ${title}\n\n${words}\n\n${each.join('\n\n')}`
      })
    return [this.about(world, world.comment), ...groups].join('\n\n')
  }
}

/** The pages with the names that are on each. A new name that is on no page yet comes last on the first one. */
function pagesOf(entries: readonly Entry[]): { path: string; title: string; description: string; words: string; names: string[] }[] {
  const all = entries.map(({ name }) => name)
  const known = new Set(API_PAGES.flatMap(({ names }) => names))
  for (const name of known) if (!all.includes(name)) throw new Error(`Nothing public is called "${name}". Fix: change website/build/api-pages.ts.`)
  return API_PAGES.map((page, i) => ({ ...page, names: i === 0 ? [...page.names, ...all.filter((name) => !known.has(name))] : [...page.names] }))
}

export async function apiPages(root: string): Promise<Page[]> {
  const entries = await read(root)
  const writer = new Writer(entries)
  const pages = pagesOf(entries).map(({ path, title, description, words, names }) => ({
    path,
    title,
    description,
    body: `${words}\n\n${names.map((name) => (name === 'World' ? writer.world() : writer.entry(writer.entries.get(name)!, '##'))).join('\n\n')}`,
  }))
  if (writer.missing.length > 0)
    throw new Error(`These public names have no comment in src:\n  ${writer.missing.join('\n  ')}\nFix: write a /** comment */ above each of them.`)
  const lost = writer.lost()
  if (lost.length > 0) throw new Error(`No page shows these tags of comments in src:\n  ${lost.join('\n  ')}\nFix: write it as a sentence, or teach website/build/api.ts to show the tag. It knows @throws and @example at a name or a call.`)
  return pages
}
