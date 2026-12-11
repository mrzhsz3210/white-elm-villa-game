import { useRef, useState } from 'react'
import { NativeFiles, downloadText } from '../local-files.ts'
import { type VillaPreferences } from '../game/preferences.ts'
import { Icon } from '../ui/Art.tsx'
import { Modal } from '../ui/Modal.tsx'
import { BACKUP_LIMIT, decodeBackup, type Backup } from './backup.ts'
import { PhonePermissions, QuotaResetStatus } from './GatePage.tsx'
import { gateConfigLocked, type GateSnapshot } from './gate.ts'
import { onAndroid } from './platform.ts'
import { deadline } from './time.ts'

type Erase = 'usage' | 'quit' | 'villa'
const erase = {
  usage: { title: '清空白榆用量', text: '白榆将从现在重新累计所有应用用量，手机系统的用量记录仍保留。归零后 72 小时内无法再次归零。' },
  quit: { title: '清空戒烟记录', text: '删除吸烟登记、戒烟起点、急救进度、胜场和里程碑。急救时长与节省估算设置会保留。' },
  villa: { title: '删除别墅存档', text: '删除本机的别墅对局和进度。下次进入别墅时可开始新局。' },
} satisfies Record<Erase, { title: string; text: string }>
const describe = (error: unknown) => error instanceof Error ? error.message : '本机文件操作暂时无法完成。'

export function SettingsPage({ data, permissions, now, gateBusy, libraryReady, editGate, editQuit, editPacks,
  display, changeDisplay, exporting, restoring, getBackup, restore, clear }: {
  data: GateSnapshot | null; permissions: GateSnapshot | null; now: number; gateBusy: boolean; libraryReady: boolean
  editGate: () => void; editQuit: () => void; editPacks: () => void
  display: VillaPreferences; changeDisplay: (value: VillaPreferences) => void
  exporting: boolean; restoring: boolean; getBackup: () => Backup; restore: (value: Backup) => Promise<void>
  clear: (kind: Erase) => Promise<boolean>
}) {
  const input = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<Backup>()
  const [eraseKind, setEraseKind] = useState<Erase>()
  const [fileBusy, setFileBusy] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [failed, setFailed] = useState(false)
  const locked = data ? gateConfigLocked(data, now) : false
  const busy = fileBusy || gateBusy || restoring
  const resetDisabled = !data?.usageAccess || (data.quotaResetAvailableAt ?? 0) > now

  function report(text: string, failed = false) {
    setFeedback(text)
    setFailed(failed)
  }

  async function save() {
    setFileBusy(true)
    report('')
    try {
      const backup = getBackup()
      const text = JSON.stringify(backup, null, 2)
      if (new TextEncoder().encode(text).byteLength > BACKUP_LIMIT) throw new Error('备份超过 16 MB。')
      const date = new Intl.DateTimeFormat('sv-SE').format(backup.createdAt)
      const name = '白榆终端备份-' + date + '.json'
      if (onAndroid) {
        if (!(await NativeFiles.save({ name, text, mime: 'application/json' })).ok) return
      } else downloadText(name, text, 'application/json')
      report('本机备份已导出。')
    } catch (error) { report(describe(error), true) }
    finally { setFileBusy(false) }
  }

  async function open() {
    report('')
    if (!onAndroid) { input.current?.click(); return }
    setFileBusy(true)
    try {
      const file = await NativeFiles.open()
      if (file.ok && file.text !== undefined) setPending(decodeBackup(file.text))
    } catch (error) { report(describe(error), true) }
    finally { setFileBusy(false) }
  }

  async function read(file?: File) {
    if (!file) return
    setFileBusy(true)
    report('')
    try {
      if (file.size > BACKUP_LIMIT) throw new Error('备份文件超过 16 MB。')
      setPending(decodeBackup(await file.text()))
    } catch (error) { report(describe(error), true) }
    finally { setFileBusy(false) }
  }

  async function apply(value: Backup) {
    setFileBusy(true)
    report('')
    try {
      await restore(value)
      setPending(undefined)
      report('本机备份已恢复。')
    } catch (error) { report(describe(error), true) }
    finally { setFileBusy(false) }
  }

  async function confirmErase(kind: Erase) {
    setFileBusy(true)
    report('')
    try {
      if (!await clear(kind)) return
      setEraseKind(undefined)
      report(kind === 'usage' ? '白榆用量已归零。' : kind === 'quit' ? '戒烟记录已清空。' : '别墅存档已删除。')
    } catch (error) { report(describe(error), true) }
    finally { setFileBusy(false) }
  }

  return <main className="terminal-pane terminal-settings">
    <header className="terminal-page-heading"><div><h2>设置</h2></div></header>
    {feedback && <p className={'terminal-feedback' + (failed ? ' terminal-error' : '')}
      role={failed ? 'alert' : 'status'}>{feedback}</p>}
    {onAndroid && <PhonePermissions data={permissions}/>}
    <div className="terminal-columns">
      <div className="terminal-stack">
        <section className="terminal-card">
          <div className="terminal-card-heading"><span className="terminal-tile quiet"><Icon name="sliders"/></span>
            <div><h3>使用偏好</h3><p>排班、受控应用、戒烟和角色包</p></div>
          </div>
          <div className="terminal-actions">
            <button className="terminal-button" disabled={!data || locked || busy} onClick={editGate}>管控配置</button>
            <button className="terminal-button" disabled={busy} onClick={editQuit}>戒烟设置</button>
            <button className="terminal-button" disabled={!libraryReady || busy} onClick={editPacks}>角色包</button>
          </div>
          {locked && <p className="terminal-muted">临时管控和锁定结束后可修改管控配置。</p>}
        </section>
        <section className="terminal-card terminal-settings-villa">
          <div className="terminal-card-heading"><span className="terminal-tile quiet"><Icon name="door"/></span>
            <div><h3>别墅偏好</h3></div>
          </div>
          <label className="terminal-check"><input type="checkbox" checked={display.sound} disabled={busy}
            onChange={event => changeDisplay({ ...display, sound: event.target.checked })}/>音效</label>
          <label>剧情阅读方式<select value={display.reading} disabled={busy}
            onChange={event => changeDisplay({ ...display, reading: event.target.value === 'concise' ? 'concise' : 'immersive' })}>
            <option value="immersive">沉浸</option><option value="concise">简洁</option>
          </select></label>
        </section>
      </div>
      <div className="terminal-stack">
        <section className="terminal-card">
          <div className="terminal-card-heading"><span className="terminal-tile quiet"><Icon name="archive"/></span>
            <div><h3>本机备份</h3><p>门禁规则、角色包、戒烟记录、别墅存档和阅读偏好</p></div>
          </div>
          <div className="terminal-actions">
            <button className="terminal-button primary" disabled={busy || !exporting} onClick={() => void save()}>导出本机备份</button>
            <button className="terminal-button" disabled={busy || !libraryReady || locked || !data} onClick={() => void open()}>导入本机备份</button>
          </div>
          <input ref={input} type="file" accept=".json,application/json" aria-label="选择备份文件" hidden
            onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; void read(file) }}/>
        </section>
        <section className="terminal-card">
          <div className="terminal-card-heading"><span className="terminal-tile quiet"><Icon name="x"/></span>
            <div><h3>清理本机记录</h3></div>
          </div>
          <div className="terminal-actions">
            {onAndroid && <button className="terminal-button" disabled={busy || resetDisabled}
              onClick={() => setEraseKind('usage')}>{erase.usage.title}</button>}
            <button className="terminal-button" disabled={busy} onClick={() => setEraseKind('quit')}>{erase.quit.title}</button>
            <button className="terminal-button" disabled={busy} onClick={() => setEraseKind('villa')}>{erase.villa.title}</button>
          </div>
          {onAndroid && data && <QuotaResetStatus data={data} now={now}/>}
        </section>
      </div>
    </div>
    {pending && <Modal title="恢复本机备份" onClose={busy ? undefined : () => setPending(undefined)} className="terminal-modal">
      <div className="terminal-panel-flow">
        <p>将用 {deadline(pending.createdAt)} 的备份替换角色包、门禁规则、戒烟记录和别墅存档。设备授权与用量归零冷却留在本机。</p>
        {failed && <p className="terminal-error" role="alert">{feedback}</p>}
        <button className="terminal-button primary" disabled={busy || locked} onClick={() => void apply(pending)}>确认恢复</button>
      </div>
    </Modal>}
    {eraseKind && <Modal title={erase[eraseKind].title} onClose={busy ? undefined : () => setEraseKind(undefined)} className="terminal-modal">
      <div className="terminal-panel-flow">
        <p>{erase[eraseKind].text}</p>
        <button className="terminal-button primary" disabled={busy || eraseKind === 'usage' && resetDisabled}
          onClick={() => void confirmErase(eraseKind)}>{eraseKind === 'usage' ? '确认归零' : '确认删除'}</button>
      </div>
    </Modal>}
  </main>
}
