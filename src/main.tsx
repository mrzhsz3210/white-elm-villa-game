import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './style.css'

const root = document.getElementById('root')
if (!root) throw new Error('缺少应用容器。')
createRoot(root).render(<App/>)
