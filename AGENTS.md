# Road Music CLI 작업 지침

한국어로 응답한다.

## 로컬 Git·GitHub 인증

- 로컬 Git·GitHub 작업 전 저장소 또는 가장 가까운 신뢰할 수 있는 상위 경로의 `.envrc`를 현재 셸에 로드한다. `GH_TOKEN`과 Git 작성자·커미터 등 정의된 환경값을 사용하며, 다른 계정의 기존 인증이나 SSH부터 시도하지 않는다. GitHub Actions는 워크플로에 정의된 인증을 유지한다.
- 셸 추적을 끄고 `set -a; source /absolute/path/.envrc >/dev/null 2>&1; set +a`로 적용한다. `.envrc` 원문·토큰·인증 헤더를 출력하거나 Git·로그·산출물에 포함하지 않는다. 파일이 없거나 `GH_TOKEN`이 비어 있으면 인증 누락을 보고한다.
- `gh api user`와 `gh repo view OWNER/REPO --json viewerPermission`으로 적용 계정·저장소 권한을 확인한다. PR·Release 등 GitHub 작업은 GitHub CLI(`gh`)를 사용한다.
- HTTPS Git push/fetch도 같은 인증을 쓰도록 `git -c credential.helper= -c 'credential.helper=!gh auth git-credential' ...`로 실행한다. 전역 Git 인증 설정이나 remote URL에 토큰을 기록하지 않는다. 인증 오류가 나면 `.envrc` 적용 여부와 저장소 권한부터 다시 확인한다.

## HTML 디자인과 글꼴

- UI는 동봉 Heroicons Solid와 실제 화면·프레임 예시, 반응형 작업 FLOW를 공통 템플릿에서 재사용한다. 브랜드 마스코트·시각 콘셉트처럼 필요한 래스터 이미지는 `image_gen`으로 만들어 자산에 보관하고 실제 결과와 구분한다. 자세한 설명은 명시적으로 여는 모달과 가이드에 나누며 선택·의견을 보존한다. 중요·주의·경고는 의미에 맞는 색과 제목·아이콘을 함께 적용하고 본문 대비를 확인한다.

- 페이지 하나는 역할 하나에 집중한다. 제작 설정(`/`), 음악별 내 작업물 목록(`/works/`)·상세(`/works/<sha>/`), 스타일(`/catalog/`), 가이드(`/guide/`)를 구분한다. 제작 이후의 영상·음원·가사/자막·스토리보드·검수 기록은 해당 음악 상세의 내부 메뉴에 모은다. `/results/`·`/review/`는 호환 경로다. 각 절에 목적·다음 행동·툴팁·가이드 링크를 제공하고 기본 목록에서 필요한 재생을 펼쳐 볼 수 있게 한다.
- 기능 문서는 Markdown 원문부터 작성하고 공통 렌더러로 HTML을 만든다. 가이드와 주요 화면의 우측 상단에서 원문 Markdown 복사·실패 시 수동 복사를 제공한다.

- 브라우저 작업·화면 검수는 사용자가 지정한 `ego-browser`를 사용한다. 기본 자동 열기는 기존 Ego 페이지 한 개를 재사용하고 같은 주소는 재로드하지 않으며 필요한 스킬 화면은 같은 탭으로 이동한다. 현재 작업 공간이 있으면 동일한 `ROADMUSIC_EGO_TASK_SPACE`를 전달하며 OS 기본 브라우저를 임의로 바꾸지 않는다.

- HTML 제작·수정 전에 루트 [DESIGN.md](DESIGN.md)를 읽고 색상·타이포 크기·간격·모서리·상태·반응형 규칙을 적용한다. 제작실, 스타일 선택기, 카탈로그, 스토리보드·검수 페이지와 HTML 템플릿도 포함한다.
- 프로젝트 HTML의 기본 글꼴은 **Paperlogy(페이퍼로지)**다. 제목·본문·버튼·입력·드롭다운·도움말에 동일하게 적용하고, 로컬 웹폰트를 산출물에 동봉하거나 인증된 로컬 자산 경로로 제공한다. CSS의 이름만 바꾸지 말고 실제 로딩과 한국어 표시를 확인한다.
- 공통 구현은 `.agents/skills/road-music-video-studio/assets/design/`과 `scripts/html_design.py`·`scripts/html-design.mjs`를 재사용한다. 독립 HTML에는 상대경로 자산도 함께 복사하고, `DESIGN.md` 변경 시 공통 토큰을 함께 갱신한다.
- 영상 제작실을 사용하는 작업은 음악·영상 제작 완료 후 실제 완성 음원, 원가사 파일(있는 경우), 최종 영상을 같은 프로젝트의 완성 파일 영역에 등록하고 재생·원문 표시·한글 파일명 다운로드를 확인한다. 입력 음원·스타일 예시·중간 결과를 새 완성본으로 표시하지 않는다.
- 제작실·카탈로그·선택기·검수 등 HTML 사용자 화면에는 공통 페이지 이동 메뉴를 적용하고 작성 중인 선택·의견을 페이지 왕복 시 보존한다. 영상으로 출력되는 장면과 공식 엔진 원본에는 메뉴를 삽입하지 않는다.
- 명시적인 `service:start` 성공 후에는 로컬 영상 제작실을 열고 유효한 서버는 재사용한다. 조회·스키마·배치에는 자동 열기를 붙이지 않는다. 자동화·headless 실행에서 창이 필요 없으면 `ROADMUSIC_STUDIO_AUTO_OPEN=0`을 사용한다.
- 기존 완성 영상의 미술·가사·싱크를 HTML UI 변경으로 재렌더하지 않는다. 영상 템플릿의 기본 HTML 글꼴은 Paperlogy로 유지하되, 곡별로 명시한 영상 연출과 공식 외부 엔진 원본은 보존한다.

<!-- codex-harness:domain:start -->
AI 영상 제작의 기본 모델은 LTX 2.5 Distilled Q8이다. 뮤직비디오의 레퍼런스 분석·기획·제작·부분 재실행은 [.agents/skills/road-music-mv/SKILL.md](.agents/skills/road-music-mv/SKILL.md)를 읽는다.
하네스 자체의 구축·점검은 [.agents/skills/harness/SKILL.md](.agents/skills/harness/SKILL.md)를 읽는다. 기존 음악·CLI 안전 경계를 유지한다.
<!-- codex-harness:domain:end -->

이 저장소에서 Road Music CLI를 호출하거나 수정하는 AI 에이전트는 먼저 [CLI 설치와 AI 사용](docs/cli-install.md), [CLI 사용법](docs/cli.md), [CLI 레퍼런스](docs/cli-reference.md), [CLI 검수 결과](docs/cli-qa-report.md)를 읽는다. 실제 실행 버전에서는 `node cli/road-music.js schema`가 명령과 입력값의 최종 기준이다.

## 작업 순서

1. CLI에 처음 연결하는 세션에서는 `cli:version`, `cli:update:check`을 읽기 전용으로 한 번 실행한다. 새 CLI가 있으면 현재·최신 버전, 노트, 설치 대상만 알린다. 음악 요청만으로 업데이트·재설치·상시 감시를 시작하지 않는다.
2. `app:state`, `engines:list`, `projects:list`, `songs:list`을 읽어 현재 상태를 확인한다.
3. 곡·프로젝트·내보내기 작업에는 목록 응답의 절대 `dir`과 `path`를 그대로 사용한다. 이름이나 추측한 경로로 대체하지 않는다.
4. 모든 최종 응답은 stdout JSON 한 줄로 읽고, `--events` 진행 JSONL은 stderr에서만 읽는다.
5. `song:generate`, `song:resume`, `song:render`은 먼저 받은 `jobId`를 `job:wait`으로 확인한다. 영상 렌더는 명령 자체의 완료 응답을 확인한다. 연결 오류에 `uncertain:true`가 있으면 자동 재제출하지 말고 `service:status`, `queue:list`, `songs:list`으로 실행 여부를 확인한다.

## 음악 요청 해석

- ACE의 가사·프롬프트·옵션을 설계하거나 생성할 때는 **작업 요청마다 [동봉 스킬](skills/road-music/SKILL.md)과 [ACE 최적화 가이드](docs/ace-prompt-guide.md)를 먼저 읽고**, 해당 작업의 공식 원문 절과 [가사 태그 가이드](docs/lyrics-tags.md)를 참고한다. 현재 Turbo·0.6B와 공개 CLI에 적용되는 내용만 사용한다. `prompt:compose`·가사 점검 결과로 최종 caption 512자·정리된 가사 4,096자 이내인지 확인하고 잘림을 방지한다. 모델·CLI가 바뀌면 한계를 다시 확인하며, 원문이 없거나 버전이 맞지 않으면 공식 근거를 확인해 복구하고 확인 불가 상태를 보고한다.
- YuE·`yue-mlx`의 가사·프롬프트·옵션을 설계하거나 생성할 때는 **작업 요청마다 [동봉 스킬](skills/road-music/SKILL.md)과 [YuE 제작 가이드](docs/yue-prompt-guide.md), 해당 [고정 공식·MLX 원문](docs/vendor/yue2/README.md)을 읽는다.** 사용자가 선택한 엔진을 보존하고 초기 YuE-v1·YuE2·커뮤니티 MLX를 구분한다. ACE의 입력 한계·Turbo 옵션을 적용하지 않으며, 목표 길이와 실제 길이·EOS·잘림을 대조한다. 공식 문서의 설치·별도 도구 예시를 현재 공개 CLI 지원이나 새 설치 권한으로 확대하지 않는다. 프롬프트 요청·생성 준비마다 [공식 가이드 기반 보정](docs/yue-prompt-guide.md#official-correction)을 적용한다. `song:prepare`의 `officialGuide` 점검으로 style·가사·옵션을 공식 규칙에 맞게 보정하고, 사용자 원문은 보정안을 제안해 승인받은 부분만 반영한다. 요청자에게는 초안만 요청한 경우를 포함해 매번 `## YuE2 공식 가이드 보정 보고` 절과 보정 전후 표로 참고 원문, 점검 결과, 보정 전후와 근거, 최종 프롬프트 구성을 알린다. 보정이 없어도 이 절을 생략하지 않는다([보고 형식](docs/yue-prompt-guide.md#official-report)).
- `yue-ftw`([FTW v2](docs/yue-mlx.md#ftw))는 YuE2를 확장한 커뮤니티 모델이다. 사용자가 FTW v2나 `yue-ftw`를 고르면 엔진을 유지하고, 위 YuE 규칙과 아래 `yue-music` 스킬의 `yue-mlx` 절차를 엔진 이름만 바꿔 그대로 적용한다. 공식 YuE2 모델로 소개하지 않는다.
- **`music-road-music-skills` 묶음이 설치되어 있을 때만** YuE·`yue-mlx` 음악의 기획·작사·프롬프트 작성·생성 준비·생성·결과 검수를 그 묶음의 `yue-music` 스킬로 시작하고, 그 스킬이 연결하는 단계 스킬(`yue-style-engineer`, `yue-lyric-writer`, `yue-lyric-reviewer`, `yue-pre-generation-check`, `yue-result-review` 등)로 YuE2 공식 가이드에 맞는 프롬프트를 만들어 음악을 생성한다. Claude Code는 `~/.claude/skills/yue-music`, Codex는 `${CODEX_HOME:-~/.codex}/skills/yue-music`(`$yue-music`)에 설치되며 원본은 `https://github.com/roadkwonai/music-road-music-skills`다. 설치 여부는 해당 경로에 `yue-music/SKILL.md`가 있는지로 판단한다. 설치되어 있지 않으면 이 스킬을 찾거나 설치·권유하지 않고 위 YuE 지침과 [YuE 제작 가이드](docs/yue-prompt-guide.md)로 그대로 진행한다. 스킬과 이 지침이 다르면 이 지침·실행 버전 `schema`·원문 보존·승인 규칙을 우선한다.
- 추가 후보·재제작을 제안하기 전 [효율·중단·추천 기준](docs/music-review.md#retry-value)으로 이전 시도·전체 회귀·비용을 판단한다. 순이득 없는 반복은 추천하지 않고 가장 안정적인 후보와 현실적인 방법 하나를 먼저 제안한다. 명확한 기술 원인의 수정과 한계를 알고 명시한 한정 실험은 구분하며 사용자 원문·엔진·기존 승인 범위를 유지한다.
- YuE MLX 가사 수정·재생성은 [악보 선택](docs/yue-prompt-guide.md#score-choice)과 [전곡·구간 검수](docs/yue-prompt-guide.md#lyrics-verification)를 따른다. 기존 ABC 재사용을 무조건 기본으로 삼지 않고 가사 전달 우선·명시한 선율 보존을 구분한다. 승인 원문을 유지하며 입력·악보·파일 검사·자동 전사·직접 청취 판정을 나눠 보고한다.
- 상세 옵션은 [음악 생성 옵션](docs/music-options.md), 장르별 출발점은 [장르 프롬프트](docs/genre-prompts.md)를 필요한 부분만 참고한다. 자연어 요청은 AI가 가사와 지원 JSON으로 변환한다. 보컬·키·장르 태그를 확정적 결과나 미지원 전용 옵션으로 안내하지 않는다.
- 모델별 제작·최적화·비교를 요청받으면 [모델별 제작·비교 가이드](docs/model-production-guide.md)와 `prompt:knowledge`의 `models`를 참고한다. Apple Silicon YuE2는 [YuE2 Apple Silicon](docs/yue-mlx.md)의 공개 `yue-mlx` 설치·생성 경로를 사용하고, 기존 `yue`는 Windows NVIDIA용으로 유지한다. 실험 설정을 기본값으로 승격하거나 ASR 지표로 청취 품질을 확정하지 않는다. 사용자 가사·목표 길이를 보존하고 실제 길이 편차와 실패·복구 비용을 함께 보고한다.
- 찬송가 리메이크는 [원전·권리·리메이크 가이드](docs/hymn-remake-guide.md)를 읽고 원어 가사·지정 선율과 한국어 번역·현대 편곡·녹음의 권리를 따로 확인한다. 원전 만료를 현행 한국어 가사·유튜브 음원 사용 허락으로 확대하지 않는다. 실제 원형을 유지하려면 허락된 참조 오디오가 필요하며 텍스트 장르 요청만으로 원래 멜로디가 보존된다고 안내하지 않는다.
- 장르 지식은 `prompt:knowledge`로 조회해 참고한다. **사용자가 준 가사·프롬프트·명시한 옵션은 지식·프리셋 예시보다 우선하며 원문을 임의로 개사·번역·확장·축약·교체하지 않는다.** 더 나은 안은 [원문 보존·추천 규칙](docs/music-review.md#preserve-input)에 따라 근거와 변경점을 제안하고, 승인된 수정만 반영한다. 전체 자동 생성 위임도 별도로 제공한 원문을 고치라는 권한으로 확대하지 않는다.
- “요즘”, “인기”, “리서치 기반” 요청은 [리서치 절차](docs/music-research.md)를 따른다. 실행일 기준 출처·기간·지표를 확인하고 관측 사실과 음악적 해석을 구분한다. AI 추천 플레이리스트와 AI 생성음악을 혼동하지 않는다.
- 서로 다른 장르는 별도 생성 요청으로 나누고, 같은 설정의 후보에만 `count`를 쓴다. 결과는 가사·최종 옵션·실제 파일 경로로 보고하며, 채팅이 지원하면 오디오를 첨부한다. 청취하지 않은 음질을 평가하지 않는다.

## 가사·프롬프트 검토

- ACE·YuE·`yue-mlx`의 한국어 제목·가사 초안, 부분 수정·재생성은 [동봉 스킬](skills/road-music/SKILL.md)과 [제목·가사 한국어 검수](docs/music-review.md#korean-review)를 적용한다. 생성 전 제목·전체 가사의 어색한 문장·용어·비유와 반복 후렴을 검수하고 허용된 범위에서 수정·재검수한다. 판정·수정 전후·이유·적용 여부·남은 문제를 남긴다. 전체 자동 위임도 이 단계를 생략하지 않으며, 사용자 제공·승인 원문과 의도된 시적 표현은 임의로 고치지 않는다. 기술 도구 통과를 한국어 자연스러움 검수로 대신하지 않는다.
- [검토 규칙](docs/music-review.md)에 따라 **기본은 기술 검증한 전체 가사·최종 프롬프트·입력 JSON·참고 근거를 보여주고 요청자의 승인 후 생성**한다. “곡 만들어줘”나 한쪽만 자동으로 맡긴 요청은 두 항목 모두의 검토 생략으로 확대하지 않는다. 승인 전에는 새 생성 요청을 제출하지 않는다.
- 가사와 프롬프트의 결정부터 생성까지 전부 자동으로 맡긴다는 명확한 위임이 있으면 요청자 검토 없이 검증·생성하고, 완료 음원·실제 가사·caption·옵션·참고 자료·선택 이유를 제공한다. 이미 승인된 안이나 사용자가 제공한 완성 가사·프롬프트를 그대로 생성하라는 요청은 같은 내용의 재승인을 요구하지 않는다. 수정·부분 위임·재시도는 검토 문서의 범위를 따른다.

## 안전 경계

- `--confirm`이 필요한 삭제, AI 엔진 제거(`engines:remove`), 곡 보관함 정리(`songs:clean`), 대기열 비우기, 진행 중인 서비스 중단, 모델·곡 라이브러리 이동은 사용자가 요청한 범위에서만 실행한다.
- 외부 전송·브라우저 열기·피드백 전송 명령은 사용자의 명시적 요청 없이는 실행하지 않는다.
- 사용자의 명시적 요청 없이 기존 GUI 작업·엔진 설치·생성·렌더를 종료하거나, 라이브러리·모델을 이동하지 않는다. 테스트는 `ROADMUSIC_DATA_DIR`로 분리한 임시 데이터 폴더에서 한다.
- 같은 출력 경로를 동시에 쓰지 않는다. 출력 파일은 실제 절대 경로를 사용하고, 기존 파일 덮어쓰기는 사용자가 요청한 경우에만 `--overwrite`를 쓴다.
- 실험 프로필은 소스만 최소 복사하고 앱 번들·생성물은 제외한다. 공유 의존성·모델은 검증된 원본 경로의 symlink로 재사용한다.
- 음악·영상 프로젝트의 시작·수정·완료에는 [저장공간 운영 스킬](skills/road-music-storage/SKILL.md)을 적용한다. 프로젝트별 재생성 캐시와 중간 이력을 분리하고, 진행 중 잠금·원본·완성 파일·승인 자산·최소 감사 이력을 보존한다. 정리는 공개 `storage:*`의 목록·미리보기·확인 실행을 사용하며 미등록 파일을 임의 삭제하지 않는다. 곡 보관함 정리는 사용자가 최종본을 확정한 곡에만 한다. [`songs:clean-preview`](docs/cli.md#clean)의 `takeGroups`로 버전을 보여 주고, 확정받은 최종본을 `keep`에 넣어 지울 목록과 남는 파일을 확인받은 뒤 실행한다. 최종본을 추측하지 않으며 최종본의 음원·가사·악보는 지우지 않는다.
- CLI는 공개 카탈로그 명령만 사용한다. UI 내부 IPC, 임의 셸 명령 또는 임의 JavaScript 실행으로 기능을 우회하지 않는다.
- renderer 기반 작업은 한 번에 하나만 실행한다. 영상 렌더·미리보기 중에는 언어·프로젝트·곡 목록처럼 화면 상태를 바꾸는 명령을 섞지 않는다.

## 설치와 실행

- AI 설치 요청은 [설치 범위별 절차](docs/cli-install.md#ai에게-설치를-맡길-때)를 따른다. 기존 설치를 우선 재사용하고, CLI만 요청한 경우 앱·엔진·모델을 설치하거나 업데이트하지 않는다. 설치 검증을 위한 생성도 전체 설치 요청에만 포함한다.
- GUI용 dmg는 `/Applications`로 복사해 실행한다. GUI만 사용할 때 Node.js는 필요 없다.
- CLI는 이 소스 키트에서 Node.js 24 LTS와 `npm ci --include=dev`가 필요하다. `node cli/road-music.js …`로 실행한다. Electron이 개발 의존성으로 선언되어 있어 실행 시에도 설치해야 한다.
- 키트의 `cli` 하위 폴더에서 `npm link`로 독립 `road-music-cli`의 전역 명령을 만들 수 있지만 선택 사항이다. 권한 오류가 나도 `sudo`를 쓰지 말고 위의 `node` 명령을 사용한다.
- `ffmpeg`와 `ffprobe`, 음악 엔진은 CLI와 별도로 준비한다. 설치·생성 전 `setup:check`와 `engines:list`으로 확인한다.
- 엔진·모델 다운로드는 사용자가 설치를 요청한 경우에만 실행한다. 음악 생성만 요청했는데 모델이 없으면 미설치 상태를 보고한다.
- 업데이트는 [업데이트 가이드](docs/updates.md)를 따른다. 앱은 `update:*`, CLI는 `cli:update:*`만 쓴다. 사용자가 업데이트를 요청하거나 자동 업데이트를 명시적으로 위임했을 때만 설치한다. `cli:update:install` 뒤에는 반환된 `cliPath`에서 버전·스키마·지식 조회를 검증하고 이후 명령도 그 경로로 실행한다. 기존 폴더·앱·모델·곡·Git 작업 폴더를 덮어쓰거나 재시작하지 않는다.
- 새 정식 버전은 제품별로 배포한다. 앱은 `package.json`·`vX.Y.Z` 태그·`RoadMusic-X.Y.Z-*` asset을, CLI는 `cli/package.json`·`cli-vX.Y.Z` 태그·`RoadMusic-CLI-X.Y.Z.zip` asset을 사용한다. 앱 Release만 Latest이며 현재 앱·CLI는 각각 `0.1.2`이다. 2026-10-20 사용자 요청의 0.1.0 재초기화와 버전 상태 검수 보완 재배포만 명시적 예외로 기존 공개 CLI 0.1.0을 백업·철회 후 새 자산으로 바꾼다. 2026-12-16 사용자 요청으로 앱·CLI 0.1.2를 백업·철회한 뒤 같은 번호로 다시 게시한 것도 같은 명시적 예외다. 이후 CI는 같은 제품의 최신 정식 Release 다음 버전만 허용하며, 다른 제품 태그·동일 버전·역행·번호 건너뛰기를 거부한다. 이전 앱·스킬 0.1.1, CLI 0.1.1/0.1.2, 1.4.x와 같은 번호의 옛 0.1.0은 새 기준으로 수동 전환하며 실제 설치 버전을 새 번호로 위장하지 않는다. 전환 후에는 각 제품의 더 높은 정식 버전만 알린다.
- 코드를 변경하면 `npm test`와 변경한 JavaScript의 `node --check`를 실행한다. 실제 엔진·마이크·다른 OS 검증을 생략했다면 결과에 구분해 적는다.

## 지침의 적용 범위

Codex는 세션 시작 시 프로젝트 루트부터 현재 작업 디렉터리까지의 지침을 읽는다. Git 프로젝트가 아니면 현재 디렉터리를 기준으로 한다. 외부 프로젝트에서 Road Music을 제어할 때 이 파일이 자동 적용된다고 가정하지 말고, [AI CLI 운영 문서](docs/ai-cli.md)의 절대 경로 읽기 절차를 따른다. 다른 프로젝트의 `AGENTS.md`를 덮어쓰지 않는다.

완성 음악과 영상은 `/works/` 음악별 목록 및 상세의 내부 메뉴에 모은다. 작품 상세에서 영상·음원·원가사/자막·스토리보드·프로젝트 검수 기록을 확인한다. 전역 메뉴의 완성 결과/검수 분산 진입은 호환 URL로만 남긴다. 음악별 묶음 ZIP은 사용한 원음과 등록된 결과를 담고, 미등록·누락·변경된 파일을 완성본처럼 제공하지 않는다. UI 수정은 실제 ProKit 참고와 Paperlogy/DESIGN.md를 유지하며 사용자 지시로 적용한 Impeccable 개선 내용을 공통 템플릿·가이드에 함께 반영한다.

관리 모션그래픽·저장공간·제작 기록 스킬의 정본은 별도 `music-road-skills` 저장소이며 Git 소스에서는 `skills/music-road-skills` 서브모듈의 고정 커밋으로 연결한다. CLI Release는 이 묶음을 포함하며 설치·조회는 공개 `skills:*`, 제작실 연결은 `motion:handoff`·`motion:studio`를 사용한다. 기존 루트 저장공간·제작 기록 스킬은 호환 진입점으로 유지하고 모델·개인 SQLite·프로젝트는 묶음에 넣지 않는다. `motion:handoff` 뒤에는 요청한 out을 추측해 쓰지 말고 반환된 실제 `project` 경로를 사용한다.
