import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import { AuthProvider } from '@/lib/auth'
import { PrefsProvider, usePrefs } from '@/lib/prefs'
import App from './App'
import './index.css'

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
})

function ThemedToaster() {
  const { theme, lang } = usePrefs()
  return <Toaster theme={theme} dir={lang === 'ur' ? 'rtl' : 'ltr'} position={lang === 'ur' ? 'top-left' : 'top-right'} richColors closeButton
    toastOptions={{ style: { fontFamily: "Inter, 'Noto Nastaliq Urdu', sans-serif" } }} />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <PrefsProvider>
            <App />
            <ThemedToaster />
          </PrefsProvider>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
