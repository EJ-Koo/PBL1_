# 회원가입 이메일 OTP 구현·배포 안내

작업 경로: `C:\Users\30770\Desktop\PBL1_`, 브랜치 `test`, 시작 커밋 `1d454a4`.
작업 시작 시 `git fetch origin test` 후 HEAD/origin 차이 0/0 확인. 커밋·푸시·운영 설정 변경은 수행하지 않았습니다.

## 구현 동작

1. 기존 회원가입 화면에서 이메일·비밀번호·확인 입력 후 회원가입을 누릅니다.
2. `/auth/signup` 성공 후 이메일 확인이 필요하면 같은 화면이 즉시 6자리 OTP 입력으로 바뀝니다. 추가 안내창 확인이나 로그인 화면 이동은 필요하지 않습니다.
3. 숫자만 최대 6자리로 입력되고, 전체 붙여넣기를 지원합니다. Android `email-otp`, iOS/web `one-time-code` 힌트, `oneTimeCode`, 숫자 키패드가 설정됩니다.
4. 6자리 완성 시 인증 완료 활성화. 인증 성공은 기존 `authSession.establish()`로 access/refresh token/user ID/email을 저장하고 자동 로그인합니다.
5. 10분 유효시간, 60초 재발송 대기. 절대 시각으로 계산하므로 새로고침·백그라운드 복귀가 대기시간을 새로 시작시키지 않습니다.
6. 재발송 성공 후 번호를 비우고 10분/60초를 다시 시작합니다. 실패 시 기존 번호·만료 시각은 유지합니다. 429 응답 후에는 재시도 대기합니다.
7. 이메일 수정은 새 가입 화면으로 돌아갑니다. 비밀번호·OTP는 저장하지 않습니다. 성공적인 가입 신청/재발송의 이메일과 만료·재발송 시각만 AsyncStorage에 저장합니다.
8. 다시 열면 미완료 인증 정보를 복원합니다. 저장소를 사용할 수 없거나 다른 기기라면 로그인 화면의 ‘이메일 인증 계속하기’에서 이메일을 다시 입력할 수 있습니다. 이전 발급 시각을 모르는 경우 가짜 10분 타이머를 만들지 않고 기존 코드 입력/재발송을 안내합니다.
9. 기존 Google·이메일 로그인은 유지합니다. 미인증 비밀번호 로그인은 인증 계속하기를 안내합니다.
10. 기존 이메일 링크와 Supabase 기본 redirect 설정을 변경하지 않았습니다. 전환용 최종 템플릿에는 OTP와 기존 링크를 함께 제공합니다. 한쪽으로 인증을 완료하면 같은 메일의 다른 방식은 재사용할 수 없을 수 있습니다.

## 백엔드·보안

- `POST /auth/verify-signup`: `{ "email": "...", "token": "012345" }`. 서버도 ASCII 숫자 정확히 6자리 검증. 반환은 기존 `TokenResponse`입니다.
- `POST /auth/resend-signup`: `{ "email": "..." }`. generic 메시지와 `expires_in:600`, `resend_after:60` 반환.
- 설치된 SDK: `supabase==2.33.0`, `supabase-auth==2.33.0` 확인. 의존성 버전이나 requirements는 변경하지 않았습니다.
- 공식 Python API에 따라 `verify_otp(type='email')`, `resend(type='signup')` 사용. verify의 `signup` 유형은 deprecated입니다.
- 요청마다 기존 `new_auth_client()` 사용. 공유 Supabase 세션을 로그인 처리에 사용하지 않습니다.
- 실제 OTP 생성·검증·메일 발송·제한은 Supabase 담당. 자체 OTP 생성/보관/DB migration 없음. UI의 60초 제한은 편의 장치이며 다른 기기·서버 재시작을 포함한 제한의 권위는 Supabase입니다.
- SDK 오류 원문을 반환하거나 OTP·비밀번호·토큰을 로그에 남기는 코드를 추가하지 않았습니다. 기존 signup 원문 오류 노출도 제거했습니다.
- 존재하지 않는 주소/이미 인증한 계정 등에 대해 재발송 API는 동일한 안내를 반환합니다. 이미 가입한 계정의 signup 오류도 인증 필요 응답으로 일반화합니다. 실제 발송을 확약하지 않습니다.
- Supabase는 잘못된 번호와 만료된 번호에 모두 `otp_expired`를 줄 수 있어 ‘올바르지 않거나 만료’로 안내합니다. 화면에서 계산한 만료는 별도로 정확히 안내합니다.
- 네트워크 중단, 요청 중 중복 인증/재발송, 다른 계정으로 전환/화면 이탈 뒤 늦은 응답의 세션 덮어쓰기를 방지합니다.

## 파일별 변경

| 파일 | 변경 |
| --- | --- |
| `backend/app/routers/auth.py` | 검증·재발송 API, 안전한 한국어 오류, 미인증 로그인 안내 |
| `backend/app/schemas/auth.py` | OTP 요청·재발송 응답 모델 |
| `backend/tests/test_signup_otp.py` | SDK Mock API·동시 요청·기존 로그인·입력 검증 30개 테스트 |
| `frontend/src/app/signup.tsx` | 회원가입 후 즉시 OTP 전환, 같은 화면 디자인 유지, 이메일 수정 |
| `frontend/src/app/login.tsx` | 인증 계속하기 진입 링크 |
| `frontend/src/components/signup-otp-form.tsx` | 숫자 입력·자동완성·시간·버튼·한국어 안내 |
| `frontend/src/hooks/use-signup-otp.ts` | 상태 기계와 AsyncStorage·기존 세션 관리자 연결 |
| `frontend/src/lib/signup-otp.ts` | 대기/만료·중복 요청·재시도·복원·세션 경쟁 방지 |
| `frontend/src/lib/api.ts` | OTP API 및 회원가입/인증 네트워크·검증 오류 처리 |
| `frontend/tests/signup-otp.test.mjs` | 타이머·복원·에러·세션·중복 요청 테스트 |
| `frontend/tests/signup-otp-ui.test.mjs` | 입력 속성·버튼 활성화·API·가입 직후 화면 전환 테스트 |
| `docs/signup-confirmation.html` | 수동 설정용 이메일 HTML (OTP와 링크 함께) |
| 이 문서 | 배포·템플릿·최종 검증 안내 |

`diary-context.tsx`, `auth-session.ts`, `session-guard.tsx`, `_layout.tsx`, `db.py`는 읽고 기존 연결을 재사용했으며 수정하지 않았습니다. 새 route를 만들지 않아 guard 추가도 필요하지 않습니다.
AI·일기·검색·3D·그룹·상점·퀘스트·회원탈퇴·SQL·기존 미추적 bundle/txt/.venv는 작업 대상이 아닙니다.

## 실행·검증

```cmd
cd /d C:\Users\30770\Desktop\PBL1_\backend
.venv\Scripts\python.exe -B -m pytest -q
cd ..\frontend
npm.cmd test
npx.cmd tsc --noEmit
npm.cmd run lint
npx.cmd expo export -p web
```

- 백엔드 전체 432개 통과. 최종 오류 문구 보정 후 OTP 전용 30개 재통과. 수정 Python 파일 AST 문법 검사 통과.
- 프론트 최종 전체 333개 통과 (OTP 관련 20개 포함). TypeScript 통과. 전체 lint 오류 0, 기존 경고 159개.
- 웹 export 성공 (GitHub Actions와 동일 명령). 실제 로컬 웹에서 인증 재개→OTP 입력, 숫자 외 문자 제거, 전체 붙여넣기 후 버튼 활성화, 이메일 수정→기존 가입 폼을 확인했습니다.
- 초기에 node_modules의 기존 패키지 누락과 오래된 생성 route 타입이 발견돼 `npm ci --no-audit --no-fund`로 lockfile 기준 복원하고 Expo에서 route 타입을 재생성했습니다. package.json/package-lock.json은 변경하지 않았습니다.
- 실제 SMTP 발송, 실제 OTP 인증, 실제 Google 로그인, Android/iOS 실기기 자동완성·키보드, 운영 Supabase 제한은 실행하지 않았습니다. 서버·클라이언트 Mock과 플랫폼별 속성 검증을 실기기 완료로 간주하지 않습니다.

## CMD 커밋·푸시 (사용자가 실행)

아래 명령은 작업 파일만 선택합니다. 보호 대상 파일이나 `.venv`는 포함하지 않습니다.

```cmd
cd /d C:\Users\30770\Desktop\PBL1_
git status --short --branch
git add backend/app/routers/auth.py backend/app/schemas/auth.py backend/tests/test_signup_otp.py
git add frontend/src/app/signup.tsx frontend/src/app/login.tsx frontend/src/lib/api.ts
git add frontend/src/components/signup-otp-form.tsx frontend/src/hooks/use-signup-otp.ts frontend/src/lib/signup-otp.ts
git add frontend/tests/signup-otp.test.mjs frontend/tests/signup-otp-ui.test.mjs
git add docs/2026-12-10_signup_email_otp.md docs/signup-confirmation.html
git diff --cached --stat
git commit -m "Add email OTP signup verification and recovery flow"
git pull --rebase origin test
```

충돌이 발생하면 멈추고 해결해야 합니다. 강제 push하지 마세요. 원격 변경을 합쳤다면 위 검사 명령을 다시 실행하고 모두 통과한 다음:

```cmd
git push origin test
git status --short --branch
```

## 배포 (운영 설정은 직접 변경)

1. 기존 이메일 링크 템플릿을 유지한 채 커밋·푸시합니다.
2. Cloudtype에서 `api.star2day.com`에 연결된 **기존 backend 서비스**를 엽니다. source 브랜치 `test`, 서브 디렉터리 `backend`를 확인하고 최신 커밋으로 재배포합니다. 새 서비스·AI·알림 워커 배포는 필요하지 않습니다.
3. `https://api.star2day.com/health`의 정상 응답과 `/docs` 또는 `/openapi.json`에 `/auth/verify-signup`, `/auth/resend-signup` 등록을 확인합니다. 문서의 Try it out을 불필요하게 실행하지 마세요.
4. GitHub 저장소 → Actions → **Deploy web (Cloudflare Workers)** → 자신의 커밋에 해당하는 실행을 엽니다. `Install` → `Build (expo export -p web)` → `Deploy to Cloudflare Workers (star2day-web)`까지 초록색인지 확인합니다. `frontend/**` 변경은 test push 시 자동 실행됩니다. 필요시 Run workflow에서 `test`를 선택합니다. 웹은 Cloudtype이 아니라 Cloudflare 자동 배포입니다.
5. 웹/백엔드 배포가 모두 완료된 뒤 Supabase Authentication의 Email Templates → **Confirm signup**만 변경합니다. 제목: **[오늘의별일] 회원가입 이메일 인증번호**. 본문은 `docs/signup-confirmation.html` 전체를 붙여넣습니다. 다른 Magic Link/Reset Password/Google 설정은 바꾸지 않습니다.
6. Supabase의 이메일 확인 활성화, OTP 길이 6, 만료 600초, 재발송 60초 및 시간당 30통 설정은 기존 설정을 유지·확인합니다. HTML의 ‘10분’ 문구만으로 서버 만료 시간이 바뀌지는 않습니다.
7. Site URL `https://star2day.com`, 기존 Redirect URL 허용 목록, Resend SMTP·SPF·DKIM·DMARC 설정을 유지합니다. 이 작업은 이 설정들을 자동 변경하지 않았습니다.

## 실제 최종 테스트 (사용자 수행)

1. 본인이 관리하는 테스트 이메일 하나로 가입 신청 1회. 즉시 코드 칸으로 바뀌는지, 메일 제목/발신자가 맞는지 확인합니다.
2. 실제 메일의 6자리 번호 전체 붙여넣기 → 인증 완료 → 자동 로그인 → 새로고침 후 로그인 유지 확인. 번호·토큰·비밀번호를 채팅이나 캡처에 노출하지 않습니다.
3. 다른 테스트 주소 한 개로 필요 시 미완료 가입: 60초 동안 재발송 비활성화 → 새로고침 시 남은 시간 유지 → 60초 뒤 재발송 1회 → 코드 초기화/10분 초기화 확인.
4. 임의의 잘못된 번호 1회와 실제 만료 후 안내를 확인합니다. 발송 제한을 소진하려고 반복 요청하지 않습니다.
5. 이메일 수정으로 가입 폼 복귀, 앱/웹을 닫았다 다시 인증 재개, 번호가 저장되지 않았는지 확인합니다.
6. 전환 호환성: 한 메일을 번호 방식 또는 링크 방식 중 하나로만 완료합니다. 링크 방식으로 인증했다면 기존 비밀번호로 로그인합니다. 이미 사용한 같은 메일의 OTP 재사용 실패는 정상입니다.
7. 기존 이메일 로그인·Google 로그인 확인. Android와 iOS 실제 기기에서 숫자 키보드/붙여넣기/자동완성을 별도 확인합니다. 자동완성 제안은 OS·메일 앱·키보드 지원에 따라 달라질 수 있습니다.

## 공식 근거

- https://supabase.com/docs/reference/python/auth-verifyotp (`type=email`)
- https://supabase.com/docs/reference/python/auth-resend (`type=signup`)
- https://supabase.com/docs/guides/auth/auth-email-templates (`{{ .Token }}`, `{{ .ConfirmationURL }}`)
- https://reactnative.dev/docs/0.86/textinput (OTP 자동완성·숫자 입력)
- https://docs.expo.dev/versions/v57.0.0/ (프로젝트 SDK)
