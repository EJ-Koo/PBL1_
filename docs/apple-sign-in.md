# Apple 로그인 활성화

## Apple Developer

1. 앱 ID `com.jwo916.starex-926-app`에서 **Sign in with Apple**을 켠다.
2. 웹과 Android용 Services ID를 만들고 같은 앱 ID에 연결한다. 웹 도메인은 `star2day.com`을 사용한다. Return URL은 같은 Supabase 프로젝트의 Apple 설정 화면에 표시된 콜백 주소를 사용한다. 기본 주소는 `https://<project-ref>.supabase.co/auth/v1/callback`이다.
3. Sign in with Apple 키로 Services ID의 client secret을 생성한다. `.p8` 키는 안전한 곳에 보관하고 client secret은 Supabase에 등록한다. 웹과 Android용 client secret은 만료 전에 갱신한다.

[Apple Developer 설정 안내](https://developer.apple.com/help/account/capabilities/configure-sign-in-with-apple-for-the-web)

## Supabase

1. **Authentication → Providers → Apple**에서 Apple을 켠다. **Client IDs**의 첫 항목에 Services ID를, 다음 항목에 `com.jwo916.starex-926-app`을 입력한다. OAuth client secret을 저장한다.
2. **Authentication → URL Configuration**의 Site URL은 `https://star2day.com`을 사용한다. Redirect URLs에 아래 두 값을 추가한다. Android 항목은 인증 요청마다 달라지는 `state` 쿼리까지 허용한다.

   - `https://star2day.com/apple-callback`
   - `starex926app://apple-callback[?]state=*`

[Supabase Apple 인증](https://supabase.com/docs/guides/auth/social-sign-in/auth-apple) · [Supabase 리디렉션 URL 규칙](https://supabase.com/docs/guides/auth/redirect-urls)

## 배포 후 확인

백엔드와 웹을 배포한 뒤 Android와 웹에서 Apple로 가입하고 로그아웃한 다음, 같은 Apple 계정으로 다시 로그인한다. iPhone은 Apple 인증 권한이 포함된 새 EAS 빌드를 설치하고 동일한 흐름을 확인한다.
