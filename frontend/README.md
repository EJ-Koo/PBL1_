# STAREX frontend

확정된 화면 디자인 위에 사진 첨부, 기기 내 일기 저장, 메뉴 설정을 연결한 Expo 앱입니다.

- 일기 사진: 최대 5장 선택, 가로 스크롤 미리보기, 확대 및 첨부 제거. 모바일에서는 사진을 앱 문서 폴더로 복사하고 웹에서는 이미지 데이터를 저장합니다.
- 일기 본문·사진·공개할 그룹·작성 중인 내용·생성된 별·그룹·설정·코인은 앱을 다시 열어도 유지됩니다. 빈 일기는 제출할 수 없으며 저장 실패 시 입력 내용을 유지합니다.
- 메뉴에서 내용 또는 날짜로 저장한 일기를 찾을 수 있습니다. 배경음악 선택·끄기, 배경음/효과음 음량 조절, 테마 변경이 가능합니다. 소리는 첫 사용자 조작 후 재생되며 앱이 백그라운드로 이동하면 중지됩니다.
- 배경음악·테마·로그아웃·회원 탈퇴는 메뉴 안에서 아래로 펼쳐집니다. 각 항목을 독립적으로 열고 닫을 수 있으며 늘어난 내용은 세로로 스크롤할 수 있습니다.
- 회전 민감도는 25~200%로 조절하고 저장합니다. 기본 100%는 기존 회전 속도이며 개인·그룹 우주에 동일하게 적용합니다. 슬라이더에서는 가로 드래그로 값을 조절하고 세로 드래그로 메뉴를 스크롤합니다.
- 알림 토글은 기기 권한 확인 후 매일 기기 현지 시간 21:00에 일기 알림을 예약합니다. 끄면 예약을 취소합니다. 웹에서는 지원 안내를 표시합니다.
- 상점의 배경·혜성은 코인 차감 후 적용하며 이미 구매한 상품은 중복 차감하지 않습니다. 오늘 처음 일기를 쓰면 퀘스트 완료와 5코인을 반영합니다.

현재 데이터는 기기 안에 저장됩니다. 서버 사진 업로드, 다른 사용자와의 그룹 동기화, 로그인·로그아웃·회원 탈퇴는 아직 연결되지 않았습니다. 계정 메뉴와 프리즘(연속 출석 보호), 이용약관은 미연결 안내를 표시합니다.

`expo-image-picker`, `expo-audio`, `expo-notifications`, `expo-file-system`, AsyncStorage를 추가했습니다. 기존 개발용 앱을 사용하는 경우 네이티브 모듈과 플러그인을 반영하도록 개발 빌드를 다시 설치해야 합니다.

본문은 Orbitron Regular와 에스코어 드림 4 Regular, 강조는 Orbitron Bold와 에스코어 드림 6 Bold를 사용합니다. 영문과 숫자는 Orbitron, 한글은 에스코어 드림으로 표시합니다. iOS와 Android 10 이상에서 입력 중인 글자와 입력 안내에도 두 폰트를 함께 쓰려면 `modules/app-fonts`가 포함된 개발 빌드가 필요합니다.

검증 명령:

```bash
npm test              # Node 22.6+의 TypeScript stripping 사용
npx tsc --noEmit
npm run lint
npx expo export --platform all
```

실기기에서는 사진 선택/취소/5장 제한/첨부 제거 후 재실행, 알림 권한 허용·거부 후 토글, 음량 0%·100%와 음악 끄기를 확인하세요. 자동 테스트는 일기·그룹·코인·검색·저장 데이터 검증 로직을 검사하며 OS 사진 선택창과 실제 알림 수신을 대신하지 않습니다.

## Expo starter reference

This is an [Expo](https://expo.dev) project created with [`create-expo-app`](https://www.npmjs.com/package/create-expo-app).

## Get started

1. Install dependencies

   ```bash
   npm install
   ```

2. Start the app

   ```bash
   npx expo start
   ```

In the output, you'll find options to open the app in a

- [development build](https://docs.expo.dev/develop/development-builds/introduction/)
- [Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/)
- [iOS simulator](https://docs.expo.dev/workflow/ios-simulator/)
- [Expo Go](https://expo.dev/go), a limited sandbox for trying out app development with Expo

You can start developing by editing the files inside the **app** directory. This project uses [file-based routing](https://docs.expo.dev/router/introduction).

## Get a fresh project

When you're ready, run:

```bash
npm run reset-project
```

This command will move the starter code to the **app-example** directory and create a blank **app** directory where you can start developing.

### Other setup steps

- To set up ESLint for linting, run `npx expo lint`, or follow our guide on ["Using ESLint and Prettier"](https://docs.expo.dev/guides/using-eslint/)
- If you'd like to set up unit testing, follow our guide on ["Unit Testing with Jest"](https://docs.expo.dev/develop/unit-testing/)
- Learn more about the TypeScript setup in this template in our guide on ["Using TypeScript"](https://docs.expo.dev/guides/typescript/)

## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [Expo documentation](https://docs.expo.dev/): Learn fundamentals, or go into advanced topics with our [guides](https://docs.expo.dev/guides).
- [Learn Expo tutorial](https://docs.expo.dev/tutorial/introduction/): Follow a step-by-step tutorial where you'll create a project that runs on Android, iOS, and the web.

## Join the community

Join our community of developers creating universal apps.

- [Expo on GitHub](https://github.com/expo/expo): View our open source platform and contribute.
- [Discord community](https://chat.expo.dev): Chat with Expo users and ask questions.


## test UI 통합

- fffju a3b2a5e의 공용 프레임, 퀘스트, 메뉴 위치, 일기 반응형·키보드 대응, 그룹 생성창을 서버 기능과 결합했습니다. 그룹 이름은 24자로 제한합니다.
- 상점은 서버 상품·탭·구매·장착·행성 효과를 유지하고 공용 프레임을 사용합니다.
- 멤버 별은 확인된 당일 그룹 공유 일기의 최신 감정색으로 빛나며 파티클이 반짝입니다. 인원 상한은 고정하지 않고 줄바꿈합니다.
- 현재 일기 API는 본인 일기만 반환합니다. 다른 멤버의 출석을 추측하지 않으며 미확인 별은 흰색으로 표시합니다. 전체 작성 인원 집계는 서버 데이터 지원 전까지 표시하지 않습니다.
- fffju로의 프론트 전용 이식과 기능 분리는 후속 작업입니다.

## 연습용 튜토리얼

- 메뉴 → 계정관리 → **튜토리얼 다시 하기**에서 실행합니다. 이 기기에서 아직 체험하지 않은 계정은 메인 진입 후 자동 시작합니다. 알림으로 바로 그룹을 연 경우에는 메인으로 돌아온 뒤 시작합니다.
- 모든 단계에 **종료하기**가 있습니다. 웹 Escape와 Android 뒤로가기도 종료합니다. 종료/완료 후 자동으로 다시 열지 않으며, 메뉴에서 재시작하면 **나의 우주 / 함께하는 우주 / 나에게 맞추기** 중 챕터를 선택하거나 전체 순서대로 체험합니다. 그룹 챕터부터 시작할 때 필요한 일기는 연습 예시로 준비합니다.
- 안내는 화면 정중앙의 반투명 팝업으로 겹쳐 표시하며 원래 UI를 밀지 않습니다. **다음**으로 설명을 넘기거나 접어 조작합니다. 접은 상태에서도 **설명 보기·다음·종료하기**를 사용할 수 있고, 새 단계에서는 설명이 다시 열립니다. 강조는 실제 버튼 프레임을 따라 표시합니다.
- 설명을 접었을 때의 조작 버튼은 하단 중앙 전용 영역에 표시합니다. 채팅·하단 메뉴와 겹치지 않도록 공간을 확보하며, 팝업을 열고 닫아도 우주 화면 위치가 바뀌지 않습니다.
- 연습 일기·사진·그룹·멤버·채팅은 메모리의 고정 예시만 사용합니다. 사진 추가는 번들 연습 사진을 붙이며 파일 선택·업로드·실제 DB 저장·코인 지급·푸시 발송을 하지 않습니다.
- 안내 문구·예시 글·임시 멤버는 `src/lib/tutorial.ts`, 화면은 `src/components/tutorial-universe.tsx`에서 수정합니다. 개인 별자리는 작성한 주제의 예시 4개와 내 일기 1개로 만들고, 그룹 별자리 예시는 기타 15개입니다. 연습 그룹 이름은 **용사**이며 그룹 공유에서는 앞서 쓴 글·사진·주제를 가져와 그룹 선택만 추가로 배웁니다.
- 계정별로 이 기기에 시작/종료/완료 상태만 저장합니다. 기기 간 완료 상태 동기화와 중간 단계 이어하기는 지원하지 않습니다. 실제 설정과 프로필은 연습 값으로 덮어쓰지 않습니다.
- 실제 그룹과 연습 그룹은 상단 프레임·돌아가기/모두 읽음/멤버 버튼·멤버 패널·채팅창 프레임 및 배치 계산을 공유합니다. 일기는 실제 별 말풍선으로 표시하되 연습용 반응 표시를 넘겨 하트 API를 호출하지 않습니다. 그룹 안의 하단 메뉴는 일기 작성 안내 단계에서만 연습용으로 표시합니다.
- 검증: `node --experimental-strip-types --test tests/tutorial*.test.mjs`와 전체 `npm test`, `npx tsc --noEmit`, `npx expo lint`. 실제 브라우저에서 글 입력 → 사진 생략/추가 → 주제 → 비공개/그룹 공유 → 별 읽기 → 모두 읽음 → 채팅 → 종료/재시작도 확인해주세요.

## 주제별 별자리와 채팅

- 그룹 → 멤버 목록 → **작성한 글 보기**로 해당 멤버가 현재 그룹에 공유한 일기를 모아 봅니다. 우주에는 그룹 전체 행성을 유지하고, 선택한 멤버의 행성만 밝게 표시하며 다른 멤버의 행성은 어둡게 표시합니다. 멤버 선택으로 카메라 시점은 바꾸지 않습니다. 일기는 최신순 목록에서 읽고, 하단 **별자리 보기** 전환으로 같은 주제의 별을 연결합니다. 멤버별 모아보기는 개인 기준 5·10·20개, 그룹 전체는 기존 15·30·60개를 유지합니다.
- 멤버별 보기의 **모두 읽음**은 현재 멤버의 공유 일기에만 적용하며, 필터를 여는 것만으로 읽음 처리하지 않습니다. **그룹 전체 보기**나 상단 돌아가기로 원래 그룹 우주로 돌아갑니다.
- 작성자는 닉네임 대신 그룹 별 API의 `author_id`로 구분합니다. 서버가 이 정보를 제공하지 않으면 버튼을 비활성화하고 다시 불러오기 안내를 표시합니다. 개인 우주나 비공개 일기는 조회하지 않습니다. 이번 변경에 DB 마이그레이션은 필요하지 않습니다.
- 그룹 주제 메타데이터를 전혀 받지 못한 경우 주제 숫자는 `—`로 표시하고 연결선 카드/진행률은 숨깁니다. 실제 0개로 오인시키지 않습니다. 백엔드 재배포 후 `topic`과 `author_id`가 응답에 포함되어야 합니다.

- 주제를 선택하면 해당 주제의 행성을 밝게, 다른 주제의 행성을 어둡게 표시합니다. 별자리 모양 카드를 선택해야 연결선이 나타납니다. 행성을 누르면 기존 일기 읽기를 유지합니다.
- 메뉴·퀘스트·상점·검색·별자리 보기·일기 팝업은 동시에 열리지 않습니다. 그룹도 멤버·퀘스트·그룹톡·별자리·일기를 하나씩 엽니다.
- 그룹톡을 펼치면 날짜 구분선과 작성자·시간이 표시됩니다. 날짜와 시각은 기기의 현지 시간 기준이며 접었을 때 메시지 미리보기는 표시하지 않습니다.
- 그룹 별은 있는데 모든 주제가 0개이면 서버의 `/groups/{id}/stars` 응답에 `topic`이 포함되는지 확인합니다. 주제 누락을 ‘공유된 별이 없음’과 구분하며, 누락된 주제를 임의로 기타로 바꾸지 않습니다. 운영 백엔드 재배포가 필요할 수 있습니다.


## 그룹 일기 답글과 알림 설정 (2026-12-02)

- 그룹 일기의 좋아요 옆 **답글 달기**를 누르면 일기 본문 아래에 입력창과 답글 목록이 펼쳐집니다. 별도 팝업 없이 구분선 아래에 프로필 사진·이름·날짜·시간과 작은 글씨의 답글을 표시합니다. 본인 답글만 삭제할 수 있습니다. 목록은 최근 30개부터 불러오며 이전 답글을 추가 조회합니다.
- 프로필 사진이 답글에 표시되도록 이미 적용한 경우에도 아래 SQL을 다시 실행합니다.
- 운영 적용 순서: Supabase SQL Editor에서 `migrations/2026-12-02_group_diary_comments.sql` 전체 실행 → Cloudtype 백엔드 `test` 재배포 → 프론트엔드 배포. 마이그레이션 없이 프론트만 배포하면 답글 API가 작동하지 않습니다.
- 답글은 현재 그룹 멤버에게만 공개됩니다. 원본 일기가 비공개가 되거나 그룹 공유가 해제되면 답글도 조회·작성할 수 없습니다. 삭제 시 본문은 지워지며 재시도 중복 방지용 식별자만 남습니다.
- 그룹 알림 선택은 기기 내 계정별로 기억합니다. 직접 로그아웃해도 기존 기기의 구독은 유지하며, 다른 계정으로 로그인하면 이전 계정의 기기 연결을 중단합니다. 이전 계정으로 다시 로그인할 때 허용된 권한으로 복원합니다. **그룹 알림 끄기**를 누른 선택은 자동으로 켜지지 않습니다.
- 운영 확인: 서로 다른 두 계정으로 같은 그룹에 로그인해 답글 작성·본인 삭제·공유 해제 후 접근 차단을 확인합니다. 알림 허용 후 로그아웃한 기기에 다른 멤버의 채팅이 도착하는지 실제 OS에서 확인합니다. 운영체제·브라우저 권한과 worker 실행이 필요합니다.
- 메인·그룹 일기 팝업은 PC에서 최대 약 1.5배 넓히고 글자를 키웠습니다. 좁은 화면에서는 화면 안에 맞추며 그룹 하단 조작 영역을 피합니다.


## 승인된 UI 및 멤버 콕 찌르기 (2026-12-02)

- 일기 상자는 최대 1.5배 폭으로 조정했습니다. 이름·날짜·닫기를 한 줄에 두고 날짜만 이름보다 약 15% 작게 표시합니다. 좁은 화면은 두 줄 배치를 사용하고 날짜와 닫기는 나란히 유지합니다.
- 하단 설명은 기존처럼 해당 칸 바로 위에 작은 박스로 표시합니다. 전환 버튼과 하단 아트워크 사이에서 겹치지 않도록 좁은 화면의 세로 위치만 제한합니다.
- 그룹 알림 받기/끄기·상태 확인·다시 연결은 모두 작은 크기로 통일하고 기존 간격을 유지했습니다.
- 다른 멤버의 **작성한 글 보기** 옆 손 버튼으로 해당 멤버에게만 콕 찌르기 알림을 요청합니다. 본인에게는 버튼을 표시하지 않습니다. 상대가 그룹 알림을 켜야 하며 같은 사람은 1분 뒤 다시 보낼 수 있습니다. 중복 재시도는 같은 알림으로 처리하고 탈퇴한 멤버의 대기 알림은 발송하지 않습니다.
- 운영 적용: Supabase SQL Editor에서 `migrations/2026-12-02_group_diary_comments.sql`을 재실행해 답글 프로필 사진 응답을 갱신하고, 이어서 `migrations/2026-12-02_group_member_pokes.sql`을 실행합니다. 백엔드·group-push-worker·프론트엔드를 모두 최신 `test`로 배포합니다. 기존 일기·코인·꾸미기와 알림 설정은 초기화하지 않습니다.
- 실제 기기 검증: 같은 그룹의 다른 계정에서 알림을 허용한 뒤 손 버튼을 누릅니다. 서버의 ‘요청’ 성공과 OS의 실제 수신을 구분하고 worker 발송 결과도 확인합니다. 이 계정 외 다른 그룹 멤버에게는 알림이 가지 않아야 합니다.
