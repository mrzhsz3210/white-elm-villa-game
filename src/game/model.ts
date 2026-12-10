import {
  BEDROOMS, CLOTHING, COLLECTIBLES, COLLECTIBLE_IDS, CRATES, CRATE_IDS, DOOR_EDGES, FIXED_IDS, FIXED_ITEMS, HUNTERS,
  ITEMS, OUTSIDE, ROOMS, WINDOW_IDS, itemDetail, spotsAt,
  type BagItem, type CollectibleId, type CrateId, type Floor, type HunterId, type Location, type RoomId, type WindowId,
} from './world.ts'

export const RULES_VERSION = 'v2.4.0'
export const SAVE_VERSION = 1
export const TURNS_TO_DAWN = 20
export const TURN_SECONDS = 10
export const BAG_SIZE = 5
export type Mode = 'dawn' | 'endless'
export type Spawn = 'bedroom' | 'entryway'
export type EndingId = 'dawn' | 'early_escape' | 'captured' | 'exposed' | 'sanity_collapse' | 'surrender' | 'instant_surrender' | 'mind_control'
export type Visibility = 'player' | 'postgame_or_author'
export type Fact = string | number | boolean

export type Ending = {
  id: EndingId
  room: RoomId
  reason: 'dawn' | 'front' | 'grass' | 'sight' | 'searched' | 'sense' | 'aura' | 'sanity' | 'surrender'
  hunter?: HunterId
  photo: boolean
  completed: number
  gathering: { hunter: HunterId; rooms: RoomId[]; openDoors: string[] }[]
}

export type GameEvent = {
  turn: number
  id: string
  facts: Record<string, Fact>
  visibility: Visibility
  text: string
}

export type Door = { open: boolean; lock: 0 | 1 | 2; knocked: number; broken: boolean; visibleOpen: boolean; visibleLock: 0 | 1 | 2 }
export type ItemPlace = RoomId | 'bag' | 'worn' | 'spent' | 'crate'
export type CollectPlace = RoomId | 'carried' | 'worn' | 'spent' | 'source'
export type Loot = { placed: CollectPlace; searched: 0 | 1 | 2 }
export type Crate = {
  content: { kind: 'shoe'; id: CollectibleId } | { kind: 'item'; id: BagItem } | { kind: 'shock'; loss: number }
  opened: boolean
  first: boolean
  consumed: boolean
}
export type Trail = { from: RoomId; to: RoomId; turn: number; cream: boolean }
export type Noise = { room: RoomId; through: number; global: boolean }
export type Lead = { room: RoomId; source: 'sight' | 'noise' | 'scent' | 'theft' | 'pressure'; through: number }
export type Hunter = {
  room: Location
  secret: boolean
  idle: number
  lead: Lead | null
  visited: RoomId[]
  checked: Record<string, number>
  trailSeen: string[]
  agitatedUntil: number
}
export type Signal = { room: RoomId; kind: 'scent' | 'sound'; text: string }
export type Sighting = { hunter: HunterId; room: RoomId }
export type Watch = { room: RoomId; spot: string; due: number }
export type Trap = {
  kind: 'slip' | 'heart' | 'wine' | 'myrrh'
  room: RoomId
  through: number
}

export type GameState = {
  gameId: string
  rng: number
  mode: Mode
  spawn: Spawn
  completed: number
  room: RoomId
  hide: string | null
  sanity: number
  sanityMax: number
  aura: number
  charge: number
  shadowTurn: number
  secret: boolean
  curse: boolean
  worn: BagItem | CollectibleId | null
  maskUntil: number
  scarfUntil: number
  creamUntil: number
  doors: Record<string, Door>
  windows: Record<WindowId, boolean>
  crates: Record<CrateId, Crate>
  items: Record<string, ItemPlace>
  bag: BagItem[]
  looseJunk: string[]
  loot: Record<CollectibleId, Loot>
  knownCrates: CrateId[]
  hunters: Record<HunterId, Hunter>
  trails: Trail[]
  noises: Noise[]
  traps: Trap[]
  watch: Watch | null
  sightings: Sighting[]
  signals: Signal[]
  events: GameEvent[]
  ending: Ending | null
}

type Pickup = { replace?: BagItem }
export type Action =
  | { type: 'wait' | 'leave' | 'stealth' | 'wall' | 'lock' | 'reinforce' | 'undress' }
  | { type: 'move'; room: RoomId }
  | { type: 'door'; edge: string }
  | { type: 'window'; id: WindowId }
  | { type: 'front'; confirmed: true }
  | { type: 'grass'; id: WindowId; confirmed: true }
  | { type: 'hide'; spot: string }
  | ({ type: 'crate'; id: CrateId; leaveContents?: boolean } & Pickup)
  | { type: 'close_crate'; id: CrateId }
  | { type: 'search_socks'; id: CollectibleId }
  | ({ type: 'pick_item'; id: BagItem } & Pickup)
  | { type: 'pick_loot'; id: CollectibleId }
  | { type: 'drop_loot' | 'destroy_loot'; id: CollectibleId; confirmed: true }
  | { type: 'use'; id: BagItem; clue?: 'secret' | HunterId }
  | { type: 'wear'; id: BagItem | CollectibleId }
  | { type: 'throw'; id: BagItem; room: RoomId }
  | { type: 'clear_lure'; room: RoomId }

export type ActionCost = 'main' | 'move' | 'micro' | 'none'
export function actionCost(action: Action): ActionCost {
  if (['move', 'window', 'front', 'grass'].includes(action.type)) return 'move'
  if (['door', 'stealth', 'wear', 'undress', 'throw'].includes(action.type)) return 'micro'
  return action.type === 'wait' ? 'none' : 'main'
}

export const turnNumber = (s: GameState) => s.completed + 1
export const hasShadow = (s: GameState) => s.shadowTurn === turnNumber(s)
export const collected = (s: GameState) => COLLECTIBLE_IDS.filter(id => ['carried', 'worn'].includes(s.loot[id].placed))
export const spotHere = (s: GameState) => spotsAt(s.room).find(spot => spot.id === s.hide)
export const isSealed = (s: GameState) => Boolean(spotHere(s)?.closed)
export const floorOfHunter = (h: Hunter): Floor | null => h.room === OUTSIDE ? null : ROOMS[h.room].floor
export const isCrate = (value: string): value is CrateId => Object.prototype.hasOwnProperty.call(CRATES, value)
export const isCollectible = (value: string): value is CollectibleId => Object.prototype.hasOwnProperty.call(COLLECTIBLES, value)
export const itemName = (id: BagItem | CollectibleId) => isCollectible(id) ? COLLECTIBLES[id].name : itemDetail(id).name
export const movingEffects = (s: GameState) => ({
  masked: s.maskUntil >= turnNumber(s),
  cream: s.creamUntil >= turnNumber(s),
})

export function emit(s: GameState, id: string, text: string, facts: Record<string, Fact> = {}, visibility: Visibility = 'player') {
  const context = { room_id: ROOMS[s.room].storyId, floor: ROOMS[s.room].floor, mode: s.mode, spawn: s.spawn }
  s.events.push({ turn: turnNumber(s), id, visibility, text, facts: { ...context, ...facts } })
}

export function random(s: GameState) {
  let x = s.rng
  x ^= x << 13
  x ^= x >>> 17
  x ^= x << 5
  s.rng = x >>> 0
  return s.rng / 0x100000000
}

export function choose<T>(s: GameState, options: readonly T[]) {
  return options[Math.floor(random(s) * options.length)]
}

const hunter = (location: Location, secret = false): Hunter => ({
  room: location, secret, idle: 0, lead: null, visited: location === OUTSIDE ? [] : [location],
  checked: {}, trailSeen: [], agitatedUntil: 0,
})

const newGameId = () => Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')

export function createGame(mode: Mode, spawn: Spawn, seed?: number, gameId = newGameId()): GameState {
  const initial = (seed ?? globalThis.crypto.getRandomValues(new Uint32Array(1))[0]) >>> 0
  const s: GameState = {
    gameId, rng: initial || 1, mode, spawn, completed: 0, room: spawn === 'bedroom' ? '2F_主角卧室' : '1F_门厅',
    hide: null, sanity: 150, sanityMax: 200, aura: 0, charge: 0, shadowTurn: 0,
    secret: false, curse: false, worn: null, maskUntil: 0, scarfUntil: 0, creamUntil: 0,
    doors: Object.fromEntries(DOOR_EDGES.map(({ id }) => [id, { open: false, lock: 0, knocked: 0, broken: false, visibleOpen: false, visibleLock: 0 }])),
    windows: Object.fromEntries(WINDOW_IDS.map(id => [id, false])) as GameState['windows'],
    crates: {} as GameState['crates'], knownCrates: [],
    items: {}, bag: [], looseJunk: [],
    loot: Object.fromEntries(COLLECTIBLE_IDS.map(id => [id, { placed: 'source', searched: 0 }])) as GameState['loot'],
    hunters: {
      myrrh: hunter('2F_走廊', true), fennel: hunter('1F_东走廊'), tonka: hunter(OUTSIDE),
    },
    trails: [], noises: [], traps: [], watch: null, sightings: [], signals: [], events: [], ending: null,
  }
  if (spawn === 'entryway') s.hunters.fennel = hunter(choose(s, ['1F_客厅', '1F_餐厅'] as const))
  for (const id of FIXED_IDS) s.items[id] = choose(s, FIXED_ITEMS[id])
  for (const owner of HUNTERS) {
    s.items[CLOTHING[owner]] = BEDROOMS[owner]
    const slots = CRATE_IDS.filter(id => CRATES[id].owner === owner)
    const shoeAt = choose(s, slots)
    const shoe = COLLECTIBLE_IDS.find(id => COLLECTIBLES[id].owner === owner && COLLECTIBLES[id].kind === 'heels')!
    const rest = slots.filter(id => id !== shoeAt)
    const supply = ({ myrrh: 'lining_myrrh', fennel: 'candy_fennel', tonka: 'candy_tonka' } as const)[owner]
    s.items[supply] = 'crate'
    s.crates[shoeAt] = { content: { kind: 'shoe', id: shoe }, first: false, opened: false, consumed: false }
    const supplyAt = choose(s, rest)
    s.crates[supplyAt] = { content: { kind: 'item', id: supply }, first: false, opened: false, consumed: false }
    s.crates[rest.find(id => id !== supplyAt)!] = {
      content: { kind: 'shock', loss: owner === 'myrrh' ? 30 : owner === 'fennel' ? 25 : 20 },
      first: false, opened: false, consumed: false,
    }
  }
  emit(s, 'game.started', spawn === 'bedroom' ? '衣柜和床底可以躲藏。东墙有一道细缝。' : '正门在身后。凑齐六件收集品后才有提前脱身的机会。')
  s.events[0].turn = 0
  if (spawn === 'bedroom') s.signals.push({ room: s.room, kind: 'sound', text: '走廊一侧传来轻叩。' })
  return s
}
