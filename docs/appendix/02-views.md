---
title: 자주 쓰는 뷰 모음
---

# 자주 쓰는 뷰 모음

"이 정보는 어느 뷰에 있지?"를 목적별로 찾을 수 있게 정리했습니다. 각 뷰를 실제로 조회한 출력은 "레슨" 열의 링크에서 봅니다.

## 뷰 이름 읽는 법

| 접두사 | 보이는 범위 | 저장 위치 | 레슨 |
|---|---|---|---|
| `USER_` | 내가 소유한 객체 | 데이터 딕셔너리 | [0-4](../part0-start/04-dictionary-views) |
| `ALL_` | 내가 접근할 수 있는 객체 | 데이터 딕셔너리 | [0-4](../part0-start/04-dictionary-views) |
| `DBA_` | 지금 컨테이너의 모든 객체(DBA 권한 필요) | 데이터 딕셔너리 | [0-4](../part0-start/04-dictionary-views) |
| `CDB_` | CDB 루트에서 조회하면 모든 열린 컨테이너의 `DBA_` 정보 + `CON_ID` 열 | 데이터 딕셔너리 | [1-5](../part1-architecture/05-multitenant) |
| `V$` | 지금 인스턴스의 메모리 · 컨트롤 파일 정보(재시작하면 누적값 초기화) | 메모리 · 컨트롤 파일 | [0-4](../part0-start/04-dictionary-views) |
| `GV$` | RAC의 모든 인스턴스(단일 인스턴스면 `V$`와 같음) | 메모리 | – |
| `DBA_HIST_` | AWR에 저장된 과거 스냅샷(라이선스 필요) | SYSAUX | [8-3](../part8-operation/03-awr-statspack) |

- 뷰의 열 목록은 `desc 뷰이름`으로, 뷰 설명은 `select table_name, comments from dict where table_name like 'DBA_TAB%';`로 찾습니다.
- `V$` 뷰 중 일부는 NOMOUNT · MOUNT 단계에서도 조회됩니다. `DBA_` 뷰는 OPEN이어야 조회됩니다(MOUNT에서 조회하면 ORA-01219).
- PDB 안에서 `CDB_` 뷰를 조회하면 그 PDB의 정보만 나옵니다.

## 인스턴스 · 데이터베이스 상태

| 뷰 | 무엇을 보나 | 주요 열 | 레슨 |
|---|---|---|---|
| `V$INSTANCE` | 인스턴스 이름 · 상태 · 기동 시각 | `INSTANCE_NAME`, `STATUS`, `STARTUP_TIME`, `VERSION_FULL` | [2-2](../part2-instance/02-startup-shutdown) |
| `V$DATABASE` | DB 이름 · 열림 모드 · 아카이브 모드 · 현재 SCN | `NAME`, `OPEN_MODE`, `LOG_MODE`, `CURRENT_SCN`, `FLASHBACK_ON` | [2-2](../part2-instance/02-startup-shutdown) |
| `V$PDBS` · `DBA_PDBS` | PDB 목록과 열림 모드 | `CON_ID`, `NAME`, `OPEN_MODE`, `RESTRICTED` | [1-5](../part1-architecture/05-multitenant) |
| `DBA_PDB_SAVED_STATES` | 저장된 PDB 상태(`SAVE STATE`) | `CON_NAME`, `STATE` | [9-2](../part9-completion/02-incident-cases) |
| `V$CONTAINERS` | 컨테이너 목록 · 크기 | `CON_ID`, `NAME`, `OPEN_MODE`, `TOTAL_SIZE` | [1-5](../part1-architecture/05-multitenant) |
| `DATABASE_PROPERTIES` | 기본 테이블스페이스 · 기본 형식 등 DB 속성 | `PROPERTY_NAME`, `PROPERTY_VALUE` | [3-2](../part3-storage/02-tablespace) |
| `V$VERSION` · `PRODUCT_COMPONENT_VERSION` | 버전 | `BANNER_FULL`, `VERSION_FULL` | [0-2](../part0-start/02-lab-setup) |

## 메모리 · 프로세스 · 파라미터

| 뷰 | 무엇을 보나 | 주요 열 | 레슨 |
|---|---|---|---|
| `V$SGA` · `V$SGAINFO` | SGA 구성 요소 크기 | `NAME`, `BYTES`, `RESIZEABLE` | [1-2](../part1-architecture/02-sga-pga) |
| `V$MEMORY_DYNAMIC_COMPONENTS` | 자동 메모리 관리로 바뀐 크기와 횟수 | `COMPONENT`, `CURRENT_SIZE`, `OPER_COUNT`, `LAST_OPER_TYPE` | [8-4](../part8-operation/04-memory-tuning) |
| `V$PGASTAT` | PGA 사용량 통계 | `NAME`, `VALUE` | [1-2](../part1-architecture/02-sga-pga) |
| `V$DB_CACHE_ADVICE` · `V$SGA_TARGET_ADVICE` · `V$PGA_TARGET_ADVICE` | 크기를 바꾸면 어떻게 될지 예측 | `SIZE_FACTOR`, `ESTD_PHYSICAL_READS`, `ESTD_DB_TIME`, `ESTD_PGA_CACHE_HIT_PERCENTAGE` | [8-4](../part8-operation/04-memory-tuning) |
| `V$PROCESS` · `V$BGPROCESS` | 프로세스 · 백그라운드 프로세스 | `PNAME`, `SPID`, `PGA_USED_MEM` | [1-3](../part1-architecture/03-processes) |
| `V$PARAMETER` | 지금 세션 기준 파라미터 값 | `NAME`, `VALUE`, `ISDEFAULT`, `ISSES_MODIFIABLE`, `ISSYS_MODIFIABLE` | [2-3](../part2-instance/03-parameters) |
| `V$SPPARAMETER` | SPFILE에 기록된 값 | `NAME`, `VALUE`, `ISSPECIFIED` | [2-3](../part2-instance/03-parameters) |
| `V$SYSSTAT` | 인스턴스 누적 통계(읽기 · 파싱 수 등) | `NAME`, `VALUE` | [8-4](../part8-operation/04-memory-tuning) |
| `V$LIBRARYCACHE` | 라이브러리 캐시 적중 | `NAMESPACE`, `GETHITRATIO` | [8-4](../part8-operation/04-memory-tuning) |

## 저장 구조 · 공간

| 뷰 | 무엇을 보나 | 주요 열 | 레슨 |
|---|---|---|---|
| `DBA_TABLESPACES` | 테이블스페이스 속성 | `TABLESPACE_NAME`, `STATUS`, `CONTENTS`, `BIGFILE` | [3-2](../part3-storage/02-tablespace) |
| `DBA_DATA_FILES` · `DBA_TEMP_FILES` | 데이터 · 임시 파일 | `FILE_ID`, `FILE_NAME`, `BYTES`, `AUTOEXTENSIBLE`, `MAXBYTES` | [3-2](../part3-storage/02-tablespace) |
| `CDB_DATA_FILES` | 모든 컨테이너의 데이터 파일 | `CON_ID` + 위 열 | [1-5](../part1-architecture/05-multitenant) |
| `DBA_TABLESPACE_USAGE_METRICS` | 최대 크기 기준 사용률 | `TABLESPACE_NAME`, `USED_PERCENT` | [3-3](../part3-storage/03-space-monitoring) |
| `DBA_FREE_SPACE` | 빈 익스텐트 | `TABLESPACE_NAME`, `BYTES` | [3-3](../part3-storage/03-space-monitoring) |
| `DBA_SEGMENTS` | 세그먼트 크기 | `OWNER`, `SEGMENT_NAME`, `SEGMENT_TYPE`, `BYTES` | [3-1](../part3-storage/01-logical-physical) |
| `DBA_EXTENTS` | 익스텐트 위치 | `SEGMENT_NAME`, `FILE_ID`, `BLOCK_ID`, `BLOCKS` | [3-1](../part3-storage/01-logical-physical) |
| `DBA_TS_QUOTAS` | 사용자별 할당량 | `USERNAME`, `TABLESPACE_NAME`, `BYTES`, `MAX_BYTES` | [4-1](../part4-security/01-users) |
| `V$DATAFILE` · `V$TABLESPACE` | 컨트롤 파일 기준 데이터 파일 상태 | `FILE#`, `NAME`, `STATUS`, `CHECKPOINT_CHANGE#` | [7-4](../part7-backup/04-complete-recovery) |
| `V$RECOVER_FILE` | 복구가 필요한 파일 | `FILE#`, `ONLINE_STATUS`, `ERROR` | [7-4](../part7-backup/04-complete-recovery) |
| `DBA_OUTSTANDING_ALERTS` | 공간 임계값 경고 등 서버 경고 | `REASON`, `SUGGESTED_ACTION` | [3-3](../part3-storage/03-space-monitoring) |

## UNDO · TEMP

| 뷰 | 무엇을 보나 | 주요 열 | 레슨 |
|---|---|---|---|
| `V$UNDOSTAT` | 10분 단위 UNDO 사용 통계 | `UNDOBLKS`, `MAXQUERYLEN`, `TUNED_UNDORETENTION`, `SSOLDERRCNT` | [3-4](../part3-storage/04-undo-temp) |
| `DBA_UNDO_EXTENTS` | UNDO 익스텐트 상태 | `STATUS`(`ACTIVE` · `UNEXPIRED` · `EXPIRED`), `BYTES` | [3-4](../part3-storage/04-undo-temp) |
| `V$TRANSACTION` | 진행 중 트랜잭션 | `ADDR`, `USED_UBLK`, `START_TIME` | [3-4](../part3-storage/04-undo-temp) |
| `DBA_TEMP_FREE_SPACE` · `V$TEMPSEG_USAGE` | TEMP 여유 · 세션별 사용 | `FREE_SPACE`, `USERNAME`, `BLOCKS` | [3-4](../part3-storage/04-undo-temp) |

## 컨트롤 파일 · 리두 · 아카이브

| 뷰 | 무엇을 보나 | 주요 열 | 레슨 |
|---|---|---|---|
| `V$CONTROLFILE` | 컨트롤 파일 위치 | `NAME`, `STATUS` | [3-5](../part3-storage/05-controlfile-redo) |
| `V$LOG` | 리두 그룹 상태 | `GROUP#`, `SEQUENCE#`, `MEMBERS`, `STATUS`, `ARCHIVED` | [3-5](../part3-storage/05-controlfile-redo) |
| `V$LOGFILE` | 리두 멤버 위치 | `GROUP#`, `MEMBER`, `STATUS` | [3-5](../part3-storage/05-controlfile-redo) |
| `V$LOG_HISTORY` | 로그 스위치 이력 | `SEQUENCE#`, `FIRST_TIME` | [3-5](../part3-storage/05-controlfile-redo) |
| `V$ARCHIVED_LOG` | 아카이브 로그 기록 | `NAME`, `SEQUENCE#`, `BLOCKS`, `COMPLETION_TIME`, `DELETED` | [3-6](../part3-storage/06-archivelog) · [9-1](../part9-completion/01-daily-check) |
| `V$RECOVERY_FILE_DEST` | FRA 크기 · 사용량 | `SPACE_LIMIT`, `SPACE_USED`, `SPACE_RECLAIMABLE` | [3-6](../part3-storage/06-archivelog) |
| `V$RECOVERY_AREA_USAGE` | FRA 파일 종류별 사용률 | `FILE_TYPE`, `PERCENT_SPACE_USED` | [3-6](../part3-storage/06-archivelog) |

## 사용자 · 권한 · 감사

| 뷰 | 무엇을 보나 | 주요 열 | 레슨 |
|---|---|---|---|
| `DBA_USERS` | 계정 상태 · 기본 테이블스페이스 · 프로파일 | `USERNAME`, `ACCOUNT_STATUS`, `LOCK_DATE`, `EXPIRY_DATE`, `PROFILE`, `COMMON` | [4-1](../part4-security/01-users) |
| `DBA_SYS_PRIVS` | 시스템 권한 부여 | `GRANTEE`, `PRIVILEGE`, `ADMIN_OPTION` | [4-2](../part4-security/02-privileges) |
| `DBA_TAB_PRIVS` · `DBA_COL_PRIVS` | 객체 · 열 권한 부여 | `GRANTEE`, `OWNER`, `TABLE_NAME`, `PRIVILEGE`, `GRANTABLE` | [4-2](../part4-security/02-privileges) |
| `DBA_ROLES` · `DBA_ROLE_PRIVS` | 롤과 롤 부여 | `ROLE`, `GRANTED_ROLE`, `DEFAULT_ROLE` | [4-3](../part4-security/03-roles) |
| `ROLE_SYS_PRIVS` · `ROLE_TAB_PRIVS` | 롤이 가진 권한 | `ROLE`, `PRIVILEGE` | [4-3](../part4-security/03-roles) |
| `SESSION_ROLES` · `SESSION_PRIVS` | 지금 세션에서 켜진 롤 · 권한 | `ROLE`, `PRIVILEGE` | [4-3](../part4-security/03-roles) |
| `DBA_PROFILES` | 프로파일 한도 | `PROFILE`, `RESOURCE_NAME`, `LIMIT` | [4-4](../part4-security/04-profiles-password) |
| `AUDIT_UNIFIED_POLICIES` · `AUDIT_UNIFIED_ENABLED_POLICIES` | 감사 정책 정의 · 켜진 정책 | `POLICY_NAME`, `AUDIT_OPTION`, `ENABLED_OPTION` | [4-5](../part4-security/05-auditing) |
| `UNIFIED_AUDIT_TRAIL` | 감사 기록 | `EVENT_TIMESTAMP`, `DBUSERNAME`, `ACTION_NAME`, `RETURN_CODE`, `UNIFIED_AUDIT_POLICIES` | [4-5](../part4-security/05-auditing) |

## 객체 · 제약 조건 · 통계

| 뷰 | 무엇을 보나 | 주요 열 | 레슨 |
|---|---|---|---|
| `DBA_OBJECTS` | 모든 객체와 상태 | `OWNER`, `OBJECT_NAME`, `OBJECT_TYPE`, `STATUS` | [0-4](../part0-start/04-dictionary-views) |
| `DBA_TABLES` | 테이블 속성 · 통계 일부 | `TABLE_NAME`, `NUM_ROWS`, `BLOCKS`, `ROW_MOVEMENT` | [5-1](../part5-objects/01-table-constraint-index) |
| `DBA_CONSTRAINTS` · `DBA_CONS_COLUMNS` | 제약 조건과 열 | `CONSTRAINT_TYPE`, `STATUS`, `VALIDATED`, `R_CONSTRAINT_NAME` | [5-1](../part5-objects/01-table-constraint-index) |
| `DBA_INDEXES` · `DBA_IND_COLUMNS` | 인덱스 상태와 열 | `INDEX_NAME`, `STATUS`, `CLUSTERING_FACTOR` | [5-1](../part5-objects/01-table-constraint-index) |
| `DBA_TAB_PARTITIONS` · `DBA_PART_TABLES` | 파티션 | `PARTITION_NAME`, `HIGH_VALUE`, `NUM_ROWS` | [5-3](../part5-objects/03-partition) |
| `DBA_RECYCLEBIN` | 휴지통 | `OBJECT_NAME`, `ORIGINAL_NAME`, `DROPTIME` | [7-6](../part7-backup/06-flashback) |
| `DBA_TAB_STATISTICS` | 테이블 통계와 낡음 여부 | `NUM_ROWS`, `LAST_ANALYZED`, `STALE_STATS`, `STATTYPE_LOCKED` | [8-2](../part8-operation/02-statistics) |
| `DBA_TAB_COL_STATISTICS` | 열 통계 · 히스토그램 | `NUM_DISTINCT`, `NUM_NULLS`, `HISTOGRAM` | [8-2](../part8-operation/02-statistics) |
| `DBA_TAB_MODIFICATIONS` | 마지막 수집 이후 변경 건수 | `INSERTS`, `UPDATES`, `DELETES` | [8-2](../part8-operation/02-statistics) |
| `DBA_DB_LINKS` · `DBA_DIRECTORIES` | DB 링크 · 디렉터리 객체 | `DB_LINK`, `HOST`, `DIRECTORY_PATH` | [6-4](../part6-movement/04-dblink) · [6-1](../part6-movement/01-expdp) |
| `DBA_DATAPUMP_JOBS` | Data Pump 작업 | `JOB_NAME`, `OPERATION`, `STATE` | [6-1](../part6-movement/01-expdp) |

## 세션 · 잠금 · 대기

| 뷰 | 무엇을 보나 | 주요 열 | 레슨 |
|---|---|---|---|
| `V$SESSION` | 지금 세션과 하고 있는 일 | `SID`, `SERIAL#`, `USERNAME`, `STATUS`, `SQL_ID`, `EVENT`, `BLOCKING_SESSION`, `LAST_CALL_ET` | [8-1](../part8-operation/01-sessions-waits) |
| `V$LOCK` · `DBA_LOCKS` | 잠금 보유 · 요청 | `SID`, `TYPE`, `LMODE`, `REQUEST`, `BLOCK` | [5-4](../part5-objects/04-locks) |
| `V$LOCKED_OBJECT` | 잠긴 객체 | `OBJECT_ID`, `SESSION_ID`, `LOCKED_MODE` | [5-4](../part5-objects/04-locks) |
| `V$SESSION_WAIT` · `V$SESSION_EVENT` | 세션의 현재 · 누적 대기 | `EVENT`, `WAIT_CLASS`, `TIME_WAITED` | [8-1](../part8-operation/01-sessions-waits) |
| `V$SYSTEM_EVENT` | 인스턴스 누적 대기 | `EVENT`, `WAIT_CLASS`, `TOTAL_WAITS`, `TIME_WAITED_MICRO` | [8-1](../part8-operation/01-sessions-waits) |
| `V$SQL` · `V$SQLAREA` | 공유 풀의 SQL과 실행 통계 | `SQL_ID`, `EXECUTIONS`, `ELAPSED_TIME`, `BUFFER_GETS`, `SQL_TEXT` | [8-1](../part8-operation/01-sessions-waits) |
| `V$SESSION_LONGOPS` | 오래 걸리는 작업의 진행률 | `OPNAME`, `SOFAR`, `TOTALWORK`, `TIME_REMAINING` | [8-1](../part8-operation/01-sessions-waits) |
| `V$ACTIVE_SESSION_HISTORY` | 1초 단위 활성 세션 표본(라이선스 필요) | `SAMPLE_TIME`, `SESSION_STATE`, `EVENT`, `SQL_ID` | [8-1](../part8-operation/01-sessions-waits) |

## 백업 · 복구 · 플래시백

| 뷰 | 무엇을 보나 | 주요 열 | 레슨 |
|---|---|---|---|
| `V$RMAN_BACKUP_JOB_DETAILS` | RMAN 작업 결과 | `START_TIME`, `INPUT_TYPE`, `STATUS`, `OUTPUT_BYTES_DISPLAY` | [7-2](../part7-backup/02-rman-backup) · [9-1](../part9-completion/01-daily-check) |
| `V$BACKUP_SET` · `V$BACKUP_PIECE` | 백업 세트 · 조각 | `RECID`, `BACKUP_TYPE`, `HANDLE`, `STATUS` | [7-2](../part7-backup/02-rman-backup) |
| `V$BACKUP_DATAFILE` | 데이터 파일 백업 기록 | `FILE#`, `CHECKPOINT_CHANGE#`, `COMPLETION_TIME` | [7-2](../part7-backup/02-rman-backup) |
| `V$RMAN_CONFIGURATION` | 기본값이 아닌 RMAN 설정 | `NAME`, `VALUE` | [7-2](../part7-backup/02-rman-backup) |
| `V$DATABASE_BLOCK_CORRUPTION` | 손상 블록(VALIDATE 결과) | `FILE#`, `BLOCK#`, `CORRUPTION_TYPE` | [7-3](../part7-backup/03-retention-catalog) |
| `V$DATABASE_INCARNATION` · `V$PDB_INCARNATION` | 인카네이션(RESETLOGS 이력) | `INCARNATION#`, `RESETLOGS_CHANGE#`, `STATUS` | [7-5](../part7-backup/05-pitr) · [7-7](../part7-backup/07-control-redo-loss) |
| `V$RESTORE_POINT` | 복원 지점 | `NAME`, `SCN`, `GUARANTEE_FLASHBACK_DATABASE` | [7-6](../part7-backup/06-flashback) |
| `V$FLASHBACK_DATABASE_LOG` | 플래시백 DB로 돌아갈 수 있는 가장 오래된 시점 | `OLDEST_FLASHBACK_SCN`, `OLDEST_FLASHBACK_TIME` | [7-6](../part7-backup/06-flashback) |

## 진단 · 운영

| 뷰 | 무엇을 보나 | 주요 열 | 레슨 |
|---|---|---|---|
| `V$DIAG_INFO` | ADR · 경고 로그 · 트레이스 경로 | `NAME`, `VALUE` | [2-4](../part2-instance/04-alert-log-adr) |
| `V$DIAG_ALERT_EXT` | SQL로 보는 경고 로그 | `ORIGINATING_TIMESTAMP`, `MESSAGE_TEXT`, `CON_ID` | [2-4](../part2-instance/04-alert-log-adr) · [9-1](../part9-completion/01-daily-check) |
| `DBA_SCHEDULER_JOBS` | 스케줄러 잡 | `JOB_NAME`, `ENABLED`, `STATE`, `NEXT_RUN_DATE`, `FAILURE_COUNT` | [8-5](../part8-operation/05-scheduler) |
| `DBA_SCHEDULER_JOB_RUN_DETAILS` | 잡 실행 이력 | `STATUS`, `ERROR#`, `ADDITIONAL_INFO` | [8-5](../part8-operation/05-scheduler) |
| `DBA_SCHEDULER_WINDOWS` · `DBA_AUTOTASK_CLIENT` | 유지보수 창 · 자동 작업 | `WINDOW_NAME`, `CLIENT_NAME`, `STATUS` | [8-2](../part8-operation/02-statistics) |
| `DBA_HIST_SNAPSHOT` · `DBA_HIST_WR_CONTROL` | AWR 스냅샷 · 설정(라이선스 필요) | `SNAP_ID`, `SNAP_INTERVAL`, `RETENTION` | [8-3](../part8-operation/03-awr-statspack) |
| `DBA_FEATURE_USAGE_STATISTICS` | 기능 사용 기록(라이선스 점검 참고) | `NAME`, `DETECTED_USAGES`, `CURRENTLY_USED` | [8-3](../part8-operation/03-awr-statspack) |
| `DBA_REGISTRY` · `DBA_REGISTRY_SQLPATCH` | 구성 요소 버전 · SQL 패치 이력 | `COMP_NAME`, `VERSION`, `STATUS`, `PATCH_ID`, `ACTION` | [8-6](../part8-operation/06-patch-upgrade) |

::: warning 라이선스
`DBA_HIST_` 뷰, `V$ACTIVE_SESSION_HISTORY`, AWR 관련 패키지는 Enterprise Edition + Diagnostics Pack 라이선스가 있어야 쓸 수 있는 것으로 안내되어 있습니다. 조회만 해도 사용 기록에 남을 수 있으므로, 운영 DB에서 조회하기 전에 라이선스 보유 여부를 담당 부서에 확인합니다. 자세한 내용은 [AWR · ASH · ADDM과 Statspack](../part8-operation/03-awr-statspack)에 있습니다.
:::
