import { setupWorker } from 'msw/browser'

import { handlers } from '@/test/mocks/handlers'

import { demoHandlers } from './handlers'

// 데모 핸들러를 앞에 두어, 같은 요청은 데모 핸들러가 먼저 처리한다.
export const worker = setupWorker(...demoHandlers, ...handlers)
