import {
  COLLECTIBLES, COLLECTIBLE_IDS, CRATES, CRATE_IDS, EDGE_BY_ID, FLOOR_NAMES, FRONT, HUNTERS, HUNTER_NAMES,
  ROOMS, SECRET, WC_DOOR, edgesAt, isRoom, itemDetail, otherSide, spotsAt, WINDOWS, windowsAt, windowTo,
  type HunterId, type RoomId,
} from './world.ts'
import { BAG_SIZE, collected, itemName, spotHere, type Action, type GameState } from './model.ts'

export type Option = { label: string; actions: Action[]; detail?: string; confirm?: string }
export const option = (label: string, action: Action, detail?: string): Option => ({ label, actions: [action], detail })

export function actionLabel(s: GameState, a: Action): string {
  switch (a.type) {
    case 'wait': return '原地待机'
    case 'move': return `前往${ROOMS[a.room].name}`
    case 'door': {
      const edge = EDGE_BY_ID[a.edge]
      const room = otherSide(edge, s.room)
      return `${s.doors[a.edge].open ? '关上' : '打开'}${edge.id === SECRET ? '暗门' : `${isRoom(room) ? ROOMS[room].name : '正门'}方向的门`}`
    }
    case 'window': {
      const room = windowTo(a.id, s.room)
      return `翻${WINDOWS[a.id].side}窗去${room ? ROOMS[room].name : '相邻房间'}`
    }
    case 'grass': return '从窗外落到草地'
    case 'front': return '跨过正门'
    case 'hide': return `躲进${spotsAt(s.room).find(spot => spot.id === a.spot)?.name ?? '藏身处'}`
    case 'leave': return `离开${spotHere(s)?.name ?? '藏身处'}`
    case 'crate': return `${a.leaveContents ? '只开箱盖' : '翻查'} · ${CRATES[a.id].name}`
    case 'close_crate': return `合上${CRATES[a.id].name}`
    case 'search_socks': return '翻查卧室衣柜'
    case 'pick_item':
    case 'pick_loot': return `拾取${itemName(a.id)}`
    case 'drop_loot': return `放下${itemName(a.id)}`
    case 'destroy_loot': return `销毁${itemName(a.id)}`
    case 'use': return a.id === 'ledger' ? '翻看观察手账' : `使用${itemName(a.id)}`
    case 'wall': return '调查东墙细缝'
    case 'lock': return '反锁厕所门'
    case 'reinforce': return '用黑丝加固门锁'
    case 'stealth': return '开启隐匿之影'
    case 'wear': return `穿上${itemName(a.id)}`
    case 'undress': return '脱下伪装'
    case 'throw': return `向${ROOMS[a.room].name}丢出${itemName(a.id)}`
    case 'clear_lure': return '清理脚边的诱饵'
  }
}

export const WAIT = option('原地待机', { type: 'wait' })

function frontOption(s: GameState): Option {
  const ready = s.mode === 'dawn' && collected(s).length === 6
  return {
    label: '跨过正门',
    actions: [{ type: 'front', confirmed: true }],
    detail: ready ? '六件已齐，可以脱身' : '跨门会结束对局',
    confirm: ready ? '带着六件收集品跨过正门，立即结算提前脱身。' : '现在跨出正门将触发暴露捕获，立即结束本局。',
  }
}

export function exits(s: GameState, combine = true): Option[] {
  const doors = edgesAt(s.room).flatMap(link => {
    if (link.id === FRONT) return combine ? [] : [frontOption(s)]
    if (link.id === SECRET && !s.secret) return []
    const to = otherSide(link, s.room)
    if (!isRoom(to)) return []
    const door = s.doors[link.id]
    if (door?.lock && s.room !== '1F_厕所') return []
    const label = ROOMS[to].name
    const detail = link.kind === 'stairs' ? FLOOR_NAMES[ROOMS[to].floor] : link.kind === 'secret' ? '暗门' : undefined
    const move = { type: 'move', room: to } as const
    const toggle = { type: 'door', edge: link.id } as const
    if (door && !door.open) {
      if (combine) return [{ label: `开门去${label}`, actions: [toggle, move], detail }]
      return [option(`打开${label}方向的门`, toggle, '微动作')]
    }
    return [option(`前往${label}`, move, detail)]
  })
  const windows = windowsAt(s.room).map(id => option(actionLabel(s, { type: 'window', id }), { type: 'window', id }, `${WINDOWS[id].side}侧窗格`))
  const routes = [...doors, ...windows]
  if (!s.hide) return routes
  if (!combine) return []
  return routes.map(route => ({ ...route, label: `离开藏处 · ${route.label}`, actions: [{ type: 'leave' }, ...route.actions] }))
}

export function adjacentDoorOptions(s: GameState): Option[] {
  if (s.hide) return []
  return edgesAt(s.room).flatMap(edge => {
    if ((edge.kind !== 'door' && !(edge.kind === 'secret' && s.secret)) || !s.doors[edge.id].open || s.doors[edge.id].broken) return []
    const action = { type: 'door', edge: edge.id } as const
    return [option(actionLabel(s, action), action, '微动作')]
  })
}

export function roomOptions(s: GameState): Option[] {
  if (s.hide) return [option(actionLabel(s, { type: 'leave' }), { type: 'leave' })]
  const options = spotsAt(s.room).flatMap(spot => {
    if (s.room === 'B1_仓库' && (CRATE_IDS as string[]).includes(spot.id)) return []
    return [option(`躲进${spot.name}`, { type: 'hide', spot: spot.id }, spot.closed ? '闭合藏身处' : '半遮挡')]
  })
  if (!s.secret && s.room === '2F_主角卧室') options.push(option('调查东墙细缝', { type: 'wall' }))
  if (s.room === '1F_厕所' && !s.doors[WC_DOOR].open && !s.doors[WC_DOOR].broken) {
    if (!s.doors[WC_DOOR].lock) options.push(option('反锁厕所门', { type: 'lock' }))
    else if (s.doors[WC_DOOR].lock === 1 && s.bag.includes('blacksilk')) {
      options.push(option('用黑丝加固门锁', { type: 'reinforce' }))
    }
  }
  for (const id of COLLECTIBLE_IDS) {
    if (COLLECTIBLES[id].kind === 'socks' && COLLECTIBLES[id].room === s.room && s.loot[id].placed === 'source') {
      options.push(option('翻查卧室衣柜', { type: 'search_socks', id }))
    }
    if (s.loot[id].placed === s.room) options.push(option(`拾取${itemName(id)}`, { type: 'pick_loot', id }))
  }
  for (const [key, place] of Object.entries(s.items)) {
    if (place !== s.room) continue
    const id = key as GameState['bag'][number]
    if (id.startsWith('junk:')) options.push(option('丢出手边的杂物', { type: 'throw', id, room: s.room }))
    else options.push(option(`拾取${itemName(id)}`, { type: 'pick_item', id }, itemDetail(id).effect))
  }
  if (s.traps.some(trap => trap.kind === 'myrrh' && trap.room === s.room)) {
    options.push(option('清理脚边的诱饵', { type: 'clear_lure', room: s.room }))
  }
  return options
}

export function crateOptions(s: GameState, id: keyof typeof CRATES): Option[] {
  if (s.room !== 'B1_仓库' || s.hide) return []
  const crate = s.crates[id]
  const flags: Option[] = [option(crate.first ? '继续翻查' : '开箱并取物', { type: 'crate', id })]
  if (!crate.opened) flags.push(option('只掀开箱盖', { type: 'crate', id, leaveContents: true }))
  if (crate.opened) {
    flags.push(option('躲进箱里', { type: 'hide', spot: id }))
    flags.push(option('合上箱盖', { type: 'close_crate', id }))
  } else {
    flags.push({ label: '开盖并躲进箱里', actions: [{ type: 'crate', id, leaveContents: true }, { type: 'hide', spot: id }] })
  }
  return flags
}

export function bagOptions(s: GameState, id: GameState['bag'][number]): Option[] {
  if (itemDetail(id).kind === 'clothing') return [option('穿上伪装', { type: 'wear', id }, itemDetail(id).effect)]
  if (id === 'ledger') {
    const choices = HUNTERS.filter(owner => !s.knownCrates.some(crate => CRATES[crate].owner === owner))
    return [
      ...(s.secret ? [] : [option('核对东墙暗门', { type: 'use', id, clue: 'secret' })]),
      ...choices.map(clue => option(`核对${HUNTER_NAMES[clue]}的鞋箱位置`, { type: 'use', id, clue })),
    ]
  }
  if (id === 'heartk') return []
  if (id === 'insole' || id.startsWith('junk:')) return [option('丢在脚边', { type: 'throw', id, room: s.room })]
  if (id === 'blacksilk') return roomOptions(s).filter(o => o.actions[0].type === 'reinforce')
  if (id === 'winesocks' && (s.room !== 'B1_酒窖' || s.hide)) return []
  return [option(id === 'winesocks' ? '挂到酒窖门把' : '使用', { type: 'use', id }, itemDetail(id).effect)]
}

export function quickActions(s: GameState): Option[] {
  const rest = roomOptions(s)
  const travel = exits(s)
  const shade = s.charge === 3 ? option('开启隐匿之影', { type: 'stealth' }) : undefined
  const chosen: Array<Option | undefined> = s.hide
    ? [rest[0], shade ?? travel[0], WAIT]
    : [rest.find(link => link.actions[0].type === 'wall' || link.actions[0].type === 'search_socks') ?? travel[0],
      rest.find(link => link.actions[0].type === 'hide') ?? shade ?? exits(s, false)[0], travel.find(entry => entry.actions[0].type === 'window') ?? WAIT]
  const available = [...chosen, ...rest, ...travel, shade, WAIT]
  const distinct = new Map<string, Option>()
  for (const entry of available) if (entry && !distinct.has(entry.label)) distinct.set(entry.label, entry)
  return [...distinct.values()].slice(0, 3)
}

export function needsBagChoice(s: GameState, p: Option) {
  if (s.bag.length < BAG_SIZE) return false
  return p.actions.some(a => (a.type === 'pick_item' || (a.type === 'crate' && !a.leaveContents)) && !a.replace)
}

export function branchOption(s: GameState, id: string): Option | undefined {
  if (id === 'action.wait') return WAIT
  if (id === 'action.stealth' && s.charge === 3) return option('开启隐匿之影', { type: 'stealth' })
  if (id === 'action.search_crates' && s.room === 'B1_仓库' && !s.hide) return undefined
  const keys: Record<string, Action['type']> = {
    'action.wall': 'wall', 'action.leave_hide': 'leave', 'action.search_socks': 'search_socks', 'action.lock': 'lock',
  }
  return roomOptions(s).find(o => o.actions[0].type === keys[id])
}

export const mood = (sanity: number) => sanity >= 100 ? '清醒' : sanity > 50 ? '微醺' : sanity >= 30 ? '迷乱' : '失守'
export function timeLabel(seconds: number) {
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

export const MODE_NAMES: Record<GameState['mode'], string> = { dawn: '黎明破局', endless: '无尽黑夜' }
export const SPAWN_NAMES: Record<GameState['spawn'], string> = { bedroom: '卧室惊醒', entryway: '归家异样' }
export const signalsForFloor = (s: GameState, floor: string) => s.signals.filter(signal => ROOMS[signal.room].floor === floor)
export const visibleHunter = (s: GameState): HunterId | undefined =>
  s.watch ? 'myrrh' : s.sightings.find(sight => sight.room === s.room)?.hunter ?? s.sightings[0]?.hunter
