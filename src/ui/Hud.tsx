import { COLLECTIBLES, COLLECTIBLE_IDS, ROOMS, itemDetail, type BagItem, type CollectibleId } from '../game/world.ts'
import { BAG_SIZE, collected, itemName, turnNumber, type Action, type GameState } from '../game/model.ts'
import { budget, previewPlan } from '../game/player.ts'
import { actionLabel, mood, type Option } from '../game/options.ts'
import { Art, Icon } from './Art.tsx'

export function Meter({ label, value, kind }: { label: string; value: number; kind: 'aura' | 'shadow' }) {
  return <div className={`meter ${kind}`}>
    <span>{label}</span>
    <div className="meter-value">
      <span className="dots" aria-hidden="true">{[1, 2, 3].map(point => <i key={point} className={point <= value ? 'lit' : ''}/>)}</span>
      <strong>{value}<span>/3</span></strong>
    </div>
  </div>
}

export function Inventory({ state, onItem, onLoot, onAction }: {
  state: GameState
  onItem: (id: BagItem) => void
  onLoot: (id: CollectibleId) => void
  onAction: (option: Option) => void
}) {
  const carry = collected(state)
  const turn = turnNumber(state)
  const t = (until: number) => Math.max(0, until - turn + 1)
  const effects = [
    state.worn && `伪装 · ${itemName(state.worn)}`,
    t(state.maskUntil) > 0 && `气味遮盖 ${t(state.maskUntil)} 轮`,
    t(state.scarfUntil) > 0 && `丝巾余效 ${t(state.scarfUntil)} 轮`,
    t(state.creamUntil) > 0 && `静音 ${t(state.creamUntil)} 轮`,
    state.curse && '没药的诅咒',
  ].filter(Boolean)
  return <>
    <div className="section-header"><h2>状态</h2><span className="mood">{mood(state.sanity)}</span></div>
    <div className="sanity-meter">
      <div className="sanity-line"><span>理智</span><strong>{state.sanity}<small> / {state.sanityMax}</small></strong></div>
      <div className="sanity-bar" role="meter" aria-label="理智" aria-valuemin={0} aria-valuemax={state.sanityMax} aria-valuenow={state.sanity}>
        <div className="sanity-fill" style={{ width: `${state.sanity / state.sanityMax * 100}%` }}/>
        {[30, 50].map(n => <span className="sanity-tick" title={`理智 ${n}`} key={n} style={{ left: `${n / state.sanityMax * 100}%` }}/>)}
      </div>
    </div>
    <div className="meter-grid"><Meter label="炽热锁定" value={state.aura} kind="aura"/><Meter label="隐匿之影" value={state.charge} kind="shadow"/></div>
    {state.charge === 3 && <button className="button shade-button" onClick={() => onAction({ label: '开启隐匿之影', actions: [{ type: 'stealth' }] })}><Icon name="spark" size={15}/>开启隐匿之影</button>}
    {effects.length > 0 && <div className="effects">{effects.map(effect => <span key={String(effect)}>{effect}</span>)}
      {state.worn && <button className="inline-button" onClick={() => onAction({ label: '脱下伪装', actions: [{ type: 'undress' }] })}>脱下</button>}</div>}
    <section className="inventory-section">
      <header><h3>贴身收集</h3><span>{carry.length} / 6</span></header>
      <div className="collect-grid">
        {COLLECTIBLE_IDS.map(id => {
          const data = COLLECTIBLES[id]
          const ready = carry.includes(id)
          return <button key={id} className={`collect-slot ${data.owner} ${ready ? 'found' : ''}`} title={data.name}
            aria-label={`${data.name}${ready ? '，已收集' : '，未收集'}`} onClick={() => onLoot(id)}>
            <Art tone={data.owner} file={ready ? data.art : undefined} glyph={data.kind === 'socks' ? 'sock' : 'shoe'}/>
            <span>{data.name.split(' · ')[1]}</span>
          </button>
        })}
      </div>
    </section>
    <section className="inventory-section bag-section">
      <header><h3><Icon name="bag" size={15}/>随身背包</h3><span>{state.bag.length} / {BAG_SIZE}</span></header>
      <div className="bag-grid">
        {Array.from({ length: BAG_SIZE }, (_, i) => {
          const id = state.bag[i]
          return id ? <button className="bag-row" key={id} onClick={() => onItem(id)} title={itemDetail(id).effect}>
            <Art file={itemDetail(id).art} tone={itemDetail(id).owner} glyph="bag"/><span>{itemName(id)}</span><Icon name="arrow" size={14}/>
          </button> : <div className="bag-empty" key={i}><Icon name="bag" size={13}/><span>空置格位</span></div>
        })}
      </div>
    </section>
  </>
}

export function Queue({ state, actions, direct, onMode, onRemove, onRun }: {
  state: GameState; actions: Action[]; direct: boolean; onMode: () => void; onRemove: (index: number) => void; onRun: () => void
}) {
  const remaining = budget(actions)
  const last = previewPlan(state, actions, true)
  return <section className="queue-box">
    <header><h3>本轮行动预演</h3><button className="inline-button" onClick={onMode}>{direct ? '极简直出' : '战术预演'} <span aria-hidden="true">⇄</span></button></header>
    {!direct && <>
      <div className="queue-count"><span>主 {remaining.main}/2</span><span>移动 {remaining.move}/1</span><span>微 {remaining.micro}/1</span></div>
      <div className="queue-steps">
        {actions.length ? actions.map((action, i) => {
          const before = previewPlan(state, actions.slice(0, i), true)
          const label = actionLabel(before.ok ? before.preview : state, action)
          return <button className="queue-step" key={i} onClick={() => onRemove(i)} aria-label={`移除${label}`}>{label}<Icon name="x" size={13}/></button>
        }) : <p>从地图、房间或背包选动作。</p>}
      </div>
      {actions.length > 0 && last.ok && <small className="muted">预计停在{ROOMS[last.preview.room].name}</small>}
      <button className="button primary queue-run" disabled={!actions.length} onClick={onRun}>确认执行 <span>＋10 秒</span></button>
    </>}
  </section>
}
