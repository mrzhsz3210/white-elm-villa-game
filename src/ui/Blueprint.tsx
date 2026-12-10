import { useId } from 'react'
import {
  EDGES, FLOOR_NAMES, FLOORS, FRONT, OUTSIDE, ROOMS, ROOM_IDS, SECRET, WINDOW_IDS, WINDOWS,
  edgesAt, isRoom, otherSide, windowTo, type Floor, type RoomId, type WindowId,
} from '../game/world.ts'
import { type GameState } from '../game/model.ts'
import { actionLabel, exits, option, signalsForFloor, type Option } from '../game/options.ts'
import { ART_ROOT, PORTRAITS } from '../presentation_map.ts'
import { Icon } from './Art.tsx'

type Rect = [x: number, y: number, width: number, height: number]
const PLAN: Record<RoomId, Rect> = {
  B1_楼梯平台: [137, 36, 146, 71], B1_酒窖: [29, 158, 170, 101], B1_仓库: [221, 158, 170, 101],
  '1F_娱乐室': [25, 34, 92, 70], '1F_浴室': [134, 34, 58, 70], '1F_厕所': [199, 34, 62, 70],
  '1F_餐厅': [274, 34, 60, 70], '1F_厨房': [341, 34, 55, 70],
  '1F_西走廊': [25, 126, 92, 51], '1F_门厅': [134, 126, 118, 51], '1F_东走廊': [265, 126, 131, 51],
  '1F_客厅': [25, 201, 92, 65], '1F_零陵香卧室': [274, 201, 60, 65], '1F_茴香卧室': [341, 201, 55, 65],
  '2F_书房': [25, 34, 105, 92], '2F_走廊': [139, 49, 142, 77], '2F_办公室': [290, 34, 106, 92],
  '2F_主角卧室': [25, 153, 185, 113], '2F_没药卧室': [210, 153, 186, 113],
}
const PORTS: Record<string, [number, number, number, number]> = {
  'B1_楼梯平台|B1_酒窖': [157, 107, 157, 158],
  'B1_楼梯平台|B1_仓库': [260, 107, 260, 158],
  '1F_门厅|1F_浴室': [160, 104, 160, 126],
  '1F_厕所门': [227, 104, 227, 126],
  '1F_西走廊|1F_娱乐室': [71, 104, 71, 126],
  '1F_西走廊|1F_客厅': [71, 177, 71, 201],
  '1F_东走廊|1F_餐厅': [302, 104, 302, 126],
  '1F_东走廊|1F_厨房': [368, 104, 368, 126],
  '1F_东走廊|1F_零陵香卧室': [303, 177, 303, 201],
  '1F_东走廊|1F_茴香卧室': [367, 177, 367, 201],
  '1F_餐厅|1F_厨房': [334, 68, 341, 68],
  '2F_走廊|2F_书房': [130, 82, 139, 82],
  '2F_走廊|2F_办公室': [281, 82, 290, 82],
  '2F_走廊|2F_主角卧室': [181, 126, 181, 153],
  '2F_走廊|2F_没药卧室': [240, 126, 240, 153],
  '2F_小门': [205, 207, 215, 207],
  '1F_正门': [192, 177, 192, 228],
}

const activate = (action?: () => void) => action ? {
  role: 'button',
  tabIndex: 0,
  onClick: action,
  onKeyDown: (event: React.KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      action()
    }
  },
} : {}

function windowLine(id: WindowId, room: RoomId) {
  const [x, y, w, h] = PLAN[room]
  const side = WINDOWS[id].side
  const peers = WINDOW_IDS.filter(key => WINDOWS[key].side === side && windowTo(key, room))
  const i = peers.indexOf(id)
  const horizontal = side === '南' || side === '北'
  const start = (horizontal ? x : y) + (horizontal ? w : h) * (i + 1) / (peers.length + 1)
  const edge = horizontal ? (side === '南' ? y + h : y) : (side === '西' ? x : x + w)
  const len = peers.length > 1 ? 6 : 10
  return horizontal ? [start - len, edge, start + len, edge] : [edge, start - len, edge, start + len]
}

export function Blueprint({ state, current, floor, onFloor, onAction, onRoom }: {
  state: GameState
  current: GameState
  floor: Floor
  onFloor: (value: Floor) => void
  onAction: (value: Option) => void
  onRoom: () => void
}) {
  const uid = useId().replace(/[^\w-]/g, '')
  const nodes = ROOM_IDS.filter(id => ROOMS[id].floor === floor)
  const routes = exits(current)
  const local = edgesAt(current.room)
  const signals = signalsForFloor(state, floor)
  const doorLinks = EDGES.filter(edge => ROOMS[edge.a].floor === floor && (edge.b === OUTSIDE || ROOMS[edge.b].floor === floor))
  const roomAction = (id: RoomId) => {
    const link = local.find(edge => otherSide(edge, current.room) === id)
    if (!link || link.kind === 'front' || (link.kind === 'secret' && !current.secret)) return undefined
    return routes.find(choice => choice.actions.some(a => a.type === 'move' && a.room === id))
  }
  return <>
    <div className="section-header plan-title">
      <h2><Icon name="map"/>宅邸平面图</h2>
      <nav className="floor-tabs" aria-label="切换楼层">
        {FLOORS.map(value => <button key={value} className={floor === value ? 'active' : ''} aria-pressed={floor === value} onClick={() => onFloor(value)}>{value}</button>)}
      </nav>
    </div>
    <div className="blueprint-shell">
      <svg className="blueprint" viewBox="0 0 422 302" aria-label={`${FLOOR_NAMES[floor]}平面图`}>
        <defs>
          <pattern id={`${uid}-grid`} width="15" height="15" patternUnits="userSpaceOnUse"><path d="M 15 0 L 0 0 0 15" fill="none" stroke="#5a405a" strokeWidth=".55" opacity=".4"/></pattern>
          <pattern id={`${uid}-stairs`} width="4" height="3" patternUnits="userSpaceOnUse"><path d="M0 0H4" stroke="#cfb0cd" opacity=".7"/></pattern>
        </defs>
        <rect width="422" height="302" fill={`url(#${uid}-grid)`}/>
        <text className="north" x="390" y="287">↑ 北</text>
        <text className="plan-foot" x="26" y="287">{FLOOR_NAMES[floor]} · {floor}</text>
        {doorLinks.filter(edge => edge.kind === 'open').map(edge => {
          const [x, y, w, h] = PLAN[edge.a]
          const [tx, , tw] = PLAN[edge.b as RoomId]
          const left = tx < x
          return <line key={edge.id} x1={left ? tx + tw : x + w} x2={left ? x : tx} y1={y + h / 2} y2={y + h / 2} className="passage"/>
        })}
        {nodes.map(id => {
          const [x, y, w, h] = PLAN[id]
          const action = roomAction(id)
          const selected = current.room === id
          const start = state.room === id && !selected
          const hasScent = signals.some(s => s.room === id && s.kind === 'scent')
          const hasSound = signals.some(s => s.room === id && s.kind === 'sound')
          const sightings = state.sightings.filter(sight => sight.room === id)
          const isStairs = id === '1F_门厅' || id === '2F_走廊' || id === 'B1_楼梯平台'
          return <g className={`plan-room ${selected ? 'selected' : ''} ${action ? 'reachable' : ''} ${start ? 'starting' : ''}`}
            key={id} aria-label={ROOMS[id].name} {...activate(selected ? onRoom : action ? () => onAction(action) : undefined)}>
            <rect x={x} y={y} width={w} height={h} rx={id.startsWith('2F_') && id.includes('卧室') ? 0 : 2}/>
            <path className="plan-corners" d={`M${x + 7} ${y + 2}h-5v5m${w - 4} -5h-5m5 0v5 M${x + 2} ${y + h - 7}v5h5m${w - 9} -5v5h-5`}/>
            <text x={x + w / 2} y={y + h / 2 + (isStairs ? 0 : 4)} textAnchor="middle">{ROOMS[id].name}</text>
            {isStairs && <rect className="stairs-hint" x={x + w / 2 - 11} y={y + h / 2 + 7} width="22" height="8" fill={`url(#${uid}-stairs)`}/>}
            {selected && <circle className="player-dot" cx={x + 8} cy={y + 9} r="3.5"/>}
            {(hasScent || hasSound) && <g className={`ripple ${hasScent ? 'scent' : ''}`} transform={`translate(${x + w - 11} ${y + h - 11})`}>
              <circle r="7"/><circle r="4"/><circle className="pin" r="1.35"/>
            </g>}
            {sightings.map(({ hunter }, i) => <g className={`sighting ${hunter}`} key={hunter} transform={`translate(${x + w - 11 - i * 21} ${y + 11})`}>
              <defs><clipPath id={`${uid}-${hunter}`}><circle r="9"/></clipPath></defs>
              <circle r="9"/><image href={ART_ROOT + PORTRAITS[hunter]} x="-9" y="-10" width="18" height="27" clipPath={`url(#${uid}-${hunter})`}/>
            </g>)}
          </g>
        })}
        {doorLinks.filter(link => PORTS[link.id] && (link.id !== SECRET || state.secret || current.secret)).map(link => {
          const [x1, y1, x2, y2] = PORTS[link.id]
          const x = (x1 + x2) / 2
          const y = (y1 + y2) / 2
          const door = current.doors[link.id]
          const here = local.some(edge => edge.id === link.id)
          const toggle = { type: 'door', edge: link.id } as const
          const front = exits(current, false).find(choice => choice.actions[0].type === 'front')
          const operable = here && !current.hide && !door.broken && (door.lock === 0 || current.room === '1F_厕所')
          const click = link.id === FRONT ? (front ? () => onAction(front) : undefined)
            : operable ? () => onAction(option(actionLabel(current, toggle), toggle)) : undefined
          const verticalConnection = x1 === x2
          return <g className={`map-door ${link.kind} ${door.visibleOpen ? 'open' : ''}`} key={link.id} {...activate(click)}
            aria-label={link.id === FRONT ? '正门' : link.id === SECRET ? '东墙暗门' : `门：${ROOMS[link.a].name}与${ROOMS[link.b as RoomId].name}`}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} className="connector"/>
            <g transform={`translate(${x} ${y}) rotate(${verticalConnection ? 0 : 90})`}>
              <circle r="10" className="door-hit"/>
              {door.visibleOpen ? <path className="door-stroke" d="M-7 3H7M-7 3l10-9M3-6A13 13 0 0 1 7 3"/>
                : <path className="door-stroke" d="M-7 0H7"/>}
            </g>
            {door.visibleLock > 0 && <g transform={`translate(${x} ${y})`} className="lock-mark">
              <rect x="-4" y="-1" width="8" height="6" rx="1"/><path d="M-2-1v-3a2 2 0 0 1 4 0v3"/>
              {door.visibleLock === 2 && <path d="m-5 5 10-7m-9 9 10-7"/>}
            </g>}
            {link.id === FRONT && <text x={x} y={y + 24} textAnchor="middle">正门</text>}
          </g>
        })}
        {nodes.flatMap(room => WINDOW_IDS.flatMap(id => {
          const to = windowTo(id, room)
          if (!to) return []
          const [x1, y1, x2, y2] = windowLine(id, room)
          const choice = current.room === room ? routes.find(value => value.actions.some(a => a.type === 'window' && a.id === id)) : undefined
          return [<g className={`map-window ${state.windows[id] ? 'opened' : ''}`} key={room + id}
            {...activate(choice ? () => onAction(choice) : undefined)}
            aria-label={`${ROOMS[room].name}${WINDOWS[id].side}窗，通${ROOMS[to].name}`}>
            <title>{`${WINDOWS[id].side}窗 · ${FLOOR_NAMES[ROOMS[to].floor]}${ROOMS[to].name}`}</title>
            <line x1={x1} y1={y1} x2={x2} y2={y2} className="window-touch"/>
            <line x1={x1} y1={y1} x2={x2} y2={y2} className="window-mark"/>
          </g>]
        }))}
      </svg>
    </div>
    <div className="plan-legend"><span><i className="pink-key"/>当前位置</span><span><i className="scent-key"/>声响、气味</span><span><i className="window-key"/>外墙窗格</span></div>
    <div className="map-clues">
      <h3>已知线索</h3>
      {floor === '2F' && current.secret && <p>主角卧室与没药卧室之间的东墙暗门已发现。</p>}
      {floor === '2F' && !current.secret && current.room === '2F_主角卧室' && <p>主角卧室东墙有一道细缝。</p>}
      {signals.map((signal, i) => <p key={i}>{signal.text}</p>)}
      {!signals.length && !(floor === '2F' && (current.secret || current.room === '2F_主角卧室')) && <p className="muted">这一层暂无线索。</p>}
    </div>
  </>
}
