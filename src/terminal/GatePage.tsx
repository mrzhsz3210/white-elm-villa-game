import { useState, type FormEvent } from 'react'
import { Icon } from '../ui/Art.tsx'
import { Modal } from '../ui/Modal.tsx'
import { type Library, type Scene, scene } from './dialogue.ts'
import { active, gateConfigLocked, gateScene, managedApps, type GateConfig, type GateHealth, type GateSnapshot } from './gate.ts'
import { gatePlatform, onAndroid } from './platform.ts'
import { SceneCard } from './SceneCard.tsx'
import { countdown, deadline, minuteLabel, MINUTE, newId } from './time.ts'

export const healthLabels: Record<GateHealth, string> = {
  demo: '演示模式', ready: '拦截就绪', stats: '仅统计', setup: '待授权', interrupted: '拦截中断',
}

type Props = {
  data: GateSnapshot
  library: Library
  notice: Scene | null
  now: number
  busy: boolean
  run: (action: () => Promise<GateSnapshot>) => Promise<boolean>
  openSettings: () => void
  openConfig: () => void
}

type Permission = Parameters<typeof gatePlatform.openSettings>[0]

export function PhonePermissions({ data }: { data: GateSnapshot | null }) {
  const [opening, setOpening] = useState<Permission>()
  const [fault, setFault] = useState('')
  const batteryExempt = data?.batteryOptimizationExempt
  const permissions: { kind: Permission; label: string; detail: string; status: string; ready?: boolean }[] = [
    {
      kind: 'usage', label: '使用情况访问权限', detail: '在系统列表中选择「白榆深夜终端」，允许读取应用用量。',
      status: data?.usageAccess ? '已授权' : '未授权', ready: data?.usageAccess,
    },
    {
      kind: 'service', label: '无障碍服务', detail: '在系统无障碍设置中开启「白榆门禁」。平时进出终端沿用这次授权。强行停止后如显示未开启，请在这里恢复。',
      status: data?.serviceConnected && data.serviceEnabled ? '已连接' : data?.serviceEnabled ? '已开启，服务未连接' : '未开启',
      ready: data?.serviceEnabled && data.serviceConnected,
    },
  ]

  async function open(kind: Permission) {
    setOpening(kind)
    setFault('')
    try { await gatePlatform.openSettings(kind) }
    catch (error) { setFault(error instanceof Error ? error.message : '无法打开系统权限设置。') }
    finally { setOpening(undefined) }
  }

  return <section className="terminal-card terminal-permissions" aria-labelledby="terminal-permissions-heading">
    <div className="terminal-card-heading">
      <span className="terminal-tile quiet"><Icon name="lock" size={22}/></span>
      <div><h3 id="terminal-permissions-heading">手机权限</h3><p>用量统计和应用拦截各需要一项系统授权。</p></div>
    </div>
    {permissions.map(({ kind, label, detail, status, ready }) => <div className="terminal-permission-row" key={kind}>
      <div>
        <h4>{label} <span className="terminal-health" data-health={ready ? 'ready' : undefined}>{data ? status : '状态待确认'}</span></h4>
        <p className="terminal-muted">{detail}</p>
      </div>
      <button type="button" className={'terminal-button compact' + (data && !ready ? ' primary' : '')}
        disabled={!!opening} onClick={() => void open(kind)}>
        {kind === 'usage' ? '打开使用情况设置' : '打开无障碍设置'}
      </button>
    </div>)}
    <div className="terminal-permission-row terminal-background-settings">
      <div>
        <h4>后台运行 <span className="terminal-health" data-health={batteryExempt ? 'ready' : undefined}>
          {batteryExempt == null ? '电池状态待确认' : batteryExempt ? '已豁免电池优化' : '未豁免电池优化'}
        </span></h4>
        <p className="terminal-muted">要离开终端后继续管控，请为「白榆深夜终端」关闭电池优化，并允许后台运行。</p>
      </div>
      <div className="terminal-actions">
        <button type="button" className="terminal-button compact" disabled={!!opening} onClick={() => void open('battery')}>
          {batteryExempt ? '打开电池优化' : '允许后台运行'}
        </button>
        <button type="button" className="terminal-button compact" disabled={!!opening} onClick={() => void open('app')}>
          打开应用设置
        </button>
      </div>
      <details>
        <summary>华为手机怎么设置</summary>
        <p className="terminal-muted">在「手机管家 → 应用启动管理」找到白榆，关闭自动管理，允许自启动、关联启动和后台活动。也可从「打开应用设置 → 耗电详情 → 启动管理」进入。划掉卡片后若显示拦截中断，请检查无障碍服务。</p>
      </details>
    </div>
    {fault && <p className="terminal-error" role="alert">{fault}</p>}
  </section>
}

function scheduleInput(value: string) {
  const [hours, minutes] = value.split(':').map(Number)
  return hours * 60 + minutes
}

export function GateSettings({ data, busy, onClose, onSave }: {
  data: GateSnapshot; busy: boolean; onClose: () => void; onSave: (config: GateConfig) => void
}) {
  const [config, setConfig] = useState<GateConfig>(data.config)
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const apps = data.apps.filter(app => app.name.toLowerCase().includes(query) || app.id.toLowerCase().includes(query))
  const changeSchedule = (next: Partial<GateConfig['schedule']>) => setConfig(old => ({ ...old, schedule: { ...old.schedule, ...next } }))
  const submit = (event: FormEvent) => { event.preventDefault(); onSave(config) }
  return <Modal title="管控配置" onClose={busy ? undefined : onClose} className="terminal-modal">
    <form className="terminal-panel-flow" onSubmit={submit}>
      <label className="terminal-check"><input type="checkbox" checked={config.schedule.enabled}
        onChange={event => changeSchedule({ enabled: event.target.checked })}/>启用排班</label>
      <div className="terminal-field-grid">
        <label>开始时间<input type="time" value={minuteLabel(config.schedule.from)} required
          onChange={event => { if (event.target.value) changeSchedule({ from: scheduleInput(event.target.value) }) }}/></label>
        <label>结束时间<input type="time" value={minuteLabel(config.schedule.to)} required
          onChange={event => { if (event.target.value) changeSchedule({ to: scheduleInput(event.target.value) }) }}/></label>
      </div>
      <h3>娱乐应用</h3>
      <p className="terminal-muted">勾选要管控的应用并设定各自的分钟数。可将第三方紧急工具加入白名单。</p>
      <label>搜索应用<input type="search" value={search} onChange={event => setSearch(event.target.value)}/></label>
      <div className="terminal-configuration-list">
        {!apps.length && <p className="terminal-muted">没有匹配的应用。</p>}
        {apps.map(app => {
          const ownProtection = config.protectedApps.includes(app.id)
          const managed = config.quotas[app.id] !== undefined
          return <div className="terminal-config-app" key={app.id}>
            <strong>{app.name}</strong>
            {app.protected ? <small className="terminal-muted">系统保护</small> : <>
              <label className="terminal-check"><input type="checkbox" checked={ownProtection} onChange={event => {
                const whitelist = event.target.checked ? [...config.protectedApps, app.id] : config.protectedApps.filter(id => id !== app.id)
                setConfig({ ...config, protectedApps: whitelist })
              }}/>白名单</label>
              <label className="terminal-check"><input type="checkbox" checked={managed} disabled={ownProtection} onChange={event => {
                const quotas = { ...config.quotas }
                if (event.target.checked) quotas[app.id] = 30
                else delete quotas[app.id]
                setConfig({ ...config, quotas })
              }}/>纳入管控</label>
              {managed && !ownProtection && <label className="terminal-quota-input">配额（分钟）
                <input type="number" min={1} max={1440} required value={config.quotas[app.id] || ''}
                  aria-label={app.name + '配额（分钟）'}
                  onChange={event => setConfig({ ...config, quotas: { ...config.quotas, [app.id]: Number(event.target.value) } })}/>
              </label>}
            </>}
          </div>
        })}
      </div>
      <button className="terminal-button primary" disabled={busy} type="submit">保存配置</button>
    </form>
  </Modal>
}

export function QuotaResetStatus({ data, now }: { data: GateSnapshot; now: number }) {
  const next = data.quotaResetAvailableAt
  return <p className="terminal-muted terminal-quota-reset" role="status">
    {next != null && now < next ? '下次可归零 ' + deadline(next) : '每 72 小时可归零一次'}
    {data.quotaResetAt != null && ' · 最近归零 ' + deadline(data.quotaResetAt)}
  </p>
}

export function GatePage({ data, library, notice, now, busy, run, openSettings, openConfig }: Props) {
  const [session, setSession] = useState<'focus' | 'temporary'>()
  const [minutes, setMinutes] = useState('30')
  const [simulatedApp, setSimulatedApp] = useState('')
  const focus = active(data.focus, now)
  const temporary = active(data.temporary, now)
  const period = active(data.scheduled, now)
  const overtime = data.config.schedule.to < data.config.schedule.from
  const apps = managedApps(data)
  const simulation = data.apps.find(app => app.id === simulatedApp)
  const simulatedScene = simulation ? gateScene(data, simulation, now, library.duty) : null
  const fullGate = data.health === 'ready' || data.health === 'demo'
  const liveLocks = data.locks.filter(lock => active(lock, now))
  const performance = notice ?? (focus ? scene('gate.focus_active', library.duty, focus.id + ':active', {
    scope: '娱乐', remaining: countdown(focus.end - now), endsAt: deadline(focus.end),
  }) : temporary ? scene('gate.manual_start', library.duty, temporary.id + ':start') : scene('gate.idle', library.duty, 'gate:idle'))

  function start(kind: 'focus' | 'temporary') { setMinutes('30'); setSession(kind) }

  return <main className="terminal-pane">
    <header className="terminal-page-heading">
      <div><h2>分时门禁</h2><p>{data.config.schedule.enabled
        ? '排班 ' + minuteLabel(data.config.schedule.from) + ' – ' + minuteLabel(data.config.schedule.to) + (overtime ? '（次日）' : '')
        : '排班已关闭'}</p></div>
      <button className="terminal-button" onClick={openConfig} disabled={gateConfigLocked(data, now)}>
        <Icon name="more" size={17}/>管控配置
      </button>
    </header>
    {data.health !== 'ready' && <div className="terminal-status" data-health={data.health}>
      <div><strong>{healthLabels[data.health]}</strong><p>{data.health === 'demo' ? '配额、应用清单和外部拦截使用演示数据。'
        : data.health === 'stats' ? '已可读取用量，需要连接门禁服务才能拦截。'
        : data.health === 'interrupted' ? !data.serviceEnabled
          ? '白榆门禁已关闭。重新启用无障碍服务后可恢复拦截，已保存的锁仍按原截止时间计时。'
          : '外部拦截服务未连接，已保存的锁仍按原截止时间计时。'
        : '请在手机权限中完成授权。'}</p>
        {onAndroid && <button className="terminal-button compact" onClick={openSettings}>手机权限</button>}
      </div>
    </div>}
    <div className="terminal-columns">
      <div className="terminal-stack">
        <section className="terminal-card terminal-focus">
          <div className="terminal-card-heading">
            <span className="terminal-tile"><Icon name="lock" size={22}/></span>
            <div><h3>娱乐反锁</h3><p>外部娱乐应用和别墅</p></div>
          </div>
          {focus ? <div className="terminal-focus-state">
            <strong className="terminal-number">{countdown(focus.end - now)}</strong><span>截至 {deadline(focus.end)}</span>
          </div> : <button className="terminal-button primary" disabled={busy || !fullGate}
            onClick={() => start('focus')}>开启反锁<Icon name="arrow" size={16}/></button>}
        </section>
        <section className="terminal-card">
          <div className="terminal-card-heading">
            <span className="terminal-tile quiet"><Icon name="moon" size={22}/></span>
            <div><h3>{temporary ? '临时管控中' : period ? fullGate ? '配额管控中' : '配额时段内' : '配额管控待命'}</h3>
              <p>{temporary ? '受控应用锁至 ' + deadline(temporary.end) : period ? '本时段截至 ' + deadline(period.end) : '排班外自动放行'}</p></div>
          </div>
          <div className="terminal-actions">
            {temporary
              ? <button className="terminal-button" disabled={busy} onClick={() => void run(gatePlatform.stopTemporary)}>结束临时管控</button>
              : <button className="terminal-button" disabled={busy || !fullGate || apps.length === 0}
                onClick={() => start('temporary')}>开启临时管控</button>}
          </div>
        </section>
        <SceneCard library={library} value={performance} illustrated/>
      </div>
      <section className="terminal-card terminal-apps">
        <div className="terminal-card-heading terminal-quota-heading">
          <div><h3>受控应用</h3><p>{period ? '各应用在本时段的独立配额' : '当前用量与独立配额'}</p></div>
          {onAndroid && <button type="button" className="terminal-button compact"
            disabled={busy || !data.usageAccess || (data.quotaResetAvailableAt ?? 0) > now}
            onClick={() => void run(gatePlatform.resetQuotaUsage)}>用量归零</button>}
        </div>
        {onAndroid && <QuotaResetStatus data={data} now={now}/>}
        {apps.length === 0 && <p className="terminal-muted terminal-empty">暂时没有受控应用，可在管控配置中添加。</p>}
        {apps.map(app => {
          const quota = data.config.quotas[app.id] * MINUTE
          const used = app.usedMs
          const remaining = used === null ? null : Math.max(0, quota - used)
          const lock = liveLocks.find(entry => entry.appId === app.id)
          const blocked = gateScene(data, app, now, library.duty)
          return <div className="terminal-app-row" key={app.id}>
            <div className="terminal-app-line">
              <span className="terminal-app-icon"><Icon name={blocked ? 'lock' : 'window'}/></span>
              <div><strong>{app.name}</strong><small>{used === null ? '用量不可用' : '已用 ' + Math.floor(used / MINUTE) + ' 分钟'}
                {' / 配额 ' + quota / MINUTE + ' 分钟'}</small></div>
              <strong className="terminal-app-balance" data-warning={!!period && remaining !== null && remaining <= 5 * MINUTE}>
                {focus ? '反锁中' : temporary ? '临时锁定' : lock ? countdown(lock.end - now) : period && remaining !== null ? countdown(remaining) : '—'}
              </strong>
            </div>
            {used !== null && <progress aria-label={app.name + '用量'} value={Math.min(used, quota)} max={quota}/>}
            {data.health === 'demo' && blocked && <button className="terminal-button compact"
              onClick={() => setSimulatedApp(app.id)}>预览 {app.name}遮挡</button>}
          </div>
        })}
        {liveLocks.length > 0 && <div className="terminal-active-locks">
          <h4>抽签锁</h4>
          {liveLocks.map(lock => <p key={lock.id}><span>{lock.appName}</span><strong>{countdown(lock.end - now)}</strong></p>)}
        </div>}
      </section>
    </div>
    {session && <Modal className="terminal-modal" title={session === 'focus' ? '开启娱乐反锁' : '开启临时管控'}
      onClose={busy ? undefined : () => setSession(undefined)}>
      <form className="terminal-panel-flow" onSubmit={event => {
        event.preventDefault()
        const request = { id: newId(), minutes: Number(minutes), role: library.duty }
        void run(() => session === 'focus' ? gatePlatform.startFocus(request) : gatePlatform.startTemporary(request))
          .then(ok => { if (ok) setSession(undefined) })
      }}>
        <p>{session === 'focus' ? '开启后，受控娱乐应用和别墅暂停使用，直到计时结束。'
          : '开启后，受控列表中的 ' + apps.length + ' 款应用立即锁定。到期或主动结束后，恢复按原排班和配额放行。'}</p>
        <label>时长（分钟）<input type="number" min={1} max={1440} required value={minutes}
          onChange={event => setMinutes(event.target.value)}/></label>
        <button className="terminal-button primary" disabled={busy}>确认开启</button>
      </form>
    </Modal>}
    {simulation && <Modal className="terminal-modal" title={'演示遮挡 · ' + simulation.name} onClose={() => setSimulatedApp('')}>
      <div className="terminal-panel-flow">
        {simulatedScene
          ? <><p>{focus ? '娱乐反锁 · 截至 ' + deadline(focus.end)
            : temporary ? '临时管控 · 截至 ' + deadline(temporary.end) : liveLocks.find(lock => lock.appId === simulation.id)
            ? '抽签锁定 · 截至 ' + deadline(liveLocks.find(lock => lock.appId === simulation.id)!.end)
            : '当前时段配额已用完'}</p><SceneCard value={simulatedScene} library={library} illustrated/></>
          : <p>本次限制已结束。</p>}
        <button className="terminal-button" onClick={() => setSimulatedApp('')}>返回门禁</button>
      </div>
    </Modal>}
  </main>
}
