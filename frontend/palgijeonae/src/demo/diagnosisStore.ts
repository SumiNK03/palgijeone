import { ProcessingStatusType, ResultStatus, SourceType } from '@/api/types/common'
import {
  AssessmentStatus,
  Determination,
  type DiagnosesDetail,
  PipelineStage,
  type ProductProgress,
  type ProductResult,
  type Question,
  RiskLevel,
  StageStatus,
  ToolName,
} from '@/api/types/product'
import type { MyProductItem } from '@/pages/Products/types'
import { buildFinding, buildToolReview } from '@/test/mocks/fixtures'

// 정적 데모용 진단 상태 저장소. 서버 대신 브라우저 메모리(+ localStorage)에 진단서·상품과 진행 단계를 들고 있다.
// GET 조회가 일어날 때마다 진행 단계가 한 칸씩 올라가서, 폴링 몇 번 뒤에 진단이 끝난다.

const STORAGE_KEY = 'palgijeone:demo-diagnoses'

/** 폴링 간격. 마지막 단계(6)까지 약 9초 걸린다. */
export const DEMO_POLL_INTERVAL_MS = 1500

// 0 대기 → 1 추출 → 2 분야 선택 → 3 분야 검토(질문이 있으면 여기서 답변 대기) → 4 종합 → 5 검증 → 6 완료
const FINAL_STEP = 6
const QUESTION_STEP = 3

type Scenario = 'electrical' | 'children' | 'general'

export interface DemoProduct {
  productId: string
  diagnosesId: string
  productName: string
  sourceType: SourceType
  sourceUrl: string | null
  sourceText: string | null
  imageKeys: string[]
  scenario: Scenario
  step: number
  answerText: string | null
  createdAt: string
}

interface DemoDiagnoses {
  diagnosesId: string
  createdAt: string
  productIds: string[]
}

interface PersistedState {
  diagnoses: DemoDiagnoses[]
  products: DemoProduct[]
}

let state: PersistedState = load()
// 업로드한 대표 이미지는 크기 때문에 localStorage에 넣지 않고 메모리의 blob URL로만 들고 있다. (새로고침하면 사라져 기본 이미지로 보인다)
const productImageUrls = new Map<string, string>()

function load(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return JSON.parse(raw) as PersistedState
  } catch {
    // 저장된 값이 깨졌거나 저장소를 쓸 수 없으면 빈 상태로 시작한다.
  }
  return { diagnoses: [], products: [] }
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // 저장 실패(용량 등)는 데모 동작에 영향이 없어 무시한다.
  }
}

const newId = (prefix: string) => `${prefix}-${crypto.randomUUID()}`

function detectScenario(productName: string): Scenario {
  if (/어린이|장난감|유아|아기|완구|토이|kid|toy/i.test(productName)) return 'children'
  if (/전기|마사지|팬|가습|이어폰|충전|무선|fan|massage/i.test(productName)) return 'electrical'
  return 'general'
}

const needsQuestion = (product: DemoProduct) => product.scenario === 'electrical'

export interface NewDemoProduct {
  productName: string
  sourceType: SourceType
  sourceUrl?: string
  sourceText?: string
  productImageKey?: string
  imageKeys?: string[]
}

export function createDiagnoses(items: NewDemoProduct[]): string {
  const diagnosesId = newId('diagnoses')
  const createdAt = new Date().toISOString()
  const products = items.map<DemoProduct>((item) => ({
    productId: newId('product'),
    diagnosesId,
    productName: item.productName,
    sourceType: item.sourceType,
    sourceUrl: item.sourceUrl ?? null,
    sourceText: item.sourceText ?? null,
    imageKeys: item.imageKeys ?? [],
    scenario: detectScenario(item.productName),
    step: 0,
    answerText: null,
    createdAt,
  }))

  state.products.push(...products)
  state.diagnoses.push({ diagnosesId, createdAt, productIds: products.map((product) => product.productId) })
  items.forEach((item, index) => {
    const imageUrl = item.productImageKey ? uploadedImageUrls.get(item.productImageKey) : undefined
    if (imageUrl) productImageUrls.set(products[index].productId, imageUrl)
  })
  persist()
  return diagnosesId
}

// S3 PUT 핸들러가 받은 파일을 key별 blob URL로 기억해 두었다가, 진단 제출 시 상품에 연결한다.
const uploadedImageUrls = new Map<string, string>()
export function rememberUpload(key: string, file: Blob) {
  if (file.type.startsWith('image/')) {
    uploadedImageUrls.set(key, URL.createObjectURL(file))
  }
}

const findProduct = (productId: string) => state.products.find((product) => product.productId === productId)

export const hasDiagnoses = (diagnosesId: string) => state.diagnoses.some((diagnoses) => diagnoses.diagnosesId === diagnosesId)

// 질문 답변을 기다리는 중인지: 질문 단계에 도달했고 아직 답하지 않았다.
const isAwaitingInput = (product: DemoProduct) => needsQuestion(product) && product.step >= QUESTION_STEP && product.answerText === null

// 조회 한 번에 진행 단계를 한 칸 올린다. 완료된 상품과 답변을 기다리는 상품은 멈춰 있다.
function advance(product: DemoProduct) {
  if (product.step >= FINAL_STEP) return
  if (needsQuestion(product) && product.step === QUESTION_STEP && product.answerText === null) return
  product.step += 1
}

function buildProgresses(product: DemoProduct): ProductProgress[] {
  const { step } = product
  const tool = product.scenario === 'electrical' ? ToolName.Electrical : product.scenario === 'children' ? ToolName.Children : ToolName.Customs
  const status = (doneAt: number) => (step > doneAt ? StageStatus.Completed : StageStatus.Started)

  const progresses: ProductProgress[] = []
  if (step >= 1) progresses.push({ stage: PipelineStage.Extraction, toolName: null, stageStatus: status(1) })
  if (step >= 2) progresses.push({ stage: PipelineStage.Selection, toolName: null, stageStatus: status(2) })
  if (step >= 3) progresses.push({ stage: PipelineStage.ToolExecution, toolName: tool, stageStatus: status(3) })
  if (step >= 4) progresses.push({ stage: PipelineStage.Aggregation, toolName: null, stageStatus: status(4) })
  if (step >= 5) progresses.push({ stage: PipelineStage.Verification, toolName: null, stageStatus: status(5) })
  if (step >= 6) progresses.push({ stage: PipelineStage.Finalization, toolName: null, stageStatus: StageStatus.Completed })
  return progresses
}

function buildQuestions(product: DemoProduct): Question[] {
  if (!needsQuestion(product) || product.step < QUESTION_STEP) return []
  return [
    {
      questionId: `${product.productId}-question-1`,
      questionRound: 1,
      questionOrder: 1,
      questionText: '이 상품을 구매대행으로 파나요, 아니면 미리 사입해서 파나요?',
      helpText: '주문을 받은 뒤 공급사가 소비자에게 바로 보내면 구매대행, 미리 재고를 들여와 창고에 두면 사입입니다.',
      answerText: product.answerText,
    },
  ]
}

const LEGAL_SOURCE = {
  findingLegalSourceId: 'demo-legal-source',
  sourceName: '국가법령정보센터',
  lawName: '전기용품 및 생활용품 안전관리법',
  article: '제5조',
  quotedText: '안전인증대상제품을 제조·수입하려는 자는 안전인증기관으로부터 안전인증을 받아야 한다.',
  sourceUrl: 'https://www.law.go.kr',
  effectiveDate: '2025-01-01',
}

function buildResult(product: DemoProduct): Pick<ProductResult, 'resultStatus' | 'summary' | 'toolReviews' | 'requiredActions' | 'notices'> {
  const notices = ['포트폴리오 데모에서 만든 예시 결과예요. 실제 AI 진단은 수행하지 않았어요.']
  // 구매대행으로 판매한다고 답한 전기용품은 인증 의무가 없어 "허용"으로 보여 준다.
  const isAgent = product.answerText?.includes('구매대행') ?? false

  if (product.scenario === 'children') {
    return {
      resultStatus: ResultStatus.DirectImportCertificationRequired,
      summary: '어린이제품 안전인증(KC)이 필요한 상품이에요.',
      toolReviews: [
        buildToolReview({
          productToolReviewId: `${product.productId}-review-children`,
          toolName: ToolName.Children,
          findings: [
            buildFinding({
              productFindingId: `${product.productId}-finding-children`,
              subject: '어린이제품 안전인증',
              determination: Determination.Required,
              riskLevel: RiskLevel.High,
              summary: '어린이 대상 완구는 안전인증을 받아야 해요.',
              rationale: '어린이제품 안전 특별법에 따라 안전인증대상 어린이제품은 판매 전에 인증이 필요해요.',
              legalSources: [{ ...LEGAL_SOURCE, lawName: '어린이제품 안전 특별법', article: '제6조' }],
            }),
          ],
        }),
      ],
      requiredActions: ['어린이제품 안전인증(KC) 취득 후 판매하세요.', '제품 표면에 KC 인증 표시와 사용 연령을 표기하세요.'],
      notices,
    }
  }

  if (product.scenario === 'electrical' && !isAgent) {
    return {
      resultStatus: ResultStatus.DirectImportCertificationRequired,
      summary: '사입(직수입)으로 판매하려면 전기용품 안전인증이 필요해요.',
      toolReviews: [
        buildToolReview({
          productToolReviewId: `${product.productId}-review-electrical`,
          toolName: ToolName.Electrical,
          findings: [
            buildFinding({
              productFindingId: `${product.productId}-finding-electrical`,
              legalSources: [LEGAL_SOURCE],
            }),
          ],
        }),
      ],
      requiredActions: ['안전인증(KC) 취득 후 수입·판매하세요.'],
      notices,
    }
  }

  const tool = product.scenario === 'electrical' ? ToolName.Electrical : ToolName.Customs
  return {
    resultStatus: ResultStatus.PurchasingAgentAllowed,
    summary: '구매대행으로 판매 가능한 상품이에요.',
    toolReviews: [
      buildToolReview({
        productToolReviewId: `${product.productId}-review-general`,
        toolName: tool,
        findings: [
          buildFinding({
            productFindingId: `${product.productId}-finding-general`,
            subject: tool === ToolName.Electrical ? '전기용품 안전인증' : '통관 요건',
            determination: Determination.NotRequired,
            riskLevel: RiskLevel.Low,
            summary: '구매대행으로 판매하면 별도 인증이 필요하지 않아요.',
            rationale: '소비자 개인이 사용할 목적의 구매대행은 안전인증 의무 대상이 아니에요.',
            legalSources: [],
          }),
        ],
      }),
    ],
    requiredActions: [],
    notices,
  }
}

function toProductResult(product: DemoProduct): ProductResult {
  const awaiting = isAwaitingInput(product)
  const completed = product.step >= FINAL_STEP
  const processingStatus = completed
    ? ProcessingStatusType.Completed
    : awaiting
      ? ProcessingStatusType.AwaitingInput
      : product.step === 0
        ? ProcessingStatusType.Pending
        : ProcessingStatusType.InProgress

  return {
    productId: product.productId,
    diagnosesId: product.diagnosesId,
    productName: product.productName,
    productImageUrl: productImageUrls.get(product.productId) ?? null,
    sourceType: product.sourceType,
    sourceUrl: product.sourceUrl,
    sourceText: product.sourceText,
    imageUrls: [],
    processingStatus,
    progresses: buildProgresses(product),
    questions: buildQuestions(product),
    failure: null,
    assessmentStatus: completed ? AssessmentStatus.Completed : null,
    ...(completed
      ? buildResult(product)
      : { resultStatus: null, summary: null, toolReviews: [], requiredActions: [], notices: [] }),
  }
}

/** 상품 단건 조회. 조회할 때마다 진행 단계가 올라간다. 없는 상품이면 null. */
export function readProduct(productId: string): ProductResult | null {
  const product = findProduct(productId)
  if (!product) return null
  advance(product)
  persist()
  return toProductResult(product)
}

/** 진단서 조회. 조회할 때마다 안의 상품들의 진행 단계가 올라간다. 없는 진단서면 null. */
export function readDiagnoses(diagnosesId: string): DiagnosesDetail | null {
  const diagnoses = state.diagnoses.find((item) => item.diagnosesId === diagnosesId)
  if (!diagnoses) return null

  const products = state.products.filter((product) => product.diagnosesId === diagnosesId)
  products.forEach(advance)
  persist()

  const done = products.every((product) => product.step >= FINAL_STEP)
  return {
    diagnosesId,
    processingStatus: done ? ProcessingStatusType.Completed : ProcessingStatusType.InProgress,
    pollIntervalMs: done ? null : DEMO_POLL_INTERVAL_MS,
    products: products.map(toProductResult),
    createdAt: diagnoses.createdAt,
    updatedAt: new Date().toISOString(),
  }
}

export function submitAnswer(productId: string, answerText: string): boolean {
  const product = findProduct(productId)
  if (!product) return false
  product.answerText = answerText
  persist()
  return true
}

/** 실패 재시도·재진단: 처음부터 다시 진행한다. */
export function restartProduct(productId: string): boolean {
  const product = findProduct(productId)
  if (!product) return false
  product.step = 0
  product.answerText = null
  persist()
  return true
}

export function deleteProduct(productId: string): boolean {
  const product = findProduct(productId)
  if (!product) return false
  state.products = state.products.filter((item) => item.productId !== productId)
  const diagnoses = state.diagnoses.find((item) => item.diagnosesId === product.diagnosesId)
  if (diagnoses) {
    diagnoses.productIds = diagnoses.productIds.filter((id) => id !== productId)
    if (diagnoses.productIds.length === 0) {
      state.diagnoses = state.diagnoses.filter((item) => item !== diagnoses)
    }
  }
  productImageUrls.delete(productId)
  persist()
  return true
}

/** 회원 탈퇴 등으로 데모 데이터를 모두 비운다. */
export function resetDiagnoses() {
  state = { diagnoses: [], products: [] }
  productImageUrls.clear()
  persist()
}

export interface ListQuery {
  resultStatus?: ResultStatus
  keyword?: string
  page: number
  size: number
  sort: 'LATEST' | 'OLDEST'
}

/** 마이페이지 상품 목록. 조회로는 진행 단계가 올라가지 않는다. */
export function listProducts({ resultStatus, keyword, page, size, sort }: ListQuery) {
  const matched = state.products
    .map(toProductResult)
    .filter((product) => !resultStatus || product.resultStatus === resultStatus)
    .filter((product) => !keyword || product.productName.toLowerCase().includes(keyword.toLowerCase()))
    .map<MyProductItem>((product) => ({
      productId: product.productId,
      diagnosesId: product.diagnosesId,
      productName: product.productName,
      productImageUrl: product.productImageUrl,
      sourceType: product.sourceType,
      processingStatus: product.processingStatus,
      resultStatus: product.resultStatus,
      createdAt: findProduct(product.productId)!.createdAt,
    }))
    .sort((a, b) => (sort === 'OLDEST' ? a.createdAt.localeCompare(b.createdAt) : b.createdAt.localeCompare(a.createdAt)))

  const totalElements = matched.length
  const totalPages = Math.max(1, Math.ceil(totalElements / size))
  return {
    products: matched.slice(page * size, page * size + size),
    pageInfo: { page, size, totalElements, totalPages, hasNext: page + 1 < totalPages },
  }
}
