import {
  BEDROOMS, COLLECTIBLES, COLLECTIBLE_IDS, CRATES, FRONT, HUNTERS, HUNTER_NAMES, OUTSIDE, ROOMS,
  ROOM_IDS, SECRET, WC_DOOR, edgeTo, isRoom, spotsAt, type HunterId, type RoomId,
} from './world.ts'
import {
  emit, hasShadow, isCrate, isSealed, turnNumber, type GameState, type Hunter, type Lead,
} from './model.ts'
import { discoverSecret, reaches, refreshKnownDoors, route, type TurnContext } from './mechanics.ts'

const PATROL: Record<HunterId, RoomId[]> = {
  myrrh: ['2F_主角卧室', '2F_没药卧室', '2F_书房', '2F_办公室', 'B1_仓库', 'B1_酒窖'],
  fennel: ['1F_餐厅', '1F_厨房', '1F_茴香卧室', '1F_零陵香卧室', '1F_客厅', '1F_娱乐室', '1F_厕所', '1F_浴室'],
  tonka: ['1F_西走廊', '1F_娱乐室', '1F_客厅', '1F_东走廊', '1F_零陵香卧室', '2F_走廊', 'B1_仓库'],
}

export function canHear(s: GameState, from: RoomId, to: RoomId) {
  const link = edgeTo(from, to)
  return from === to || Boolean(link && (link.kind !== 'secret' || s.secret))
}

function makeSignal(s: GameState, position: RoomId, kind: 'sound' | 'scent', text: string) {
  if (!s.signals.some(signal => signal.room === position && signal.kind === kind && signal.text === text)) {
    s.signals.push({ room: position, kind, text })
  }
}

function setLead(h: Hunter, lead: Lead) {
  h.lead = lead
  h.idle = 0
}

function playerDetected(s: GameState, h: Hunter) {
  return h.room === s.room && !s.hide && !hasShadow(s)
}

function recordContact(s: GameState, id: HunterId, h: Hunter, ctx: TurnContext) {
  if (id === 'fennel' && isRoom(h.room) && !isSealed(s) && reaches(s, s.room, h.room)) ctx.fennelSeen = true
  if (!playerDetected(s, h)) return
  setLead(h, { room: s.room, through: turnNumber(s) + 2, source: 'sight' })
  ctx.direct ??= id
}

function takeInClues(s: GameState, id: HunterId, h: Hunter, room: RoomId) {
  const turn = turnNumber(s)
  if (h.lead && h.lead.through < turn) h.lead = null
  const heart = id === 'tonka' && s.traps.find(trap => trap.kind === 'heart' && trap.through >= turn)
  if (heart) {
    setLead(h, { source: 'scent', room: heart.room, through: heart.through })
    return
  }
  if (id === 'tonka' && pickUpTrail(s, h, room)) return
  if (h.lead?.source === 'sight' && h.lead.through >= turn) return
  const heard = [...s.noises].reverse().find(value => value.through >= turn && (value.global || canHear(s, room, value.room)))
  if (heard) setLead(h, { source: 'noise', room: heard.room, through: turn + 1 })
  else h.idle += 1
}

function pickUpTrail(s: GameState, h: Hunter, room: RoomId) {
  const t = turnNumber(s)
  const heart = s.traps.some(trap => trap.kind === 'heart' && trap.through >= t)
  if (heart) return false
  const trail = [...s.trails].reverse().find(value => value.from === room && value.turn + 1 >= t &&
    !h.trailSeen.includes(`${value.turn}:${value.from}`))
  if (!trail) return false
  h.trailSeen.push(`${trail.turn}:${trail.from}`)
  setLead(h, { source: 'scent', room: trail.to, through: t + 1 })
  emit(s, 'tonka.trail.followed', '零陵香在经过的节点找到了残留气味。', {
    hunter_id: 'tonka', from_id: ROOMS[trail.from].storyId, target_id: ROOMS[trail.to].storyId, cream: trail.cream,
  }, 'postgame_or_author')
  return true
}

function choosePatrol(s: GameState, id: HunterId, from: RoomId, h: Hunter) {
  const floor = ROOMS[from].floor
  if (h.idle >= 3) {
    const otherFloors = ROOM_IDS.filter(node => ROOMS[node].floor !== floor)
    const unsearched = otherFloors.filter(node => !h.visited.includes(node))
    const somewhere = unsearched.length ? unsearched : otherFloors.filter(node => ROOMS[node].floor === ROOMS[s.room].floor)
    const first = [...PATROL[id], ...ROOM_IDS].find(node => somewhere.includes(node)) ?? otherFloors[0]
    h.idle = 0
    h.lead = { room: first, source: 'pressure', through: turnNumber(s) + 8 }
    emit(s, 'hunter.changed_floor', `${HUNTER_NAMES[id]}转向了另一层。`, {
      hunter_id: id, target_id: ROOMS[first].storyId,
    }, 'postgame_or_author')
    return first
  }
  const candidates = [...new Set([...PATROL[id], ...ROOM_IDS])]
    .filter(node => node !== from && ROOMS[node].floor === floor)
  return candidates.find(node => !h.visited.includes(node)) ?? candidates[0]
}

function noticeTheft(s: GameState, id: HunterId, h: Hunter, from: RoomId, spot: string) {
  const loot = COLLECTIBLE_IDS.find(key => COLLECTIBLES[key].owner === id && (
    (spot === 'wardrobe' && COLLECTIBLES[key].kind === 'socks' && from === BEDROOMS[id]) ||
    (isCrate(spot) && CRATES[spot].owner === id && s.crates[spot].content.kind === 'shoe' && COLLECTIBLES[key].kind === 'heels')
  ))
  if (!loot || s.loot[loot].placed === 'source') return
  setLead(h, { room: from, source: 'theft', through: turnNumber(s) + 1 })
  emit(s, 'hunter.noticed_theft', `${HUNTER_NAMES[id]}发现自己的物品被拿走了。`, {
    hunter_id: id, collectible_id: loot,
  }, 'postgame_or_author')
}

function findSpot(h: Hunter, from: RoomId) {
  return [...spotsAt(from)].sort((a, b) =>
    (h.checked[`${from}:${a.id}`] ?? 0) - (h.checked[`${from}:${b.id}`] ?? 0))[0]
}

function search(s: GameState, id: HunterId, h: Hunter, from: RoomId, spot: string, ctx: TurnContext, forced = false) {
  const when = turnNumber(s)
  const current = from === s.room && spot === s.hide
  const container = spotsAt(from).find(value => value.id === spot)?.closed
  h.checked[`${from}:${spot}`] = when
  if (current && id === 'myrrh' && container && !hasShadow(s) && !forced) {
    s.watch = { room: from, spot, due: when + 1 }
    emit(s, 'myrrh.watch.started', '她就在缝隙外。下一轮仍留在原处，她就会掀开藏身处。', {
      hunter_id: 'myrrh', spot_id: spot,
    })
    return
  }
  const openedCrate = isCrate(spot) && !s.crates[spot].opened && !(current && hasShadow(s))
  if (openedCrate) s.crates[spot].opened = true
  if (canHear(s, s.room, from)) {
    makeSignal(s, from, 'sound', '有东西轻响了一声。')
    if (openedCrate) emit(s, 'sound.crate_lid', '', { open: true })
  }
  if (current && !hasShadow(s)) ctx.searchedBy ??= id
  noticeTheft(s, id, h, from, spot)
  if (forced && !current) emit(s, 'myrrh.watch.empty_spot_discovered', '没药打开了已经空下来的藏身处。', {
    hunter_id: 'myrrh', spot_id: spot, room_id: ROOMS[from].storyId,
  }, 'postgame_or_author')
}

function myrrhDecoy(s: GameState, room: RoomId) {
  if (turnNumber(s) % 5 !== 0 || !spotsAt(room).length) return false
  const tier = s.traps.filter(trap => trap.kind === 'myrrh' && ROOMS[trap.room].floor === ROOMS[room].floor)
  if (tier.length >= 2) {
    s.traps = s.traps.filter(trap => trap !== tier[0])
    emit(s, 'myrrh.decoy.removed', '没药收回了一件诱饵。', { room_id: ROOMS[tier[0].room].storyId }, 'postgame_or_author')
  } else if (!tier.some(trap => trap.room === room)) {
    s.traps.push({ kind: 'myrrh', room, through: 0 })
    emit(s, 'myrrh.decoy.placed', '没药留下了一件诱饵。', { room_id: ROOMS[room].storyId }, 'postgame_or_author')
  } else return false
  return true
}

function wineStop(s: GameState, id: HunterId, room: RoomId) {
  const trap = room === 'B1_楼梯平台' && s.traps.find(value => value.kind === 'wine')
  if (!trap) return false
  s.traps = s.traps.filter(value => value !== trap)
  if (canHear(s, s.room, room)) makeSignal(s, room, 'scent', '酒窖门口的气味绊住了脚步。')
  emit(s, 'trap.wine_triggered', `${HUNTER_NAMES[id]}在楼梯平台停下搜查酒窖门。`, { hunter_id: id }, 'postgame_or_author')
  return true
}

function enterRoom(s: GameState, id: HunterId, h: Hunter, next: RoomId, ctx: TurnContext) {
  const from = h.room
  h.room = next
  if (!h.visited.includes(next)) h.visited.push(next)
  const traversedSecret = from !== OUTSIDE && edgeTo(from, next)?.id === SECRET
  if (traversedSecret && !s.hide && (s.room === from || s.room === next)) discoverSecret(s, 'witness')
  if (id === 'tonka') pickUpTrail(s, h, next)
  else if (canHear(s, s.room, next)) {
    makeSignal(s, next, 'sound', '有脚步声贴近。')
    emit(s, 'sound.heel_heard', '', { muffled: !reaches(s, s.room, next) })
  }
  if (wineStop(s, id, next)) return false
  const slip = s.traps.find(trap => trap.kind === 'slip' && trap.room === next)
  if (slip) {
    s.traps = s.traps.filter(trap => trap !== slip)
    if (canHear(s, s.room, next)) emit(s, 'trap.slip_triggered', '硅胶垫被踩中，脚步顿住了。', { room_id: ROOMS[next].storyId })
    return false
  }
  recordContact(s, id, h, ctx)
  return !(ctx.direct && !hasShadow(s))
}

function openDoor(s: GameState, h: Hunter, from: RoomId, to: RoomId) {
  const link = edgeTo(from, to)!
  const door = s.doors[link.id]
  const turn = turnNumber(s)
  if (link.id === WC_DOOR && (door.lock || door.knocked === turn)) {
    if (door.knocked !== turn) {
      door.lock = door.lock === 2 ? 1 : 0
      door.knocked = turn
      if (canHear(s, s.room, from)) emit(s, 'villa.lock_held', '门把震了一下，锁撑住了这一轮。', { layers: door.lock })
    }
    return false
  }
  door.open = true
  if (link.id === WC_DOOR && door.knocked) {
    door.broken = true
    h.agitatedUntil = turn + 2
    if (canHear(s, s.room, from)) emit(s, 'villa.lock_broken', '门锁在推撞声中裂开。')
  } else if ((link.id !== SECRET || s.secret) && canHear(s, s.room, from)) {
    makeSignal(s, from, 'sound', '听见门轴轻响。')
    emit(s, 'sound.door_heard', '', { muffled: !reaches(s, s.room, from) })
  }
  return true
}

function hunterTurn(s: GameState, id: HunterId, ctx: TurnContext) {
  const h = s.hunters[id]
  const t = turnNumber(s)
  let pool = id === 'tonka' ? 2 : 1
  let interacted = false
  if (h.room === OUTSIDE) {
    if (id !== 'tonka' || t < 7) return
    s.doors[FRONT].open = true
    emit(s, 'tonka.arrived', '正门传来一声闷响。零陵香已从门厅入屋。', { hunter_id: 'tonka', room_id: 'hall' })
    makeSignal(s, '1F_门厅', 'sound', '正门刚被推开。')
    pool -= 1
    if (!enterRoom(s, id, h, '1F_门厅', ctx)) return
  }
  const begin = h.room as RoomId
  recordContact(s, id, h, ctx)
  if (ctx.direct) return
  if (id === 'myrrh' && s.watch && s.watch.due <= t && s.watch.room === begin) {
    const { spot } = s.watch
    search(s, id, h, begin, spot, ctx, true)
    if (!ctx.searchedBy) s.watch = null
    return
  }
  if (wineStop(s, id, begin)) return
  takeInClues(s, id, h, begin)
  if (!h.lead && h.idle < 3) {
    if (id === 'myrrh' && myrrhDecoy(s, begin)) return
    const unsearched = spotsAt(begin).find(spot => !h.checked[`${begin}:${spot.id}`])
    if (unsearched) {
      search(s, id, h, begin, unsearched.id, ctx)
      return
    }
  }
  let goal = h.lead?.room ?? choosePatrol(s, id, begin, h)
  for (let step = 0; step < pool; step += 1) {
    const from = h.room as RoomId
    if (from === goal) {
      const target = findSpot(h, from)
      if (target && !interacted) {
        search(s, id, h, from, target.id, ctx)
        if (h.lead?.source === 'pressure' || h.lead?.source === 'noise') h.lead = null
        return
      }
      if (h.lead?.source === 'scent' && s.traps.some(trap => trap.kind === 'heart' && trap.room === from && trap.through >= t)) return
      h.lead = null
      goal = choosePatrol(s, id, from, h)
    }
    if (!goal || goal === from) return
    const next = route(s, from, goal, h.secret)?.[0]
    if (!next) return
    const link = edgeTo(from, next)!
    if (s.doors[link.id] && !s.doors[link.id].open) {
      if (interacted || !openDoor(s, h, from, next)) return
      interacted = true
      continue
    }
    if (!enterRoom(s, id, h, next, ctx)) return
    if (id === 'tonka' && h.lead) goal = h.lead.room
  }
}

export function hunt(s: GameState, ctx: TurnContext) {
  for (const id of HUNTERS) {
    hunterTurn(s, id, ctx)
  }
  refreshKnownDoors(s)
  s.sightings = HUNTERS.flatMap(id => {
    const position = s.hunters[id].room
    return !isSealed(s) && isRoom(position) && reaches(s, s.room, position) ? [{ hunter: id, room: position }] : []
  })
  for (const sight of s.sightings) {
    emit(s, 'hunter.seen', `看见了${HUNTER_NAMES[sight.hunter]}。`, {
      hunter_id: sight.hunter, seen_room_id: ROOMS[sight.room].storyId, same_room: sight.room === s.room,
    })
  }
  if (s.sightings.some(sight => sight.hunter === 'fennel')) ctx.fennelSeen = true
  return s.hunters.fennel.room !== OUTSIDE && reaches(s, s.room, s.hunters.fennel.room)
}

export function myrrhScent(s: GameState) {
  const location = s.hunters.myrrh.room
  const active = isRoom(location) && reaches(s, s.room, location)
  const decoy = s.traps.some(trap => trap.kind === 'myrrh' && reaches(s, s.room, trap.room))
  if (active || decoy) makeSignal(s, s.room, 'scent', '没药的香气渗入了这一带。')
  return { active, decoy }
}

