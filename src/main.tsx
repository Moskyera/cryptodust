import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { ErrorBoundary } from './components/ErrorBoundary'
import './index.css'
import './market-table.css'
import './interface.css'

const container = document.getElementById('root')!

// Remove the static boot splash from index.html before React takes over the container.
document.getElementById('boot')?.remove()

ReactDOM.createRoot(container).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
)
