---
title: 수료 직전 요약과 다음 단계
---

# 수료 직전 요약과 다음 단계

<LessonMeta level="마스터" :minutes="25" prev="모의시험으로 파트별 실력을 점검하고 다시 볼 레슨을 골랐습니다." />

## 이번에 배울 것

- 시험 직전에 볼 **한 장 요약**: 아키텍처 · 기동 단계 · 저장 구조 · 보안 · 백업 복구 · 운영의 핵심 표
- 꼭 기억할 오류 번호와 뷰
- 26ai와 19c의 차이 중 이 과정에서 만난 것
- 과정 이후의 공부 길: OCP 자격 경로 개요, 짝을 이루는 SQL 튜닝 학습, 더 넓은 DBA 기술

## 먼저 알아 둘 것

- 이 레슨의 표는 앞 레슨의 요약입니다. 표만 외우기보다, 표의 한 줄이 기억나지 않으면 링크한 레슨의 실습 출력을 다시 봅니다.
- 자격 시험 번호 · 과목은 자주 바뀝니다. 이 레슨은 방향만 안내하며, **최신 정보는 Oracle University(education.oracle.com)에서 확인**합니다.

## 비유로 이해하기

여행 가방을 싸고 나서 현관에서 마지막으로 "여권 · 지갑 · 휴대폰 · 열쇠"만 확인합니다. 가방 안의 모든 물건을 다시 꺼내 보지는 않습니다. 이 레슨의 표가 그 "현관 확인 목록"입니다. 시험 전날에는 새로운 것을 공부하기보다 이 표로 빠진 것이 없는지만 확인합니다.

## 개념 설명

### 한 장 요약 1: 아키텍처

```mermaid
flowchart LR
  user["사용자 프로세스"] --> sp["서버 프로세스 + PGA"]
  sp --> sga["SGA<br/>버퍼 캐시 · 공유 풀 · 리두 버퍼"]
  sga -->|"DBWn"| df["데이터 파일"]
  sga -->|"LGWR"| redo["온라인 리두 로그"]
  redo -->|"ARCn"| arch["아카이브 로그"]
  ckpt["CKPT"] --> cf["컨트롤 파일"]
```

인스턴스(SGA + 백그라운드 프로세스)가 데이터베이스(파일)를 열어 씁니다. COMMIT의 안전은 LGWR가 리두를 쓰는 것으로 보장되고, 데이터 블록은 나중에 DBWn이 씁니다.

| 구성 요소 | 한 줄 | 레슨 |
|---|---|---|
| 버퍼 캐시 | 데이터 블록을 메모리에 캐시 | [1-2](../part1-architecture/02-sga-pga) |
| 공유 풀 | SQL 실행 계획 · 딕셔너리 캐시 | [1-2](../part1-architecture/02-sga-pga) |
| PGA | 프로세스별 정렬 · 해시 작업 공간 | [1-2](../part1-architecture/02-sga-pga) |
| DBWn / LGWR / CKPT | 블록 쓰기 / 리두 쓰기 / 체크포인트 기록 | [1-3](../part1-architecture/03-processes) |
| SMON / PMON | 인스턴스 복구 / 실패한 프로세스 정리 | [1-3](../part1-architecture/03-processes) |
| ARCn / MMON | 아카이브 생성 / AWR 스냅샷 | [3-6](../part3-storage/06-archivelog) · [8-3](../part8-operation/03-awr-statspack) |
| CDB · PDB | 인스턴스 하나에 여러 PDB, 공통 사용자는 루트에서 | [1-5](../part1-architecture/05-multitenant) |

### 한 장 요약 2: 기동 · 종료

| 단계 | 읽는 파일 | 이 단계에서 하는 일 |
|---|---|---|
| NOMOUNT | 파라미터 파일(SPFILE → PFILE 순서로 찾음) | 컨트롤 파일 재생성 · DB 생성 |
| MOUNT | 컨트롤 파일 | 아카이브 모드 변경, 전체 복구, 데이터 파일 이름 변경 |
| OPEN | 데이터 파일 · 온라인 리두 로그 | 일반 업무 |

| 종료 방식 | 새 접속 | 진행 중 트랜잭션 | 다음 기동 때 인스턴스 복구 |
|---|---|---|---|
| NORMAL | 막음 | 사용자가 끊을 때까지 기다림 | 필요 없음 |
| TRANSACTIONAL | 막음 | 끝날 때까지 기다림 | 필요 없음 |
| IMMEDIATE | 막음 | 롤백하고 종료 | 필요 없음 |
| ABORT | 막음 | 그대로 중단 | **필요**(SMON이 자동 수행) |

→ [STARTUP과 SHUTDOWN 단계](../part2-instance/02-startup-shutdown)

### 한 장 요약 3: 저장 구조 · 공간

| 항목 | 핵심 | 레슨 |
|---|---|---|
| 논리 구조 | 블록 → 익스텐트 → 세그먼트 → 테이블스페이스 | [3-1](../part3-storage/01-logical-physical) |
| 26ai 기본 | 새 테이블스페이스는 BIGFILE(파일 1개, `ADD DATAFILE` 불가) · 19c는 SMALLFILE | [3-2](../part3-storage/02-tablespace) |
| 공간 확보 | `RESIZE`, `AUTOEXTEND ON ... MAXSIZE`, (SMALLFILE이면) `ADD DATAFILE` | [3-2](../part3-storage/02-tablespace) |
| UNDO | 롤백 · 읽기 일관성 · 플래시백의 재료, `UNDO_RETENTION` | [3-4](../part3-storage/04-undo-temp) |
| 컨트롤 파일 · 리두 | 서로 다른 디스크에 다중화 | [3-5](../part3-storage/05-controlfile-redo) |
| 아카이브 · FRA | MOUNT에서 `ALTER DATABASE ARCHIVELOG`, FRA는 크기 → 위치 순서로 지정 | [3-6](../part3-storage/06-archivelog) |

### 한 장 요약 4: 보안

| 항목 | 핵심 | 레슨 |
|---|---|---|
| 계정 | 기본 · 임시 테이블스페이스와 **할당량** 함께, 없으면 ORA-01950 | [4-1](../part4-security/01-users) |
| 권한 회수 | 객체 권한(`WITH GRANT OPTION`)은 연쇄 회수, 시스템 권한(`WITH ADMIN OPTION`)은 연쇄 안 됨 | [4-2](../part4-security/02-privileges) |
| 롤 | 기본 롤이 아니면 `SET ROLE`, 저장 프로시저 안에서는 롤 권한이 쓰이지 않음 | [4-3](../part4-security/03-roles) |
| 프로파일 | 실패 횟수 초과 → `LOCKED(TIMED)`, 암호 검증 함수 → ORA-28003 | [4-4](../part4-security/04-profiles-password) |
| 감사 | `CREATE AUDIT POLICY` → `AUDIT POLICY`(켜기) → `UNIFIED_AUDIT_TRAIL` | [4-5](../part4-security/05-auditing) |

### 한 장 요약 5: 장애별 복구 방법 고르기

```mermaid
flowchart TD
  q["무엇을 잃었나"] --> u["사용자 실수"]
  q --> f["파일"]
  u --> u1["행 변경 → 플래시백 쿼리 · 테이블"]
  u --> u2["DROP → FLASHBACK TO BEFORE DROP"]
  u --> u3["TRUNCATE · 대량 실수 → 시점 복구 · Data Pump · 플래시백 DB"]
  f --> f1["데이터 파일 1개 → OFFLINE · RESTORE · RECOVER · ONLINE"]
  f --> f2["컨트롤 파일 전부 → 자동 백업 복원 · RECOVER · RESETLOGS"]
  f --> f3["리두 멤버 1개 → DROP · ADD MEMBER"]
```

| 상황 | 방법 | 열 때 | 레슨 |
|---|---|---|---|
| 데이터 파일 손실 | 완전 복구 | 그냥 ONLINE | [7-4](../part7-backup/04-complete-recovery) |
| 특정 시점으로 | 불완전 복구(`SET UNTIL`) | RESETLOGS | [7-5](../part7-backup/05-pitr) |
| 행 · 테이블 실수 | 플래시백 쿼리 · 테이블 · DROP | – | [7-6](../part7-backup/06-flashback) |
| 컨트롤 파일 전부 | 자동 백업 복원 + RECOVER | RESETLOGS | [7-7](../part7-backup/07-control-redo-loss) |
| 리두 멤버 하나 | 멤버 재생성 | – | [7-7](../part7-backup/07-control-redo-loss) |

RESETLOGS로 연 뒤에는 **즉시 새 전체 백업**을 받습니다.

### 한 장 요약 6: 운영

| 항목 | 핵심 | 레슨 |
|---|---|---|
| 대기 이벤트 | DB time = CPU + 대기, `V$SESSION`은 지금의 사진 | [8-1](../part8-operation/01-sessions-waits) |
| 통계 | 변경 10% 넘으면 STALE, 잠그면 ORA-20005 | [8-2](../part8-operation/02-statistics) |
| AWR | 60분 · 8일 기본, **EE + Diagnostics Pack**, 없으면 Statspack | [8-3](../part8-operation/03-awr-statspack) |
| 메모리 | ASMM(`SGA_TARGET` + `PGA_AGGREGATE_TARGET`), 조언 뷰로 판단 | [8-4](../part8-operation/04-memory-tuning) |
| 스케줄러 | `enabled => true`, `BYSECOND=0`, 시간대는 `start_date` | [8-5](../part8-operation/05-scheduler) |
| 패치 | `opatch apply` + `datapatch`, `DBA_REGISTRY_SQLPATCH` | [8-6](../part8-operation/06-patch-upgrade) |
| 일일 점검 | 살아 있나 → 경고 로그 → 공간 → 백업 → 막힌 곳 | [9-1](./01-daily-check) |

### 꼭 기억할 오류 번호 15개

| 오류 | 뜻 | 첫 조치 |
|---|---|---|
| ORA-00060 | 데드락 | 트레이스의 SQL 확인, 갱신 순서 통일 |
| ORA-00205 | 컨트롤 파일 식별 실패 | 다중화본 복사 또는 자동 백업 복원 |
| ORA-00257 | 아카이버 오류(FRA · 아카이브 공간) | FRA 늘리기, RMAN으로 백업 후 삭제 |
| ORA-00942 | 테이블 · 뷰 없음(권한 없음일 수도) | SYSDBA로 존재 · 권한 확인 |
| ORA-01017 | 사용자 · 암호 틀림 | 접속 정보 확인 |
| ORA-01031 | 권한 부족 | 필요한 시스템 · 객체 권한 |
| ORA-01109 | DB(PDB)가 열려 있지 않음 | `show pdbs` → OPEN · SAVE STATE |
| ORA-01116 | 데이터 파일 열기 실패 | 파일 복구(RESTORE · RECOVER) |
| ORA-01555 | snapshot too old | UNDO 크기 · 보관 시간 |
| ORA-01950 | 할당량 없음 | `ALTER USER ... QUOTA` |
| ORA-12514 | 서비스 미등록 | 인스턴스 · PDB 확인, `ALTER SYSTEM REGISTER` |
| ORA-12541 | 리스너 없음 | `lsnrctl start` |
| ORA-20005 | 통계 잠김 | 잠근 이유 확인, `force=>true` |
| ORA-28000 | 계정 잠김 | 원인(실패 로그인) 찾은 뒤 UNLOCK |
| ORA-32771 | BIGFILE에 파일 추가 불가 | `RESIZE` · 자동 확장 |

전체 목록은 [ORA 오류 번호 사전](../appendix/03-ora-errors)에 있습니다.

### 26ai와 19c: 이 과정에서 만난 차이

| 항목 | 26ai(실습) | 19c |
|---|---|---|
| 새 테이블스페이스 기본 형식 | BIGFILE | SMALLFILE |
| 오류 메시지 | 더 길고 `Help:` 링크가 붙음 | 짧은 메시지 |
| 객체 권한 부족 오류 | `ORA-41900: missing UPDATE privilege on ...`처럼 구체적인 경우가 있음 | 주로 `ORA-01031` |
| 비CDB | 지원 안 됨(21c부터) | 지원(비CDB도 흔함) |
| 패치 | Free는 개별 패치 없음, 새 이미지로 교체 | 분기 RU 적용 |

→ 실습 이미지 고유 설정(`CPU_COUNT=2`, `job_queue_processes=1`, `common_user_prefix` 빈 값 등)은 일반 설치와 다릅니다.

## 실습

### 시험 전날 30분 점검 루틴

1. **(5분)** 모의시험에서 틀린 문항만 다시 풉니다([모의시험](./04-mock-exam)).
2. **(10분)** 실습 컨테이너에서 아래 명령을 보지 않고 쳐 봅니다. 막히면 [치트시트](../appendix/01-cheatsheet)를 봅니다.
   ```sql
   select instance_name, status from v$instance;
   show pdbs
   archive log list
   select tablespace_name, round(used_percent,1) from dba_tablespace_usage_metrics;
   select username, account_status from dba_users where username = 'HANBIT';
   ```
   ```text
   RMAN> list backup summary;
   RMAN> report need backup;
   ```
3. **(10분)** 위의 "장애별 복구 방법" 표를 가리고, 상황마다 명령 순서를 소리 내어 말해 봅니다.
4. **(5분)** "꼭 기억할 오류 번호" 표를 가리고 번호만 보며 뜻과 첫 조치를 말해 봅니다.

## 다음 단계: 이 과정 이후

### 자격 시험(OCP) 경로 개요

오라클 DBA 자격은 보통 **Associate(기초) → Professional(실무)** 단계로 나뉩니다. 19c 시기에는 1Z0-082(관리 I)와 1Z0-083(관리 II) 조합이 많이 알려져 있었지만, 버전이 바뀌며 시험 번호와 과목 구성이 계속 바뀌고 있습니다. 응시를 계획한다면 **Oracle University(education.oracle.com)** 에서 지금 응시할 수 있는 시험 번호 · 출제 범위 · 선수 조건을 확인합니다.

| 단계 | 이 위키와의 관계 |
|---|---|
| Associate 수준 | Part 0~6의 범위(아키텍처 · 인스턴스 · 저장 구조 · 보안 · 객체 · 데이터 이동)와 대체로 겹칩니다. |
| Professional 수준 | Part 7~8(백업 · 복구 · 성능 · 운영)에 더해, 멀티테넌트 운영 · 업그레이드 · 고가용성이 더 깊게 나옵니다. |

시험 범위의 비중은 시험마다 다르므로 공식 출제 범위(Exam Topics)를 기준으로 이 위키의 레슨을 맞춰 봅니다.

### 짝을 이루는 공부: SQL 튜닝

이 과정은 DB를 **운영하는** 법을 다뤘고, 느린 SQL을 **고치는** 법은 일부러 깊게 다루지 않았습니다([학습 로드맵](../guide/roadmap)). 현업에서 "DB가 느려요"의 상당수는 SQL 하나에서 시작하므로, 다음 공부로 SQL 튜닝을 권합니다. 이 위키에서 이미 본 것이 출발점이 됩니다.

| SQL 튜닝 주제 | 이 위키에서 본 출발점 |
|---|---|
| 실행 계획 읽기(`DBMS_XPLAN`, 실제 실행 통계) | [파티션 프루닝 실행 계획](../part5-objects/03-partition) |
| 옵티마이저 통계 · 히스토그램 · 카디널리티 | [옵티마이저 통계 정보 관리](../part8-operation/02-statistics) |
| 인덱스 설계와 `CLUSTERING_FACTOR` | [테이블 · 제약 조건 · 인덱스 관리](../part5-objects/01-table-constraint-index) |
| 바인드 변수와 하드 파싱 | [메모리 크기 점검과 조정](../part8-operation/04-memory-tuning) |
| 대기 이벤트로 병목 찾기 | [세션과 대기 이벤트](../part8-operation/01-sessions-waits) |
| 조인 방식(NL · 해시 · 소트 머지)과 힌트 | (새로 배울 내용) |

SQL Tuning Advisor 같은 자동 튜닝 기능은 Tuning Pack 라이선스가 필요하므로, 먼저 실행 계획을 직접 읽는 힘을 기르는 것이 좋습니다.

### 더 넓은 DBA 기술

| 주제 | 무엇인지 |
|---|---|
| ASM(Automatic Storage Management) | 오라클 전용 디스크 관리. 운영 서버에서 데이터 파일을 ASM 디스크 그룹에 두는 경우가 많음 |
| Data Guard | 대기(standby) DB를 두고 리두를 보내 재해에 대비하는 기능 |
| RAC(Real Application Clusters) | 여러 서버의 인스턴스가 하나의 DB를 함께 여는 클러스터 |
| 클라우드 DB | 관리형 DB 서비스에서 DBA의 역할(백업 · 패치 자동화, 비용 · 보안 관리) |

이 주제들은 에디션 · 옵션 라이선스와 별도 장비가 필요한 경우가 많아, 개인 실습보다는 공식 문서와 회사의 검증 환경으로 공부합니다. 참고할 문서는 [참고 자료](../appendix/05-references)에 모았습니다.

## 자주 하는 오해

- **많이 하는 생각:** "시험 전날에는 새 내용을 최대한 많이 본다."
  **실제로는:** 이미 배운 것 중 빠진 것을 확인하는 편이 점수에 도움이 됩니다. 위의 30분 루틴처럼 요약 표와 틀린 문항 위주로 봅니다.
- **많이 하는 생각:** "자격증 시험 번호는 한 번 알아 두면 계속 쓸 수 있다."
  **실제로는:** 버전마다 시험 번호와 범위가 바뀝니다. 응시 직전에 Oracle University에서 확인합니다.
- **많이 하는 생각:** "DBA 과정을 마치면 SQL 튜닝도 할 수 있다."
  **실제로는:** 이 과정은 통계와 대기 이벤트까지만 다뤘습니다. 실행 계획 해석과 SQL 재작성은 별도로 공부해야 합니다.

## 직접 해 보기

### 문제 1. 나만의 요약 표 ⭐

이 레슨의 "꼭 기억할 오류 번호 15개"에 내가 실습에서 가장 오래 헤맨 오류 3개를 더해, 원인과 첫 조치를 내 말로 적으세요.

::: details 정답 보기
정답은 사람마다 다릅니다. 예를 들어 ORA-65054(PDB 열기 실패), ORA-02298(외래 키 검증 실패), ORA-39151(impdp 테이블 존재) 등이 후보입니다. [ORA 오류 번호 사전](../appendix/03-ora-errors)에서 관련 레슨을 찾아 원인 · 조치를 확인합니다.
:::

### 문제 2. 복구 방법 말하기 ⭐⭐

다음 상황에 맞는 복구 방법과 열 때 RESETLOGS가 필요한지 말하세요.
1. 어제 오후 3시에 누군가 TRUNCATE한 테이블
2. 방금 PURGE 없이 DROP한 테이블
3. 다중화된 컨트롤 파일 3개 중 1개가 지워짐

::: details 정답 보기
1. TRUNCATE는 플래시백 테이블로 못 되돌립니다. Data Pump 덤프에서 테이블만 들여오거나, PDB 시점 복구(RESETLOGS 필요)를 합니다([종합 실습 과제 11](./03-final-lab)).
2. `FLASHBACK TABLE ... TO BEFORE DROP`. RESETLOGS 필요 없음.
3. 인스턴스를 내리고 남은 컨트롤 파일을 지워진 위치로 복사한 뒤 기동합니다. 복구 · RESETLOGS가 필요 없습니다(또는 `control_files`에서 그 경로를 잠시 빼고 기동).
:::

### 문제 3. 다음 6주 계획 ⭐⭐

과정을 마친 뒤 6주 동안 SQL 튜닝을 공부한다면 주차별로 무엇을 할지 계획을 세워 보세요.

::: details 정답 보기
예시입니다.

| 주차 | 내용 |
|---|---|
| 1 | `DBMS_XPLAN.DISPLAY_CURSOR`로 실제 실행 계획 읽기, 예상 행 수와 실제 행 수 비교 |
| 2 | 인덱스 스캔 종류(범위 · 고유 · 전체 · 빠른 전체), 인덱스를 못 쓰는 조건 |
| 3 | 조인 방식(NL · 해시 · 소트 머지)과 조인 순서 |
| 4 | 통계 · 히스토그램 · 바인드 변수가 계획에 주는 영향 |
| 5 | 대기 이벤트 · Statspack으로 문제 SQL 찾기 |
| 6 | 실습 스키마(SHOP)의 느린 쿼리를 골라 개선 전후 비교 보고서 쓰기 |
:::

## 확인 퀴즈

1. SHUTDOWN 방식 중 다음 기동 때 인스턴스 복구가 필요한 것은 무엇인가요?
2. 26ai와 19c의 새 테이블스페이스 기본 형식은 각각 무엇인가요?
3. RESETLOGS로 DB를 연 뒤 가장 먼저 할 일은 무엇인가요?
4. 오라클 자격 시험의 최신 시험 번호는 어디서 확인하나요?
5. 이 과정과 짝을 이루어 다음에 공부하면 좋은 주제는 무엇이고, 왜 그런가요?

::: details 정답 보기
1. SHUTDOWN ABORT입니다(SMON이 다음 기동 때 자동 복구).
2. 26ai는 BIGFILE, 19c는 SMALLFILE입니다.
3. 새 전체 백업을 받습니다.
4. Oracle University(education.oracle.com)입니다.
5. SQL 튜닝입니다. 현업의 성능 문제는 SQL 하나에서 시작하는 경우가 많고, 이 과정은 통계 · 대기 이벤트까지만 다뤘기 때문입니다.
:::

## 정리

- 시험 직전에는 아키텍처 · 기동 단계 · 저장 구조 · 보안 · 복구 방법 · 운영의 요약 표와 틀린 문항만 확인합니다.
- 오류 번호 15개와 장애별 복구 방법 표는 보지 않고 말할 수 있을 때까지 연습합니다.
- 26ai와 19c는 테이블스페이스 기본 형식 · 오류 메시지 · 비CDB 지원 · 패치 방식이 다릅니다.
- 자격 시험은 Oracle University에서 최신 정보를 확인하고, 다음 공부로는 SQL 튜닝을 권합니다.

## 다음 단계

과정을 마쳤습니다. 이후에는 [부록](../appendix/)의 [DBA 명령 치트시트](../appendix/01-cheatsheet), [자주 쓰는 뷰 모음](../appendix/02-views), [ORA 오류 번호 사전](../appendix/03-ora-errors)을 업무 중 찾아보는 자료로 씁니다. 진도는 [학습 체크리스트](../guide/checklist)에서 확인합니다.
