import { COLLECTIBLE_IDS, CRATES, CRATE_IDS, DOOR_EDGES, FIXED_IDS, HUNTERS, ITEMS, OUTSIDE, WINDOW_IDS, isRoom, spotsAt } from './world.ts'
import {
  BAG_SIZE, RULES_VERSION, SAVE_VERSION, TURN_SECONDS, collected, isCollectible, isCrate, type GameState,
} from './model.ts'
import { ENDS } from './mechanics.ts'

const HEADING = '【白榆存档快照】'
export const VILLA_SAVE_KEY = 'white-elm-villa.save.v1'
const MAX_BYTES = 16 * 1024 * 1024
type RecordValue = Record<string, unknown>
const object = (x: unknown): x is RecordValue => !!x && typeof x === 'object' && !Array.isArray(x)
const own = (o: object, k: PropertyKey) => Object.prototype.hasOwnProperty.call(o, k)
const integer = (n: unknown, min = 0, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(n) && Number(n) >= min && Number(n) <= max
const all = (x: unknown, test: (value: unknown) => boolean) => Array.isArray(x) && x.every(test)
const among = (x: unknown, values: readonly unknown[]) => values.includes(x)
const bool = (x: unknown) => typeof x === 'boolean'
const str = (x: unknown) => typeof x === 'string'
const hunter = (x: unknown) => among(x, HUNTERS)
const item = (x: unknown): x is GameState['bag'][number] => typeof x === 'string' && (x.startsWith('junk:') || (x !== 'junk' && own(ITEMS, x)))
const place = (x: unknown, values: string[]) => isRoom(x) || among(x, values)

function fail(message: string): never { throw new Error(message) }

function parseState(raw: unknown): GameState {
  if (!object(raw)) return fail('存档缺少完整的游戏状态。')
  const s = raw as unknown as GameState
  if (!(typeof s.gameId === 'string' && s.gameId.length > 0 && s.gameId.length <= 150 &&
    integer(s.rng, 1, 0xffffffff) && integer(s.completed) && among(s.mode, ['dawn', 'endless']) &&
    among(s.spawn, ['bedroom', 'entryway']) && isRoom(s.room))) {
    return fail('对局 ID、随机种子、轮数、模式、出生点或当前位置缺失或无效。')
  }
  if (!integer(s.sanityMax, 50, 200) || !integer(s.sanity, 0, s.sanityMax) ||
    !integer(s.charge, 0, 3) || !integer(s.aura, 0, 3) ||
    ![s.shadowTurn, s.maskUntil, s.scarfUntil, s.creamUntil].every(n => integer(n)) ||
    !bool(s.secret) || !bool(s.curse) ||
    !(s.hide === null || spotsAt(s.room).some(spot => spot.id === s.hide))) {
    return fail('理智、藏点、气场、隐匿充能或持续状态缺失或无效。')
  }
  if (!object(s.doors) || !DOOR_EDGES.every(({ id }) => {
    const d = s.doors[id]
    return object(d) && bool(d.open) && integer(d.lock, 0, 2) && integer(d.knocked) && bool(d.broken) &&
      bool(d.visibleOpen) && integer(d.visibleLock, 0, 2)
  }) || !object(s.windows) || !WINDOW_IDS.every(id => bool(s.windows[id]))) {
    return fail('门窗状态缺失或无效。')
  }
  if (!object(s.crates) || !object(s.loot) || !all(s.knownCrates, id => typeof id === 'string' && isCrate(id)) ||
    !COLLECTIBLE_IDS.every(id => object(s.loot[id]) && integer(s.loot[id].searched, 0, 2) &&
      place(s.loot[id].placed, ['source', 'carried', 'worn', 'spent'])) ||
    !CRATE_IDS.every(id => {
      const crate = s.crates[id]
      return object(crate) && bool(crate.opened) && bool(crate.first) && bool(crate.consumed) && object(crate.content) &&
        (crate.content.kind === 'shoe' ? among(crate.content.id, COLLECTIBLE_IDS.slice(3)) :
          crate.content.kind === 'item' ? item(crate.content.id) : crate.content.kind === 'shock' && integer(crate.content.loss, 20, 30))
    })) return fail('木箱、收集品或保底状态缺失或无效。')
  if (!HUNTERS.every((id, index) => {
    const crates = CRATE_IDS.filter(key => CRATES[key].owner === id).map(key => s.crates[key].content)
    return crates.some(content => content.kind === 'shoe' && content.id === COLLECTIBLE_IDS[index + 3]) &&
      new Set(crates.map(content => content.kind)).size === 3
  })) return fail('木箱中的收集品分配无效。')
  if (!object(s.items) || !FIXED_IDS.every(id => own(s.items, id)) ||
    !Object.entries(s.items).every(([id, location]) => item(id) && place(location, ['bag', 'worn', 'spent', 'crate'])) ||
    !all(s.bag, id => item(id) && s.items[id] === 'bag') || s.bag.length > BAG_SIZE || new Set(s.bag).size !== s.bag.length ||
    !Object.entries(s.items).every(([id, value]) => value !== 'bag' || s.bag.includes(id as GameState['bag'][number])) ||
    !all(s.looseJunk, id => item(id) && id.startsWith('junk:') && isRoom(s.items[id])) ||
    !(s.worn === null || (typeof s.worn === 'string' && (isCollectible(s.worn) ? s.loot[s.worn].placed === 'worn' : item(s.worn) && s.items[s.worn] === 'worn'))) ||
    !COLLECTIBLE_IDS.every(id => s.loot[id].placed !== 'worn' || s.worn === id)) {
    return fail('固定道具、背包、地面杂物或穿戴状态缺失或无效。')
  }
  if (!object(s.hunters) || !HUNTERS.every(id => {
    const h = s.hunters[id]
    return object(h) && (isRoom(h.room) || (id === 'tonka' && h.room === OUTSIDE)) &&
      bool(h.secret) && integer(h.idle) && all(h.visited, isRoom) && all(h.trailSeen, str) && integer(h.agitatedUntil) &&
      object(h.checked) && Object.values(h.checked).every(n => integer(n)) &&
      (h.lead === null || (object(h.lead) && isRoom(h.lead.room) && integer(h.lead.through) &&
        among(h.lead.source, ['sight', 'noise', 'scent', 'pressure', 'theft'])))
  })) return fail('猎手坐标、已知路线或情报池缺失或无效。')
  if (!all(s.trails, v => object(v) && isRoom(v.from) && isRoom(v.to) && integer(v.turn, 1) && bool(v.cream)) ||
    !all(s.noises, v => object(v) && isRoom(v.room) && integer(v.through, 1) && bool(v.global)) ||
    !all(s.traps, v => object(v) && isRoom(v.room) && integer(v.through) && among(v.kind, ['heart', 'wine', 'myrrh', 'slip'])) ||
    !all(s.sightings, v => object(v) && isRoom(v.room) && hunter(v.hunter)) ||
    !all(s.signals, v => object(v) && isRoom(v.room) && str(v.text) && among(v.kind, ['sound', 'scent'])) ||
    !(s.watch === null || (object(s.watch) && isRoom(s.watch.room) && integer(s.watch.due) &&
      spotsAt(s.watch.room).some(spot => spot.id === s.watch?.spot && spot.closed)))) {
    return fail('线索、猎手目击或追逐阶段缺失或无效。')
  }
  if (!all(s.events, v => object(v) && str(v.id) && str(v.text) && integer(v.turn, 0, s.completed + 1) &&
    among(v.visibility, ['player', 'postgame_or_author']) && object(v.facts) &&
    Object.values(v.facts).every(f => str(f) || bool(f) || (typeof f === 'number' && Number.isFinite(f))))) {
    return fail('裁决日志缺失或无效。')
  }
  if (!(s.ending === null || (object(s.ending) && typeof s.ending.id === 'string' && own(ENDS, s.ending.id) &&
    isRoom(s.ending.room) && s.ending.completed === s.completed && bool(s.ending.photo) &&
    among(s.ending.reason, ['dawn', 'front', 'grass', 'sight', 'searched', 'sense', 'aura', 'sanity', 'surrender']) &&
    (s.ending.hunter === undefined || hunter(s.ending.hunter)) &&
    all(s.ending.gathering, v => object(v) && hunter(v.hunter) && all(v.rooms, isRoom) && all(v.openDoors, str))))) {
    return fail('结局状态缺失或无效。')
  }
  return s
}

const envelope = (state: GameState) => ({
  snapshot_version: SAVE_VERSION, rules_version: RULES_VERSION, game_id: state.gameId,
  completed_turns: state.completed, state,
})

export function exportSnapshot(s: GameState) {
  return `${HEADING}\n已存活 ${s.completed * TURN_SECONDS} 秒 · 理智 ${s.sanity}/${s.sanityMax} · 收集 ${collected(s).length}/6\n下方 JSON 含未公开状态。\n\n${JSON.stringify(envelope(s), null, 2)}`
}

export function importSnapshot(input: string): GameState {
  if (input.length > MAX_BYTES) return fail('存档超过 16 MB。')
  const start = input.indexOf('{')
  const end = input.lastIndexOf('}')
  if (start < 0 || end <= start) return fail('存档中没有完整的 JSON 数据块。')
  let data: unknown
  try { data = JSON.parse(input.slice(start, end + 1)) } catch { return fail('存档 JSON 格式不完整。') }
  if (!object(data)) return fail('存档格式无效。')
  const version = data.rules_version ?? data.version
  if (version !== RULES_VERSION && version !== RULES_VERSION.slice(1)) return fail('规则版本缺失或不兼容。当前引擎使用 v2.4.0。')
  if (data.snapshot_version !== undefined && data.snapshot_version !== SAVE_VERSION) return fail('此存档格式版本暂不支持。')
  const raw = object(data.state) ? data.state : data
  const state = parseState({ ...raw, gameId: raw.gameId ?? data.game_id, completed: raw.completed ?? data.completed_turns })
  if ((data.game_id !== undefined && data.game_id !== state.gameId) ||
    (data.completed_turns !== undefined && data.completed_turns !== state.completed)) return fail('摘要和状态中的轮数或对局 ID 不一致。')
  return state
}

export function saveLocally(s: GameState) {
  localStorage.setItem(VILLA_SAVE_KEY, serializeSnapshot(s))
}

export const serializeSnapshot = (s: GameState) => JSON.stringify(envelope(s))

export function readLocal() {
  const save = localStorage.getItem(VILLA_SAVE_KEY)
  return save ? importSnapshot(save) : null
}
