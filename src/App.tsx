import { useEffect, useMemo, useRef, useState } from 'react'
import {
  COLLECTIBLES, CRATES, CRATE_IDS, FLOOR_NAMES, ROOM_IDS, ROOMS, WINDOWS, itemDetail,
  type BagItem, type CollectibleId, type CrateId, type Floor,
} from './game/world.ts'
import {
  createGame, itemName, TURNS_TO_DAWN, TURN_SECONDS, type Action, type GameState, type Mode, type Spawn,
} from './game/model.ts'
import { previewPlan } from './game/player.ts'
import { runTurn, surrender } from './game/turn.ts'
import { ENDS } from './game/mechanics.ts'
import { readLocal, saveLocally } from './game/saves.ts'
import {
  MODE_NAMES, SPAWN_NAMES, adjacentDoorOptions, bagOptions, branchOption, crateOptions, exits, needsBagChoice,
  option, quickActions, roomOptions, timeLabel, type Option,
} from './game/options.ts'
import { indexStory, loadStory, matchStory, storyText, type Choice, type Reading, type Story } from './story.ts'
import { Art, Icon } from './ui/Art.tsx'
import { Modal } from './ui/Modal.tsx'
import { Blueprint } from './ui/Blueprint.tsx'
import { Brand, EndingScreen, LobbyArt, openingMatches, SceneFeed, StoryCards, TitleLogo } from './ui/StoryPane.tsx'
import { Inventory, Queue } from './ui/Hud.tsx'
import { Snapshots } from './ui/Snapshots.tsx'
import { GameAudio, readSoundSetting, saveSoundSetting } from './audio.ts'
import { effectsFor, heartbeatFor } from './audio-cues.ts'

type Screen = 'home' | 'select' | 'opening' | 'play'
type Dialog = { kind: 'map' | 'room' | 'save' | 'pause' | 'review' | 'tutorial' }
  | { kind: 'crates'; next?: string }
  | { kind: 'item'; id: BagItem }
  | { kind: 'loot'; id: CollectibleId }
  | { kind: 'replace'; value: Option; next?: string }
  | { kind: 'confirm'; title: string; message: string; run: () => void }

function localGame() {
  try { return { state: readLocal(), error: '' } }
  catch (err) { return { state: null, error: err instanceof Error ? err.message : '本机存档暂时无法读取。' } }
}

const choiceList = (choices: Option[], onPick: (value: Option) => void) => <div className="choice-list">
  {choices.map((choice, i) => <button className="choice-row" key={i} onClick={() => onPick(choice)}>
    <span>{choice.label}{choice.detail && <small>{choice.detail}</small>}</span><Icon name="arrow" size={16}/>
  </button>)}
</div>

function restoreReading(): Reading {
  try { return localStorage.getItem('white-elm.reading') === 'concise' ? 'concise' : 'immersive' }
  catch { return 'immersive' }
}

export default function App({ active = true, onEnding }: { active?: boolean; onEnding?: (gameId: string, title: string) => void }) {
  const [initial] = useState(localGame)
  const [state, setState] = useState<GameState | null>(initial.state)
  const [screen, setScreen] = useState<Screen>('home')
  const [mode, setMode] = useState<Mode>('dawn')
  const [reading, setReading] = useState<Reading>(restoreReading)
  const [soundOn, setSoundOn] = useState(readSoundSetting)
  const [audio] = useState(() => new GameAudio(soundOn))
  const [direct, setDirect] = useState(false)
  const [story, setStory] = useState<Story>()
  const [storyFault, setStoryFault] = useState('')
  const [floor, setFloor] = useState<Floor>(initial.state ? ROOMS[initial.state.room].floor : '2F')
  const [queue, setQueue] = useState<Action[]>([])
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [toast, setToast] = useState('')
  const [storageFault, setStorageFault] = useState(initial.error)
  const [openingNext, setOpeningNext] = useState<string>()
  const [nextEntry, setNextEntry] = useState<string>()
  const [preferredEntry, setPreferredEntry] = useState<string>()
  const [endingTab, setEndingTab] = useState<'result' | 'truth' | 'photo' | 'intense' | 'later'>('result')
  const [crate, setCrate] = useState<CrateId>('没1')
  const index = useMemo(() => indexStory(story), [story])
  const announcedEnding = useRef<string | undefined>(undefined)
  const ending = state?.ending
  const gameId = state?.gameId

  useEffect(() => {
    if (!active || screen !== 'play' || !ending || !gameId || !onEnding || announcedEnding.current === gameId) return
    announcedEnding.current = gameId
    onEnding(gameId, ending.photo ? '闪光灯下的留影' : ENDS[ending.id].title)
  }, [active, screen, ending, gameId, onEnding])

  useEffect(() => {
    if (!active) return
    const interactive = (target: EventTarget | null) => target instanceof Element
      ? target.closest('button:not(:disabled), [role="button"], summary')
      : null
    const click = (event: MouseEvent) => {
      if (!event.isTrusted) return
      if (event.target instanceof Element && event.target.closest('.terminal-navigation')) return
      const control = interactive(event.target)
      if (control && !control.hasAttribute('data-sound-switch')) audio.click()
      else audio.unlock()
    }
    const keydown = (event: KeyboardEvent) => {
      if (!event.isTrusted || event.repeat) return
      const control = interactive(event.target)
      if (control?.matches('[role="button"]:not(button)') && (event.key === 'Enter' || event.key === ' ')) audio.click()
      else audio.unlock()
    }
    const visibility = () => audio.visibilityChanged()
    document.addEventListener('click', click, true)
    document.addEventListener('keydown', keydown, true)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      document.removeEventListener('click', click, true)
      document.removeEventListener('keydown', keydown, true)
      document.removeEventListener('visibilitychange', visibility)
      audio.dispose()
    }
  }, [audio, active])

  const frozen = dialog?.kind === 'pause' || dialog?.kind === 'save' || dialog?.kind === 'tutorial'
  useEffect(() => {
    audio.setPulse(active && state && screen === 'play' && !state.ending && !frozen ? heartbeatFor(state) : null)
    if (!active || frozen || screen === 'home') audio.stopTurn()
  }, [audio, state, screen, frozen, active])

  useEffect(() => {
    const controller = new AbortController()
    loadStory(controller.signal).then(setStory).catch(error => {
      if (!controller.signal.aborted) setStoryFault(error instanceof Error ? error.message : String(error))
    })
    return () => controller.abort()
  }, [])
  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 4200)
    return () => window.clearTimeout(timer)
  }, [toast])

  const preview = useMemo(() => {
    if (!state || state.ending) return state
    const trial = previewPlan(state, queue, true)
    return trial.ok ? trial.preview : state
  }, [state, queue])

  function save(next: GameState) {
    setState(next)
    try { saveLocally(next); setStorageFault('') }
    catch { setStorageFault('本机自动存档未能写入。当前进度仍可导出。') }
  }

  function newGame(spawn: Spawn, next?: string) {
    const start = () => {
      const game = createGame(mode, spawn)
      save(game)
      setQueue([])
      setNextEntry(undefined)
      setPreferredEntry(undefined)
      setFloor(ROOMS[game.room].floor)
      setOpeningNext(next)
      setScreen('opening')
      setDialog(null)
      setEndingTab('result')
    }
    if (state && !state.ending) setDialog({
      kind: 'confirm', title: '开始新一局', message: '确认后，新一局会成为本机的自动存档。', run: start,
    })
    else start()
  }

  function execute(plan: Action[], next?: string) {
    if (!state) return
    const result = runTurn(state, plan)
    if (!result.ok) { setToast(result.message); return }
    audio.playTurn(effectsFor(result.state.events.slice(state.events.length)))
    save(result.state)
    setPreferredEntry(next)
    setNextEntry(undefined)
    setQueue([])
    setFloor(ROOMS[result.state.room].floor)
    setDialog(null)
    setEndingTab('result')
  }

  function select(value: Option, next?: string, confirmed = false, bagDecision = false) {
    if (!state || !preview || state.ending) return
    const base = direct ? state : preview
    if (value.confirm && !confirmed) {
      setDialog({ kind: 'confirm', title: value.label, message: value.confirm, run: () => select(value, next, true, bagDecision) })
      return
    }
    if (!bagDecision && needsBagChoice(base, value)) {
      setDialog({ kind: 'replace', value, next })
      return
    }
    const plan = direct ? value.actions : [...queue, ...value.actions]
    const check = previewPlan(state, plan, true)
    if (!check.ok) { setToast(check.message); return }
    if (direct) execute(plan, next)
    else {
      setQueue(plan)
      if (next) setNextEntry(next)
      setFloor(ROOMS[check.preview.room].floor)
      setDialog(null)
    }
  }

  function removeStep(i: number) {
    if (!state) return
    const intended = queue.filter((_, index) => i !== index)
    const kept: Action[] = []
    for (const action of intended) {
      if (!previewPlan(state, [...kept, action], true).ok) break
      kept.push(action)
    }
    if (kept.length < intended.length) setToast('依赖这一步的后续动作也已移除。')
    setQueue(kept)
    setNextEntry(undefined)
  }

  function toggleReading() {
    const next = reading === 'immersive' ? 'concise' : 'immersive'
    setReading(next)
    try { localStorage.setItem('white-elm.reading', next) }
    catch { /* The preference still applies to this window. */ }
  }

  function toggleSound() {
    const next = !soundOn
    audio.setEnabled(next)
    if (next) audio.click()
    setSoundOn(next)
    saveSoundSetting(next)
  }

  function toggleDirect() {
    setDirect(!direct)
    setQueue([])
    setNextEntry(undefined)
    if (queue.length) setToast('已切换操作方式，本轮预演队列已清空。')
  }

  function acceptImport(game: GameState) {
    save(game)
    setQueue([])
    setNextEntry(undefined)
    setPreferredEntry(undefined)
    setFloor(ROOMS[game.room].floor)
    setDialog(null)
    setScreen('play')
    setEndingTab('result')
    setToast('快照已恢复。')
  }

  function handleStoryChoice(choice: Choice) {
    if (!preview) return
    if (choice.action_id === 'action.search_crates' && preview.room === 'B1_仓库' && !preview.hide) {
      setDialog({ kind: 'crates', next: choice.next_entry_id })
      return
    }
    const action = branchOption(preview, choice.action_id)
    if (action) select(action, choice.next_entry_id)
    else setToast('当前状态下无法执行这个选项。')
  }

  const quick = state && preview && !state.ending ? quickActions(preview) : []
  useEffect(() => {
    if (!active) return
    const keydown = (event: KeyboardEvent) => {
      if (screen !== 'play' || dialog || event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
        (event.target instanceof HTMLElement && event.target.closest('textarea,input,select,button,[role="button"]'))) return
      const action = /^[1-3]$/.test(event.key) && quick[Number(event.key) - 1]
      if (action) { event.preventDefault(); select(action) }
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  })

  function toMenu() {
    setDialog(null)
    setScreen('home')
    setQueue([])
    setNextEntry(undefined)
  }

  function openSurrender() {
    if (!state) return
    setDialog({
      kind: 'confirm', title: '主动投降', message: '主动现身会立即结束本局。',
      run: () => { save(surrender(state)); setQueue([]); setEndingTab('result'); setDialog(null) },
    })
  }

  const resume = () => {
    if (!state) return
    setFloor(ROOMS[state.room].floor)
    setScreen('play')
  }
  const lobbyEvent = { turn: 0, id: 'game.lobby_opened', visibility: 'player' as const, text: '', facts: {} }
  const startEvent = { ...lobbyEvent, id: 'game.spawn_selection_opened', facts: { mode } }
  const spawnContent = matchStory(index, startEvent, 'player').find(({ entry }) => entry.kind === 'branch')
  const authoredSpawns = Object.values(spawnContent?.entry.choices ?? {})

  function renderDialog() {
    if (!active || !dialog) return null
    const close = () => setDialog(null)
    if (dialog.kind === 'save') return <Modal title="对局存档" onClose={close}><Snapshots game={state} onImport={acceptImport}/></Modal>
    if (dialog.kind === 'confirm') return <Modal title={dialog.title} onClose={close}>
      <p className="dialog-copy">{dialog.message}</p><div className="button-row">
        <button className="button primary" onClick={() => { close(); dialog.run() }}>确认</button>
        <button className="button" onClick={close}>返回</button>
      </div>
    </Modal>
    if (dialog.kind === 'tutorial') return <Modal title="游戏教程" onClose={close}>
      <ol className="tutorial-steps">
        <li><strong>选一个目标</strong><p>黎明破局要撑过 20 轮，或集齐六件收集品后从正门脱身。无尽黑夜则尽量活得更久。</p></li>
        <li><strong>先看地图，再行动</strong><p>在地图上查看相邻房间。战术预演每轮可排两个主动作和一个微动作，其中移动最多一次，确认后推进十秒。极简直出点选即结算。</p></li>
        <li><strong>看边缘提示</strong><p>紫色表示猎手动静接近，红色表示刚损失理智或理智偏低，玫粉色表示茴香的炽热锁定。锁定到三层就会被抓住。</p></li>
        <li><strong>第一次可以这样走</strong><p>选「卧室惊醒」，点「调查东墙细缝」再确认执行。看到危险时，可以尝试躲进衣柜或翻窗换楼层。</p></li>
      </ol>
    </Modal>
    if (!state || !preview) return null
    if (dialog.kind === 'pause') return <Modal title="对局暂停" onClose={close}>
      <div className="choice-list pause-list">
        <button className="choice-row" onClick={close}>继续行动<Icon name="arrow"/></button>
        <button className="choice-row" onClick={() => setDialog({ kind: 'tutorial' })}>游戏教程<Icon name="map"/></button>
        <button className="choice-row" data-sound-switch onClick={toggleSound} aria-label="音效" aria-pressed={soundOn}>
          <span>音效<small>{soundOn ? '已开启' : '已关闭'}</small></span><Icon name={soundOn ? 'volume' : 'mute'}/>
        </button>
        <button className="choice-row" onClick={() => setDialog({ kind: 'save' })}>导入或导出存档<Icon name="archive"/></button>
        <button className="choice-row" onClick={toMenu}>返回开局<Icon name="arrow"/></button>
        <button className="choice-row danger" onClick={openSurrender}>主动投降<Icon name="door"/></button>
      </div>
    </Modal>
    if (dialog.kind === 'map') return <Modal title="宅邸地图" onClose={close} className="map-modal">
      <Blueprint state={state} current={preview} floor={floor} onFloor={setFloor} onAction={select}
        onRoom={() => setDialog({ kind: 'room' })}/>
    </Modal>
    if (dialog.kind === 'review') {
      const publicLog = state.events.filter(event => event.turn === state.completed && event.visibility === 'player')
      return <Modal title="本轮公开复盘" onClose={close}>
        <ul className="review-list">{publicLog.map((event, i) => {
          const dice = typeof event.facts.roll === 'number' && typeof event.facts.threshold === 'number'
          return event.text && <li key={i}>{event.text}
            {dice && <small>掷出 {(Number(event.facts.roll) * 100).toFixed(1)}% · 阈值 {(Number(event.facts.threshold) * 100).toFixed(1)}%</small>}
          </li>
        })}</ul>
      </Modal>
    }
    if (dialog.kind === 'room') return <Modal title={ROOMS[preview.room].name + ' · 房间行动'} onClose={close}>
      {preview.room === 'B1_仓库' && !preview.hide && <button className="button primary" onClick={() => setDialog({ kind: 'crates' })}>查看九只木箱</button>}
      {choiceList([...roomOptions(preview), ...exits(preview, false), ...adjacentDoorOptions(preview)], select)}
      {preview.room === '1F_门厅' && preview.hide === null && <p className="muted">跨正门前会确认本局能否提前脱身。</p>}
      {exits(preview, false).some(o => o.actions[0].type === 'window') && <details className="edge-details">
        <summary>落到窗外草地</summary>
        {choiceList(exits(preview, false).flatMap(o => o.actions.flatMap(action => action.type === 'window' ? [{
          label: `从${WINDOWS[action.id].side}窗落下`, actions: [{ type: 'grass', id: action.id, confirmed: true } as const],
          confirm: '主动落到外墙下的草地会立即判负。',
        }] : [])), select)}
      </details>}
    </Modal>
    if (dialog.kind === 'crates') return <Modal title="仓库 · 名牌木箱" className="crates-modal" onClose={close}>
      <div className="crate-grid">{CRATE_IDS.map(id => <button key={id} className={`${CRATES[id].owner} ${crate === id ? 'active' : ''}`}
        aria-pressed={crate === id} onClick={() => setCrate(id)}>
        <i/><strong>{CRATES[id].name}</strong><small>{preview.knownCrates.includes(id) ? '手账标记' : preview.crates[id].opened ? '箱盖已开' : preview.crates[id].first ? '翻查过' : '箱盖闭合'}</small>
      </button>)}</div>
      <h3 className="selected-crate">{CRATES[crate].name}</h3>
      {choiceList(crateOptions(preview, crate), action => select(action, dialog.next))}
    </Modal>
    if (dialog.kind === 'replace') {
      const replace = (id?: BagItem) => select({
        ...dialog.value,
        actions: dialog.value.actions.map(a => a.type === 'pick_item' || a.type === 'crate' ? { ...a, replace: id } : a),
      }, dialog.next, true, true)
      return <Modal title="背包已满" onClose={close}>
        <p className="dialog-copy">只有成功拾取时，选中的旧物品才会销毁。</p>
        <div className="choice-list">{preview.bag.map(id => <button className="choice-row" key={id} onClick={() => replace(id)}>替换 {itemName(id)}<Icon name="arrow"/></button>)}</div>
        {dialog.value.actions.some(a => a.type === 'crate') &&
          <button className="button" onClick={() => replace()}>继续翻查，背包物品留在箱里</button>}
      </Modal>
    }
    if (dialog.kind === 'item') {
      const id = dialog.id
      if (!preview.bag.includes(id)) return null
      const preferences = bagOptions(preview, id)
      return <Modal title={itemName(id)} onClose={close}>
        <div className="item-detail"><Art file={itemDetail(id).art} tone={itemDetail(id).owner} glyph="bag"/><p>{itemDetail(id).effect}</p></div>
        {id === 'heartk' ? <div className="throw-rooms">{ROOM_IDS.map(room => <button className="button" key={room}
          onClick={() => select(option(`掷向${ROOMS[room].name}`, { type: 'throw', id, room }))}>{ROOMS[room].floor} {ROOMS[room].name}</button>)}</div>
          : choiceList(preferences, select)}
        {!preferences.length && id !== 'heartk' && <p className="muted">当前房间或状态下暂不可使用。</p>}
      </Modal>
    }
    if (dialog.kind === 'loot') {
      const { id } = dialog
      const loot = COLLECTIBLES[id]
      const place = preview.loot[id].placed
      const ready = place === 'carried' || place === 'worn'
      const actions: Option[] = []
      if (place === 'carried') {
        if (loot.kind === 'socks') actions.push(option('穿上伪装', { type: 'wear', id }))
        if (!preview.hide) {
          actions.push({ label: '放在脚边', actions: [{ type: 'drop_loot', id, confirmed: true }], confirm: '放下的收集品暂不计入提前脱身条件。' })
          actions.push({ label: '销毁收集品', actions: [{ type: 'destroy_loot', id, confirmed: true }], confirm: '销毁后本局无法凑齐六件收集品。' })
        }
      }
      if (place === 'worn') actions.push(option('脱下并放在原处', { type: 'undress' }))
      return <Modal title={loot.name} onClose={close}>
        <div className="item-detail"><Art file={ready ? loot.art : undefined} tone={loot.owner} glyph={loot.kind === 'socks' ? 'sock' : 'shoe'}/>
          <p>{place === 'worn' ? '穿戴中' : ready ? '已收集' : '当前未持有'}</p></div>
        {choiceList(actions, select)}
      </Modal>
    }
    return null
  }

  let view
  if (screen === 'home') {
    const intro = openingMatches(index, [lobbyEvent])
    view = <LobbyArt className="front-page">
      <TitleLogo/>
      {intro.length > 0 && <StoryCards matches={intro} mode={reading}/>}
      <div className="home-actions">
        <button className="button primary" disabled={!story && !storyFault} onClick={() => setScreen('select')}>
          {!story && !storyFault ? '正在读取剧情' : '开始追逐'}<Icon name="arrow"/>
        </button>
        <button className="button" onClick={() => setDialog({ kind: 'tutorial' })}>游戏教程<Icon name="map"/></button>
        {state && <button className="button" onClick={resume}>{state.ending ? '查看上局结算' : '继续上局'}<small>{state.completed} 轮</small></button>}
        <div className="home-utilities">
          <button className="button quiet" onClick={() => setDialog({ kind: 'save' })}>导入存档</button>
          <button className="button quiet sound-switch" data-sound-switch onClick={toggleSound} aria-label="音效" aria-pressed={soundOn}>
            <Icon name={soundOn ? 'volume' : 'mute'} size={16}/><span>{soundOn ? '音效开启' : '音效关闭'}</span>
          </button>
        </div>
      </div>
      {storyFault && <p className="lobby-status" role="status">剧情文件未能加载。{storyFault}</p>}
      {storageFault && <p className="lobby-status" role="status">{storageFault}</p>}
    </LobbyArt>
  } else if (screen === 'select') {
    view = <LobbyArt className="setup-page">
      <button className="inline-button back" onClick={toMenu}>‹ 返回</button>
      <h1>选择开局</h1>
      <div className="mode-cards">
        {(['dawn', 'endless'] as const).map(value => <button className={mode === value ? 'active' : ''} key={value}
          aria-pressed={mode === value} onClick={() => setMode(value)}>
          <Icon name={value === 'dawn' ? 'sun' : 'moon'}/>
          <strong>{MODE_NAMES[value]}</strong>
          <span>{value === 'dawn' ? '撑过 20 轮，或集齐六件收集品后从正门脱身。' : '天不会亮，继续躲藏直到追逐结束。'}</span>
        </button>)}
      </div>
      {spawnContent && <StoryCards matches={[spawnContent]} mode={reading}/>}
      <div className="spawn-cards">
        {(['bedroom', 'entryway'] as const).map(spawn => {
          const data = authoredSpawns.find(choice => choice.action_id === `game.choose_${spawn}`)
          const scene = openingMatches(index, [{
            ...lobbyEvent, id: 'game.started', facts: { room_id: spawn === 'bedroom' ? 'own' : 'hall', floor: spawn === 'bedroom' ? '2F' : '1F', spawn, mode },
          }], data?.next_entry_id)[0]
          const sceneText = scene && storyText(scene, 'concise').body
          const caption = sceneText || (spawn === 'bedroom' ? '二楼主角卧室 · 衣柜、床底和东墙细缝' : '一楼门厅 · 正门与上下两层的楼梯')
          return <button className="choice-row spawn-button" key={spawn} onClick={() => newGame(spawn, data?.next_entry_id)}>
            <span>{data?.label ?? SPAWN_NAMES[spawn]}<small className="story-copy">{caption}</small></span><Icon name="arrow"/>
          </button>
        })}
      </div>
    </LobbyArt>
  } else if (screen === 'opening' && state) {
    const first = openingMatches(index, state.events, openingNext)
    view = <LobbyArt className="opening-page">
      <h1>{SPAWN_NAMES[state.spawn]}</h1>
      {first.some(match => Object.keys(match.entry.variants).length) ? <StoryCards matches={first} mode={reading}/>
        : <p className="prose">{state.events.find(event => event.id === 'game.started')?.text}</p>}
      <button className="button primary" onClick={resume}>进入宅邸<Icon name="arrow"/></button>
    </LobbyArt>
  } else if (state?.ending) {
    view = <EndingScreen state={state} index={index} mode={reading} tab={endingTab} onTab={setEndingTab}
      onMenu={toMenu} onSave={() => setDialog({ kind: 'save' })}/>
  } else if (state && preview) {
    const shadow = state.completed > 0 && state.shadowTurn === state.completed
    const impact = state.events.some(event => event.turn === state.completed && event.id === 'sanity.lost' && Number(event.facts.amount) > 0)
    const turn = state.completed + 1
    const radar = exits(preview)
    const lastSignal = state.signals[0]
    view = <div className="game-shell">
      {Boolean(state.watch || state.sightings.length || state.events.some(event =>
        event.turn === state.completed && event.id === 'sound.heel_heard' && event.visibility === 'player')) &&
        <div className="vignette threat-near" aria-hidden="true"/>}
      {(impact || state.sanity <= 50) && <div className={`vignette threat-sanity ${state.sanity <= 30 ? 'urgent' : ''}`} aria-hidden="true"/>}
      {state.aura > 0 && <div className={`vignette threat-aura ${state.aura >= 2 ? 'urgent' : ''}`} aria-hidden="true"/>}
      {shadow && <div className="vignette shadow"/>}
      <header className="game-header">
        <div className="game-top">
          <Brand subtitle={MODE_NAMES[state.mode]}/>
          <div className="turn-info"><strong>第 {turn} 轮{state.mode === 'dawn' ? ` / ${TURNS_TO_DAWN}` : ''}</strong><span>已存活 {timeLabel(state.completed * TURN_SECONDS)}</span></div>
          <div className="top-actions">
            <button className="button small map-toggle" aria-label="展开平面图" onClick={() => setDialog({ kind: 'map' })}><Icon name="map" size={16}/>地图</button>
            <button className="button small reading-switch" onClick={toggleReading}>
              <span>当前：{reading === 'immersive' ? '沉浸模式' : '对话模式'}</span>
              <strong>切换到{reading === 'immersive' ? '对话模式' : '沉浸模式'}</strong>
            </button>
            <button className="icon-button" aria-label="暂停" onClick={() => setDialog({ kind: 'pause' })}><Icon name="more"/></button>
          </div>
        </div>
        <div className="mobile-stats"><span>理智 <b>{state.sanity}</b></span><span>炽热 <b>{state.aura}/3</b></span><span>隐匿 <b>{state.charge}/3</b></span></div>
        <div className="mobile-radar">
          <div className="radar-title"><span>{FLOOR_NAMES[ROOMS[preview.room].floor]} · <strong>{ROOMS[preview.room].name}</strong></span>
            {lastSignal && <Icon name="spark" size={15}/>}</div>
          <div className="radar-doors">{radar.map((choice, i) => <button key={i} className="button small" onClick={() => select(choice)}>{choice.label}</button>)}
            <button className="button small" onClick={() => setDialog({ kind: 'room' })}>房间行动</button></div>
        </div>
      </header>
      <main className="play-grid">
        <aside className="panel desktop-plan">
          <Blueprint state={state} current={preview} floor={floor} onFloor={setFloor} onAction={select}
            onRoom={() => setDialog({ kind: 'room' })}/>
        </aside>
        <SceneFeed state={state} index={index} mode={reading} onChoice={handleStoryChoice} preferredEntry={preferredEntry}>
          <div className="stage-tools">
            <button className="button small" onClick={() => setDialog({ kind: 'room' })}><Icon name="door" size={16}/>房间行动</button>
            {preview.room === 'B1_仓库' && !preview.hide && <button className="button small" onClick={() => setDialog({ kind: 'crates' })}>仓库木箱</button>}
            <button className="inline-button" onClick={() => setDialog({ kind: 'review' })}>公开复盘</button>
          </div>
          <div className="quick-bar">
            <div className="quick-header"><h2>快捷行动</h2><span>每轮 10 秒</span>
              <button className="inline-button mobile-switch" onClick={toggleDirect}>{direct ? '极简直出' : '战术预演'} ⇄</button></div>
            <div className="quick-choices">{quick.map((value, i) => <button key={i} className="quick-button"
              onClick={() => select(value)} title={value.label}>{value.label}<Icon name="arrow" size={15}/></button>)}</div>
            {queue.length > 0 && !direct && <button className="button primary mobile-confirm" onClick={() => execute(queue, nextEntry)}>
              执行 {queue.length} 项行动 <span>＋10 秒</span></button>}
          </div>
        </SceneFeed>
        <aside className="panel status-panel">
          <Inventory state={preview} onItem={id => setDialog({ kind: 'item', id })}
            onLoot={id => setDialog({ kind: 'loot', id })} onAction={select}/>
          <Queue state={state} actions={queue} direct={direct} onMode={toggleDirect} onRemove={removeStep}
            onRun={() => execute(queue, nextEntry)}/>
        </aside>
      </main>
      {storageFault && <div className="storage-note" role="status">{storageFault}</div>}
    </div>
  }
  return <>{view}{renderDialog()}{toast && <div className="toast" role="status">{toast}</div>}</>
}
