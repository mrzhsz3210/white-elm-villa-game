import { createRoot } from 'react-dom/client'
import { TerminalApp } from './terminal/TerminalApp.tsx'
import './style.css'
import './terminal/terminal.css'

const root = document.getElementById('root')
if (!root) throw new Error('缺少应用容器。')
createRoot(root).render(<TerminalApp/>)
