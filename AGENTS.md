# 누끼봇 (nukki-bot) — agent instructions

**Any agent (Codex/GPT, Claude Code, others): read these first, in order.**
1. [docs/STATUS.md](docs/STATUS.md) — where the work stopped, the next step, pending user decisions.
2. [docs/CONVERSATION.md](docs/CONVERSATION.md) — the user's conversation log with every agent, newest last. Local only: git-ignored, never commit it (public repo).
3. [CLAUDE.md](CLAUDE.md) — project rules. They apply to every agent, not only Claude.

Talk to the user in Korean, beginner-friendly.

## 대화 기록 규칙 (모든 에이전트 필수)

1. 사용자 요청 하나에 답할 때마다 `docs/CONVERSATION.md` 맨 아래에 항목 하나를 추가한다.
2. 형식은 `docs/CONVERSATION.md` 상단 템플릿: 날짜(KST), 에이전트, 요청, 한 일, 결론·결정, 파일.
3. 사용자 결정, 다음 할 일, 미확인 사항이 바뀌면 `docs/STATUS.md`도 갱신한다.
4. 상대 에이전트의 결론과 다르게 판단하면 "이전 결론과 다름: …"으로 근거와 함께 적는다.
5. 비밀번호·API 키·토큰, 친구 실명·사진은 기록하지 않는다.
6. `docs/CONVERSATION.md`는 로컬 전용이다(.gitignore). 공개 저장소라 커밋하지 않는다. 결정·다음 할 일은 커밋되는 STATUS.md·개발일지에 남긴다.

## 작업 마무리 규칙 (모든 에이전트 필수)

저장소: https://github.com/youngseon-jo/nukki-bot (public, AGPL-3.0), 브랜치 `main`. 배포: https://nukki-bot.vercel.app (Vercel, `main` 푸시 시 자동 배포. 수동: `npx vercel deploy --prod`).

1. 한 단계가 끝나면: 확인(코드가 생기면 타입·린트·테스트) → STATUS.md·CONVERSATION.md 갱신 → 개발일지 → 마지막 줄에 "커밋할까요?"라고 묻는다.
2. 승인받으면 직접 커밋, 이어서 푸시도 묻고 승인받으면 푸시. `--force`·`--no-verify` 금지. 메시지는 Conventional Commits.
3. `feat`·`fix` 커밋과 중요한 기획 결정마다 같은 커밋에 `docs/devlog/YYYY-MM-DD-<주제>.md`를 쓴다. 한 일, 부딪힌 문제, 고른 방법과 이유, 버린 대안을 적는다.

## 전체 작업 공간 공통 규칙

이 PC에서는 세션 시작 시 D:/Project/RULES.md와 D:/Project/development/RULES.md를 읽고 이 프로젝트의 고유 지침 및 인수인계 기록을 함께 적용한다. 공통 파일이 없는 다른 PC에서는 현재 저장소의 규칙으로 진행한다.
