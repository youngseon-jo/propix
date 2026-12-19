# 누끼봇 (nukki-bot)

사진을 넣으면 배경을 지우고(누끼), 피사체를 1:1 정사각형 캔버스의 가로·세로 중앙에 맞춰 저장하게 해 주는 도구. 사용자 본인과 친구들이 폰·PC에서 쓴다. 웹앱(Vite + React + TypeScript, 브라우저 안 배경 제거 `@imgly/background-removal`). 실행·검사 명령: [README.md](README.md).

## 작업 방식
- **세션 시작 시** [docs/STATUS.md](docs/STATUS.md)와 [docs/CONVERSATION.md](docs/CONVERSATION.md)의 최근 항목부터 읽는다.
- **대화 기록 규칙은 [AGENTS.md](AGENTS.md)를 따른다.** `docs/CONVERSATION.md`는 로컬 전용(git 제외, 공개 저장소라 커밋 금지). 사용자 요청에 답할 때마다 `docs/CONVERSATION.md`에 항목을 추가하고, 결정·다음 할 일이 바뀌면 STATUS.md를 갱신한다.
- 코드를 쓰기 전에 계획을 먼저 보여 주고 승인받는다.
- 사용자 사진(친구 얼굴 등)은 저장소에 올리지 않는다. 테스트 사진은 `samples/`(git 제외)에 둔다.
- 비밀번호·키는 어떤 파일에도 적지 않는다. `.env*`는 커밋 금지(예시는 `.env.example`).
- **커밋·푸시와 개발일지는 [AGENTS.md](AGENTS.md) "작업 마무리 규칙"을 따른다.** 커밋·푸시는 매번 묻고 승인받으면 직접 한다.

## 전체 작업 공간 공통 규칙

이 PC에서는 세션 시작 시 D:/Project/RULES.md와 D:/Project/development/RULES.md를 읽고 이 프로젝트의 고유 지침 및 인수인계 기록을 함께 적용한다. 공통 파일이 없는 다른 PC에서는 현재 저장소의 규칙으로 진행한다.
