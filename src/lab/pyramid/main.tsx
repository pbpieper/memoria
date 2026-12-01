import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { PyramidLab } from './PyramidLab'
import '@/index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PyramidLab />
  </StrictMode>,
)
