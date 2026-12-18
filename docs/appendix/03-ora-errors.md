---
title: ORA 오류 번호 사전
---

# ORA 오류 번호 사전

이 위키의 실습에서 만난 오류와, 운영에서 자주 만나는 오류를 번호 순서로 모았습니다.

- **재현 레슨** 열에 링크가 있는 오류는 실습에서 실제로 났고, 그 레슨에 출력 전체가 있습니다.
- **(개념)** 표시는 실습에서 재현하지 않고 개념 · 예시로만 다룬 오류입니다. 메시지는 버전에 따라 다를 수 있습니다.
- 메시지는 26ai(23.26.4) 실습에서 본 문구를 줄여 적었습니다. 26ai는 19c보다 메시지가 길고 끝에 `Help: https://docs.oracle.com/error-help/db/ora-01950/` 같은 링크가 붙습니다.
- 처음 보는 오류는 OS에서 `oerr ora 번호`(예: `oerr ora 1950`)로 원인 · 조치를 볼 수 있습니다([경고 로그와 ADR](../part2-instance/04-alert-log-adr)).

::: tip 오류를 읽는 순서
오류는 여러 줄이 함께 나오는 경우가 많습니다. **가장 위의 오류가 결과이고, 아래 줄이 원인**인 경우가 많습니다. 예를 들어 `ORA-01116`(파일 열기 실패) 아래의 `ORA-01110`(어떤 파일) · `ORA-27041`(OS가 못 엶)을 함께 읽어야 "파일 23이 OS에서 사라졌다"는 결론이 나옵니다.
:::

## ORA-00001 ~ ORA-00999

| 오류 | 메시지(요지) | 원인 | 조치 | 재현 레슨 |
|---|---|---|---|---|
| ORA-00028 | session has been terminated | DBA가 `ALTER SYSTEM KILL SESSION`으로 세션을 끊었고, 그 세션이 다음 호출을 함 | 다시 접속. 끊긴 세션의 트랜잭션은 롤백됨 | [5-4](../part5-objects/04-locks) |
| ORA-00031 | session marked for kill | KILL 명령을 받았지만 세션이 롤백 등을 끝내지 못해 "끊기 예정"으로 표시됨 | `IMMEDIATE`를 붙이거나 롤백이 끝나길 기다림 | [5-4](../part5-objects/04-locks) |
| ORA-00060 | deadlock detected while waiting for resource | 두 세션이 서로 상대가 잠근 행을 기다림. 오라클이 한쪽 **문장**을 롤백 | 트레이스의 SQL 확인, 갱신 순서를 애플리케이션에서 통일 | [5-4](../part5-objects/04-locks) |
| ORA-00202 | control file: '경로' | 문제가 된 컨트롤 파일 경로를 알려 주는 보조 오류 | 함께 나온 ORA-00205 · 00210 조치 | [7-7](../part7-backup/07-control-redo-loss)(경고 로그) |
| ORA-00205 | error in identifying control file | `CONTROL_FILES`의 파일을 못 찾거나 못 읽어 MOUNT 실패 | 다중화본 복사 또는 `RESTORE CONTROLFILE FROM AUTOBACKUP` | [7-7](../part7-backup/07-control-redo-loss) |
| ORA-00210 | cannot open the specified control file | 컨트롤 파일 열기 실패(경고 로그에 기록) | ORA-00205와 같음 | [7-7](../part7-backup/07-control-redo-loss)(경고 로그) |
| ORA-00257 | archiver error (개념) | 아카이브 대상(FRA 등)이 가득 차 아카이브 로그를 못 만듦. 19c까지는 "Connect internal only, until freed."로 알려짐 | FRA 크기 늘리기, RMAN으로 백업 후 삭제. OS에서 `rm` 금지 | [9-2 사례 10](../part9-completion/02-incident-cases) |
| ORA-00279 | change N generated at ... needed for thread 1 | 복구 중 다음에 필요한 아카이브 로그 안내(정보성) | 안내된 로그를 제공하거나 RMAN이 자동 적용 | [7-7](../part7-backup/07-control-redo-loss)(경고 로그) |
| ORA-00312 | online log 1 thread 1: '경로' | 문제가 된 리두 멤버 경로를 알려 주는 보조 오류 | ORA-00313과 함께 조치 | [7-7](../part7-backup/07-control-redo-loss) |
| ORA-00313 | open failed for members of log group 1 | 리두 그룹의 멤버를 열지 못함 | 그룹이 INACTIVE일 때 멤버 DROP 후 ADD | [7-7](../part7-backup/07-control-redo-loss) · [9-2 사례 7](../part9-completion/02-incident-cases) |
| ORA-00360 | not a logfile member | 리두 멤버 지정 경로가 그룹의 멤버가 아님 | `V$LOGFILE`로 정확한 경로 확인 | [7-7](../part7-backup/07-control-redo-loss) |
| ORA-00800 | soft external error, arguments: [Set Priority Failed], [LGWR] ... | 백그라운드 프로세스 우선순위 조정 실패. 실습에서는 컨테이너의 OS 권한 제한 때문으로 보임(확인되지 않음) | 실습 환경에서는 무시 가능. 운영에서 나면 트레이스와 OS 설정 확인 | [2-4](../part2-instance/04-alert-log-adr) · [9-1](../part9-completion/01-daily-check) |
| ORA-00922 | missing or invalid option | SQL 문법 오류(예: `ALTER SYSTEM`의 `COMMENT` 위치 · 따옴표) | 문법 확인 | [2-3](../part2-instance/03-parameters) |
| ORA-00942 | table or view "OWNER"."NAME" does not exist | 객체가 없거나, **있지만 권한이 없음** | SYSDBA로 `DBA_OBJECTS` 확인 → 없으면 이름 · 스키마, 있으면 권한 부여 | [3-2](../part3-storage/02-tablespace) · [4-2](../part4-security/02-privileges) · [7-6](../part7-backup/06-flashback) |
| ORA-00959 | tablespace 'NAME' does not exist | 지정한 테이블스페이스가 없음(삭제 뒤 조회 등) | `DBA_TABLESPACES` 확인 | [3-2](../part3-storage/02-tablespace) |

## ORA-01000 ~ ORA-09999

| 오류 | 메시지(요지) | 원인 | 조치 | 재현 레슨 |
|---|---|---|---|---|
| ORA-01017 | invalid credential or not authorized; logon denied | 사용자 이름 · 암호가 틀림(또는 접속 권한 없음) | 접속 정보 확인. 반복되면 프로파일로 계정이 잠길 수 있음 | [0-3](../part0-start/03-sqlplus) · [4-4](../part4-security/04-profiles-password) |
| ORA-01031 | insufficient privileges | 필요한 시스템 권한 · 객체 권한이 없음 | 필요한 최소 권한만 부여 | [4-2](../part4-security/02-privileges) |
| ORA-01034 | The Oracle instance is not available for use | 인스턴스가 내려가 있는데 접속 시도 | `STARTUP` | [2-2](../part2-instance/02-startup-shutdown) |
| ORA-01081 | cannot start already-running ORACLE | 이미 떠 있는 인스턴스에 `STARTUP` | 상태 확인 후 필요하면 `SHUTDOWN` 뒤 재기동 | [2-2](../part2-instance/02-startup-shutdown) |
| ORA-01109 | database not open | PDB(또는 DB)가 MOUNTED 상태 | `ALTER PLUGGABLE DATABASE ... OPEN` + `SAVE STATE` | [2-5](../part2-instance/05-listener-tns) · [9-2 사례 2](../part9-completion/02-incident-cases) |
| ORA-01110 | data file 23: '경로' | 문제가 된 데이터 파일을 알려 주는 보조 오류 | 위의 주 오류(ORA-01116 등)와 함께 조치 | [7-4](../part7-backup/04-complete-recovery) |
| ORA-01116 | error in opening database file 23 | 데이터 파일을 열 수 없음(삭제 · 권한 · 디스크) | 파일 OFFLINE → RESTORE → RECOVER → ONLINE | [7-4](../part7-backup/04-complete-recovery) · [9-2 사례 5](../part9-completion/02-incident-cases) |
| ORA-01219 | Database or pluggable database not open | MOUNT 상태에서 `DBA_` 뷰 등 조회 | `V$` 뷰만 조회하거나 DB를 OPEN | [2-2](../part2-instance/02-startup-shutdown) |
| ORA-01400 | cannot insert NULL into ("SHOP"."CUSTOMERS"."CUST_NAME") | NOT NULL 열에 NULL 입력(SQL*Loader에서 거부된 행) | 원본 데이터 수정 후 bad 파일 다시 적재 | [6-3](../part6-movement/03-sqlldr-external) |
| ORA-01507 | database not mounted | NOMOUNT 상태에서 컨트롤 파일 정보가 필요한 작업 | `ALTER DATABASE MOUNT` | [2-2](../part2-instance/02-startup-shutdown) |
| ORA-01516 | nonexistent log file, data file, or temporary file | 지정한 파일 경로가 DB에 등록되어 있지 않음 | `DBA_DATA_FILES`로 정확한 경로 확인 | [3-2](../part3-storage/02-tablespace) |
| ORA-01549 | tablespace not empty, use INCLUDING CONTENTS option | 객체가 남은 테이블스페이스를 그냥 DROP | 내용 확인 후 `INCLUDING CONTENTS AND DATAFILES` | [3-2](../part3-storage/02-tablespace) |
| ORA-01555 | snapshot too old (개념) | 긴 조회가 필요로 하는 UNDO가 덮어써짐 | UNDO 크기 · `UNDO_RETENTION` 늘리기, 조회 개선 | [5-5](../part5-objects/05-read-consistency) · [9-2 사례 11](../part9-completion/02-incident-cases) |
| ORA-01647 | tablespace 'NAME' is read-only, cannot allocate space in it | 읽기 전용 테이블스페이스에 데이터 추가 | `ALTER TABLESPACE ... READ WRITE` | [3-2](../part3-storage/02-tablespace) |
| ORA-01653 | unable to extend table ... in tablespace ... (개념) | 테이블스페이스에 공간이 없고 자동 확장도 못 함 | `RESIZE` · `AUTOEXTEND` · (SMALLFILE이면) 파일 추가 | [3-3](../part3-storage/03-space-monitoring) · [9-2 사례 3](../part9-completion/02-incident-cases) |
| ORA-01950 | The user SHOP has insufficient quota on tablespace OAW_SMALL | 테이블스페이스 할당량 없음 | `ALTER USER ... QUOTA 크기 ON 테이블스페이스` | [3-2](../part3-storage/02-tablespace) · [4-1](../part4-security/01-users) |
| ORA-02095 | specified initialization parameter cannot be modified | 그 범위(`SCOPE=MEMORY` 등)로는 바꿀 수 없는 파라미터 | `SCOPE=SPFILE`로 바꾸고 재기동 | [2-3](../part2-instance/03-parameters) |
| ORA-02097 | parameter cannot be modified because specified value is invalid | 파라미터 값이 허용 범위를 벗어남 | `V$PARAMETER`의 설명 · 범위 확인 | [2-3](../part2-instance/03-parameters) |
| ORA-02298 | cannot validate (SHOP.ORDERS_CUST_FK) - parent keys not found | 외래 키를 켤 때 부모가 없는 자식 행이 있음 | 고아 행 찾아 정리하거나 `ENABLE NOVALIDATE` | [5-1](../part5-objects/01-table-constraint-index) |
| ORA-03114 | not connected to ORACLE | 세션이 끊긴 뒤(KILL 등) 다시 호출 | 다시 접속 | [5-4](../part5-objects/04-locks) |
| ORA-03214 | The specified file size is smaller than the minimum blocks 784 | 데이터 파일 크기를 최소값보다 작게 지정 | 크기를 늘려 지정 | [3-2](../part3-storage/02-tablespace) |
| ORA-06512 | at "패키지", line N | PL/SQL 오류가 난 위치를 알려 주는 보조 오류 | 위에 나온 주 오류를 봄 | [5-4](../part5-objects/04-locks) · [8-2](../part8-operation/02-statistics) |
| ORA-06550 | line 1, column N | PL/SQL 컴파일 오류(아래 PLS 오류와 함께) | 함께 나온 PLS 오류 확인 | [4-5](../part4-security/05-auditing) |
| ORA-07202 | sltln: invalid parameter to sltln | 컨트롤 파일 복원 과정에서 함께 기록된 OS 계층 오류 | 주 오류(ORA-00205 등)의 조치를 따름 | [7-7](../part7-backup/07-control-redo-loss) |

## ORA-10000 ~ ORA-29999

| 오류 | 메시지(요지) | 원인 | 조치 | 재현 레슨 |
|---|---|---|---|---|
| ORA-12514 | Cannot connect to database. Service NAME is not registered with the listener | 리스너는 있지만 그 서비스가 등록되지 않음(이름 오타 · 인스턴스나 PDB 내려감 · 등록 전) | `lsnrctl services`, `show pdbs`, `ALTER SYSTEM REGISTER` | [0-3](../part0-start/03-sqlplus) · [2-2](../part2-instance/02-startup-shutdown) · [9-2 사례 1](../part9-completion/02-incident-cases) |
| ORA-12541 | Cannot connect. No listener at host ... port 1521 | 그 호스트 · 포트에 리스너가 없음 | `lsnrctl start`, 호스트 · 포트 확인 | [2-5](../part2-instance/05-listener-tns) · [9-2 사례 1](../part9-completion/02-incident-cases) |
| ORA-20000 | password length less than 8 characters | 암호 검증 함수가 낸 사용자 정의 오류(ORA-28003과 함께) | 정책에 맞는 암호 사용 | [4-4](../part4-security/04-profiles-password) |
| ORA-20005 | object statistics are locked (stattype = ALL) | 통계가 잠긴 테이블에 수집 시도 | 잠근 이유 확인 후 `force => true` 또는 잠금 해제 | [8-2](../part8-operation/02-statistics) |
| ORA-27037 | unable to obtain file status | OS가 파일 상태를 못 읽음(파일 없음) | 함께 나온 주 오류에 따라 파일 복구 | [7-7](../part7-backup/07-control-redo-loss) |
| ORA-27041 | unable to open file | OS가 파일을 못 엶 | 함께 나온 ORA-01116 조치 | [7-4](../part7-backup/04-complete-recovery) |
| ORA-28000 | The account is locked; login denied | 계정이 잠김(DBA 잠금 또는 로그인 실패 초과) | 원인(누가 실패했는지 감사 기록) 확인 후 `ACCOUNT UNLOCK` | [4-1](../part4-security/01-users) · [4-4](../part4-security/04-profiles-password) · [9-2 사례 8](../part9-completion/02-incident-cases) |
| ORA-28001 | The account has expired. The password must be changed | 암호 만료 | 새 암호로 변경 | [4-1](../part4-security/01-users) |
| ORA-28003 | The password chosen did not meet the required complexity rules | 암호 검증 함수 기준 미달 | 함께 나온 ORA-20000 등의 이유 확인 | [4-4](../part4-security/04-profiles-password) |
| ORA-29701 | unable to connect to Cluster Synchronization Service | 클러스터 서비스 연결 실패(경고 로그). 단일 인스턴스 실습에서는 기동 중 기록되는 것으로 보임(확인되지 않음) | 단일 인스턴스면 업무 영향 여부만 확인 | [9-1](../part9-completion/01-daily-check) |

## ORA-30000 이상

| 오류 | 메시지(요지) | 원인 | 조치 | 재현 레슨 |
|---|---|---|---|---|
| ORA-32016 | parameter "db_block_size" cannot be updated in SPFILE | 생성 뒤 바꿀 수 없는 파라미터를 바꾸려 함 | 바꿀 수 없음(새 DB 생성 · 다른 블록 크기 테이블스페이스 검토) | [2-3](../part2-instance/03-parameters) |
| ORA-32017 | failure in updating SPFILE | SPFILE 갱신 실패(위 ORA-32016 등과 함께) | 함께 나온 오류 확인 | [2-3](../part2-instance/03-parameters) |
| ORA-32771 | cannot add file to bigfile tablespace | BIGFILE 테이블스페이스에 `ADD DATAFILE`(26ai 기본이 BIGFILE) | `RESIZE` · `AUTOEXTEND` 사용 | [3-2](../part3-storage/02-tablespace) · [9-2 사례 3](../part9-completion/02-incident-cases) |
| ORA-39151 | Table "SHOP_DEV"."CUSTOMERS" exists ... skipped due to table_exists_action of skip | impdp 대상 테이블이 이미 있고 기본값 SKIP | `TABLE_EXISTS_ACTION`을 APPEND · TRUNCATE · REPLACE 중 선택 | [6-2](../part6-movement/02-impdp) |
| ORA-39201 | Dump files are not supported for estimate only jobs | `ESTIMATE_ONLY=YES`와 `DUMPFILE`을 함께 지정 | `DUMPFILE` 빼기 | [6-1](../part6-movement/01-expdp) |
| ORA-41900 | missing UPDATE privilege on "SHOP"."CUSTOMERS" | 객체 권한 부족(26ai는 어떤 권한이 없는지 구체적으로 알려 줌. 19c는 주로 ORA-01031) | 필요한 객체 권한 부여 또는 롤 켜기(`SET ROLE`) | [4-2](../part4-security/02-privileges) · [4-3](../part4-security/03-roles) |
| ORA-65019 | pluggable database FREEPDB1 already open | 이미 열린 PDB를 다시 OPEN | 상태 확인만 하면 됨 | [0-3](../part0-start/03-sqlplus) |
| ORA-65050 | Common DDLs only allowed in root | PDB 안에서 공통 사용자 · 롤 생성 등 시도 | CDB 루트에서 실행하거나 로컬 사용자로 만들기 | [1-5](../part1-architecture/05-multitenant) |
| ORA-65054 | Cannot open a pluggable database in the desired mode | 원하는 모드로 PDB를 열 수 없음(경고 로그). 실습에서는 PDB가 이미 열리는 중일 때 기록됨 | `show pdbs`로 현재 상태 확인 | [2-4](../part2-instance/04-alert-log-adr) · [9-2 사례 2](../part9-completion/02-incident-cases) |

## TNS · SP2 · PLS 오류

| 오류 | 메시지(요지) | 원인 | 조치 | 재현 레슨 |
|---|---|---|---|---|
| PLS-00302 | component 'FLUSH_UNIFIED_AUDIT_TRAIL' must be declared | 패키지에 그 이름의 프로시저가 없음(버전 차이) | 그 버전의 패키지 문서 확인 | [4-5](../part4-security/05-auditing) |
| SP2-0751 | Unable to connect to Oracle. Exiting SQL*Plus | SQL*Plus 접속 실패(`-L` 옵션). 바로 위의 ORA 오류가 원인 | 위의 ORA 오류 조치 | [0-3](../part0-start/03-sqlplus) · [2-5](../part2-instance/05-listener-tns) |
| TNS-03505 | Failed to resolve name | `tnsping`의 별칭을 `tnsnames.ora` 등에서 찾지 못함 | 별칭 · `TNS_ADMIN` 확인, Easy Connect 사용 | [2-5](../part2-instance/05-listener-tns) |

## 번호로 찾기 어려울 때

| 상황 | 먼저 볼 곳 |
|---|---|
| 접속이 안 됨(ORA-12541 · 12514 · 01017 · 28000 · 01109) | [장애 대응 사례집 1 · 2 · 8번](../part9-completion/02-incident-cases) |
| 공간 부족(ORA-01653 · 01950 · 32771 · 00257) | [장애 대응 사례집 3 · 10번](../part9-completion/02-incident-cases) |
| 파일 손실(ORA-01116 · 00205 · 00313) | [장애 대응 사례집 5 · 6 · 7번](../part9-completion/02-incident-cases) |
| 경고 로그의 ORA 오류 | [일일 점검표](../part9-completion/01-daily-check)의 경고 로그 항목 |
| 목록에 없는 오류 | `oerr ora 번호`, 공식 오류 도움말([참고 자료](./05-references)) |
