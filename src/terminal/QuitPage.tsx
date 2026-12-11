import { useEffect, useRef, useState } from 'react'
import { Icon } from '../ui/Art.tsx'
import { Modal } from '../ui/Modal.tsx'
import { scene, type Library } from './dialogue.ts'
import {
  beginRescue, milestones, MIN_SMOKE_GAP, registerSmoke, rescueScene, saveQuitSettings, savings,
  setHistory, stopRescue, todayCount, type QuitState,
} from './quit.ts'
import { SceneCard } from './SceneCard.tsx'
import { countdown, DAY, deadline, duration, MINUTE, newId, streakTime } from './time.ts'

type Props = {
  state: QuitState
  library: Library
  now: number
  demo: boolean
  update: (change: (current: QuitState) => QuitState) => boolean
}

export function QuitPage({ state, library, now, demo, update }: Props) {
  const [panel, setPanel] = useState<'history' | 'settings'>()
  const [confirm, setConfirm] = useState<string>()
  const [history, setHistoryDate] = useState('')
  const [rescueMinutes, setRescueMinutes] = useState('')
  const [baseline, setBaseline] = useState('')
  const [packageSize, setPackageSize] = useState('')
  const [packagePrice, setPackagePrice] = useState('')
  const [openMilestone, setOpenMilestone] = useState('')
  const [metInterval, setMetInterval] = useState<number>()
  const previousInterval = useRef({ end: 0, at: now })
  const reveal = useRef<string | null>(null)
  const resultCard = useRef<HTMLElement>(null)
  const duty = library.duty
  const streak = state.anchor === null ? 0 : Math.max(0, now - state.anchor)
  const intervalEnds = state.anchor === null ? null : state.anchor + MIN_SMOKE_GAP
  const rescue = state.rescue
  const left = rescue ? Math.max(0, rescue.end - now) : state.settings.rescueMinutes * MINUTE
  const fraction = rescue ? left / (rescue.end - rescue.start) : 1
  const estimate = savings(state, now)
  const latest = state.records[state.records.length - 1]
  const revealed = latest?.draw && latest.scene.ending
  const readyScene = scene('craving.ready', duty, 'quit:craving:ready', { duration: duration(left) })
  const currentScene = state.anchor === null ? null : intervalEnds && now < intervalEnds
    ? scene('smoke.interval_active', duty, 'interval:' + state.anchor, {
      remaining: countdown(intervalEnds - now), nextEligibleAt: deadline(intervalEnds),
    })
    : metInterval === intervalEnds ? scene('smoke.interval_met', duty, 'interval:met:' + intervalEnds)
      : scene('quit.idle', duty, 'quit:idle:' + state.anchor, { streak: duration(streak) })
  useEffect(() => {
    const previous = previousInterval.current
    if (intervalEnds && previous.end === intervalEnds && previous.at < intervalEnds && now >= intervalEnds) {
      setMetInterval(intervalEnds)
    }
    previousInterval.current = { end: intervalEnds ?? 0, at: now }
  }, [intervalEnds, now])
  useEffect(() => {
    if (reveal.current && reveal.current === state.notice?.id && !confirm) {
      reveal.current = null
      resultCard.current?.scrollIntoView({ block: 'nearest' })
    }
  }, [confirm, state.notice?.id])

  function settings() {
    setRescueMinutes(String(state.settings.rescueMinutes))
    setBaseline(state.settings.estimate ? String(state.settings.estimate.daily) : '')
    setPackageSize(String(state.settings.estimate?.packSize ?? 20))
    setPackagePrice(state.settings.estimate ? String(state.settings.estimate.price) : '')
    setPanel('settings')
  }

  return <main className="terminal-pane">
    <header className="terminal-page-heading">
      <div><h2>戒烟终端</h2><p>连续时长、吸烟间隔和烟瘾急救</p></div>
      <button className="terminal-button" onClick={settings}><Icon name="more" size={17}/>戒烟设置</button>
    </header>
    <div className="terminal-columns terminal-quit-columns">
      <div className="terminal-stack terminal-quit-metrics">
        <section className="terminal-card terminal-streak">
          <div className="terminal-card-heading">
            <span className="terminal-tile quiet"><Icon name="spark" size={22}/></span>
            <div><h3>连续未抽烟</h3><p>{state.anchor === null ? '从最近一支开始计时' : '起点 ' + deadline(state.anchor)}</p></div>
          </div>
          <div className="terminal-streak-clock terminal-number">{state.anchor === null ? '—' : streakTime(streak)}</div>
          {state.anchor === null && <button className="terminal-button" onClick={() => setPanel('history')}>设置上一次吸烟时间</button>}
          <div className="terminal-stat-grid">
            <div><span>今日已登记</span><strong>{todayCount(state, now)} <small>支</small></strong></div>
            <div><span>估算少抽</span><strong>{estimate ? estimate.avoided : '—'} <small>支</small></strong></div>
            <div><span>估算节省</span><strong>{estimate ? '¥' + estimate.amount.toFixed(2) : '—'}</strong></div>
          </div>
        </section>
        <section className="terminal-card terminal-interval">
          <div className="terminal-card-heading">
            <div><h3>两支烟的间隔</h3><p>{intervalEnds === null ? '登记第一支后开始' : now < intervalEnds ? '达标时间 ' + deadline(intervalEnds) : '已满 30 分钟'}</p></div>
            <strong className="terminal-number">{intervalEnds === null ? '—' : countdown(intervalEnds - now)}</strong>
          </div>
          {currentScene && <SceneCard value={currentScene} library={library} dense/>}
        </section>
        <section className="terminal-card terminal-milestones">
          <div className="terminal-card-heading"><div><h3>连续时长里程碑</h3><p>按完整经过的时长解锁</p></div></div>
          {milestones.map(event => {
            const target = (event.days ?? 1) * DAY
            const achievement = state.milestones[event.key]
            return <div className="terminal-milestone" key={event.key}>
              <div><span>{event.days} 天</span>
                {achievement ? <button className="terminal-button compact" onClick={() =>
                  setOpenMilestone(openMilestone === event.key ? '' : event.key)}>{openMilestone === event.key ? '收起' : '回看演出'}</button>
                : <small>还需 {duration(target - streak)}</small>}</div>
              {!achievement && <progress value={Math.min(streak, target)} max={target} aria-label={'连续 ' + event.days + ' 天的进度'}/>}
              {achievement && openMilestone === event.key && <SceneCard value={achievement} library={library} dense/>}
            </div>
          })}
        </section>
      </div>
      <div className="terminal-stack">
        <section className="terminal-card terminal-rescue">
          <div className="terminal-card-heading">
            <div><h3>烟瘾急救</h3><p>{rescue ? '进行中' : '随时可以开始'}</p></div>
            <span className="terminal-victories">已撑过 <strong>{state.wins.length}</strong> 次</span>
          </div>
          <div className="terminal-rescue-ring" style={{ background: 'conic-gradient(#e35982 ' + fraction * 360 + 'deg, #ffffff14 0deg)' }}>
            <div><strong className="terminal-number">{countdown(left)}</strong><span>{rescue ? '本轮剩余' : '本轮时长'}</span></div>
          </div>
          <SceneCard value={rescue ? rescueScene(rescue, now) : readyScene} library={library} dense/>
          <div className="terminal-rescue-actions">
            {rescue
              ? <button className="terminal-button" onClick={() => update(current => stopRescue(current, Date.now(), duty))}>结束本次急救</button>
              : <button className="terminal-button rescue" onClick={() => {
                const id = newId()
                update(current => beginRescue(current, id, Date.now(), duty))
              }}>我想抽烟了</button>}
            <button className="terminal-button" onClick={() => setConfirm(newId())}>我抽烟了</button>
          </div>
        </section>
        {state.notice && <section ref={resultCard} className="terminal-card terminal-result" aria-live="polite">
          <div className="terminal-card-heading"><div><h3>{state.notice.id === latest?.id ? '登记结果' : '最近动态'}</h3>
            {state.notice.id === latest?.id && <p>{deadline(latest.at)} · 已登记一支</p>}</div></div>
          {state.notice.id === latest?.id && latest.draw?.status === 'pending' && <p className="terminal-feedback" role="status">登记已保存，正在确认抽签结果。</p>}
          {state.notice.id === latest?.id && revealed && demo && <p className="terminal-muted">外部应用锁为演示。</p>}
          <SceneCard value={state.notice} library={library} dense/>
        </section>}
      </div>
    </div>
    {confirm && <Modal title="登记一支烟" onClose={() => setConfirm(undefined)} className="terminal-modal">
      <div className="terminal-panel-flow">
        <p>确认已实际抽了一支烟？登记后，连续时长和两支烟间隔会从本次重新计算。</p>
        <button className="terminal-button rescue" onClick={() => {
          if (update(current => registerSmoke(current, confirm, Date.now(), duty))) {
            reveal.current = confirm
            setConfirm(undefined)
          }
        }}>确认登记</button>
      </div>
    </Modal>}
    {panel === 'history' && <Modal title="设置上一次吸烟时间" onClose={() => setPanel(undefined)} className="terminal-modal">
      <form className="terminal-panel-flow" onSubmit={event => {
        event.preventDefault()
        if (update(current => setHistory(current, new Date(history).getTime(), Date.now(), duty))) setPanel(undefined)
      }}>
        <label>上一次吸烟时间<input type="datetime-local" required value={history}
          onChange={event => setHistoryDate(event.target.value)}/></label>
        <button className="terminal-button primary">开始计时</button>
      </form>
    </Modal>}
    {panel === 'settings' && <Modal title="戒烟设置" onClose={() => setPanel(undefined)} className="terminal-modal">
      <form className="terminal-panel-flow" onSubmit={event => {
        event.preventDefault()
        const estimate = baseline === '' || packagePrice === '' ? null : {
          daily: Number(baseline), packSize: Number(packageSize), price: Number(packagePrice),
        }
        if (update(current => saveQuitSettings(current, Number(rescueMinutes), estimate))) setPanel(undefined)
      }}>
        <label>急救时长（分钟）<input type="number" min={1} max={120} required value={rescueMinutes}
          onChange={event => setRescueMinutes(event.target.value)}/></label>
        <h3>节省估算</h3>
        <div className="terminal-field-grid">
          <label>日均支数<input type="number" min={0} max={200} step=".1" value={baseline}
            onChange={event => setBaseline(event.target.value)}/></label>
          <label>每包支数<input type="number" min={1} max={200} value={packageSize} required
            onChange={event => setPackageSize(event.target.value)}/></label>
          <label>每包价格（元）<input type="number" min={0} max={10000} step=".01" value={packagePrice}
            onChange={event => setPackagePrice(event.target.value)}/></label>
        </div>
        <button className="terminal-button primary">保存设置</button>
      </form>
    </Modal>}
  </main>
}
