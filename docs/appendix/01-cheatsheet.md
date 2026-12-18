---
title: DBA 명령 치트시트
---

# DBA 명령 치트시트

이 위키에서 쓰는 명령을 목적별로 모았습니다. 명령의 자세한 동작과 실제 출력은 "레슨" 열의 링크에서 봅니다.

- 기준 환경은 Oracle AI Database 26ai Free(23.26.4) 컨테이너입니다. 19c에서도 대부분 같고, 다른 곳은 따로 적었습니다.
- `SHOP`, `HANBIT`, `OAW_DATA`, `FREEPDB1`, 경로 · 파일 번호 같은 값은 실습용 예시입니다. 내 환경에 맞게 바꿉니다.
- 암호 `Oaw_Lab_2026`은 실습용 예시입니다.
- **⚠** 표시는 DB를 내리거나, 데이터를 지우거나, 되돌리기 어려운 명령입니다. 레슨의 주의 사항(범위 확인 → 백업 → 실행 → 확인 → 되돌리기)을 먼저 읽습니다.
- PDB 안의 객체를 다루는 명령은 `alter session set container=FREEPDB1;` 뒤에 실행합니다.

## SQL*Plus 접속과 설정

| 명령 | 하는 일 | 레슨 |
|---|---|---|
| `sqlplus / as sysdba` | OS 인증으로 SYSDBA 접속(CDB 루트) | [0-3](../part0-start/03-sqlplus) |
| `sqlplus system/암호@//localhost:1521/FREEPDB1` | Easy Connect로 PDB에 리스너 경유 접속 | [0-3](../part0-start/03-sqlplus) |
| `sqlplus -s -L 사용자/암호@서비스` | 머리말 없이(`-s`), 로그인 실패 시 재시도 없이(`-L`) 접속. 스크립트용 | [0-3](../part0-start/03-sqlplus) |
| `show user` · `show con_name` | 지금 사용자 · 컨테이너 | [0-3](../part0-start/03-sqlplus) |
| `alter session set container=FREEPDB1;` | 접속한 채 PDB로 전환 | [1-5](../part1-architecture/05-multitenant) |
| `set lines 130 pages 100` | 한 줄 길이 · 한 쪽 줄 수 | [0-3](../part0-start/03-sqlplus) |
| `col 열이름 for a30` | 문자 열 표시 너비 | [0-3](../part0-start/03-sqlplus) |
| `set exitcommit off` | 정상 종료 때 커밋하지 않고 롤백(기본은 ON = 커밋) | [9-2 사례 9](../part9-completion/02-incident-cases) |
| `whenever sqlerror exit rollback` | 오류가 나면 롤백하고 종료(스크립트용) | [9-2 사례 9](../part9-completion/02-incident-cases) |
| `spool 파일` · `spool off` | 출력을 파일로 저장 | [9-1](../part9-completion/01-daily-check) |
| `@스크립트.sql` · `@?/rdbms/admin/x.sql` | 스크립트 실행(`?`는 `$ORACLE_HOME`) | [8-3](../part8-operation/03-awr-statspack) |
| `oerr ora 1555` | OS에서 오류 번호의 원인 · 조치 보기 | [2-4](../part2-instance/04-alert-log-adr) |

## 인스턴스 기동 · 종료

| 명령 | 하는 일 | 레슨 |
|---|---|---|
| `startup` | NOMOUNT → MOUNT → OPEN까지 | [2-2](../part2-instance/02-startup-shutdown) |
| `startup nomount` · `alter database mount;` · `alter database open;` | 단계별로 올리기 | [2-2](../part2-instance/02-startup-shutdown) |
| `startup restrict` | 제한 모드(`RESTRICTED SESSION` 권한자만 접속) | [2-2](../part2-instance/02-startup-shutdown) |
| `alter system disable restricted session;` | 제한 모드 해제 | [2-2](../part2-instance/02-startup-shutdown) |
| `startup pfile='/tmp/init.ora'` | 지정한 PFILE로 기동 | [2-3](../part2-instance/03-parameters) |
| ⚠ `shutdown immediate` | 진행 중 트랜잭션을 롤백하고 종료(일반적인 종료) | [2-2](../part2-instance/02-startup-shutdown) |
| ⚠ `shutdown transactional` · `shutdown normal` | 트랜잭션 끝 · 접속 종료를 기다림 | [2-2](../part2-instance/02-startup-shutdown) |
| ⚠ `shutdown abort` | 즉시 중단. 다음 기동 때 인스턴스 복구 | [2-2](../part2-instance/02-startup-shutdown) |
| `select status from v$instance;` · `select open_mode from v$database;` | 지금 단계 확인 | [2-2](../part2-instance/02-startup-shutdown) |

## 초기화 파라미터

| 명령 | 하는 일 | 레슨 |
|---|---|---|
| `show parameter 이름` | 파라미터 값(부분 일치) | [2-3](../part2-instance/03-parameters) |
| `alter system set 이름=값 scope=memory;` | 지금만(재시작하면 사라짐) | [2-3](../part2-instance/03-parameters) |
| `alter system set 이름=값 scope=spfile;` | 다음 기동부터(정적 파라미터) | [2-3](../part2-instance/03-parameters) |
| `alter system set 이름=값 scope=both;` | 지금 + 다음 기동 | [2-3](../part2-instance/03-parameters) |
| `alter system reset 이름 scope=spfile;` | SPFILE에서 지워 기본값으로 | [2-3](../part2-instance/03-parameters) |
| `alter session set nls_date_format='YYYY-MM-DD HH24:MI:SS';` | 내 세션만 변경 | [2-3](../part2-instance/03-parameters) |
| `create pfile='/tmp/init_bak.ora' from spfile;` | 변경 전 백업 | [2-3](../part2-instance/03-parameters) |
| `create spfile from pfile='/tmp/init_bak.ora';` | PFILE에서 SPFILE 다시 만들기 | [2-3](../part2-instance/03-parameters) |

## 경고 로그 · ADR

| 명령 | 하는 일 | 레슨 |
|---|---|---|
| `select name, value from v$diag_info;` | 경고 로그 · 트레이스 경로 | [2-4](../part2-instance/04-alert-log-adr) |
| `select originating_timestamp, message_text from v$diag_alert_ext where ...;` | SQL로 경고 로그 조회 | [2-4](../part2-instance/04-alert-log-adr) · [9-1](../part9-completion/01-daily-check) |
| `adrci exec="show homes"` | ADR 홈 목록 | [2-4](../part2-instance/04-alert-log-adr) |
| `adrci exec="set home diag/rdbms/free/FREE; show alert -tail 50"` | 경고 로그 끝부분 | [2-4](../part2-instance/04-alert-log-adr) |
| `adrci exec="set home diag/rdbms/free/FREE; show incident"` | 사고(incident) 목록 | [2-4](../part2-instance/04-alert-log-adr) |

## 멀티테넌트(PDB)

| 명령 | 하는 일 | 레슨 |
|---|---|---|
| `show pdbs` | PDB 목록과 OPEN MODE | [1-5](../part1-architecture/05-multitenant) |
| `create pluggable database labpdb admin user pdbadm identified by 암호 file_name_convert=('/.../pdbseed/','/.../labpdb/');` | 시드에서 PDB 만들기 | [1-5](../part1-architecture/05-multitenant) |
| `alter pluggable database labpdb open;` | PDB 열기 | [1-5](../part1-architecture/05-multitenant) |
| `alter pluggable database labpdb save state;` | 재기동 때 지금 상태로 자동 열기 | [1-5](../part1-architecture/05-multitenant) · [9-2 사례 2](../part9-completion/02-incident-cases) |
| `alter pluggable database all open;` | 모든 PDB 열기 | [8-6](../part8-operation/06-patch-upgrade) |
| ⚠ `alter pluggable database labpdb close immediate;` | PDB 닫기 | [1-5](../part1-architecture/05-multitenant) |
| ⚠ `drop pluggable database labpdb including datafiles;` | PDB와 파일 삭제(되돌릴 수 없음) | [1-5](../part1-architecture/05-multitenant) |

## 테이블스페이스 · 데이터 파일

| 명령 | 하는 일 | 레슨 |
|---|---|---|
| `create tablespace oaw_data datafile '/.../oaw_data01.dbf' size 50m autoextend on next 10m maxsize 500m;` | 만들기(26ai 기본 BIGFILE) | [3-2](../part3-storage/02-tablespace) |
| `create smallfile tablespace ...` · `create bigfile tablespace ...` | 형식 지정 | [3-2](../part3-storage/02-tablespace) |
| `alter tablespace 이름 resize 200m;` | BIGFILE 크기 변경 | [3-2](../part3-storage/02-tablespace) |
| `alter database datafile '경로' resize 200m;` | 데이터 파일 크기 변경 | [3-2](../part3-storage/02-tablespace) |
| `alter database datafile '경로' autoextend on next 10m maxsize 1g;` | 자동 확장 | [3-2](../part3-storage/02-tablespace) |
| `alter tablespace 이름 add datafile '경로' size 100m;` | 파일 추가(SMALLFILE만. BIGFILE은 ORA-32771) | [3-2](../part3-storage/02-tablespace) |
| `alter tablespace 이름 read only;` · `read write;` | 읽기 전용 전환 | [3-2](../part3-storage/02-tablespace) |
| `alter database default tablespace 이름;` | 기본 영구 테이블스페이스 지정 | [3-2](../part3-storage/02-tablespace) |
| ⚠ `drop tablespace 이름 including contents and datafiles;` | 내용 · 파일까지 삭제 | [3-2](../part3-storage/02-tablespace) |
| `select tablespace_name, used_percent from dba_tablespace_usage_metrics;` | 사용률(최대 크기 기준) | [3-3](../part3-storage/03-space-monitoring) |

## UNDO · TEMP

| 명령 | 하는 일 | 레슨 |
|---|---|---|
| `show parameter undo` | UNDO 관리 방식 · 보관 시간 · 테이블스페이스 | [3-4](../part3-storage/04-undo-temp) |
| `alter system set undo_retention=1800 scope=both;` | UNDO 보관 목표(초) | [3-4](../part3-storage/04-undo-temp) |
| `select maxquerylen, tuned_undoretention from v$undostat;` | 가장 긴 쿼리와 자동 조정된 보관 시간 | [3-4](../part3-storage/04-undo-temp) · [9-2 사례 11](../part9-completion/02-incident-cases) |
| `select * from dba_temp_free_space;` | TEMP 여유 | [3-4](../part3-storage/04-undo-temp) |

## 컨트롤 파일 · 리두 · 아카이브

| 명령 | 하는 일 | 레슨 |
|---|---|---|
| `select name from v$controlfile;` | 컨트롤 파일 위치 | [3-5](../part3-storage/05-controlfile-redo) |
| `alter database backup controlfile to trace as '/tmp/ctl.sql';` | 재생성 스크립트 만들기 | [3-5](../part3-storage/05-controlfile-redo) |
| `select group#, sequence#, members, status from v$log;` · `select group#, member from v$logfile;` | 리두 그룹 · 멤버 | [3-5](../part3-storage/05-controlfile-redo) |
| `alter database add logfile member '경로' to group 1;` | 멤버 추가(다중화) | [3-5](../part3-storage/05-controlfile-redo) |
| `alter database add logfile group 4 ('경로1','경로2') size 200m;` | 그룹 추가 | [3-5](../part3-storage/05-controlfile-redo) |
| ⚠ `alter database drop logfile member '경로';` · `drop logfile group 4;` | 멤버 · 그룹 삭제(INACTIVE일 때) | [3-5](../part3-storage/05-controlfile-redo) |
| `alter system switch logfile;` · `alter system checkpoint;` | 로그 스위치 · 체크포인트 | [3-5](../part3-storage/05-controlfile-redo) |
| `archive log list` | 아카이브 모드 확인 | [3-6](../part3-storage/06-archivelog) |
| `alter database archivelog;` | 아카이브 모드로(MOUNT에서) | [3-6](../part3-storage/06-archivelog) |
| `alter system set db_recovery_file_dest_size=6g scope=both;` | FRA 크기(먼저) | [3-6](../part3-storage/06-archivelog) |
| `alter system set db_recovery_file_dest='/opt/oracle/oradata/fra' scope=both;` | FRA 위치 | [3-6](../part3-storage/06-archivelog) |
| `alter system archive log current;` | 현재 로그를 아카이브 | [3-6](../part3-storage/06-archivelog) |

## 사용자 · 권한 · 롤 · 프로파일 · 감사

| 명령 | 하는 일 | 레슨 |
|---|---|---|
| `create user hanbit identified by "암호" default tablespace oaw_data temporary tablespace temp quota 10m on oaw_data;` | 사용자 만들기 | [4-1](../part4-security/01-users) |
| `alter user hanbit quota unlimited on oaw_data;` | 할당량 변경 | [4-1](../part4-security/01-users) |
| `alter user hanbit account lock;` · `account unlock;` | 잠금 · 해제 | [4-1](../part4-security/01-users) |
| `alter user hanbit password expire;` | 암호 만료(다음 접속 때 변경) | [4-1](../part4-security/01-users) |
| ⚠ `drop user hanbit cascade;` | 사용자와 객체 삭제 | [4-1](../part4-security/01-users) |
| `grant create session, create table to hanbit;` | 시스템 권한 | [4-2](../part4-security/02-privileges) |
| `grant select on shop.customers to hanbit with grant option;` | 객체 권한(재부여 가능) | [4-2](../part4-security/02-privileges) |
| `grant update (grade) on shop.customers to hanbit;` | 열 단위 권한 | [4-2](../part4-security/02-privileges) |
| `revoke select on shop.customers from hanbit;` | 회수 | [4-2](../part4-security/02-privileges) |
| `create role shop_read;` · `grant shop_read to hanbit;` | 롤 만들고 부여 | [4-3](../part4-security/03-roles) |
| `create role shop_write identified by "암호";` | 암호로 보호된 롤 | [4-3](../part4-security/03-roles) |
| `alter user hanbit default role all except shop_write;` | 기본 롤 지정 | [4-3](../part4-security/03-roles) |
| `set role shop_read, shop_write identified by "암호";` | 롤 켜기 | [4-3](../part4-security/03-roles) |
| `create profile app_prof limit failed_login_attempts 3 password_lock_time 1/1440;` | 프로파일 만들기 | [4-4](../part4-security/04-profiles-password) |
| `alter user hanbit profile app_prof;` | 프로파일 적용 | [4-4](../part4-security/04-profiles-password) |
| `create audit policy p actions delete on shop.orders;` · `audit policy p;` | 감사 정책 만들고 켜기 | [4-5](../part4-security/05-auditing) |
| `audit policy logon_fail_pol whenever not successful;` | 실패만 기록 | [4-5](../part4-security/05-auditing) |
| `noaudit policy p;` · `drop audit policy p;` | 끄기 · 삭제 | [4-5](../part4-security/05-auditing) |

## 객체 · 잠금

| 명령 | 하는 일 | 레슨 |
|---|---|---|
| `alter table t disable constraint c;` · `enable constraint c;` | 제약 끄기 · 켜기 | [5-1](../part5-objects/01-table-constraint-index) |
| `alter table t enable novalidate constraint c;` | 기존 행 검사 없이 켜기 | [5-1](../part5-objects/01-table-constraint-index) |
| `alter index i rebuild online;` | 인덱스 재생성(UNUSABLE 해결) | [5-1](../part5-objects/01-table-constraint-index) |
| `alter table t move online;` | 인덱스를 살린 채 테이블 이동 | [5-1](../part5-objects/01-table-constraint-index) |
| `alter table t enable row movement;` · `alter table t shrink space;` | HWM 아래로 공간 회수 | [5-2](../part5-objects/02-hwm-shrink) |
| ⚠ `truncate table t;` | 모든 행 삭제(되돌릴 수 없음, HWM 초기화) | [5-2](../part5-objects/02-hwm-shrink) |
| `select sid, serial#, event, blocking_session from v$session where blocking_session is not null;` | 잠금 대기 찾기 | [5-4](../part5-objects/04-locks) |
| ⚠ `alter system kill session 'sid,serial#' immediate;` | 세션 끊기(트랜잭션 롤백) | [5-4](../part5-objects/04-locks) |

## Data Pump · SQL*Loader · DB 링크

| 명령 | 하는 일 | 레슨 |
|---|---|---|
| `create or replace directory dp_dir as '/opt/oracle/oradata/dpump';` | 디렉터리 객체 | [6-1](../part6-movement/01-expdp) |
| `expdp system/암호@//localhost:1521/FREEPDB1 schemas=SHOP directory=DP_DIR dumpfile=shop_%U.dmp logfile=shop_exp.log` | 스키마 내보내기 | [6-1](../part6-movement/01-expdp) |
| `expdp ... tables=SHOP.CUSTOMERS query=...` | 테이블 · 조건 내보내기 | [6-1](../part6-movement/01-expdp) |
| `expdp ... content=METADATA_ONLY` | 구조만 | [6-1](../part6-movement/01-expdp) |
| `expdp ... estimate_only=yes` | 크기만 추정(dumpfile 같이 주면 ORA-39201) | [6-1](../part6-movement/01-expdp) |
| `impdp ... remap_schema=SHOP:SHOP_DEV` | 다른 스키마로 들여오기 | [6-2](../part6-movement/02-impdp) |
| `impdp ... table_exists_action=replace` | 테이블이 있으면 바꾸기(skip · append · truncate · replace) | [6-2](../part6-movement/02-impdp) |
| `impdp ... sqlfile=ddl.sql` | 실행하지 않고 DDL만 파일로 | [6-2](../part6-movement/02-impdp) |
| `sqlldr 사용자/암호@서비스 control=x.ctl log=x.log bad=x.bad` | 파일 적재 | [6-3](../part6-movement/03-sqlldr-external) |
| `create database link dev_link connect to u identified by "암호" using '//host:1521/svc';` | DB 링크 | [6-4](../part6-movement/04-dblink) |

## RMAN: 설정 · 백업 · 검증 · 정리

| 명령 | 하는 일 | 레슨 |
|---|---|---|
| `rman target /` | 대상 DB(CDB 루트)에 접속 | [7-2](../part7-backup/02-rman-backup) |
| `show all;` | 설정 보기 | [7-2](../part7-backup/02-rman-backup) |
| `configure controlfile autobackup on;` | 컨트롤 파일 · SPFILE 자동 백업 | [7-2](../part7-backup/02-rman-backup) |
| `configure retention policy to redundancy 1;` · `to recovery window of 7 days;` | 보관 정책 | [7-3](../part7-backup/03-retention-catalog) |
| `backup as compressed backupset database plus archivelog;` | 전체 + 아카이브 백업 | [7-2](../part7-backup/02-rman-backup) |
| `backup pluggable database freepdb1 tag 'PDB_LV0';` | PDB 백업 | [7-3](../part7-backup/03-retention-catalog) |
| `backup archivelog all delete input;` | 아카이브 백업 후 삭제 | [7-7](../part7-backup/07-control-redo-loss) |
| `list backup summary;` · `report schema;` | 백업 목록 · 파일 구성 | [7-2](../part7-backup/02-rman-backup) |
| `validate database;` | 데이터 파일 블록 손상 검사 | [7-3](../part7-backup/03-retention-catalog) |
| `restore database validate;` | 백업으로 복원할 수 있는지 검사(실제 복원 안 함) | [7-3](../part7-backup/03-retention-catalog) |
| `crosscheck backup;` · `crosscheck archivelog all;` | 기록과 실제 파일 대조 | [7-3](../part7-backup/03-retention-catalog) |
| `report need backup;` · `report obsolete;` | 백업 부족 · 필요 없는 백업 | [7-3](../part7-backup/03-retention-catalog) |
| ⚠ `delete noprompt obsolete;` · `delete expired backup;` | 정리 | [7-3](../part7-backup/03-retention-catalog) |

## RMAN: 복구

| 명령 | 하는 일 | 레슨 |
|---|---|---|
| `alter database datafile 23 offline;`(SQL) → `restore datafile 23;` → `recover datafile 23;` → `alter database datafile 23 online;`(SQL) | 데이터 파일 하나 완전 복구 | [7-4](../part7-backup/04-complete-recovery) |
| `run { set until scn N; restore pluggable database p; recover pluggable database p; }` → `alter pluggable database p open resetlogs;` | PDB 시점 복구 | [7-5](../part7-backup/05-pitr) |
| `restore controlfile from autobackup;` → `alter database mount;` → `recover database;` → `alter database open resetlogs;` | 컨트롤 파일 전부 손실 복구 | [7-7](../part7-backup/07-control-redo-loss) |
| `select incarnation#, status from v$database_incarnation;`(SQL) | 인카네이션 확인 | [7-7](../part7-backup/07-control-redo-loss) |

## 플래시백

| 명령 | 하는 일 | 레슨 |
|---|---|---|
| `select ... from t as of timestamp (systimestamp - interval '5' minute);` | 과거 시점 조회 | [7-6](../part7-backup/06-flashback) |
| `select versions_starttime, versions_operation, ... from t versions between timestamp ... and ...;` | 행의 변경 이력 | [7-6](../part7-backup/06-flashback) |
| `alter table t enable row movement;` → `flashback table t to timestamp ...;` | 테이블 되돌리기 | [7-6](../part7-backup/06-flashback) |
| `flashback table t to before drop;` | 휴지통에서 되살리기 | [7-6](../part7-backup/06-flashback) |
| `alter database flashback on;` · `create restore point r guarantee flashback database;` | 플래시백 DB · 보장 복원 지점 | [7-6](../part7-backup/06-flashback) |
| ⚠ `flashback pluggable database p to restore point r;` → `open resetlogs` | PDB를 복원 지점으로 | [7-6](../part7-backup/06-flashback) |

## 리스너 · 네트워크

| 명령 | 하는 일 | 레슨 |
|---|---|---|
| `lsnrctl status` · `lsnrctl services` | 리스너 상태 · 등록된 서비스 | [2-5](../part2-instance/05-listener-tns) |
| `lsnrctl start` · ⚠ `lsnrctl stop` | 리스너 시작 · 중지 | [2-5](../part2-instance/05-listener-tns) |
| `tnsping FREEPDB1` | 별칭 해석과 리스너 응답 확인(DB 접속은 확인 안 함) | [2-5](../part2-instance/05-listener-tns) |
| `alter system register;`(SQL) | 서비스를 리스너에 즉시 등록 | [2-5](../part2-instance/05-listener-tns) |

## 모니터링 · 통계 · 스케줄러 · 패치

| 명령 | 하는 일 | 레슨 |
|---|---|---|
| `select sid, sql_id, event, state, last_call_et from v$session where status='ACTIVE';` | 활성 세션 | [8-1](../part8-operation/01-sessions-waits) |
| `select event, time_waited_micro from v$system_event where wait_class<>'Idle';` | 상위 대기 이벤트 | [8-1](../part8-operation/01-sessions-waits) |
| `exec dbms_stats.gather_table_stats('SHOP','ORDERS', cascade=>true)` | 통계 수집 | [8-2](../part8-operation/02-statistics) |
| `exec dbms_stats.flush_database_monitoring_info` | 변경 건수 반영 | [8-2](../part8-operation/02-statistics) |
| `exec dbms_stats.lock_table_stats('SHOP','T')` · `unlock_table_stats` | 통계 잠금 · 해제 | [8-2](../part8-operation/02-statistics) |
| `exec dbms_workload_repository.create_snapshot` | AWR 수동 스냅샷(라이선스 필요) | [8-3](../part8-operation/03-awr-statspack) |
| `@?/rdbms/admin/awrrpt.sql` · `@?/rdbms/admin/spreport.sql` | AWR(라이선스 필요) · Statspack 보고서 | [8-3](../part8-operation/03-awr-statspack) |
| `exec dbms_scheduler.create_job(...)` · `run_job` · `drop_job` | 잡 만들기 · 실행 · 삭제 | [8-5](../part8-operation/05-scheduler) |
| `$ORACLE_HOME/OPatch/opatch lspatches` | 바이너리 패치 목록 | [8-6](../part8-operation/06-patch-upgrade) |
| `select patch_id, action, status from dba_registry_sqlpatch;` | SQL 패치 이력 | [8-6](../part8-operation/06-patch-upgrade) |
| `@?/rdbms/admin/utlrp.sql` | 무효 객체 다시 컴파일 | [8-6](../part8-operation/06-patch-upgrade) |
