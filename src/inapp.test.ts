import { describe, expect, it } from 'vitest'
import { detectInApp, externalUrl } from './inapp'

const KAKAO = 'Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36;KAKAOTALK 2410130'
const LINE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari Line/14.9.0'
const INSTA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 320.0.0'
const SAMSUNG = 'Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 SamsungBrowser/25.0 Chrome/121.0 Mobile Safari/537.36'

describe('detectInApp', () => {
  it('카톡·라인·인스타를 가린다', () => {
    expect(detectInApp(KAKAO)).toBe('kakao')
    expect(detectInApp(LINE)).toBe('line')
    expect(detectInApp(INSTA)).toBe('other')
  })
  it('일반 브라우저는 null', () => {
    expect(detectInApp(SAMSUNG)).toBeNull()
  })
})

describe('externalUrl', () => {
  const href = 'https://propix-app.vercel.app/'
  it('카톡은 외부 열기 스킴', () => {
    expect(externalUrl('kakao', href, true)).toBe('kakaotalk://web/openExternal?url=https%3A%2F%2Fpropix-app.vercel.app%2F')
  })
  it('라인은 openExternalBrowser=1을 붙인다', () => {
    expect(externalUrl('line', href, false)).toBe('https://propix-app.vercel.app/?openExternalBrowser=1')
  })
  it('다른 앱: 안드로이드는 크롬 intent, 아이폰은 null', () => {
    expect(externalUrl('other', href, true)).toBe('intent://propix-app.vercel.app/#Intent;scheme=https;package=com.android.chrome;end')
    expect(externalUrl('other', href, false)).toBeNull()
  })
})
