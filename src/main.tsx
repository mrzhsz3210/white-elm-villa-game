import { createRoot } from 'react-dom/client'
import { TerminalApp } from './terminal/TerminalApp.tsx'
import { recoverLocalBackup } from './terminal/backup.ts'
import './style.css'
import './terminal/terminal.css'

const root = document.getElementById('root')
if (!root) throw new Error('缺少应用容器。')
const app = createRoot(root)
void recoverLocalBackup().then(
  () => app.render(<TerminalApp/>),
  () => app.render(<TerminalApp recoveryFault="未能同步上次恢复的本机记录。可在设置里重新导入备份。"/>),
)
