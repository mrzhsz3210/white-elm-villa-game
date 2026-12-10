import validate from './story-validator.mjs'
import type { EndingId, Fact, GameEvent, Visibility } from './game/model.ts'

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
export type Match = { id: string; entry: StoryEntry }
export type StoryIndex = ReadonlyMap<string, Match[]>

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
  const byEvent = new Map<string, Match[]>()
  for (const [id, entry] of Object.entries(story?.entries ?? {})) {
    const list = byEvent.get(entry.trigger.event) ?? []
    list.push({ id, entry })
    byEvent.set(entry.trigger.event, list)
  }
  return byEvent
}

export function matchStory(index: StoryIndex, event: GameEvent, audience: 'player' | 'truth', ending?: EndingId): Match[] {
  if (audience === 'player' && event.visibility !== 'player') return []
  return (index.get(event.id) ?? []).filter(({ entry }) => {
    if (audience === 'player' && entry.visibility !== 'player') return false
    if (audience === 'truth' && event.visibility === 'player' && entry.visibility === 'player') return false
    if (entry.kind === 'ending' && (!ending || entry.ending_id !== ending)) return false
    return Object.entries(entry.trigger.match ?? {}).every(([key, expected]) => event.facts[key] === expected)
  })
}

export function storyText(entry: StoryEntry, reading: Reading) {
  const { immersive, concise, default: fallback, scent, sanity, ...alternates } = entry.variants
  const full = immersive ?? fallback ?? Object.values(alternates)[0] ?? concise ?? ''
  const clipped = full.length > 150 ? `${full.slice(0, 150)}…` : full
  return { body: reading === 'concise' ? concise ?? clipped : full, scent, sanity }
}

export async function loadStory(signal: AbortSignal) {
  const response = await fetch(`${import.meta.env.BASE_URL}story/white-elm-story.json`, { signal, cache: 'no-store' })
  if (!response.ok) throw new Error(`剧情库读取失败（${response.status}）。`)
  return decodeStory(await response.json())
}
