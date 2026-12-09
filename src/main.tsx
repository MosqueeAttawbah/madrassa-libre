import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { direction, locale } from './lib/i18n'
import { initNative } from './lib/native/init'
import { miseAJourAutomatique } from './lib/native/update'
import './index.css'

document.documentElement.lang = locale.slice(0, 2)
document.documentElement.dir = direction
void initNative()
miseAJourAutomatique()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
