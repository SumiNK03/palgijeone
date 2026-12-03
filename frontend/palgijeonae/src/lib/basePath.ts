// Vite의 base(예: GitHub Pages의 '/palgijeone/') 아래에서 앱이 서비스될 때를 위한 경로 유틸.
// base가 '/'이면 모든 값이 기존과 같다.

/** BrowserRouter의 basename. 끝 슬래시를 뗀다. ('/palgijeone/' → '/palgijeone', '/' → '/') */
export const ROUTER_BASENAME = import.meta.env.BASE_URL.replace(/\/+$/, '') || '/'

/** 라우트 경로('/login')를 base가 붙은 실제 URL 경로('/palgijeone/login')로 바꾼다. window.location에 직접 대입할 때 쓴다. */
export const withBase = (path: string): string => `${ROUTER_BASENAME === '/' ? '' : ROUTER_BASENAME}${path}`

/** 현재 주소의 pathname에서 base를 뗀 라우트 경로를 돌려준다. */
export const stripBase = (pathname: string): string =>
    ROUTER_BASENAME !== '/' && pathname.startsWith(ROUTER_BASENAME) ? pathname.slice(ROUTER_BASENAME.length) || '/' : pathname
