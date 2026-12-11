import validate from './story-validator.mjs'
import type { EndingId, Fact, GameEvent, Visibility } from './game/model.ts'
import { CRATES } from './game/world.ts'

export type Reading = 'immersive' | 'concise'
export type Choice = { label: string; action_id: string; next_entry_id?: string }
export type StoryEntry = {
  kind: 'opening' | 'branch' | 'scene' | 'ending'
  visibility: Visibility
  trigger: { event: string; match?: Record<string, Fact> }
  variants: Record<string, string>
  choices?: Record<string, Choice>
  ending_id?: EndingId
}
export type Story = {
  $schema: string
  schema_version: 1
  locale: string
  status: 'draft' | 'ready'
  entries: Record<string, StoryEntry>
}
type EntryRef = { id: string; entry: StoryEntry }
export type Match = EntryRef & { event: GameEvent }
export type StoryIndex = ReadonlyMap<string, EntryRef[]>

// The supplied collection groups some context-specific passages under one trigger.
const VARIANT_FACTS: Record<string, Record<string, Record<string, Fact>>> = {
  'scene.hunter.seen': {
    immersive_v01: { hunter_id: 'fennel' },
    immersive_v02: { hunter_id: 'myrrh' },
    immersive_v03: { hunter_id: 'tonka' },
    immersive_v04: { hunter_id: 'fennel' },
    immersive_v05: { hunter_id: 'myrrh' },
  },
  'scene.collectible.found': {
    immersive_v01: { item_kind: 'heels' },
    immersive_v02: { item_kind: 'socks' },
    immersive_v03: { holding_both_kinds: true },
    immersive_v04: { item_kind: 'heels' },
    immersive_v05: { item_kind: 'socks' },
    concise_v01: { item_kind: 'heels' },
    concise_v02: { item_kind: 'socks' },
  },
  'ending.captured': {
    immersive_v01: { hunter_id: 'tonka', worn_id: 'coat_myrrh' },
    immersive_v02: { room_id: 'living' },
    immersive_v03: { room_id: 'living' },
  },
  'ending.dawn': { immersive_v02: { room_id: 'hall' } },
}

export const BRANCH_ACTIONS = new Set([
  'game.choose_bedroom', 'game.choose_entryway', 'action.wait', 'action.wall', 'action.stealth',
  'action.leave_hide', 'action.search_socks', 'action.search_crates', 'action.lock',
])

export function decodeStory(value: unknown): Story {
  if (!validate(value)) {
    const issues = (validate.errors ?? []).map(error => `${error.instancePath || '/'} ${error.message ?? ''}`)
    throw new Error(issues.slice(0, 4).join('；') || '格式校验失败。')
  }
  const story = value as Story
  for (const [id, entry] of Object.entries(story.entries)) {
    for (const [choiceId, choice] of Object.entries(entry.choices ?? {})) {
      if (choice.next_entry_id && !Object.prototype.hasOwnProperty.call(story.entries, choice.next_entry_id)) {
        throw new Error(`${id}/${choiceId} 引用的剧情条目不存在。`)
      }
    }
  }
  return story
}

export function indexStory(story?: Story): StoryIndex {
  const byEvent = new Map<string, EntryRef[]>()
  for (const [id, entry] of Object.entries(story?.entries ?? {})) {
    const list = byEvent.get(entry.trigger.event) ?? []
    list.push({ id, entry })
    byEvent.set(entry.trigger.event, list)
  }
  return byEvent
}

function satisfies(facts: Record<string, Fact>, expected: Record<string, Fact> = {}) {
  return Object.entries(expected).every(([key, value]) => facts[key] === value)
}

export function matchStory(index: StoryIndex, event: GameEvent, audience: 'player' | 'truth', ending?: EndingId): Match[] {
  if (audience === 'player' && event.visibility !== 'player') return []
  return (index.get(event.id) ?? []).filter(({ id, entry }) => {
    if (audience === 'player' && entry.visibility !== 'player') return false
    if (audience === 'truth' && event.visibility === 'player' && entry.visibility === 'player') return false
    if (entry.kind === 'ending' && (!ending || entry.ending_id !== ending)) return false
    if (id === 'scene.fennel.aura' && event.facts.covered === false) return false
    if (event.id === 'player.moved' && /^scene\.(cross|ambient)\./.test(id) &&
        id !== `scene.${event.facts.narrative_scene}`) return false
    return satisfies(event.facts, entry.trigger.match)
  }).map(ref => ({ ...ref, event }))
}

function variantFits(match: Match, key: string) {
  const facts = match.event.facts
  if (match.id === 'scene.myrrh.watch_started' && /^immersive_v\d+$/.test(key) &&
      typeof facts.spot_id === 'string' && Object.prototype.hasOwnProperty.call(CRATES, facts.spot_id)) {
    return key === 'immersive_v09'
  }
  return satisfies(facts, VARIANT_FACTS[match.id]?.[key])
}

function variantIndex(match: Match) {
  const facts = Object.keys(match.event.facts).sort().map(key => [key, match.event.facts[key]])
  const seed = JSON.stringify([match.id, match.event.turn, facts])
  let hash = 2166136261
  for (let i = 0; i < seed.length; i += 1) hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619)
  return hash >>> 0
}

export function storyText(match: Match, reading: Reading) {
  const { scent, sanity, default: fallback, ...variants } = match.entry.variants
  const matching = Object.entries(variants).filter(([key]) => variantFits(match, key))
  const index = variantIndex(match)
  const named = (mode: Reading) => {
    const pool = matching.filter(([key]) => key.startsWith(`${mode}_`) ||
      (mode === 'immersive' && /^(?:long_)?v\d+$/.test(key)))
    return matching.find(([key]) => key === mode)?.[1] ?? (pool.length ? pool[index % pool.length][1] : undefined)
  }
  const immersive = named('immersive')
  const concise = named('concise')
  const alternate = matching.find(([key]) => key !== 'immersive' && key !== 'concise' &&
    !key.startsWith('immersive_') && !key.startsWith('concise_'))?.[1]
  const body = (reading === 'concise' ? concise : immersive) ?? immersive ?? fallback ?? alternate ?? concise ?? ''
  return { body, scent, sanity }
}

export async function loadStory(signal: AbortSignal) {
  const response = await fetch(`${import.meta.env.BASE_URL}story/white-elm-story.json`, { signal, cache: 'no-store' })
  if (!response.ok) throw new Error(`剧情库读取失败（${response.status}）。`)
  return decodeStory(await response.json())
}
