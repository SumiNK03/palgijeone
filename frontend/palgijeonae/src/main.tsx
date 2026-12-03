import './instrument'
import './index.css'

import * as Sentry from '@sentry/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { getRetryDelay, shouldRetryQuery } from '@/api/core/queryRetry.ts'

import App from './App.tsx'
import ErrorBoundary from './components/common/ErrorBoundary/index.tsx'

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: shouldRetryQuery, retryDelay: getRetryDelay } },
})

// 정적 데모(GitHub Pages)에서는 백엔드 대신 MSW 워커가 API에 응답한다. 첫 요청 전에 워커가 준비돼야 해서 렌더 전에 기다린다.
// 플래그를 상수로 비교하고 동적 import로 불러서, 데모가 꺼진 빌드에는 MSW 코드가 들어가지 않는다.
async function enableDemoMocking() {
  if (import.meta.env.VITE_STATIC_DEMO !== 'true') return

  const { worker } = await import('./demo/browser.ts')
  await worker.start({
    serviceWorker: { url: `${import.meta.env.BASE_URL}mockServiceWorker.js` },
    onUnhandledFrame: 'bypass',
  })
}

enableDemoMocking().then(() => {
  createRoot(document.getElementById('root')!, {
    onUncaughtError: Sentry.reactErrorHandler(),
    onCaughtError: Sentry.reactErrorHandler(),
    onRecoverableError: Sentry.reactErrorHandler(),
  }).render(
    <StrictMode>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <App />
        </QueryClientProvider>
      </ErrorBoundary>
    </StrictMode>,
  )
})
