---
title: 수료 점검 모의시험
---

# 수료 점검 모의시험

<LessonMeta level="마스터" :minutes="60" prev="도서 대여 업무 DB를 PDB 생성부터 장애 복구까지 혼자 구성하는 종합 실습을 했습니다." />

## 이번에 배울 것

- 객관식 30문항, 단답 10문항, 실기형 5문항으로 Part 0~8 전체를 점검
- 파트별 채점 표로 약한 파트를 찾고, 다시 볼 레슨 고르기

## 먼저 알아 둘 것

- 이 시험은 특정 교육 기관의 실제 평가 문제가 아니라, 이 위키의 범위로 만든 **연습 문항**입니다. 수업의 평가 방식과 범위는 교육 기관의 안내를 따릅니다.
- 정답과 해설은 문항마다 `정답 보기`로 접어 두었습니다. **먼저 종이에 답을 적고**, 30문항을 다 푼 뒤에 한꺼번에 펼쳐 채점하는 것을 권합니다.
- 권장 시간: 객관식 30분, 단답 10분, 실기형 20분(실기형은 실습 컨테이너에서 직접 실행).
- 실기형은 **실습 컨테이너에서만** 합니다.

## 비유로 이해하기

건강 검진표를 생각해 봅니다. 혈압 · 혈당 · 간 수치처럼 항목별로 결과가 나오고, 정상 범위를 벗어난 항목만 다시 검사합니다. 몸 전체를 처음부터 다시 검사하지 않습니다.

이 시험도 점수 하나보다 **파트별 결과**가 중요합니다. 끝의 채점 표에서 틀린 문항이 몰린 파트를 찾아, 그 파트의 레슨만 다시 봅니다.

## 시험 범위

```mermaid
flowchart LR
  p0["Part 0~1<br/>시작 · 아키텍처"] --> p2["Part 2~3<br/>인스턴스 · 저장 구조"]
  p2 --> p4["Part 4~5<br/>보안 · 객체 · 동시성"]
  p4 --> p6["Part 6~7<br/>데이터 이동 · 백업 복구"]
  p6 --> p8["Part 8<br/>모니터링 · 운영"]
```

문항은 위 흐름의 순서대로 배치했습니다. 백업 · 복구(Part 7)와 인스턴스 · 저장 구조(Part 2~3)는 과정 평가에서 비중이 큰 편이라 문항을 조금 더 두었습니다.

## 객관식 (30문항)

**1.** (Part 0) 컨테이너 안의 oracle OS 사용자로 **암호 없이** SYSDBA 권한으로 접속하는 명령은 무엇인가요?

① `sqlplus system/Oaw_Lab_2026@//localhost:1521/FREEPDB1` ② `sqlplus / as sysdba` ③ `sqlplus sys` ④ `rman target /`

::: details 정답 보기
**②** OS 인증(oracle 사용자가 dba OS 그룹에 속함)으로 SYSDBA 접속합니다. ①은 SYSTEM 계정의 암호 인증 · 리스너 경유 접속, ④는 RMAN 접속입니다. → [SQL*Plus로 접속하기](../part0-start/03-sqlplus)
:::

**2.** (Part 0) 동적 성능 뷰(`V$` 뷰)에 대한 설명으로 옳은 것은 무엇인가요?

① 이름이 `DBA_`로 시작한다 ② 인스턴스의 메모리 · 제어 정보를 보여 주며, 재시작하면 누적값이 다시 쌓인다 ③ SYSTEM 테이블스페이스에 영구 저장된다 ④ DB가 OPEN 상태일 때만 조회할 수 있다

::: details 정답 보기
**②** `V$` 뷰는 메모리와 컨트롤 파일의 정보를 보여 주며, 일부는 NOMOUNT · MOUNT 단계에서도 조회됩니다(④ 틀림). `DBA_` 뷰는 데이터 딕셔너리 뷰입니다. → [데이터 딕셔너리와 동적 성능 뷰](../part0-start/04-dictionary-views)
:::

**3.** (Part 1) 오라클 **인스턴스**를 이루는 것은 무엇인가요?

① 데이터 파일 + 컨트롤 파일 ② SGA + 백그라운드 프로세스 ③ 온라인 리두 로그 + 아카이브 로그 ④ PGA + 데이터 파일

::: details 정답 보기
**②** 인스턴스는 메모리(SGA)와 프로세스이고, 데이터베이스는 디스크의 파일(데이터 파일 · 컨트롤 파일 · 리두 로그)입니다. → [인스턴스와 데이터베이스](../part1-architecture/01-instance-database)
:::

**4.** (Part 1) 사용자가 COMMIT했을 때 **COMMIT이 끝났다고 응답하기 전에 반드시** 일어나는 일은 무엇인가요?

① DBWn이 변경된 블록을 데이터 파일에 쓴다 ② LGWR가 리두 로그 버퍼의 내용을 온라인 리두 로그 파일에 쓴다 ③ 체크포인트가 일어난다 ④ 아카이브 로그가 만들어진다

::: details 정답 보기
**②** 커밋의 안전은 리두가 디스크에 기록되는 것으로 보장됩니다. 변경된 데이터 블록은 나중에 DBWn이 씁니다. → [SELECT · UPDATE · COMMIT이 처리되는 과정](../part1-architecture/04-sql-commit-flow)
:::

**5.** (Part 1) 정렬 · 해시 조인 같은 작업 공간이 주로 잡히는 메모리는 어디인가요?

① 버퍼 캐시 ② 공유 풀 ③ PGA ④ 리두 로그 버퍼

::: details 정답 보기
**③** PGA는 서버 프로세스마다 따로 쓰는 메모리로, 정렬 · 해시 작업 공간이 여기에 있습니다. 모자라면 TEMP 테이블스페이스를 씁니다. → [메모리 구조: SGA와 PGA](../part1-architecture/02-sga-pga)
:::

**6.** (Part 1) 멀티테넌트에 대한 설명으로 **틀린** 것은 무엇인가요?

① `PDB$SEED`는 새 PDB를 만들 때 원본으로 쓰인다 ② 공통 사용자는 CDB 루트에서만 만들 수 있다 ③ PDB마다 자기 인스턴스(SGA · 백그라운드 프로세스)를 따로 가진다 ④ PDB마다 자기 SYSTEM · SYSAUX 테이블스페이스를 가진다

::: details 정답 보기
**③** CDB 하나의 인스턴스를 모든 PDB가 함께 씁니다. ②는 PDB 안에서 공통 사용자를 만들려 하면 `ORA-65050: Common DDLs only allowed in root.`가 나는 것으로 확인했습니다. → [멀티테넌트: CDB와 PDB](../part1-architecture/05-multitenant)
:::

**7.** (Part 2) STARTUP 단계와 그 단계에서 읽는 파일이 바르게 짝지어진 것은 무엇인가요?

① NOMOUNT – 컨트롤 파일 ② MOUNT – 파라미터 파일 ③ MOUNT – 컨트롤 파일, OPEN – 데이터 파일 · 온라인 리두 로그 ④ OPEN – 파라미터 파일

::: details 정답 보기
**③** NOMOUNT는 파라미터 파일(SPFILE · PFILE)을 읽어 인스턴스를 띄우고, MOUNT는 컨트롤 파일을 열고, OPEN은 데이터 파일과 온라인 리두 로그를 엽니다. → [STARTUP과 SHUTDOWN 단계](../part2-instance/02-startup-shutdown)
:::

**8.** (Part 2) `select count(*) from v$datafile;`이 `ORA-01507: database not mounted`로 실패했습니다. 인스턴스는 어느 단계인가요?

① SHUTDOWN ② NOMOUNT ③ MOUNT ④ OPEN

::: details 정답 보기
**②** NOMOUNT에서는 컨트롤 파일을 읽지 않았으므로 `V$DATAFILE`을 조회할 수 없습니다. MOUNT에서는 `V$DATAFILE`은 되지만 `DBA_USERS` 같은 딕셔너리 뷰는 `ORA-01219`로 실패합니다(실습 출력). → [STARTUP과 SHUTDOWN 단계](../part2-instance/02-startup-shutdown)
:::

**9.** (Part 2) `alter system set open_cursors=500 scope=spfile;`의 결과로 옳은 것은 무엇인가요?

① 지금 메모리 값만 바뀌고 재시작하면 사라진다 ② SPFILE에만 기록되고 다음 기동부터 반영된다 ③ 메모리와 SPFILE 모두 바뀐다 ④ PFILE에 기록된다

::: details 정답 보기
**②** `SCOPE=MEMORY`는 ①, `SCOPE=BOTH`는 ③입니다. 정적 파라미터는 `SCOPE=SPFILE`로만 바꿀 수 있습니다. → [초기화 파라미터: SPFILE과 PFILE](../part2-instance/03-parameters)
:::

**10.** (Part 2) `ORA-12514: Cannot connect to database. Service FREEPDB1 is not registered with the listener`의 원인으로 가장 알맞은 것은 무엇인가요?

① 리스너 프로세스가 없다 ② 암호가 틀렸다 ③ 리스너는 있지만 그 서비스가 리스너에 등록되지 않았다 ④ 계정이 잠겼다

::: details 정답 보기
**③** 리스너가 없으면 ORA-12541, 암호가 틀리면 ORA-01017, 계정이 잠기면 ORA-28000입니다. 인스턴스 · PDB가 내려갔거나 등록 전이면 ORA-12514가 납니다. → [리스너와 접속](../part2-instance/05-listener-tns), [사례집 1번](./02-incident-cases)
:::

**11.** (Part 3) 논리 저장 구조를 작은 것부터 큰 것 순서로 바르게 나열한 것은 무엇인가요?

① 블록 → 세그먼트 → 익스텐트 → 테이블스페이스 ② 블록 → 익스텐트 → 세그먼트 → 테이블스페이스 ③ 익스텐트 → 블록 → 세그먼트 → 테이블스페이스 ④ 세그먼트 → 블록 → 익스텐트 → 테이블스페이스

::: details 정답 보기
**②** 연속된 블록의 묶음이 익스텐트, 익스텐트의 모음이 세그먼트(테이블 · 인덱스 하나), 세그먼트를 담는 그릇이 테이블스페이스입니다. → [논리 구조와 물리 구조](../part3-storage/01-logical-physical)
:::

**12.** (Part 3) 26ai에서 기본 설정으로 만든 테이블스페이스에 `ALTER TABLESPACE ... ADD DATAFILE`을 실행하면 어떻게 되나요?

① 정상적으로 파일이 추가된다 ② `ORA-32771: cannot add file to bigfile tablespace`가 난다 ③ `ORA-01950`이 난다 ④ 테이블스페이스가 읽기 전용이 된다

::: details 정답 보기
**②** 26ai의 기본 테이블스페이스 형식(`DEFAULT_TBS_TYPE`)은 BIGFILE이라 파일을 하나만 가질 수 있습니다. 19c의 기본은 SMALLFILE이라 파일 추가가 됩니다. → [테이블스페이스 생성 · 확장 · 삭제](../part3-storage/02-tablespace)
:::

**13.** (Part 3) NOARCHIVELOG를 ARCHIVELOG 모드로 바꾸는 명령(`ALTER DATABASE ARCHIVELOG`)은 DB가 어느 상태일 때 실행하나요?

① NOMOUNT ② MOUNT ③ OPEN READ WRITE ④ OPEN READ ONLY

::: details 정답 보기
**②** `SHUTDOWN IMMEDIATE` → `STARTUP MOUNT` → `ALTER DATABASE ARCHIVELOG` → `ALTER DATABASE OPEN` 순서입니다. → [아카이브 로그 모드와 FRA](../part3-storage/06-archivelog)
:::

**14.** (Part 3) 온라인 리두 로그 그룹마다 멤버를 둘 이상 두는(다중화) 이유는 무엇인가요?

① 리두 쓰기 속도를 두 배로 높이려고 ② 멤버 하나를 잃어도 같은 그룹의 다른 멤버로 DB가 계속 동작하게 하려고 ③ 아카이브 로그를 만들지 않으려고 ④ 로그 스위치를 없애려고

::: details 정답 보기
**②** 실습에서 멤버 하나를 지웠을 때 DB는 계속 돌고 경고 로그에 `ORA-00313` · `ORA-00312`만 남았습니다. → [컨트롤 파일과 온라인 리두 로그 다중화](../part3-storage/05-controlfile-redo), [사례집 7번](./02-incident-cases)
:::

**15.** (Part 4) `CREATE TABLE` 권한이 있는 사용자가 테이블은 만들었는데 INSERT에서 실패했습니다. 가장 가능성이 큰 오류는 무엇인가요?

① ORA-01031 ② ORA-01950 ③ ORA-00942 ④ ORA-28000

::: details 정답 보기
**②** 테이블스페이스 할당량이 없으면 세그먼트가 공간을 받는 시점(INSERT)에 `ORA-01950: insufficient quota`가 납니다. → [사용자 생성과 관리](../part4-security/01-users), [사례집 3번](./02-incident-cases)
:::

**16.** (Part 4) 권한 회수에 대한 설명으로 옳은 것은 무엇인가요?

① `WITH ADMIN OPTION`으로 받은 시스템 권한을 회수하면, 그 사람이 다른 사람에게 준 권한도 함께 회수된다 ② `WITH GRANT OPTION`으로 받은 객체 권한을 회수하면, 그 사람이 다른 사람에게 준 객체 권한도 함께 회수된다 ③ 두 경우 모두 연쇄 회수된다 ④ 두 경우 모두 연쇄 회수되지 않는다

::: details 정답 보기
**②** 객체 권한(`WITH GRANT OPTION`)은 연쇄 회수되고, 시스템 권한(`WITH ADMIN OPTION`)은 연쇄 회수되지 않습니다. 과정 평가에 자주 나옵니다. → [시스템 권한과 객체 권한](../part4-security/02-privileges)
:::

**17.** (Part 4) 롤을 받았는데 그 롤의 권한이 동작하지 않습니다. 롤이 **기본 롤이 아닌** 경우 권한을 켜는 방법은 무엇인가요?

① 다시 GRANT한다 ② `SET ROLE 롤이름`(암호 롤이면 `IDENTIFIED BY`)을 실행한다 ③ DB를 재시작한다 ④ 롤은 항상 자동으로 켜진다

::: details 정답 보기
**②** 실습에서 `SHOP_WRITE`를 기본 롤에서 빼자 DELETE가 `ORA-41900`으로 거부되었고, `SET ROLE ... IDENTIFIED BY`로 켠 뒤 성공했습니다. → [롤로 권한 묶기](../part4-security/03-roles)
:::

**18.** (Part 4) 프로파일의 `FAILED_LOGIN_ATTEMPTS`를 넘겨 잠긴 계정의 `ACCOUNT_STATUS`는 무엇으로 나오나요?

① `OPEN` ② `EXPIRED` ③ `LOCKED(TIMED)` ④ `EXPIRED(GRACE)`

::: details 정답 보기
**③** 로그인 실패로 잠기면 `LOCKED(TIMED)`이고 `PASSWORD_LOCK_TIME`이 지나면 풀립니다. DBA가 `ACCOUNT LOCK`으로 잠그면 `LOCKED`입니다. → [프로파일과 암호 정책](../part4-security/04-profiles-password)
:::

**19.** (Part 5) `ALTER TABLE ORDERS MOVE;`(ONLINE 없이)를 실행한 직후 ORDERS의 인덱스 상태는 어떻게 되나요?

① VALID ② UNUSABLE ③ 인덱스가 삭제된다 ④ INVALID

::: details 정답 보기
**②** 행의 위치(ROWID)가 바뀌어 인덱스가 `UNUSABLE`이 됩니다. `REBUILD`로 되살리거나, 처음부터 `MOVE ONLINE`을 쓰면 인덱스가 유지됩니다. → [테이블 · 제약 조건 · 인덱스 관리](../part5-objects/01-table-constraint-index)
:::

**20.** (Part 5) 다른 세션이 COMMIT하지 않은 행을 UPDATE하려고 기다리는 세션의 대기 이벤트는 무엇인가요?

① `db file sequential read` ② `log file sync` ③ `enq: TX - row lock contention` ④ `SQL*Net message from client`

::: details 정답 보기
**③** Application 클래스 대기이며, `V$SESSION.BLOCKING_SESSION`에 막는 세션의 SID가 나옵니다. → [잠금 대기와 데드락 해결](../part5-objects/04-locks), [세션과 대기 이벤트](../part8-operation/01-sessions-waits)
:::

**21.** (Part 5) `ORA-01555: snapshot too old`의 주된 원인은 무엇인가요?

① TEMP 테이블스페이스 부족 ② 긴 조회가 필요로 하는 UNDO가 다른 변경으로 덮어써짐 ③ 리두 로그 파일 손상 ④ 계정 암호 만료

::: details 정답 보기
**②** 읽기 일관성을 위해 필요한 UNDO가 사라져서 납니다. UNDO 크기 · `UNDO_RETENTION`을 늘리거나 조회를 빠르게 합니다. → [읽기 일관성과 ORA-01555](../part5-objects/05-read-consistency), [사례집 11번](./02-incident-cases)
:::

**22.** (Part 6) SHOP 스키마의 덤프를 SHOP_DEV라는 다른 스키마 이름으로 들여오려면 impdp에 어떤 파라미터를 주나요?

① `schemas=SHOP_DEV` ② `remap_schema=SHOP:SHOP_DEV` ③ `remap_tablespace=SHOP:SHOP_DEV` ④ `fromuser=SHOP touser=SHOP_DEV`

::: details 정답 보기
**②** ④는 옛 `imp` 도구의 파라미터입니다. → [Data Pump로 들여오기: impdp와 REMAP](../part6-movement/02-impdp)
:::

**23.** (Part 6) expdp가 만드는 덤프 파일은 어디에 생기나요?

① expdp를 실행한 클라이언트 PC의 현재 폴더 ② DB 서버에서 `DIRECTORY` 객체가 가리키는 경로 ③ SYSTEM 테이블스페이스 안 ④ FRA

::: details 정답 보기
**②** Data Pump는 서버 쪽에서 동작하므로 파일은 DB 서버의 디렉터리 객체 경로에 생깁니다. 그 디렉터리에 대한 READ · WRITE 권한이 필요합니다. → [Data Pump로 내보내기: expdp](../part6-movement/01-expdp)
:::

**24.** (Part 6) SQL*Loader 적재에서 `ORA-01400: cannot insert NULL`로 거부된 행은 어디에 기록되나요?

① 경고 로그 ② bad 파일 ③ 컨트롤 파일 ④ 덤프 파일

::: details 정답 보기
**②** 거부된 행 원본은 bad 파일에, 거부 이유는 log 파일에 남습니다. 실습에서도 5행 중 1행(이름이 빈 행)이 거부되었습니다. → [SQL*Loader와 외부 테이블](../part6-movement/03-sqlldr-external)
:::

**25.** (Part 7) 사용자가 방금 실수로 테이블을 `DROP TABLE`(PURGE 없이)했습니다. 가장 빠르고 영향이 작은 복구 방법은 무엇인가요?

① 데이터베이스 전체 시점 복구 ② `FLASHBACK TABLE ... TO BEFORE DROP` ③ 데이터 파일 복원 ④ 컨트롤 파일 재생성

::: details 정답 보기
**②** PURGE 없이 지운 테이블은 휴지통(recycle bin)에 남으므로 바로 되살릴 수 있습니다. → [플래시백: 사용자 실수 되돌리기](../part7-backup/06-flashback)
:::

**26.** (Part 7) RMAN 보관 정책이 `REDUNDANCY 1`일 때 `REPORT OBSOLETE`가 보여 주는 것은 무엇인가요?

① 손상된 백업 ② 보관 정책상 더 이상 필요 없는 백업 · 아카이브 ③ 아직 백업되지 않은 파일 ④ 디스크에서 사라진 백업

::: details 정답 보기
**②** ③은 `REPORT NEED BACKUP`, ④는 `CROSSCHECK` 후 `EXPIRED`로 표시되는 것입니다. 실습에서는 새 백업을 받은 뒤 이전 백업과 아카이브가 obsolete로 나왔습니다. → [보관 정책 · 백업 검증 · 복구 카탈로그](../part7-backup/03-retention-catalog)
:::

**27.** (Part 7) 컨트롤 파일을 모두 잃어 자동 백업에서 복원하고 `RECOVER DATABASE`를 마쳤습니다. DB를 여는 명령은 무엇인가요?

① `ALTER DATABASE OPEN` ② `ALTER DATABASE OPEN RESETLOGS` ③ `STARTUP FORCE` ④ `ALTER DATABASE OPEN READ ONLY`

::: details 정답 보기
**②** 백업 컨트롤 파일로 복구했으므로 RESETLOGS로 엽니다. 연 뒤에는 새 인카네이션이 생기므로 즉시 전체 백업을 받습니다. → [컨트롤 파일 · 리두 로그를 잃었을 때](../part7-backup/07-control-redo-loss)
:::

**28.** (Part 7) 불완전 복구(시점 복구)에 대한 설명으로 옳은 것은 무엇인가요?

① 마지막 커밋까지 모두 되살린다 ② 지정한 SCN · 시각까지만 되살리며, 그 뒤의 변경은 잃는다 ③ 아카이브 로그가 필요 없다 ④ 열 때 RESETLOGS가 필요 없다

::: details 정답 보기
**②** 실습에서 테이블을 DROP하기 직전 SCN으로 PDB를 되돌렸고, `OPEN RESETLOGS` 뒤 PDB 인카네이션이 새로 생겼습니다. → [불완전 복구: 특정 시점으로 되돌리기](../part7-backup/05-pitr)
:::

**29.** (Part 8) AWR · ASH · ADDM을 쓰기 위해 필요한 라이선스 조건으로 알맞은 것은 무엇인가요?

① 모든 에디션에서 무료 ② Enterprise Edition + Diagnostics Pack ③ Standard Edition 2면 충분 ④ `control_management_pack_access`를 `DIAGNOSTIC`으로 바꾸면 라이선스가 생긴다

::: details 정답 보기
**②** `control_management_pack_access`는 기능 스위치일 뿐 라이선스를 주지 않습니다(④ 틀림). 라이선스가 없으면 Statspack을 씁니다. 실제 판단은 담당 부서 · 계약으로 확인합니다. → [AWR · ASH · ADDM과 Statspack](../part8-operation/03-awr-statspack)
:::

**30.** (Part 8) RU 패치에서 DB 딕셔너리(SQL · PL/SQL) 부분을 적용하는 도구는 무엇인가요?

① `opatch apply` ② `datapatch` ③ `dbca` ④ `autoupgrade.jar`

::: details 정답 보기
**②** `opatch apply`는 Oracle Home의 바이너리를, `datapatch`는 열린 DB(CDB · 모든 PDB)의 딕셔너리를 갱신하고 `DBA_REGISTRY_SQLPATCH`에 기록합니다. → [패치와 업그레이드](../part8-operation/06-patch-upgrade)
:::

## 단답 (10문항)

**S1.** (Part 1) 인스턴스 장애 뒤 재기동할 때 리두를 적용하고(롤 포워드) 커밋되지 않은 변경을 되돌리는 **인스턴스 복구**를 맡는 백그라운드 프로세스 이름은 무엇인가요?

::: details 정답 보기
**SMON**(System Monitor)입니다. → [프로세스 구조](../part1-architecture/03-processes)
:::

**S2.** (Part 2) 경고 로그 · 트레이스 파일 · 사고(incident) 기록을 모아 두는 진단 저장소의 이름과, 그 경로를 보여 주는 동적 성능 뷰는 무엇인가요?

::: details 정답 보기
**ADR**(Automatic Diagnostic Repository)이고, 경로는 **`V$DIAG_INFO`** 로 봅니다. 명령줄 도구는 `adrci`입니다. → [경고 로그와 ADR](../part2-instance/04-alert-log-adr)
:::

**S3.** (Part 2) 인스턴스를 띄운 직후 리스너에 서비스가 아직 없을 때, 즉시 등록하게 하는 SQL은 무엇인가요?

::: details 정답 보기
**`ALTER SYSTEM REGISTER;`** → [리스너와 접속](../part2-instance/05-listener-tns), [사례집 1번](./02-incident-cases)
:::

**S4.** (Part 3) FRA(빠른 복구 영역)의 위치와 크기를 정하는 초기화 파라미터 두 개는 무엇인가요?

::: details 정답 보기
**`DB_RECOVERY_FILE_DEST`**(위치)와 **`DB_RECOVERY_FILE_DEST_SIZE`**(크기)입니다. 크기를 먼저 정해야 위치를 지정할 수 있습니다. → [아카이브 로그 모드와 FRA](../part3-storage/06-archivelog)
:::

**S5.** (Part 4) `CREATE AUDIT POLICY`로 만든 통합 감사 정책을 실제로 켜는 명령은 무엇인가요? 로그인 **실패만** 기록하려면 무엇을 덧붙이나요?

::: details 정답 보기
**`AUDIT POLICY 정책이름;`** 이고, 실패만 기록하려면 **`WHENEVER NOT SUCCESSFUL`** 을 붙입니다. → [감사](../part4-security/05-auditing)
:::

**S6.** (Part 5) `V$SESSION`에서 "나를 막고 있는 세션의 SID"를 보여 주는 열 이름은 무엇인가요?

::: details 정답 보기
**`BLOCKING_SESSION`** 입니다. → [잠금 대기와 데드락 해결](../part5-objects/04-locks)
:::

**S7.** (Part 6) expdp에서 실제로 내보내지 않고 크기만 추정하는 파라미터는 무엇인가요? 이때 `dumpfile`을 함께 주면 어떤 오류가 나나요?

::: details 정답 보기
**`ESTIMATE_ONLY=YES`** 이고, 덤프 파일을 함께 주면 **`ORA-39201: Dump files are not supported for estimate only jobs.`** 가 납니다(실습 출력). → [Data Pump로 내보내기](../part6-movement/01-expdp)
:::

**S8.** (Part 7) RMAN 저장소의 백업 기록과 디스크의 실제 파일을 대조해, 사라진 파일을 `EXPIRED`로 표시하는 명령은 무엇인가요?

::: details 정답 보기
**`CROSSCHECK`**(예: `CROSSCHECK BACKUP;`, `CROSSCHECK ARCHIVELOG ALL;`)입니다. 표시된 기록은 `DELETE EXPIRED`로 지웁니다. → [보관 정책 · 백업 검증 · 복구 카탈로그](../part7-backup/03-retention-catalog)
:::

**S9.** (Part 7) 데이터 파일 하나를 잃었을 때, RMAN에서 실행하는 두 명령을 순서대로 쓰세요(파일 번호 23).

::: details 정답 보기
**`RESTORE DATAFILE 23;`** → **`RECOVER DATAFILE 23;`** 입니다. 그 앞뒤로 SQL에서 파일을 OFFLINE · ONLINE합니다. → [완전 복구](../part7-backup/04-complete-recovery)
:::

**S10.** (Part 8) 통계를 잠근 테이블에 `DBMS_STATS.GATHER_TABLE_STATS`를 실행하면 나는 오류 번호는 무엇이고, 잠금을 무시하고 수집하려면 어떤 인자를 주나요?

::: details 정답 보기
**ORA-20005**(object statistics are locked)이고, **`force => true`** 를 줍니다. → [옵티마이저 통계 정보 관리](../part8-operation/02-statistics)
:::

## 실기형 (5문항)

실습 컨테이너에서 직접 실행합니다. 채점은 "확인 기준"을 모두 만족하면 정답입니다.

**R1.** (Part 3 · 4) FREEPDB1에 테이블스페이스 `APP_DATA`(100MB, 10MB씩 자동 확장, 최대 1GB)를 만들고, 사용자 `APP_USER`(기본 테이블스페이스 `APP_DATA`, 할당량 200MB, 접속 · 테이블 생성 권한)를 만드세요. `APP_USER`로 접속해 테이블을 만들고 행 하나를 넣습니다.

확인 기준: `DBA_DATA_FILES`에서 크기 · 자동 확장 · 최대값, `DBA_TS_QUOTAS`의 `MAX_BYTES`가 200MB, INSERT 성공.

::: details 정답 보기
```sql
alter session set container = FREEPDB1;
create tablespace app_data datafile '/opt/oracle/oradata/FREE/FREEPDB1/app_data01.dbf'
  size 100m autoextend on next 10m maxsize 1g;
create user app_user identified by "Oaw_Lab_2026" default tablespace app_data quota 200m on app_data;
grant create session, create table to app_user;
select file_name, round(bytes/1024/1024) mb, autoextensible, round(maxbytes/1024/1024) max_mb
  from dba_data_files where tablespace_name = 'APP_DATA';
select tablespace_name, max_bytes/1024/1024 max_mb from dba_ts_quotas where username = 'APP_USER';
```
```sql
-- APP_USER로 접속
create table t1 (id number);
insert into t1 values (1);
commit;
```
정리: `drop user app_user cascade; drop tablespace app_data including contents and datafiles;` → [테이블스페이스](../part3-storage/02-tablespace), [사용자](../part4-security/01-users)
:::

**R2.** (Part 5) SHOP 세션 두 개로 같은 행(`cust_id=10`)을 UPDATE해 잠금 대기를 만들고, SYSDBA 세션에서 막는 세션과 기다리는 세션을 찾아 해결하세요.

확인 기준: 기다리는 세션의 `EVENT`가 `enq: TX - row lock contention`, `BLOCKING_SESSION`이 막는 세션의 SID, 해결 뒤 대기 세션이 진행됨.

::: details 정답 보기
```sql
-- 세션 A(SHOP): update customers set grade='GOLD' where cust_id=10;   (COMMIT 안 함)
-- 세션 B(SHOP): update customers set grade='BASIC' where cust_id=10;  (멈춤)
-- SYSDBA, FREEPDB1
select sid, serial#, username, event, blocking_session, seconds_in_wait
  from v$session where username = 'SHOP';
```
가장 좋은 해결은 세션 A에서 `ROLLBACK`(또는 COMMIT)하는 것입니다. 세션 A의 사용자와 연락이 안 되는 상황을 가정하면 `alter system kill session 'SID,SERIAL#' immediate;`로 끊습니다. 끝나면 두 세션 모두 ROLLBACK해 실습 데이터를 원래대로 둡니다. → [잠금 대기와 데드락 해결](../part5-objects/04-locks)
:::

**R3.** (Part 6) SHOP의 `CUSTOMERS` 테이블만 expdp로 내보내고, 새 사용자 `SHOP_TEST`의 스키마로 들여오세요.

확인 기준: `SHOP_TEST.CUSTOMERS`의 행 수가 `SHOP.CUSTOMERS`와 같음.

::: details 정답 보기
```sql
alter session set container = FREEPDB1;
create user shop_test identified by "Oaw_Lab_2026" default tablespace oaw_data quota unlimited on oaw_data;
```
```bash
$ expdp system/Oaw_Lab_2026@//localhost:1521/FREEPDB1 tables=SHOP.CUSTOMERS directory=DP_DIR dumpfile=cust_only.dmp logfile=cust_only_exp.log
$ impdp system/Oaw_Lab_2026@//localhost:1521/FREEPDB1 directory=DP_DIR dumpfile=cust_only.dmp remap_schema=SHOP:SHOP_TEST logfile=cust_only_imp.log
```
```sql
select (select count(*) from shop.customers) src, (select count(*) from shop_test.customers) dst from dual;
```
테이블 모드로 내보낸 덤프는 사용자를 만들지 않으므로 대상 사용자를 먼저 만듭니다. `DP_DIR`은 [6-1 실습](../part6-movement/01-expdp)에서 만든 디렉터리 객체입니다. 정리: `drop user shop_test cascade;`와 덤프 파일 삭제.
:::

**R4.** (Part 7) 실습 컨테이너에서 백업을 받은 뒤, SHOP의 데이터 파일을 지우고 완전 복구하세요. 백업 이후에 넣은 행이 살아 있는지 확인합니다.

확인 기준: 삭제 뒤 `ORA-01116`, 복구 뒤 파일 `ONLINE`, 백업 이후 행 존재.

::: details 정답 보기
```text
RMAN> backup as compressed backupset pluggable database freepdb1;
```
```sql
-- FREEPDB1: 백업 이후의 행
insert into shop.customers values (5002,'AFTER_BACKUP2','GOLD',sysdate);
commit;
```
```bash
$ rm -v /opt/oracle/oradata/FREE/FREEPDB1/oaw_data01.dbf
```
```sql
alter system flush buffer_cache;                      -- CDB 루트
alter session set container = FREEPDB1;
select count(*) from shop.customers;                  -- ORA-01116
alter database datafile '/opt/oracle/oradata/FREE/FREEPDB1/oaw_data01.dbf' offline;
```
```text
RMAN> restore datafile '/opt/oracle/oradata/FREE/FREEPDB1/oaw_data01.dbf';
RMAN> recover datafile '/opt/oracle/oradata/FREE/FREEPDB1/oaw_data01.dbf';
```
```sql
alter session set container = FREEPDB1;
alter database datafile '/opt/oracle/oradata/FREE/FREEPDB1/oaw_data01.dbf' online;
select cust_name from shop.customers where cust_id = 5002;
delete from shop.customers where cust_id = 5002;
commit;
```
→ [완전 복구](../part7-backup/04-complete-recovery), [사례집 5번](./02-incident-cases)
:::

**R5.** (Part 8) SHOP.ORDERS의 통계가 낡았는지 확인하고 수집한 뒤, 매일 03:00:00(한국 시각)에 SHOP 스키마의 낡은 통계만 모으는 스케줄러 잡 `SHOP_STATS_JOB`을 만들어 한 번 실행하세요.

확인 기준: `STALE_STATS` 확인, 잡 `ENABLED=TRUE`, 실행 이력 `SUCCEEDED`.

::: details 정답 보기
```sql
alter session set container = FREEPDB1;
exec dbms_stats.flush_database_monitoring_info
select table_name, num_rows, stale_stats from dba_tab_statistics where owner = 'SHOP';
exec dbms_stats.gather_table_stats('SHOP','ORDERS', cascade=>true)

begin
  dbms_scheduler.create_job(
    job_name        => 'SYS.SHOP_STATS_JOB',
    job_type        => 'PLSQL_BLOCK',
    job_action      => q'[begin dbms_stats.gather_schema_stats('SHOP', options => 'GATHER STALE'); end;]',
    start_date      => to_timestamp_tz('2026-12-19 03:00:00 Asia/Seoul','YYYY-MM-DD HH24:MI:SS TZR'),
    repeat_interval => 'FREQ=DAILY;BYHOUR=3;BYMINUTE=0;BYSECOND=0',
    enabled         => true);
end;
/
exec dbms_scheduler.run_job('SYS.SHOP_STATS_JOB', use_current_session => false)
select job_name, status, error# from dba_scheduler_job_run_details where job_name = 'SHOP_STATS_JOB';
```
`q'[...]'`는 문자열 안의 작은따옴표를 그대로 쓰게 해 주는 대체 인용 표기입니다. 실무에서는 SYS 대신 관리용 계정에 잡을 만드는 편이 좋습니다. 자동 통계 수집 작업이 이미 있으므로, 이런 잡은 특별한 이유(배치 직후 수집 등)가 있을 때만 만듭니다. 정리: `exec dbms_scheduler.drop_job('SYS.SHOP_STATS_JOB')` → [통계](../part8-operation/02-statistics), [스케줄러](../part8-operation/05-scheduler)
:::

## 채점 표

객관식 · 단답은 1점, 실기형은 2점으로 계산합니다(총 30 + 10 + 10 = 50점). 파트별로 틀린 개수를 세어 오른쪽 레슨을 다시 봅니다.

| 파트 | 객관식 | 단답 | 실기형 | 만점 | 틀리면 다시 볼 레슨 |
|---|---|---|---|---|---|
| Part 0 시작하기 | 1, 2 | – | – | 2 | [SQL*Plus로 접속하기](../part0-start/03-sqlplus), [데이터 딕셔너리와 동적 성능 뷰](../part0-start/04-dictionary-views) |
| Part 1 아키텍처 | 3, 4, 5, 6 | S1 | – | 5 | [인스턴스와 데이터베이스](../part1-architecture/01-instance-database), [SQL 처리 과정](../part1-architecture/04-sql-commit-flow), [멀티테넌트](../part1-architecture/05-multitenant) |
| Part 2 인스턴스와 네트워크 | 7, 8, 9, 10 | S2, S3 | – | 6 | [STARTUP과 SHUTDOWN](../part2-instance/02-startup-shutdown), [초기화 파라미터](../part2-instance/03-parameters), [리스너와 접속](../part2-instance/05-listener-tns) |
| Part 3 저장 구조 | 11, 12, 13, 14 | S4 | R1(절반) | 6 | [테이블스페이스](../part3-storage/02-tablespace), [컨트롤 파일 · 리두](../part3-storage/05-controlfile-redo), [아카이브 로그 모드와 FRA](../part3-storage/06-archivelog) |
| Part 4 사용자와 보안 | 15, 16, 17, 18 | S5 | R1(절반) | 6 | [사용자](../part4-security/01-users), [권한](../part4-security/02-privileges), [롤](../part4-security/03-roles), [프로파일](../part4-security/04-profiles-password) |
| Part 5 객체와 동시성 | 19, 20, 21 | S6 | R2 | 6 | [인덱스 관리](../part5-objects/01-table-constraint-index), [잠금](../part5-objects/04-locks), [읽기 일관성](../part5-objects/05-read-consistency) |
| Part 6 데이터 이동 | 22, 23, 24 | S7 | R3 | 6 | [expdp](../part6-movement/01-expdp), [impdp](../part6-movement/02-impdp), [SQL*Loader](../part6-movement/03-sqlldr-external) |
| Part 7 백업과 복구 | 25, 26, 27, 28 | S8, S9 | R4 | 8 | [보관 정책 · 검증](../part7-backup/03-retention-catalog), [완전 복구](../part7-backup/04-complete-recovery), [시점 복구](../part7-backup/05-pitr), [플래시백](../part7-backup/06-flashback), [컨트롤 파일 · 리두 손실](../part7-backup/07-control-redo-loss) |
| Part 8 모니터링과 운영 | 29, 30 | S10 | R5 | 5 | [통계](../part8-operation/02-statistics), [AWR · Statspack](../part8-operation/03-awr-statspack), [스케줄러](../part8-operation/05-scheduler), [패치](../part8-operation/06-patch-upgrade) |

**결과 읽기(이 위키가 제안하는 기준)**

| 총점 | 판정 | 다음 할 일 |
|---|---|---|
| 45점 이상 | 수료 준비 충분 | [수료 직전 요약](./05-next-steps)만 훑고 다음 단계 계획 |
| 35~44점 | 대체로 준비됨 | 파트별로 만점의 절반 이상 틀린 파트만 복습 |
| 34점 이하 | 복습 필요 | 틀린 파트의 "직접 해 보기" · "확인 퀴즈"부터 다시 풀고, 실기형은 [종합 실습](./03-final-lab)으로 연습 |

한 파트에서 만점의 절반 이상을 틀렸다면, 총점과 관계없이 그 파트를 먼저 복습합니다.

## 정리

- 모의시험은 Part 0~8을 객관식 30 · 단답 10 · 실기형 5문항으로 점검합니다.
- 점수 하나보다 파트별 채점 표가 중요하며, 틀린 문항이 몰린 파트의 레슨만 다시 봅니다.
- 실기형은 실습 컨테이너에서 직접 실행하고, 끝나면 만든 객체를 정리합니다.

## 다음 단계

시험 직전에 볼 핵심 표와 과정 이후의 공부 길을 정리합니다. [수료 직전 요약과 다음 단계](./05-next-steps)로 넘어갑니다.
