import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'

function App() {
  const [status, setStatus] = useState('连接中…')
  useEffect(() => {
    fetch('/api/v1/health').then(response => response.json()).then(body => {
      setStatus(body.ok && body.version === 1 ? '本地服务已连接' : '服务不可用')
    }).catch(() => setStatus('服务不可用'))
  }, [])
  return <main><h1>BotCamp</h1><p>{status}</p></main>
}

createRoot(document.getElementById('root')!).render(<App />)
