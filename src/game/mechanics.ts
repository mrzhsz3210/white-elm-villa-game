import {
  EDGES, HUNTERS, HUNTER_NAMES, OUTSIDE, ROOMS, SECRET, edgeTo, edgesAt, isRoom, otherSide,
  type HunterId, type RoomId,
} from './world.ts'
import { emit, random, turnNumber, type Ending, type EndingId, type GameState } from './model.ts'

export type TurnContext = { preview: boolean; lost: boolean; fennelSeen: boolean; searchedBy: HunterId | null; direct: HunterId | null }
export const turnContext = (preview = false): TurnContext => ({
  preview, lost: false, fennelSeen: false, searchedBy: null, direct: null,
})

export class RuleError extends Error {}
export function requireRule(condition: unknown, message: string): asserts condition {
  if (!condition) throw new RuleError(message)
}

export function cloneGame(s: GameState, keepEvents = true): GameState {
  const { events, ...rest } = s
  return { ...JSON.parse(JSON.stringify(rest)) as Omit<GameState, 'events'>, events: keepEvents ? [...events] : [] }
}

export function reaches(s: GameState, from: RoomId, to: RoomId) {
  if (from === to) return true
  const link = edgeTo(from, to)
  return link?.kind === 'open' || (link?.kind === 'door' && s.doors[link.id].open)
}

export function noise(s: GameState, room: RoomId, global = false) {
  s.noises.push({ room, through: turnNumber(s), global })
}

export function route(
  s: GameState, from: RoomId, to: RoomId, knowsSecret: boolean, allowClosed = true,
) {
  const distances = new Map<RoomId, number>([[from, 0]])
  const paths = new Map<RoomId, RoomId[]>([[from, []]])
  const frontier = [from]
  while (frontier.length) {
    frontier.sort((a, b) => distances.get(a)! - distances.get(b)!)
    const room = frontier.shift()!
    const path = paths.get(room)!
    if (room === to) return path
    for (const link of edgesAt(room)) {
      const next = otherSide(link, room)
      if (!isRoom(next) || (link.id === SECRET && !knowsSecret)) continue
      const door = s.doors[link.id]
      if (!allowClosed && door && !door.open) continue
      const distance = distances.get(room)! + 1 + Number(Boolean(door && !door.open)) + (door?.lock ?? 0)
      if (distance >= (distances.get(next) ?? Infinity)) continue
      distances.set(next, distance)
      paths.set(next, [...path, next])
      if (!frontier.includes(next)) frontier.push(next)
    }
  }
  return null
}

export const ENDS: Record<EndingId, { title: string; success: boolean }> = {
  dawn: { title: '破晓的人', success: true },
  early_escape: { title: '踏雾脱身', success: true },
  captured: { title: '最后的藏身处', success: false },
  exposed: { title: '门外无路', success: false },
  sanity_collapse: { title: '余烬失守', success: false },
  surrender: { title: '主动现身', success: false },
  instant_surrender: { title: '开门即臣服', success: false },
  mind_control: { title: '天亮前留下的人', success: false },
}
export const REASONS: Record<Ending['reason'], string> = {
  dawn: '撑过二十回合', front: '跨出正门', grass: '从外墙落到草地',
  sight: '被猎手直视发现', searched: '藏身处被搜出', sense: '被茴香近距离察觉',
  aura: '炽热锁定达到三层', sanity: '理智归零后失控', surrender: '主动投降',
}

function gatheringRoutes(s: GameState, at: RoomId, present?: HunterId) {
  return HUNTERS.flatMap(id => {
    if (id === present) return []
    const h = s.hunters[id]
    const start = h.room === OUTSIDE ? '1F_门厅' : h.room
    const journey = route(s, start, at, h.secret)
    if (!journey) return []
    const rooms = [start, ...journey]
    const openDoors = rooms.flatMap((origin, i) => {
      const door = rooms[i + 1] && edgeTo(origin, rooms[i + 1])
      return door && s.doors[door.id] && !s.doors[door.id].open ? [door.id] : []
    })
    if (h.room === OUTSIDE) openDoors.unshift('1F_正门')
    return [{ hunter: id, rooms, openDoors }]
  })
}

export function finish(s: GameState, id: EndingId, reason: Ending['reason'], counted: boolean, hunter?: HunterId) {
  if (s.ending) return
  const photo = Boolean(s.worn) && !ENDS[id].success
  const canGather = !ENDS[id].success && reason !== 'grass'
  s.ending = {
    id, room: s.room, reason, hunter, photo,
    completed: s.completed + Number(counted), gathering: canGather ? gatheringRoutes(s, s.room, hunter) : [],
  }
  if (s.watch && id === 'sanity_collapse') {
    emit(s, 'myrrh.watch.sanity_surrender', '', { ending_id: id, hunter_id: 'myrrh' })
  }
  emit(s, 'game.ended', REASONS[reason], {
    ending_id: id, reason, photo, survived_turns: s.ending.completed, hunter_id: hunter ?? '', worn_id: s.worn ?? '',
  })
  if (photo) emit(s, 'egg.crossdress.photo', '留影已解锁。', { ending_id: id })
  for (const arrival of s.ending.gathering) {
    const names = arrival.rooms.map(node => ROOMS[node].name)
    emit(s, 'hunter.gathering', `${HUNTER_NAMES[arrival.hunter]} · ${names.join(' → ')}`, {
      hunter_id: arrival.hunter, door_count: arrival.openDoors.length,
    }, 'postgame_or_author')
  }
}

export function loseSanity(s: GameState, ctx: TurnContext, loss: number, source: string, text: string) {
  if (ctx.preview || s.ending) return
  const before = s.sanity
  s.sanity = Math.max(0, before - loss)
  ctx.lost = true
  emit(s, 'sanity.lost', text, { amount: before - s.sanity, source })
  if (before === 0 || s.sanity > 0) return
  const roll = random(s)
  emit(s, 'dice.zero', '理智触底时的失控判定。', { roll, threshold: 0.5 })
  if (roll >= 0.5) {
    noise(s, s.room, true)
    emit(s, 'sanity.zero_noise', '一声巨响传遍宅邸。')
    return
  }
  const nearby = HUNTERS.flatMap(id => {
    const location = s.hunters[id].room
    if (location === OUTSIDE) return []
    const path = route(s, s.room, location, s.secret)
    return path === null ? [] : [{ id, path, location }]
  }).sort((a, b) => a.path.length - b.path.length)[0]
  if (nearby && nearby.location !== s.room) {
    s.room = nearby.location
    s.hide = null
  }
  finish(s, 'sanity_collapse', 'sanity', true, nearby?.id)
}

export function restore(s: GameState, amount: number, source: string) {
  const before = s.sanity
  s.sanity = Math.min(s.sanityMax, before + amount)
  if (s.sanity > before) emit(s, 'sanity.restored', '', { amount: s.sanity - before, source })
}

export function discoverSecret(s: GameState, method: 'wall' | 'witness' | 'ledger') {
  if (s.secret) return
  s.secret = true
  refreshKnownDoors(s)
  emit(s, 'villa.secret_discovered', '东墙的暗门已标到平面图上。', { source: method })
}

export function refreshKnownDoors(s: GameState) {
  for (const link of EDGES) {
    if (link.kind === 'secret' && !s.secret) continue
    const door = s.doors[link.id]
    if (!door || (link.a !== s.room && link.b !== s.room)) continue
    door.visibleOpen = door.open
    door.visibleLock = door.lock
  }
}
