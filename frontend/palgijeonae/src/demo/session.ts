import type { SocialProvider } from '@/api/users'

// 정적 데모의 "로그인 세션". 실제 서비스의 refresh_token 쿠키 대신 localStorage에 둔다.
// 데모 핸들러(POST /auth/reissue)가 이 값을 보고 세션 복구 여부를 정하므로, 새로고침해도 로그인이 유지된다.
const SESSION_KEY = 'palgijeone:demo-session'

export interface DemoSession {
    provider: SocialProvider
    name: string
}

export const DEMO_EMAIL = 'demo@palgijeonae.example'

export function readDemoSession(): DemoSession | null {
    try {
        const raw = localStorage.getItem(SESSION_KEY)
        return raw ? (JSON.parse(raw) as DemoSession) : null
    } catch {
        return null
    }
}

export function startDemoSession(provider: SocialProvider): void {
    localStorage.setItem(SESSION_KEY, JSON.stringify({ provider, name: '데모 사용자' } satisfies DemoSession))
}

export function updateDemoSessionName(name: string): void {
    const session = readDemoSession()
    if (session) {
        localStorage.setItem(SESSION_KEY, JSON.stringify({ ...session, name }))
    }
}

export function endDemoSession(): void {
    localStorage.removeItem(SESSION_KEY)
}
