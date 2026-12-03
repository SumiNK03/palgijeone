import { http, HttpResponse } from 'msw'

import type { ResultStatus } from '@/api/types/common'
import type { PresignedFile } from '@/api/uploads'
import { type SocialProvider, type UserInfo } from '@/api/users'
import { API_URL } from '@/test/mocks/handlers'
import { errorResponse, successResponse } from '@/test/mocks/responses'

import {
  createDiagnoses,
  deleteProduct,
  listProducts,
  type NewDemoProduct,
  readDiagnoses,
  readProduct,
  rememberUpload,
  resetDiagnoses,
  restartProduct,
  submitAnswer,
} from './diagnosisStore'
import { DEMO_EMAIL, endDemoSession, readDemoSession, updateDemoSessionName } from './session'

// 데모 전용 핸들러. 기존 테스트 핸들러(src/test/mocks/handlers.ts)보다 앞에 두어 먼저 적용되고,
// 여기서 다루지 않는 API(법령 개정 알림, 알림 설정 등)는 테스트 핸들러의 기본 응답을 그대로 쓴다.

// 서명 검증 없이 sub만 읽는 앱의 jwt 유틸(Sentry 유저 식별용)이 읽을 수 있는 모양의 가짜 토큰
const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
const DEMO_ACCESS_TOKEN = `${encode({ alg: 'none' })}.${encode({ sub: 'demo-user' })}.demo`

// presigned URL은 같은 출처의 경로로 발급해 CORS 사전 요청 없이 PUT이 곧바로 MSW에 잡히게 한다.
const DEMO_UPLOAD_PATH = '/demo-upload'

const notFound = () => errorResponse(404, { code: 'COMMON-404', message: '데모 데이터에서 찾을 수 없어요. 새로 업로드해서 진단해 보세요.' })

const currentUser = (): UserInfo | null => {
  const session = readDemoSession()
  return session ? { name: session.name, email: DEMO_EMAIL, socialProvider: session.provider as SocialProvider } : null
}

interface PresignedRequestBody {
  files: { type: string; fileName: string; fileSize: number }[]
}

export const demoHandlers = [
  // 세션 복구. 데모 로그인을 마친 브라우저에서만 토큰을 준다.
  http.post(`${API_URL}/api/v1/auth/reissue`, () =>
    readDemoSession()
      ? successResponse({ accessToken: DEMO_ACCESS_TOKEN })
      : errorResponse(401, { code: 'AUTH-003', message: '로그인이 필요해요.' }),
  ),
  http.post(`${API_URL}/api/v1/auth/logout`, () => {
    endDemoSession()
    return successResponse(null)
  }),

  http.get(`${API_URL}/api/v1/users/me`, () => {
    const user = currentUser()
    return user ? successResponse(user) : errorResponse(401, { code: 'AUTH-003' })
  }),
  http.patch(`${API_URL}/api/v1/users/me`, async ({ request }) => {
    const { name } = (await request.json()) as { name: string }
    updateDemoSessionName(name)
    return successResponse(currentUser())
  }),
  http.delete(`${API_URL}/api/v1/users/me`, () => {
    endDemoSession()
    resetDiagnoses()
    return successResponse(null)
  }),

  // 업로드: presigned URL 발급 → PUT(파일은 저장하지 않고 미리보기용 blob URL만 기억)
  http.post(`${API_URL}/api/v1/presigned-url`, async ({ request }) => {
    const { files } = (await request.json()) as PresignedRequestBody
    const presignedFiles: PresignedFile[] = files.map((file) => {
      const key = `uploads/${crypto.randomUUID()}-${file.fileName}`
      return { fileName: file.fileName, key, presignedUrl: `${DEMO_UPLOAD_PATH}/${key}`, contentType: 'image/png' }
    })
    return successResponse({ files: presignedFiles })
  }),
  http.put(`${DEMO_UPLOAD_PATH}/*`, async ({ request }) => {
    const key = decodeURIComponent(new URL(request.url).pathname.slice(DEMO_UPLOAD_PATH.length + 1))
    rememberUpload(key, await request.blob())
    return new HttpResponse(null, { status: 200 })
  }),

  http.post(`${API_URL}/api/v1/diagnoses`, async ({ request }) => {
    const { products } = (await request.json()) as { products: NewDemoProduct[] }
    return successResponse({ diagnosesId: createDiagnoses(products) })
  }),
  http.get(`${API_URL}/api/v1/diagnoses/:diagnosesId`, ({ params }) => {
    const detail = readDiagnoses(String(params.diagnosesId))
    return detail ? successResponse(detail) : notFound()
  }),

  http.get(`${API_URL}/api/v1/products`, ({ request }) => {
    const query = new URL(request.url).searchParams
    return successResponse(
      listProducts({
        resultStatus: (query.get('resultStatus') as ResultStatus | null) ?? undefined,
        keyword: query.get('keyword') ?? undefined,
        page: Number(query.get('page') ?? 0),
        size: Number(query.get('size') ?? 10),
        sort: query.get('sortType') === 'OLDEST' ? 'OLDEST' : 'LATEST',
      }),
    )
  }),
  http.get(`${API_URL}/api/v1/products/:productId`, ({ params }) => {
    const product = readProduct(String(params.productId))
    return product ? successResponse(product) : notFound()
  }),
  http.delete(`${API_URL}/api/v1/products/:productId`, ({ params }) =>
    deleteProduct(String(params.productId)) ? successResponse(null) : notFound(),
  ),
  http.post(`${API_URL}/api/v1/products/:productId/answers`, async ({ request, params }) => {
    const { answers } = (await request.json()) as { answers: { questionId: string; answerText: string }[] }
    return submitAnswer(String(params.productId), answers.map((answer) => answer.answerText).join('\n')) ? successResponse(null) : notFound()
  }),
  http.post(`${API_URL}/api/v1/products/:productId/retry`, ({ params }) => (restartProduct(String(params.productId)) ? successResponse(null) : notFound())),
  http.post(`${API_URL}/api/v1/products/:productId/rediagnosis`, ({ params }) =>
    restartProduct(String(params.productId)) ? successResponse(null) : notFound(),
  ),
]
