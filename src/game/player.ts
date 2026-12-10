import {
  BAG_SIZE, actionCost, collected, emit, isCollectible, isCrate, isSealed, itemName, movingEffects, random, turnNumber,
  type Action, type GameState,
} from './model.ts'
import {
  COLLECTIBLES, CRATES, CRATE_IDS, EDGE_BY_ID, FRONT, ROOMS, SECRET, WC_DOOR, edgeTo, isRoom, itemDetail, otherSide,
  spotsAt, windowTo, type BagItem, type CollectibleId, type CrateId, type RoomId,
} from './world.ts'
import {
  cloneGame, discoverSecret, finish, loseSanity, noise, reaches, refreshKnownDoors, requireRule, restore, RuleError, turnContext,
  type TurnContext,
} from './mechanics.ts'

export function budget(actions: Action[]) {
  const costs = actions.map(actionCost)
  const move = costs.filter(cost => cost === 'move').length
  return {
    move,
    main: move + costs.filter(cost => cost === 'main').length,
    micro: costs.filter(cost => cost === 'micro').length,
  }
}

export function previewPlan(s: GameState, actions: Action[], observedOnly = false): { ok: true; preview: GameState } | { ok: false; message: string } {
  try {
    requireRule(!s.ending, '本局已经结束。')
    requireRule(actions.length <= 3, '一轮最多提交三项行动。')
    requireRule(!actions.some(a => a.type === 'wait') || actions.length === 1, '待机须单独执行。')
    const { main, move, micro } = budget(actions)
    requireRule(main <= 2 && move <= 1 && micro <= 1, '一轮最多两个主动作，其中移动最多一次，另有一个微动作。')
    const ghost = cloneGame(s, false)
    if (observedOnly) {
      for (const [id, door] of Object.entries(ghost.doors)) {
        const link = EDGE_BY_ID[id]
        if (link.a === s.room || link.b === s.room) continue
        door.open = door.visibleOpen
        door.lock = door.visibleLock
        door.broken = false
      }
    }
    for (const [i, a] of actions.entries()) {
      requireRule((a.type !== 'front' && a.type !== 'grass') || i === actions.length - 1, '离开宅邸须放在本轮最后。')
      act(ghost, a, turnContext(true))
    }
    return { ok: true, preview: ghost }
  } catch (err) {
    if (err instanceof RuleError) return { ok: false, message: err.message }
    throw err
  }
}

function checkExposed(s: GameState) {
  requireRule(!s.hide, '先离开藏身处。')
}

function step(s: GameState, to: RoomId, via: string, ctx: TurnContext) {
  const from = s.room
  const { masked, cream } = movingEffects(s)
  if (!masked || cream) s.trails.push({ from, to, turn: turnNumber(s), cream })
  if (!cream) {
    noise(s, from)
    if (via !== 'room') noise(s, to)
  }
  refreshKnownDoors(s)
  s.room = to
  refreshKnownDoors(s)
  const fen = s.hunters.fennel.room
  if (!ctx.preview && isRoom(fen) && reaches(s, to, fen)) ctx.fennelSeen = true
  emit(s, via === 'room' ? 'player.moved' : 'player.window_climbed', `抵达${ROOMS[to].name}。`, {
    from_id: ROOMS[from].storyId, target_id: ROOMS[to].storyId, window_id: via === 'room' ? '' : via, silent: cream,
  })
}

function putInBag(s: GameState, id: BagItem, replace?: BagItem) {
  if (s.bag.length >= BAG_SIZE) {
    requireRule(replace && s.bag.includes(replace), '背包已满。选择替换一件物品，或稍后再取。')
    s.bag = s.bag.filter(item => item !== replace)
    s.items[replace] = 'spent'
    emit(s, 'item.destroyed', `腾出了${itemName(replace)}占用的格位。`, { item_id: replace })
  }
  s.bag.push(id)
  s.items[id] = 'bag'
  emit(s, 'item.picked_up', `拾取了${itemName(id)}。`, { item_id: id })
}

function consume(s: GameState, id: BagItem) {
  requireRule(s.bag.includes(id), '背包中没有这件物品。')
  s.bag = s.bag.filter(item => item !== id)
  s.items[id] = 'spent'
}

function takeLoot(s: GameState, id: CollectibleId, from: string) {
  s.loot[id].placed = 'carried'
  const item = COLLECTIBLES[id]
  emit(s, 'collectible.found', `收下了${COLLECTIBLES[id].name}。`, {
    collectible_id: id, hunter_id: item.owner, item_kind: item.kind, source: from,
    holding_both_kinds: collected(s).some(held => COLLECTIBLES[held].kind !== item.kind),
  })
}

function searchLoot(s: GameState, id: CollectibleId, source: string, ctx: TurnContext) {
  const slot = s.loot[id]
  if (ctx.preview || slot.placed !== 'source') return false
  const roll = slot.searched === 0 ? random(s) : null
  slot.searched = slot.searched === 0 ? 1 : 2
  if (roll !== null) emit(s, 'dice.loot', '首次翻找的判定。', { roll, threshold: 0.6, source })
  if (roll === null || roll < 0.6) {
    takeLoot(s, id, source)
    return true
  }
  const junk = `junk:${s.room}:${source}` as const
  s.items[junk] = s.room
  s.looseJunk.push(junk)
  emit(s, 'collectible.junk', '先翻到一件日常杂物。再翻一次可摸到箱底或抽屉深处。', { source })
  return false
}

function openCrate(s: GameState, a: Extract<Action, { type: 'crate' }>, ctx: TurnContext) {
  const { id, replace, leaveContents } = a
  checkExposed(s)
  requireRule(s.room === 'B1_仓库' && isCrate(id), '只有在仓库才能翻查这只箱子。')
  const crate = s.crates[id]
  const liftedLid = !crate.opened
  if (liftedLid) noise(s, s.room)
  crate.opened = true
  if (ctx.preview) return
  emit(s, 'crate.opened', `翻查${CRATES[id].name}。`, {
    crate_id: id, hunter_id: CRATES[id].owner, lid_opened: liftedLid, searched: !leaveContents,
  })
  const first = !crate.first
  crate.first = true
  if (crate.consumed) return
  if (crate.content.kind === 'shock' && first) {
    crate.consumed = true
    loseSanity(s, ctx, crate.content.loss, 'crate_shock', '木箱里突然露出的私物扰乱了呼吸。')
    return
  }
  if (leaveContents) return
  if (crate.content.kind === 'item') {
    if (s.bag.length === BAG_SIZE && !s.bag.includes(replace!)) {
      emit(s, 'item.left_in_crate', `背包已满。${itemName(crate.content.id)}仍在箱里。`, { item_id: crate.content.id })
      return
    }
    if (s.items[crate.content.id] !== 'crate') return
    putInBag(s, crate.content.id, replace)
    crate.consumed = true
  } else if (crate.content.kind === 'shoe') {
    crate.consumed = searchLoot(s, crate.content.id, id, ctx)
  }
}

function pickItem(s: GameState, id: BagItem, ctx: TurnContext, replace?: BagItem) {
  checkExposed(s)
  requireRule(s.items[id] === s.room, '这件物品不在脚边。')
  putInBag(s, id, replace)
  s.looseJunk = s.looseJunk.filter(item => item !== id)
  if (id === 'insole') loseSanity(s, ctx, 5, 'insole', '硅胶垫的微潮气息扑了上来。')
}

function useItem(s: GameState, a: Extract<Action, { type: 'use' }>, ctx: TurnContext) {
  const id = a.id
  const t = turnNumber(s)
  requireRule(['milktea', 'scarf', 'footcream', 'winesocks', 'ledger', 'candy_fennel', 'candy_tonka'].includes(id), '这件物品须用其他方式操作。')
  if (id === 'winesocks') requireRule(s.room === 'B1_酒窖' && !s.hide, '须在酒窖内把旧丝袜挂到门上。')
  if (id === 'ledger') {
    requireRule(a.clue && (a.clue !== 'secret' || !s.secret), '请选择手账中要核对的线索。')
    if (a.clue !== 'secret') requireRule(!s.knownCrates.some(crate => CRATES[crate].owner === a.clue), '已经核对过这组鞋箱。')
  }
  consume(s, id)
  emit(s, 'item.used', `使用了${itemName(id)}。`, { item_id: id })
  switch (id) {
    case 'milktea':
      s.sanityMax = Math.max(50, s.sanityMax - 10)
      s.sanity = Math.min(s.sanity, s.sanityMax)
      restore(s, 30, id)
      break
    case 'scarf':
      s.scarfUntil = t + 4
      restore(s, 25, id)
      break
    case 'footcream':
      s.creamUntil = t + 2
      break
    case 'winesocks':
      s.traps.push({ kind: 'wine', room: 'B1_酒窖', through: 0 })
      break
    case 'candy_fennel':
      restore(s, 25, id)
      break
    case 'candy_tonka':
      restore(s, 40, id)
      break
    case 'ledger': {
      loseSanity(s, ctx, 15, 'ledger', '手账里针对你的记录使眼前一阵发紧。')
      if (s.ending) break
      if (a.clue === 'secret') discoverSecret(s, 'ledger')
      else if (!ctx.preview) {
        const key = CRATE_IDS.find(crate => CRATES[crate].owner === a.clue && s.crates[crate].content.kind === 'shoe')!
        s.knownCrates.push(key)
        emit(s, 'villa.crate_discovered', `手账标出了${CRATES[key].name}。`, { crate_id: key })
      }
      break
    }
  }
}

function takeOff(s: GameState) {
  requireRule(s.worn, '目前没有穿戴伪装。')
  const previous = s.worn
  s.worn = null
  s.maskUntil = 0
  if (isCollectible(previous)) s.loot[previous].placed = s.room
  else s.items[previous] = s.room
  emit(s, 'player.undressed', `把${itemName(previous)}留在原处。`, { item_id: previous })
}

export function act(s: GameState, a: Action, ctx: TurnContext) {
  const t = turnNumber(s)
  switch (a.type) {
    case 'wait':
      emit(s, 'player.waited', '原地待机。')
      return
    case 'door': {
      checkExposed(s)
      const link = EDGE_BY_ID[a.edge]
      requireRule(link && (link.a === s.room || link.b === s.room) && link.id !== FRONT, '必须操作当前房间相连的门。')
      requireRule(link.kind === 'door' || (link.kind === 'secret' && s.secret), '这条通道没有可操作的门。')
      const door = s.doors[link.id]
      requireRule(!door.broken, '门锁已破损，门无法合上。')
      requireRule(!door.lock || s.room === '1F_厕所', '这扇门从里面锁住了。')
      door.lock = 0
      door.open = !door.open
      const to = otherSide(link, s.room)
      refreshKnownDoors(s)
      noise(s, s.room)
      emit(s, 'player.door_changed', `${door.open ? '打开' : '合上'}${link.kind === 'secret' ? '东墙暗门' : `通向${isRoom(to) ? ROOMS[to].name : '宅外'}的门`}。`, {
        open: door.open, room_to: isRoom(to) ? ROOMS[to].storyId : 'outside',
      })
      return
    }
    case 'move': {
      checkExposed(s)
      const link = edgeTo(s.room, a.room)
      requireRule(link && (link.kind !== 'secret' || s.secret), '这个房间没有已知的直接通道。')
      requireRule(!s.doors[link.id] || s.doors[link.id].open, '门关着，先花一个微动作开门。')
      step(s, a.room, 'room', ctx)
      return
    }
    case 'window':
    case 'grass': {
      checkExposed(s)
      const to = windowTo(a.id, s.room)
      requireRule(to, '只能通过当前房间的配对窗格。')
      if (a.type === 'grass') {
        requireRule(a.confirmed, '需要确认落向草地。')
        if (!ctx.preview) finish(s, 'exposed', 'grass', true)
        return
      }
      s.windows[a.id] = true
      step(s, to, a.id, ctx)
      return
    }
    case 'front': {
      checkExposed(s)
      requireRule(s.room === '1F_门厅' && a.confirmed, '先到门厅并确认跨过正门。')
      if (ctx.preview) return
      const opened = !s.doors[FRONT].open
      s.doors[FRONT].open = true
      emit(s, 'villa.departure_alarm', '越过正门，离屋动静已传开。', { opened })
      finish(s, s.mode === 'dawn' && collected(s).length === 6 ? 'early_escape' : 'exposed', 'front', true)
      return
    }
    case 'hide': {
      checkExposed(s)
      const spot = spotsAt(s.room).find(value => value.id === a.spot)
      requireRule(spot, '这里没有这个藏身处。')
      if (isCrate(spot.id)) {
        const crate = s.crates[spot.id]
        requireRule(crate.opened, '先掀开箱盖，再躲进去。')
        crate.opened = false
        emit(s, 'sound.crate_lid', '', { open: false })
      }
      s.hide = spot.id
      emit(s, 'player.hid', `躲进${spot.name}。`, { spot_id: spot.id, closed: spot.closed })
      return
    }
    case 'leave': {
      const spot = spotsAt(s.room).find(value => value.id === s.hide)
      requireRule(spot, '目前没有躲藏。')
      if (isCrate(spot.id) && !s.crates[spot.id].opened) {
        s.crates[spot.id].opened = true
        emit(s, 'sound.crate_lid', '', { open: true })
      }
      s.hide = null
      noise(s, s.room)
      emit(s, 'player.left_hide', `离开${spot.name}。`, { spot_id: spot.id })
      return
    }
    case 'crate': openCrate(s, a, ctx); return
    case 'close_crate':
      checkExposed(s)
      requireRule(s.room === 'B1_仓库' && s.crates[a.id]?.opened, '这只箱盖没有打开。')
      s.crates[a.id].opened = false
      emit(s, 'crate.closed', `合上${CRATES[a.id].name}。`, { crate_id: a.id })
      return
    case 'search_socks': {
      checkExposed(s)
      requireRule(COLLECTIBLES[a.id]?.kind === 'socks' && COLLECTIBLES[a.id].room === s.room, '这间卧室没有那件收集品。')
      requireRule(s.loot[a.id].placed === 'source' || !ctx.preview, '这个位置已经翻空了。')
      noise(s, s.room)
      searchLoot(s, a.id, 'bedroom', ctx)
      return
    }
    case 'pick_loot':
      checkExposed(s)
      requireRule(s.loot[a.id]?.placed === s.room, '这件收集品不在脚边。')
      takeLoot(s, a.id, 'ground')
      return
    case 'drop_loot':
    case 'destroy_loot':
      checkExposed(s)
      requireRule(a.confirmed && s.loot[a.id]?.placed === 'carried', '只能处理身上未穿戴的收集品。')
      s.loot[a.id].placed = a.type === 'drop_loot' ? s.room : 'spent'
      emit(s, 'collectible.removed', `${a.type === 'drop_loot' ? '放下' : '销毁'}${itemName(a.id)}。`, { collectible_id: a.id })
      return
    case 'pick_item': pickItem(s, a.id, ctx, a.replace); return
    case 'use': useItem(s, a, ctx); return
    case 'wall':
      checkExposed(s)
      requireRule(s.room === '2F_主角卧室' && !s.secret, '当前位置没有待检查的东墙。')
      discoverSecret(s, 'wall')
      return
    case 'lock':
    case 'reinforce': {
      checkExposed(s)
      const door = s.doors[WC_DOOR]
      requireRule(s.room === '1F_厕所' && !door.open && !door.broken, '要从厕所内操作完整的闭合门锁。')
      requireRule(a.type === 'lock' ? door.lock === 0 && door.knocked === 0 : door.lock === 1,
        a.type === 'lock' ? '门已反锁，或门锁已经撑过一次推撞。' : '请先反锁厕所门。')
      if (a.type === 'reinforce') consume(s, 'blacksilk')
      door.lock = a.type === 'lock' ? 1 : 2
      refreshKnownDoors(s)
      emit(s, 'villa.lock_changed', a.type === 'lock' ? '厕所门已反锁。' : '黑丝已缠住门把。', { layers: door.lock })
      return
    }
    case 'stealth':
      requireRule(s.charge === 3, '隐匿之影还没有充满。')
      s.charge = 0
      s.shadowTurn = t
      emit(s, 'player.shadow_started', '隐匿之影覆盖本轮。')
      return
    case 'wear': {
      const loot = isCollectible(a.id) ? a.id : null
      if (loot) requireRule(COLLECTIBLES[loot].kind === 'socks' && s.loot[loot].placed === 'carried', '需要持有可穿戴的衣物。')
      else requireRule(s.bag.includes(a.id as BagItem) && itemDetail(a.id as BagItem).kind === 'clothing', '需要持有可穿戴的衣物。')
      if (s.worn) takeOff(s)
      if (loot) s.loot[loot].placed = 'worn'
      else {
        s.bag = s.bag.filter(id => id !== a.id)
        s.items[a.id] = 'worn'
      }
      const owner = loot ? COLLECTIBLES[loot].owner : itemDetail(a.id as BagItem).owner
      s.worn = a.id
      s.maskUntil = t + 1
      if (owner === 'myrrh') s.curse = true
      emit(s, 'player.disguised', `穿上了${itemName(a.id)}。`, { item_id: a.id, hunter_id: owner, cursed: s.curse })
      return
    }
    case 'undress': takeOff(s); return
    case 'throw': {
      requireRule(isRoom(a.room), '选择要投掷的室内房间。')
      const junk = a.id.startsWith('junk:')
      requireRule(junk || a.id === 'insole' || a.id === 'heartk', '这件物品不能用来投掷。')
      if (a.id !== 'heartk') requireRule(a.room === s.room || (junk && reaches(s, s.room, a.room)), '只能投到脚边或相通的房间。')
      if (junk && s.looseJunk.includes(a.id) && s.items[a.id] === s.room) {
        s.items[a.id] = 'spent'
        s.looseJunk = s.looseJunk.filter(id => id !== a.id)
      } else consume(s, a.id)
      if (a.id === 'insole') s.traps.push({ kind: 'slip', room: a.room, through: 0 })
      if (a.id === 'heartk') s.traps.push({ kind: 'heart', room: a.room, through: t + 1 })
      if (junk) noise(s, a.room)
      emit(s, 'item.thrown', `向${ROOMS[a.room].name}丢出${itemName(a.id)}。`, { item_id: a.id, target_id: ROOMS[a.room].storyId })
      return
    }
    case 'clear_lure': {
      checkExposed(s)
      requireRule(s.room === a.room && s.traps.some(trap => trap.kind === 'myrrh' && trap.room === s.room), '脚边没有闻到可清理的诱饵。')
      s.traps = s.traps.filter(trap => trap.room !== s.room || trap.kind !== 'myrrh')
      emit(s, 'villa.lure_cleared', '把气息浓重的诱饵收进柜里。')
    }
  }
}

export function crateHasScent(s: GameState) {
  if (!s.hide || !isCrate(s.hide)) return false
  const crate = s.crates[s.hide]
  return !crate.consumed && crate.content.kind === 'item' && crate.content.id === 'lining_myrrh'
}
