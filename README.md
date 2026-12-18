# 오라클 ADMIN 과정 위키

오라클 ADMIN(DBA) 과정 수료를 준비하는 사람을 위한 실습 중심 학습 위키입니다.
인스턴스 · 데이터베이스 구조에서 출발해 인스턴스 관리, 저장 구조, 사용자와 보안, 데이터 이동, RMAN 백업과 복구, 모니터링까지 다루고, 장애 사례집과 모의시험으로 마무리합니다.

- 사이트: https://hong-coding.github.io/oracle-admin-wiki/
- 실습 환경: Docker `gvenzl/oracle-free:23.26.4-full` (Oracle AI Database 26ai Free 23.26.4), 19c와 다른 동작은 본문에 따로 표시
- 본문의 출력은 실습 컨테이너에서 실제로 실행한 결과입니다. 실행하지 않은 출력은 "예시"로 표시했습니다.

> 이 위키는 개인 학습 자료이며 Oracle의 공식 자료나 특정 교육 기관의 교재가 아닙니다. Oracle은 Oracle Corporation 및 계열사의 등록 상표입니다. 기능별 라이선스(에디션 · 옵션 · 팩)는 각자의 계약과 담당 부서를 통해 확인하세요.

## 구성

| 파트 | 내용 |
|---|---|
| Part 0 시작하기 | DBA의 일, Docker 실습 환경, SQL*Plus, 딕셔너리 · 동적 성능 뷰 |
| Part 1 아키텍처 | 인스턴스와 DB, SGA · PGA, 프로세스, COMMIT 처리, CDB · PDB |
| Part 2 인스턴스와 네트워크 | 설치 · DBCA, STARTUP · SHUTDOWN, 파라미터, 경고 로그, 리스너 |
| Part 3 저장 구조 | 테이블스페이스, 공간 점검, UNDO · TEMP, 컨트롤 파일 · 리두, 아카이브 |
| Part 4 사용자와 보안 | 사용자, 권한, 롤, 프로파일, 감사 |
| Part 5 객체와 동시성 | 제약 · 인덱스, HWM, 파티션, 잠금 · 데드락, 읽기 일관성 |
| Part 6 데이터 이동 | Data Pump, SQL*Loader · 외부 테이블, DB 링크 |
| Part 7 백업과 복구 | RMAN, 완전 · 불완전 복구, 플래시백, 컨트롤 파일 · 리두 손실 |
| Part 8 모니터링과 운영 | 대기 이벤트, 통계, AWR · Statspack, 메모리, 스케줄러, 패치 |
| Part 9 실전과 수료 점검 | 일일 점검, 장애 사례집, 종합 실습, 모의시험 |

## 로컬에서 보기

```bash
npm ci
npm run dev        # http://localhost:5189
```

Docker로 띄우기:

```bash
docker compose up -d --build   # http://localhost:8099
```

## 문서 추가

레슨 목록은 `docs/.vitepress/curriculum.mts` 한 곳에서 관리합니다. 작성 규칙은 [문서 작성 규칙](docs/guide/writing-guide.md)을 따르고, 커밋 전에 `npm run check`와 `npm run build`를 실행합니다.

`main`에 push하면 GitHub Actions가 빌드해 GitHub Pages에 배포합니다.
