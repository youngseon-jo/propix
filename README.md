# 누끼봇

사이트: https://nukki-bot.vercel.app

사진 배경을 지우고(누끼) 피사체를 1:1 정사각형 가운데에 맞춰 PNG로 저장하는 웹앱. 배경 제거는 브라우저 안에서 돌아가서 사진이 서버로 가지 않는다(처음 한 번 AI 모델을 staticimgly.com에서 내려받는다).

## 명령

| 명령 | 하는 일 |
| --- | --- |
| `npm install` | 의존성 설치 |
| `npm run dev` | 개발 서버 (http://localhost:5173) |
| `npm run typecheck` | 타입 검사 |
| `npm run lint` | 린트 (oxlint) |
| `npm test` | 단위 테스트 (vitest) |
| `npm run build` | 배포용 빌드 → `dist/` |
| `npx vercel deploy --prod` | Vercel 배포 (https://nukki-bot.vercel.app) |

## 구조

- `src/square.ts` — 피사체 영역 찾기, 정사각형 배치 계산(전체 모드·얼굴 모드) (테스트: `src/square.test.ts`)
- `src/App.tsx` — 화면, 배경 제거·얼굴 인식(MediaPipe) 호출, 미리보기, 저장(폰: 공유 메뉴, PC: 다운로드)

## 라이선스 주의

배경 제거 라이브러리 `@imgly/background-removal`은 AGPL-3.0이다. 앱을 다른 사람에게 서비스하면 그 사람들이 이 앱의 소스 코드를 받을 수 있어야 한다(예: 공개 저장소 링크).
