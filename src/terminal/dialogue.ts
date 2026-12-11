import validate, { catalog, defaults } from './dialogue-data.mjs'

export type Role = 'myrrh' | 'tonka' | 'fennel'
export type CatalogEvent = {
  code: string
  key: string
  label: string
  part: 'standalone' | 'main' | 'ending'
  speakers: Role[]
  trigger: string
  variables: string[]
  continuations?: string[]
  storage?: 'milestones'
  days?: number
  reserved?: boolean
}
export type Reaction = { role: Role; action?: string; line?: string }
export type Variant = { id: string; action: string; line: string; reactions?: Reaction[]; afterAction?: string }
export type Pack = {
  version: 2
  role: Role
  name: string
  address: string
  traits: string[]
  dutyTitle?: string
  events: Record<string, Variant[]>
  milestones: Record<string, Variant[]>
}
type LegacyPack = Omit<Pack, 'version' | 'events' | 'milestones'> & {
  version: 1
  events: Record<string, string | string[]>
  milestones?: Record<string, string | string[]>
}
export type Library = { duty: Role; packs: Partial<Record<Role, Pack>>; draft?: Pack[] }
export type Variables = Record<string, string | number>
export type Beat = { key: string; variables: Variables }
export type Scene = Beat & { id: string; role: Role; ending?: Beat }
const eventIndex = new Map(catalog.events.map(event => [event.key, event]))

export const roles = catalog.roles
export const events = catalog.events
export const defaultLibrary: Library = { duty: 'myrrh', packs: {} }
export const isRole = (value: unknown): value is Role => roles.some(role => role === value)
export const rolePack = (library: Library, role: Role) => library.packs[role] ?? defaults[role]
const token = /\{([^{}]*)\}/g

function dictionary(pack: Pack, event: CatalogEvent): Variant[] | undefined {
  return event.storage === 'milestones' ? pack.milestones[event.key.split('.')[1]] : pack.events[event.key]
}

export function decodePack(value: unknown): Pack {
  if (!validate(value)) {
    const role = (value as { role?: unknown } | null)?.role
    const errors = validate.errors?.filter(issue => issue.keyword !== 'if').map(issue => {
      const field = issue.params.additionalProperty ?? issue.params.missingProperty ?? issue.params.propertyName
      return (issue.instancePath + (field ? '/' + field : '') || '/') + ' ' + issue.message
    })
    throw new Error((typeof role === 'string' ? role : '角色包') + ' · ' + errors?.join('\n'))
  }
  const source = value as Pack | LegacyPack
  const upgrade = (record: LegacyPack['events'] = {}) => Object.fromEntries(
    Object.entries(record).map(([key, value]) => [key, (Array.isArray(value) ? value : [value]).map((line, index) => ({
      id: 'V' + String(index + 1).padStart(2, '0'), action: source.name + '查看终端。', line,
    }))]),
  )
  const pack: Pack = source.version === 1
    ? { ...source, version: 2, events: upgrade(source.events), milestones: upgrade(source.milestones) }
    : { ...source, milestones: source.milestones ?? {} }

  const issues: string[] = []
  for (const event of events) {
    const variants = dictionary(pack, event)
    if (!variants) continue
    const location = pack.role + ' · ' + event.code + ' ' + event.key
    const seen = new Set<string>()
    for (const variant of variants) {
      const prefix = location + '/' + variant.id
      if (seen.has(variant.id)) issues.push(prefix + ' 差分编号重复')
      if (!event.speakers.includes(pack.role)) issues.push(prefix + ' 角色不在该事件的说话人列表中')
      seen.add(variant.id)
      const check = (field: string, text?: string) => {
        if (text === undefined) return
        for (const [, variable] of text.matchAll(token)) {
          if (!event.variables.includes(variable)) issues.push(prefix + '/' + field + ' 未允许变量 {' + variable + '}')
        }
        if (/[{}]/.test(text.replace(token, ''))) issues.push(prefix + '/' + field + ' 变量括号未配对')
      }
      check('action', variant.action)
      check('line', variant.line)
      check('afterAction', variant.afterAction)
      variant.reactions?.forEach((reaction, index) => {
        const field = 'reactions/' + index
        if (reaction.role === pack.role) issues.push(prefix + '/' + field + '/role 应为同伴角色')
        check(field + '/action', reaction.action)
        check(field + '/line', reaction.line)
      })
    }
  }
  if (issues.length) throw new Error(issues.join('\n'))
  return pack
}

export function decodePackFile(value: unknown): Pack[] {
  const entries = Array.isArray(value) ? value : [value]
  if (entries.length < 1 || entries.length > roles.length) throw new Error('请选择包含 1 至 3 个角色的 JSON 角色包。')
  const packs = entries.map(decodePack)
  if (new Set(packs.map(pack => pack.role)).size !== packs.length) throw new Error('同一份文件中有重复的角色。')
  return packs
}

export function checkComplete(packs: Library['packs']): string[] {
  const issues: string[] = []
  const required = Array.from({ length: 10 }, (_, index) => 'V' + String(index + 1).padStart(2, '0'))
  for (const role of roles) {
    const pack = packs[role]
    if (!pack) { issues.push('缺少角色 ' + role); continue }
    for (const event of events) {
      const found = new Set(dictionary(pack, event)?.map(variant => variant.id))
      const missing = required.filter(id => !found.has(id))
      if (missing.length) issues.push(role + ' · ' + event.code + ' ' + event.key + ' 缺少 ' + missing.join('、'))
    }
  }
  return issues
}

export function decodeLibrary(value: unknown): Library {
  if (value === null || value === undefined) return defaultLibrary
  const library = value as Library
  if (!isRole(library.duty) || !library.packs || typeof library.packs !== 'object') throw new Error('值班配置无效。')
  const packs: Library['packs'] = {}
  for (const [role, raw] of Object.entries(library.packs)) {
    const pack = decodePack(raw)
    if (role !== pack.role) throw new Error(role + ' 的角色包与存放位置不符。')
    packs[pack.role] = pack
  }
  if (Array.isArray(library.draft) && library.draft.length) {
    try { return { duty: library.duty, packs, draft: decodePackFile(library.draft) } }
    catch { /* An invalid preview must not hide already applied packs. */ }
  }
  return { duty: library.duty, packs }
}

export function scene(key: string, role: Role, id: string, variables: Variables = {}, ending?: Beat): Scene {
  return { key, role, id, variables, ending }
}

// Java uses the same UTF-16 hash for scenes created by the native gate.
function indexFor(id: string, count: number) {
  let hash = 0
  for (let index = 0; index < id.length; index++) hash = (Math.imul(hash, 31) + id.charCodeAt(index)) | 0
  return (hash >>> 0) % count
}

function variantFor(beat: Beat, role: Role, id: string, library: Library, pairedId?: string): Variant {
  const event = eventIndex.get(beat.key)
  const customPack = library.packs[role]
  const custom = event && customPack ? dictionary(customPack, event) : undefined
  const builtIn = event ? dictionary(defaults[role], event) : undefined
  if (pairedId) {
    const paired = custom?.find(variant => variant.id === pairedId) ?? builtIn?.find(variant => variant.id === pairedId)
    if (paired) return paired
  } else {
    const options = custom ?? builtIn
    if (options?.length) return options[indexFor(id, options.length)]
    if (beat.key.startsWith('craving.tick_')) return variantFor({ ...beat, key: 'craving.tick' }, role, id, library)
    if (beat.key.startsWith('milestones.')) return variantFor({ ...beat, key: 'quit.milestone' }, role, id, library)
  }
  const pack = rolePack(library, role)
  return {
    id: pairedId ?? 'V01',
    action: pack.name + '查看终端。',
    line: (eventIndex.get(beat.key)?.label ?? '状态已更新') + '。',
  }
}

export function resolveScene(value: Scene, library: Library, variantId?: string) {
  const pack = rolePack(library, value.role)
  function render(beat: Beat, id?: string) {
    const variant = variantFor(beat, value.role, value.id, library, id)
    const event = eventIndex.get(beat.key)
    const text = (input?: string) => input?.replace(token, (_, key: string) => {
      if (!event?.variables.includes(key)) return '—'
      return String(key === 'address' ? pack.address : beat.variables[key] ?? '—')
    })
    return {
      key: beat.key, id: variant.id, action: text(variant.action), line: text(variant.line),
      afterAction: text(variant.afterAction),
      reactions: variant.reactions?.map(reaction => ({
        name: rolePack(library, reaction.role).name, action: text(reaction.action), line: text(reaction.line),
      })),
    }
  }
  const main = render(value, variantId)
  return { name: pack.name, role: pack.role, main, ending: value.ending && render(value.ending, main.id) }
}
