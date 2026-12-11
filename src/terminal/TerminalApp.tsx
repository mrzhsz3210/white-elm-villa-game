import { memo, useCallback, useEffect, useRef, useState } from 'react'
import App from '../App.tsx'
import { readVillaPreferences, type VillaPreferences } from '../game/preferences.ts'
import { Icon, type Glyph } from '../ui/Art.tsx'
import { createBackup, displayEntries, eraseLocalRecord, restoreBackup, type Backup } from './backup.ts'
import { defaultLibrary, rolePack, roles, scene, type Library, type Role, type Scene } from './dialogue.ts'
import { active, gateTransition, type GateSnapshot } from './gate.ts'
import { GatePage, GateSettings, healthLabels } from './GatePage.tsx'
import { PackPanel } from './PackPanel.tsx'
import { gatePlatform, loadLibrary, onAndroid, persistLibrary } from './platform.ts'
import { advanceQuit, initialQuit, QUIT_STORAGE, readQuit, settleDraw, type QuitState } from './quit.ts'
import { QuitPage, QuitSettings } from './QuitPage.tsx'
import { SceneCard } from './SceneCard.tsx'
import { SettingsPage } from './SettingsPage.tsx'
import { artwork } from './artwork.ts'
import { countdown, deadline } from './time.ts'

type Tab = 'gate' | 'quit' | 'villa' | 'settings'
const pages: { id: Tab; name: string; icon: Glyph }[] = [
  { id: 'gate', name: '门禁', icon: 'lock' },
  { id: 'quit', name: '戒烟', icon: 'moon' },
  { id: 'villa', name: '别墅', icon: 'door' },
  { id: 'settings', name: '设置', icon: 'sliders' },
]
const message = (error: unknown) => error instanceof Error ? error.message : String(error)
const VillaGame = memo(App)

function loadQuit() {
  try { return { state: readQuit(localStorage.getItem(QUIT_STORAGE)), error: '' } }
  catch (error) { return { state: initialQuit, error: message(error) } }
}

export function TerminalApp({ recoveryFault = '' }: { recoveryFault?: string }) {
  const [tab, setTab] = useState<Tab>('gate')
  const [visitedVilla, setVisitedVilla] = useState(false)
  const [villaRevision, setVillaRevision] = useState(0)
  const [villaPreferences, setVillaPreferences] = useState(readVillaPreferences)
  const [now, setNow] = useState(Date.now)
  const [initial] = useState(loadQuit)
  const [quit, setQuit] = useState(initial.state)
  const [quitFault, setQuitFault] = useState(initial.error)
  const [library, setLibrary] = useState(defaultLibrary)
  const [libraryReady, setLibraryReady] = useState(false)
  const [libraryBusy, setLibraryBusy] = useState(false)
  const [libraryFault, setLibraryFault] = useState('')
  const [dutyNotice, setDutyNotice] = useState<Scene>()
  const [gate, setGate] = useState<GateSnapshot | null>(null)
  const [gateBusy, setGateBusy] = useState(false)
  const [gateFault, setGateFault] = useState('')
  const [gateNotice, setGateNotice] = useState<Scene | null>(null)
  const [fault, setFault] = useState(recoveryFault)
  const [packPanel, setPackPanel] = useState(false)
  const [settingsDialog, setSettingsDialog] = useState<'gate' | 'quit'>()
  const [restoring, setRestoring] = useState(false)
  const quitRef = useRef(quit)
  const gateRef = useRef<{ value: GateSnapshot; at: number } | null>(null)
  const gateChanging = useRef(false)
  const gateReading = useRef(false)
  const gateRevision = useRef(0)
  const duty = useRef<Role>(library.duty)
  const lastNativeEvent = useRef<string | undefined>(undefined)
  const latestVillaEnding = useRef<{ gameId: string; title: string } | undefined>(undefined)
  const inFlight = useRef(new Set<string>())
  const drawRetryAt = useRef(new Map<string, number>())
  const libraryWriting = useRef(false)
  const dataChanging = useRef(false)
  const quitGeneration = useRef(0)

  const updateQuit = useCallback((change: (current: QuitState) => QuitState) => {
    try {
      if (quitFault) throw new Error(quitFault)
      if (dataChanging.current) return false
      const current = quitRef.current
      const next = change(current)
      if (next !== current) {
        localStorage.setItem(QUIT_STORAGE, JSON.stringify(next))
        quitRef.current = next
        setQuit(next)
      }
      return true
    } catch (error) { setFault(message(error)); return false }
  }, [quitFault])

  async function commitLibrary(next: Library) {
    if (libraryWriting.current || dataChanging.current) throw new Error('正在保存本机数据。')
    libraryWriting.current = true
    setLibraryBusy(true)
    try {
      await persistLibrary(next)
      duty.current = next.duty
      setLibrary(next)
      setLibraryFault('')
    } finally {
      libraryWriting.current = false
      setLibraryBusy(false)
    }
  }

  useEffect(() => {
    let mounted = true
    loadLibrary().then(value => {
      if (mounted) { duty.current = value.duty; setLibrary(value) }
    }).catch(error => {
      if (mounted) setLibraryFault(message(error))
    }).finally(() => { if (mounted) setLibraryReady(true) })
    return () => { mounted = false }
  }, [])

  const acceptGate = useCallback((value: GateSnapshot) => {
    const at = Date.now()
    const previous = gateRef.current
    const transition = previous ? gateTransition(previous.value, value, at, previous.at, duty.current) : null
    if (value.event && value.event.id !== lastNativeEvent.current) {
      lastNativeEvent.current = value.event.id
      setGateNotice(value.event)
    }
    if (transition) setGateNotice(transition)
    gateRef.current = { value, at }
    setGate(value)
    setGateFault('')
    setNow(at)
  }, [])

  const refreshGate = useCallback(async () => {
    if (gateChanging.current || gateReading.current) return
    gateReading.current = true
    const revision = gateRevision.current
    try {
      const value = await gatePlatform.snapshot()
      if (revision === gateRevision.current) acceptGate(value)
    } catch (error) {
      if (revision === gateRevision.current) setGateFault(message(error))
    } finally { gateReading.current = false }
  }, [acceptGate])

  async function changeGate(action: () => Promise<GateSnapshot>) {
    if (gateChanging.current || dataChanging.current) return false
    gateChanging.current = true
    gateRevision.current += 1
    setGateBusy(true)
    setFault('')
    try { acceptGate(await action()); return true }
    catch (error) { setFault(message(error)); return false }
    finally { gateChanging.current = false; setGateBusy(false) }
  }

  const tick = useCallback(() => {
    const time = Date.now()
    setNow(time)
    if (quitFault || dataChanging.current) return
    updateQuit(current => advanceQuit(current, time, duty.current))
    const pending = quitRef.current.records.filter(record => record.draw?.status === 'pending')
    // Persist the smoking record first. A lost bridge response is retried with the same ID.
    for (const record of pending) {
      if (inFlight.current.has(record.id) || time < (drawRetryAt.current.get(record.id) ?? 0)) continue
      const generation = quitGeneration.current
      inFlight.current.add(record.id)
      void gatePlatform.draw({ id: record.id, at: record.at, role: record.scene.role }).then(result => {
        if (generation === quitGeneration.current && updateQuit(current => settleDraw(current, record.id, result))) {
          drawRetryAt.current.delete(record.id)
        }
        void refreshGate()
      }).catch(() => {
        if (generation === quitGeneration.current) drawRetryAt.current.set(record.id, Date.now() + 5_000)
      }).finally(() => inFlight.current.delete(record.id))
    }
  }, [quitFault, refreshGate, updateQuit])

  useEffect(() => {
    const resume = () => { tick(); void refreshGate() }
    const visibility = () => { if (!document.hidden) resume() }
    resume()
    const clock = window.setInterval(tick, 500)
    const poll = window.setInterval(() => { if (!document.hidden) void refreshGate() }, 1500)
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('focus', resume)
    return () => {
      window.clearInterval(clock)
      window.clearInterval(poll)
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('focus', resume)
    }
  }, [refreshGate, tick])

  const focus = active(gate?.focus ?? null, now)
  const playVilla = tab === 'villa' && gate !== null && !focus
  useEffect(() => { if (playVilla) setVisitedVilla(true) }, [playVilla])
  const watcher = rolePack(library, library.duty)
  const gateData = gateFault && gate && onAndroid ? { ...gate, health: 'interrupted' as const, serviceConnected: false } : gate
  const recordVillaEnding = useCallback((gameId: string, title: string) => { latestVillaEnding.current = { gameId, title } }, [])

  const updateVillaPreferences = useCallback((value: VillaPreferences) => {
    if (dataChanging.current) return
    setVillaPreferences(value)
    try { for (const [key, setting] of displayEntries(value)) localStorage.setItem(key, setting) }
    catch (error) { setFault(message(error)) }
  }, [])

  function replaceQuit(value: QuitState) {
    quitGeneration.current += 1
    drawRetryAt.current.clear()
    quitRef.current = value
    setQuit(value)
    setQuitFault('')
  }

  function reloadVilla() {
    latestVillaEnding.current = undefined
    setVillaRevision(revision => revision + 1)
  }

  async function restoreData(value: Backup) {
    if (dataChanging.current || gateChanging.current || libraryWriting.current) throw new Error('正在保存本机数据。')
    dataChanging.current = true
    gateChanging.current = true
    gateRevision.current += 1
    setRestoring(true)
    try {
      await restoreBackup(value)
      duty.current = value.library.duty
      setLibrary(value.library)
      setLibraryFault('')
      setDutyNotice(undefined)
      replaceQuit(value.quit)
      setVillaPreferences(value.display)
      reloadVilla()
      setFault('')
    } finally {
      setRestoring(false)
      dataChanging.current = false
      gateChanging.current = false
    }
    void refreshGate()
  }

  async function clearRecords(kind: 'usage' | 'quit' | 'villa') {
    if (dataChanging.current) return false
    if (kind === 'usage') return changeGate(gatePlatform.resetQuotaUsage)
    dataChanging.current = true
    setRestoring(true)
    try {
      if (kind === 'quit') {
        const value = { ...initialQuit, settings: quitRef.current.settings }
        await eraseLocalRecord({ quit: value })
        replaceQuit(value)
      } else {
        await eraseLocalRecord({ villa: null })
        reloadVilla()
      }
      return true
    } finally {
      setRestoring(false)
      dataChanging.current = false
    }
  }

  function openTab(next: Tab) {
    if (next === tab) return
    const ending = latestVillaEnding.current
    if (tab === 'villa' && ending) {
      setDutyNotice(scene('villa.return_ending', library.duty, 'villa:return:' + ending.gameId, { ending: ending.title }))
      latestVillaEnding.current = undefined
    }
    setFault('')
    setTab(next)
    window.scrollTo(0, 0)
    if (next === 'villa') void refreshGate()
  }

  return <div className="terminal-app">
    {!playVilla && <div className="terminal-shell" data-role={library.duty}>
      <header className="terminal-topbar">
        <div className="terminal-brand">
          <img src={import.meta.env.BASE_URL + 'assets/villa-emblem.png'} alt=""/>
          <div><h1>白榆深夜终端</h1><span>WHITE ELM OS</span></div>
        </div>
        <div className="terminal-tools">
          <span className="terminal-health" data-health={gateData?.health}>
            {gateData ? healthLabels[gateData.health] : gateFault ? '状态不可用' : '读取状态中'}
          </span>
          {tab !== 'settings' && <button className="terminal-button" disabled={!libraryReady || libraryBusy} onClick={() => setPackPanel(true)}>
            <Icon name="archive" size={17}/>角色包
          </button>}
        </div>
      </header>
      {tab !== 'settings' && <section className="terminal-duty" data-return={dutyNotice?.key === 'villa.return_ending' ? 'true' : undefined}>
        <img className="terminal-duty-art" src={dutyNotice?.key === 'villa.return_ending'
          ? artwork(dutyNotice.role, 'return') : artwork(library.duty, 'duty')} alt="" draggable={false}/>
        <div className="terminal-duty-information">
          <span className="terminal-duty-label"><Icon name="eye" size={16}/>当前值班</span>
          <div className="terminal-duty-name">{watcher.name}</div>
          {watcher.dutyTitle && <span className="terminal-duty-title">{watcher.dutyTitle}</span>}
          {!!watcher.traits.length && <p className="terminal-traits">{watcher.traits.join(' · ')}</p>}
        </div>
        <div className="terminal-duty-controls">
          <div className="terminal-duty-switch" role="group" aria-label="切换值班角色">
            {roles.map(role => <button key={role} className="terminal-button" data-role={role}
              aria-pressed={role === library.duty} disabled={libraryBusy || !libraryReady}
              onClick={() => {
                if (role === library.duty) return
                void commitLibrary({ ...library, duty: role }).then(() => {
                  setDutyNotice(scene('duty.selected', role, 'duty:' + Date.now()))
                }).catch(error => setFault(message(error)))
              }}>{rolePack(library, role).name}</button>)}
          </div>
          <SceneCard value={dutyNotice ?? scene('idle', library.duty, 'terminal:idle')} library={library} dense/>
        </div>
      </section>}
      {(fault || libraryFault || gateFault) && <div className="terminal-fault" role="alert">
        <p>{fault || libraryFault || gateFault}</p>
        {fault && <button className="terminal-button compact" onClick={() => setFault('')}>关闭</button>}
      </div>}
      {tab === 'gate' && (gateData
        ? <GatePage data={gateData} now={now} library={library} notice={gateNotice} busy={gateBusy} run={changeGate}
          openSettings={() => openTab('settings')} openConfig={() => setSettingsDialog('gate')}/>
        : <main className="terminal-pane"><h2>分时门禁</h2><p className="terminal-muted">
          {gateFault ? '门禁状态暂不可用。' : '正在读取门禁状态。'}</p>
          {gateFault && <button className="terminal-button" onClick={() => void refreshGate()}>重新读取</button>}
        </main>)}
      {tab === 'quit' && (quitFault
        ? <main className="terminal-card terminal-pane"><h2>戒烟终端</h2><p role="alert">{quitFault}</p></main>
        : <QuitPage state={quit} now={now} library={library} demo={!onAndroid} update={updateQuit}
          openSettings={() => setSettingsDialog('quit')}/>)}
      {tab === 'settings' && <SettingsPage data={gateData} permissions={gateFault ? null : gate} now={now}
        gateBusy={gateBusy} libraryReady={libraryReady && !libraryBusy}
        editGate={() => setSettingsDialog('gate')} editQuit={() => setSettingsDialog('quit')} editPacks={() => setPackPanel(true)}
        display={villaPreferences} changeDisplay={updateVillaPreferences}
        exporting={!!gate && libraryReady && !libraryBusy && !libraryFault && !quitFault} restoring={restoring}
        getBackup={() => {
          if (!gate) throw new Error('门禁数据尚未就绪。')
          return createBackup(gate.config, library, quitRef.current, villaPreferences)
        }} restore={restoreData} clear={clearRecords}/>}
      {tab === 'villa' && <main className="terminal-pane">
        <header className="terminal-page-heading"><div><h2>白榆温特家别墅</h2>
          <p>{focus ? '手动娱乐反锁中' : '正在读取反锁状态'}</p></div></header>
        {focus && <section className="terminal-card terminal-villa-lock">
          <span className="terminal-tile"><Icon name="lock" size={24}/></span>
          <strong className="terminal-number">{countdown(focus.end - now)}</strong>
          <p>反锁截至 {deadline(focus.end)}</p>
          <SceneCard value={scene('gate.focus_blocked_villa', library.duty, 'villa:' + focus.id, {
            app: '别墅', scope: '娱乐', remaining: countdown(focus.end - now), endsAt: deadline(focus.end),
          })} library={library} illustrated/>
          <button className="terminal-button" onClick={() => openTab('quit')}>前往戒烟终端</button>
        </section>}
      </main>}
      {packPanel && <PackPanel library={library} commit={commitLibrary} onClose={() => setPackPanel(false)}/>}
      {settingsDialog === 'gate' && gateData && <GateSettings data={gateData} busy={gateBusy}
        onClose={() => setSettingsDialog(undefined)} onSave={config => void changeGate(() => gatePlatform.configure(config))
          .then(saved => { if (saved) setSettingsDialog(undefined) })}/>}
      {settingsDialog === 'quit' && <QuitSettings settings={quit.settings} update={updateQuit} onClose={() => setSettingsDialog(undefined)}/>}
    </div>}
    {(playVilla || visitedVilla) && <div className="villa-view" hidden={!playVilla}>
      <VillaGame key={villaRevision} active={playVilla} onEnding={recordVillaEnding}
        preferences={villaPreferences} onPreferences={updateVillaPreferences}/>
    </div>}
    <nav className="terminal-navigation" aria-label="终端导航">
      <div>{pages.map(page => <button key={page.id} aria-current={page.id === tab ? 'page' : undefined}
        onClick={() => openTab(page.id)}>
        <Icon name={page.icon} size={19}/>{page.name}
      </button>)}</div>
    </nav>
  </div>
}
