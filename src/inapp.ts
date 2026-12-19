/** 파일 다운로드를 막는 앱 안 브라우저. 카톡·라인은 바깥 브라우저로 여는 방법이 따로 있다. */
export type InApp = 'kakao' | 'line' | 'other' | null

export function detectInApp(ua: string): InApp {
  if (/KAKAOTALK/i.test(ua)) return 'kakao'
  if (/\bLine\//i.test(ua)) return 'line'
  if (/Instagram|FBAN|FBAV|FB_IAB|NAVER\(inapp|BAND\//i.test(ua)) return 'other'
  return null
}

export const LINE_PARAM = 'openExternalBrowser'

/** 바깥 브라우저로 여는 주소. 아이폰의 다른 앱처럼 방법이 없으면 null(메뉴로 열라고 안내). */
export function externalUrl(app: InApp, href: string, android: boolean): string | null {
  if (app === 'kakao') return 'kakaotalk://web/openExternal?url=' + encodeURIComponent(href)
  if (app === 'line') {
    const u = new URL(href)
    u.searchParams.set(LINE_PARAM, '1') // 라인은 이 값이 붙은 주소를 기본 브라우저로 연다
    return u.toString()
  }
  if (app === 'other' && android) {
    const u = new URL(href)
    return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=com.android.chrome;end`
  }
  return null
}
