// 백엔드 없이 MSW 목업으로만 동작하는 정적 데모(GitHub Pages 배포용) 여부. VITE_STATIC_DEMO=true일 때만 켜진다.
export const IS_STATIC_DEMO = import.meta.env.VITE_STATIC_DEMO === 'true'
