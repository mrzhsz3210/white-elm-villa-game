export type Floor = 'B1' | '1F' | '2F'
export type HunterId = 'myrrh' | 'fennel' | 'tonka'

export const FLOORS: Floor[] = ['B1', '1F', '2F']
export const FLOOR_NAMES: Record<Floor, string> = { B1: '地下室', '1F': '一楼', '2F': '二楼' }
export const HUNTERS: HunterId[] = ['myrrh', 'fennel', 'tonka']
export const HUNTER_NAMES: Record<HunterId, string> = { myrrh: '没药', fennel: '茴香', tonka: '零陵香' }

type Spot = { id: string; name: string; closed: boolean }
const cover = (id: string, name: string): Spot => ({ id, name, closed: false })
const container = (id: string, name: string): Spot => ({ id, name, closed: true })
const wardrobe = container('wardrobe', '衣柜')
const bed = cover('bed', '床底')

const room = (floor: Floor, name: string, storyId: string, spots: Spot[] = []) => ({
  floor, name, storyId, spots,
})
export const ROOMS = {
  B1_楼梯平台: room('B1', '楼梯平台', 'landing'),
  B1_酒窖: room('B1', '酒窖', 'cellar', [cover('rack', '酒架后'), cover('barrel', '木酒桶后')]),
  B1_仓库: room('B1', '仓库', 'storage', [cover('shelf', '长排货架后')]),
  '1F_门厅': room('1F', '门厅', 'hall'),
  '1F_西走廊': room('1F', '西走廊', 'west'),
  '1F_东走廊': room('1F', '东走廊', 'east'),
  '1F_娱乐室': room('1F', '娱乐室', 'game_room', [cover('table', '大牌桌下'), cover('easel', '画架后')]),
  '1F_客厅': room('1F', '客厅', 'living', [cover('sofa', '沙发后'), cover('coffee_table', '茶几旁')]),
  '1F_餐厅': room('1F', '餐厅', 'dining'),
  '1F_厨房': room('1F', '厨房', 'kitchen', [container('cabinet', '下层大橱柜')]),
  '1F_浴室': room('1F', '浴室', 'bath', [cover('tub', '浴帘后的浴缸')]),
  '1F_厕所': room('1F', '厕所', 'wc'),
  '1F_零陵香卧室': room('1F', '零陵香卧室', 'tonka_bedroom', [wardrobe, bed]),
  '1F_茴香卧室': room('1F', '茴香卧室', 'fennel_bedroom', [wardrobe, bed]),
  '2F_走廊': room('2F', '走廊', 'upstairs'),
  '2F_书房': room('2F', '书房', 'study', [cover('bookcase', '书架侧后'), cover('desk', '书桌下')]),
  '2F_办公室': room('2F', '办公室', 'office', [container('file_cabinet', '立式文件柜'), cover('desk', '办公桌下')]),
  '2F_主角卧室': room('2F', '主角卧室', 'own', [wardrobe, bed]),
  '2F_没药卧室': room('2F', '没药卧室', 'myrrh_bedroom', [wardrobe, bed]),
}

export type RoomId = keyof typeof ROOMS
export const ROOM_IDS = Object.keys(ROOMS) as RoomId[]
export const OUTSIDE = '宅邸外围'
export type Location = RoomId | typeof OUTSIDE
export const FRONT = '1F_正门'
export const SECRET = '2F_小门'
export const WC_DOOR = '1F_厕所门'

export function isRoom(value: unknown): value is RoomId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(ROOMS, value)
}

type Edge = { id: string; a: RoomId; b: Location; kind: 'door' | 'open' | 'stairs' | 'secret' | 'front' }
const edge = (a: RoomId, b: Location, kind: Edge['kind'] = 'door', id: string = `${a}|${b}`): Edge => ({
  id, a, b, kind,
})

export const EDGES = [
  edge('B1_楼梯平台', 'B1_酒窖'),
  edge('B1_楼梯平台', 'B1_仓库'),
  edge('1F_门厅', 'B1_楼梯平台', 'stairs'),
  edge('1F_门厅', '2F_走廊', 'stairs'),
  edge('1F_门厅', '1F_西走廊', 'open'),
  edge('1F_门厅', '1F_东走廊', 'open'),
  edge('1F_门厅', '1F_浴室'),
  edge('1F_门厅', '1F_厕所', 'door', WC_DOOR),
  edge('1F_门厅', OUTSIDE, 'front', FRONT),
  edge('1F_西走廊', '1F_娱乐室'),
  edge('1F_西走廊', '1F_客厅'),
  edge('1F_东走廊', '1F_餐厅'),
  edge('1F_东走廊', '1F_厨房'),
  edge('1F_东走廊', '1F_零陵香卧室'),
  edge('1F_东走廊', '1F_茴香卧室'),
  edge('1F_餐厅', '1F_厨房'),
  edge('2F_走廊', '2F_书房'),
  edge('2F_走廊', '2F_办公室'),
  edge('2F_走廊', '2F_主角卧室'),
  edge('2F_走廊', '2F_没药卧室'),
  edge('2F_主角卧室', '2F_没药卧室', 'secret', SECRET),
]

export const DOOR_EDGES = EDGES.filter(({ kind }) => kind === 'door' || kind === 'secret' || kind === 'front')
export const EDGE_BY_ID = Object.fromEntries(EDGES.map(value => [value.id, value])) as Record<string, Edge>
export const edgesAt = (roomId: RoomId) => EDGES.filter(({ a, b }) => a === roomId || b === roomId)
export const otherSide = (link: Edge, origin: RoomId) => link.a === origin ? link.b : link.a
export const edgeTo = (from: RoomId, to: RoomId) => edgesAt(from).find(link => otherSide(link, from) === to)

function windowPair(a: RoomId, b: RoomId, side: '南' | '西' | '北' | '东') { return { a, b, side } }
export const WINDOWS = {
  W_S1: windowPair('2F_主角卧室', '1F_客厅', '南'),
  W_S2: windowPair('2F_没药卧室', '1F_零陵香卧室', '南'),
  W_S3: windowPair('2F_没药卧室', '1F_茴香卧室', '南'),
  W_S4: windowPair('1F_零陵香卧室', '1F_茴香卧室', '南'),
  W_W1: windowPair('2F_书房', '1F_娱乐室', '西'),
  W_W2: windowPair('2F_主角卧室', '1F_客厅', '西'),
  W_N1: windowPair('2F_书房', '1F_娱乐室', '北'),
  W_N2: windowPair('2F_办公室', '1F_餐厅', '北'),
  W_N3: windowPair('2F_办公室', '1F_厨房', '北'),
  W_N4: windowPair('1F_餐厅', '1F_厨房', '北'),
  W_E1: windowPair('2F_办公室', '1F_厨房', '东'),
}
export type WindowId = keyof typeof WINDOWS
export const WINDOW_IDS = Object.keys(WINDOWS) as WindowId[]
export function windowsAt(roomId: RoomId) {
  return WINDOW_IDS.filter(id => WINDOWS[id].a === roomId || WINDOWS[id].b === roomId)
}
export function windowTo(id: WindowId, from: RoomId) {
  const pair = WINDOWS[id]
  if (pair?.a === from) return pair.b
  if (pair?.b === from) return pair.a
  return null
}

export const CRATES = {
  没1: { name: '靠门边的紫藤丝带木箱', owner: 'myrrh' },
  没2: { name: '中排压着香囊的旧木箱', owner: 'myrrh' },
  没3: { name: '墙角烫金火漆印木箱', owner: 'myrrh' },
  茴1: { name: '左侧银线封口硬木箱', owner: 'fennel' },
  茴2: { name: '中央系着白绸带的箱子', owner: 'fennel' },
  茴3: { name: '货架深处冷香樟木箱', owner: 'fennel' },
  零1: { name: '靠窗的浅蓝缎带木箱', owner: 'tonka' },
  零2: { name: '货架下贴手写签的木箱', owner: 'tonka' },
  零3: { name: '里侧丁香色绳结木箱', owner: 'tonka' },
} as const
export type CrateId = keyof typeof CRATES
export const CRATE_IDS = Object.keys(CRATES) as CrateId[]

export function spotsAt(roomId: RoomId): Spot[] {
  const spots = ROOMS[roomId].spots
  return roomId === 'B1_仓库'
    ? [...spots, ...CRATE_IDS.map(id => container(id, CRATES[id].name))]
    : spots
}

export const COLLECTIBLES = {
  C_没药袜: { name: '没药 · 紫色长袜', owner: 'myrrh', kind: 'socks', room: '2F_没药卧室', art: 'collect_myrrh_socks.png' },
  C_茴香袜: { name: '茴香 · 丝袜', owner: 'fennel', kind: 'socks', room: '1F_茴香卧室', art: 'collect_fennel_socks.png' },
  C_零陵香袜: { name: '零陵香 · 浅丁香长袜', owner: 'tonka', kind: 'socks', room: '1F_零陵香卧室', art: 'collect_tonka_socks.png' },
  C_没药鞋: { name: '没药 · 尖头高跟鞋', owner: 'myrrh', kind: 'heels', room: 'B1_仓库', art: 'collect_myrrh_heels.png' },
  C_茴香鞋: { name: '茴香 · 透明高跟鞋', owner: 'fennel', kind: 'heels', room: 'B1_仓库', art: 'collect_fennel_heels.png' },
  C_零陵香鞋: { name: '零陵香 · 高跟鞋', owner: 'tonka', kind: 'heels', room: 'B1_仓库', art: 'collect_tonka_heels.png' },
} as const
export type CollectibleId = keyof typeof COLLECTIBLES
export const COLLECTIBLE_IDS = Object.keys(COLLECTIBLES) as CollectibleId[]

export const BEDROOMS: Record<HunterId, RoomId> = {
  myrrh: '2F_没药卧室', fennel: '1F_茴香卧室', tonka: '1F_零陵香卧室',
}

type ItemDetail = { name: string; owner: HunterId; kind: 'fixed' | 'clothing' | 'supply' | 'junk'; effect: string; art?: string }
export const ITEMS = {
  milktea: { name: '没药的特调热奶茶', owner: 'myrrh', kind: 'fixed', effect: '恢复 30 理智，本局理智上限降低 10', art: 'item_myrrh_milktea.png' },
  scarf: { name: '茴香的微潮丝巾', owner: 'fennel', kind: 'fixed', effect: '恢复 25 理智，炽热锁定在接下来五轮逐层消退', art: 'item_fennel_scarf.png' },
  insole: { name: '茴香的硅胶半码垫', owner: 'fennel', kind: 'fixed', effect: '拾取时理智减 5，丢在地上可绊停一位猎手', art: 'item_fennel_insole.png' },
  footcream: { name: '零陵香的冷香护足霜', owner: 'tonka', kind: 'fixed', effect: '三轮移动静音，零陵香仍能辨认香脚印' },
  heartk: { name: '带齿痕的红心 K', owner: 'tonka', kind: 'fixed', effect: '投掷后牵制零陵香的嗅觉两轮', art: 'item_tonka_heartk.png' },
  blacksilk: { name: '高弹力备用黑丝', owner: 'fennel', kind: 'fixed', effect: '加固厕所门锁，使它能抵挡两轮推门' },
  winesocks: { name: '红酒浸润旧丝袜', owner: 'myrrh', kind: 'fixed', effect: '挂回酒窖门口，拖住经过楼梯平台的猎手一轮', art: 'item_myrrh_winesocks.png' },
  ledger: { name: '观察手账', owner: 'myrrh', kind: 'fixed', effect: '理智减 15，查明暗门或一双鞋的位置' },
  coat_myrrh: { name: '没药的薄外套', owner: 'myrrh', kind: 'clothing', effect: '穿好可遮盖两轮气味，没药的诅咒持续至终局' },
  coat_fennel: { name: '茴香的工作外套', owner: 'fennel', kind: 'clothing', effect: '穿好可遮盖两轮气味' },
  coat_tonka: { name: '零陵香的淡紫外套', owner: 'tonka', kind: 'clothing', effect: '穿好可遮盖两轮气味' },
  lining_myrrh: { name: '没药的备用披肩', owner: 'myrrh', kind: 'clothing', effect: '穿好可遮盖两轮气味，没药的诅咒持续至终局' },
  candy_fennel: { name: '银纸安神糖', owner: 'fennel', kind: 'supply', effect: '恢复 25 理智' },
  candy_tonka: { name: '丁香糖片', owner: 'tonka', kind: 'supply', effect: '恢复 40 理智' },
  junk: { name: '翻出的日常杂物', owner: 'tonka', kind: 'junk', effect: '可丢出去引开注意' },
} as const satisfies Record<string, ItemDetail>

export type ItemId = keyof typeof ITEMS
export type BagItem = Exclude<ItemId, 'junk'> | `junk:${string}`
export type FixedItem = 'milktea' | 'scarf' | 'insole' | 'footcream' | 'heartk' | 'blacksilk' | 'winesocks' | 'ledger'
export function itemDetail(id: BagItem): ItemDetail {
  return ITEMS[id.startsWith('junk:') ? 'junk' : id as Exclude<ItemId, 'junk'>]
}
export const FIXED_ITEMS: Record<FixedItem, RoomId[]> = {
  milktea: ['1F_厨房'], scarf: ['1F_浴室'], insole: ['1F_客厅'], footcream: ['1F_餐厅'],
  heartk: ['1F_娱乐室'], blacksilk: ['1F_厕所'], winesocks: ['B1_酒窖'], ledger: ['2F_书房', '2F_办公室'],
}
export const FIXED_IDS = Object.keys(FIXED_ITEMS) as FixedItem[]
export const CLOTHING: Record<HunterId, BagItem> = { myrrh: 'coat_myrrh', fennel: 'coat_fennel', tonka: 'coat_tonka' }
