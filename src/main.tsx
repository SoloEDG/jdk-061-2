import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Workspace } from './app/Workspace'
import './style.css'

createRoot(document.getElementById('root')!).render(<StrictMode><Workspace /></StrictMode>)
