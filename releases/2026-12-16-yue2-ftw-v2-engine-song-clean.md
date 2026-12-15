<!-- road-music-release: {"date":"2026-12-16","slug":"yue2-ftw-v2-engine-song-clean","version":"0.1.2","title":"YuE2 FTW v2 엔진과 저장공간 정리"} -->

# YuE2 FTW v2 엔진과 저장공간 정리

## 사용자 변경

- **YuE2 FTW v2 엔진(Apple Silicon):** 커뮤니티 확장 모델 `YuE2-RS-FTW-4.6B v2`를 `yue-ftw` 엔진으로 설치해 곡을 만듭니다. YuE2 공식 모델이 아니며 기존 YuE2(`yue-mlx`)의 실행 환경을 함께 쓰므로 YuE2를 먼저 설치해야 합니다. 약 9.3GB를 내려받고 설치 뒤 약 12GB를 씁니다. 다운로드 진행률을 보여 주고, 중단되면 이어받습니다.
- **안 쓰는 엔진 제거:** `설정 · 도구 → AI 엔진`의 **제거**가 지울 폴더와 용량을 먼저 보여 준 뒤 실행 환경과 모델을 지웁니다. 만든 곡과 설정은 그대로 둡니다. FTW v2가 남아 있으면 YuE2는 제거할 수 없습니다.
- **최종본만 남기고 정리(CLI):** `songs:clean-preview`와 `songs:clean`이 사용자가 확정한 최종본에 대해서만 다른 버전, 실패한 시도, 작업 파일을 지웁니다. 최종본의 음원·가사·악보는 지우지 않습니다. 최종본을 지정하지 않으면 아무것도 지우지 않습니다. 휴지통을 거치지 않는 영구 삭제입니다.
- **AI 지침:** `music-road-music-skills` 묶음이 설치되어 있을 때만 YuE 음악 작업에 `yue-music` 스킬을 씁니다.

## 설치 영향

- 앱 0.1.1에서 0.1.2로 올라가는 패치입니다. 모델·곡·영상·제작 기록은 그대로 쓰며 새 엔진을 자동으로 설치하지 않습니다.
- CLI도 같은 날 `cli-v0.1.2`로 따로 배포합니다. 앱 Latest는 `v0.1.2`입니다.

## 검증

- `npm test` 437/437 통과.
- 격리된 Mac 환경에서 FTW v2를 실제로 내려받아 설치하고, CLI와 앱 화면에서 곡을 생성했습니다. 앱을 강제 종료한 뒤 이어받기와 엔진 제거도 확인했습니다.
- 복제한 곡 보관함에서 CLI로 정리해 최종본 파일이 정리 전과 같은지 해시로 확인했습니다.

## 제한과 참고

- FTW v2는 Apple Silicon 전용입니다. Windows용 YuE2 제거는 실제 기기에서 확인하지 않았습니다.
- DMG는 공증하지 않은 빌드입니다. 처음 열 때의 절차는 설치 안내를 따르세요.
- [FTW v2 안내](https://github.com/roadkwonai/music-road/blob/v0.1.2/docs/yue-mlx.md) · [정리 기준](https://github.com/roadkwonai/music-road/blob/v0.1.2/docs/cli.md) · [업데이트 안내](https://github.com/roadkwonai/music-road/blob/v0.1.2/docs/updates.md)
