---
title: 일일 점검표와 점검 스크립트
---

# 일일 점검표와 점검 스크립트

<LessonMeta level="마스터" :minutes="40" prev="패치는 opatch apply와 datapatch 두 단계로 적용되고, 업그레이드는 AutoUpgrade로 사전 점검부터 한다는 것을 배웠습니다." />

## 이번에 배울 것

- DBA가 매일 확인하는 열한 가지 항목과 항목별 "정상 기준"
- 항목마다 쓰는 SQL · OS 명령과, 그것을 배운 레슨
- 한 번에 돌리는 점검 스크립트(`daily_check.sql`)와 실제 실행 결과 읽기
- 점검 스크립트에서 실제로 겪은 함정: RESETLOGS 복구 뒤 아카이브 생성량이 4TB로 보인 일
- 경고 로그의 "알려진 메시지"를 걸러 내는 방법, 점검 결과를 남기는 방법

## 먼저 알아 둘 것

- 점검은 **조회만** 합니다. 점검 스크립트 안에 DML · DDL · `ALTER SYSTEM`이 들어가면 안 됩니다.
- SYSDBA로 **CDB 루트**에 접속해서 실행합니다. `CDB_` 뷰와 `V$` 뷰는 루트에서 조회하면 모든 PDB의 정보를 함께 보여 줍니다(`CON_ID` 열로 구분). [멀티테넌트: CDB와 PDB](../part1-architecture/05-multitenant)에서 배웠습니다.
- "정상 기준"의 숫자(예: 85%)는 이 위키가 제안하는 출발점입니다. 실제 기준은 조직의 운영 규정과 DB 성격에 맞춰 정합니다.

## 비유로 이해하기

비행기 조종사는 이륙 전에 **체크리스트**를 한 줄씩 읽으며 확인합니다. 수천 번 비행한 기장도 기억에 의존하지 않습니다. 빠뜨리기 쉬운 항목이 있고, 한 번 빠뜨리면 큰 사고로 이어지기 때문입니다.

DBA의 일일 점검도 같습니다. "어제 백업이 성공했는지"를 한 번 빠뜨린 날 데이터 파일이 깨지면 복구할 수 없습니다. 그래서 항목을 표로 정하고, 같은 스크립트로 매일 같은 순서로 확인하며, 결과를 남겨 어제와 비교합니다.

## 개념 설명

### 점검 항목과 정상 기준

```mermaid
flowchart LR
  a["살아 있나<br/>인스턴스 · PDB · 리스너"] --> b["아픈 곳은<br/>경고 로그"]
  b --> c["공간은<br/>테이블스페이스 · FRA · 아카이브"]
  c --> d["지켜지나<br/>백업"]
  d --> e["막힌 곳은<br/>잠금 · 무효 객체 · 장시간 세션"]
```

점검은 "살아 있는가 → 아픈 곳이 있는가 → 공간이 충분한가 → 백업이 되었는가 → 막힌 곳이 있는가" 순서로 갑니다. 앞 단계가 실패하면 뒤 단계는 의미가 없으므로, 앞에서 문제가 나오면 바로 [장애 대응 사례집](./02-incident-cases)으로 넘어갑니다.

| # | 항목 | 확인하는 SQL · 명령 | 정상 기준(예) | 배운 곳 |
|---|---|---|---|---|
| 1 | 인스턴스 · DB 상태 | `V$INSTANCE.STATUS`, `V$DATABASE.OPEN_MODE` | `OPEN`, `READ WRITE`, `ARCHIVELOG` | [2-2](../part2-instance/02-startup-shutdown) |
| 2 | PDB 상태 | `V$PDBS.OPEN_MODE`, `RESTRICTED` | 업무 PDB 모두 `READ WRITE`, `RESTRICTED=NO` | [1-5](../part1-architecture/05-multitenant) |
| 3 | 리스너 | `lsnrctl status` | 업무 서비스가 `status READY` | [2-5](../part2-instance/05-listener-tns) |
| 4 | 경고 로그 오류 | `V$DIAG_ALERT_EXT`의 최근 24시간 `ORA-` | 새 오류 없음(알려진 메시지 제외) | [2-4](../part2-instance/04-alert-log-adr) |
| 5 | 테이블스페이스 사용률 | `CDB_TABLESPACE_USAGE_METRICS.USED_PERCENT` | 85% 미만(경고), 95% 미만(위험) | [3-3](../part3-storage/03-space-monitoring) |
| 6 | FRA 사용률 | `V$RECOVERY_FILE_DEST` | 사용률 − 회수 가능분이 80% 미만 | [3-6](../part3-storage/06-archivelog) |
| 7 | 아카이브 생성량 | `V$ARCHIVED_LOG` 일별 합계 | 평소 범위 안(급증하면 원인 확인) | [3-6](../part3-storage/06-archivelog) |
| 8 | 백업 성공 | `V$RMAN_BACKUP_JOB_DETAILS` | 최근 24시간 안에 `COMPLETED` | [7-2](../part7-backup/02-rman-backup) · [7-3](../part7-backup/03-retention-catalog) |
| 9 | 잠금 대기 | `V$SESSION.BLOCKING_SESSION` | 없음, 또는 60초 넘는 대기 없음 | [5-4](../part5-objects/04-locks) |
| 10 | 무효 객체 | `CDB_OBJECTS.STATUS='INVALID'` | 0건, 또는 어제와 같은 수 | [8-6](../part8-operation/06-patch-upgrade) |
| 11 | 장시간 세션 | `V$SESSION.LAST_CALL_ET`(ACTIVE) | 10분 넘는 세션 없음(알려진 배치 제외) | [8-1](../part8-operation/01-sessions-waits) |

여기에 OS 디스크 여유(`df -h`)와 실패한 스케줄러 잡([8-5](../part8-operation/05-scheduler))을 더하면 대부분의 운영 점검이 됩니다.

::: tip 사용률은 "최대 크기" 기준으로
`CDB_TABLESPACE_USAGE_METRICS.USED_PERCENT`는 자동 확장 최대 크기(`MAXSIZE`)까지 포함한 비율입니다. 지금 파일 크기 기준 사용률(`DBA_DATA_FILES` − `DBA_FREE_SPACE`)은 자동 확장 중이면 늘 높게 보이므로, 두 값을 구분해서 읽습니다. [3-3 공간 점검](../part3-storage/03-space-monitoring)에서 두 방법을 비교했습니다.
:::

## 실습

### 1단계. 점검 스크립트 만들기

확인할 것: 열 가지 DB 점검을 한 파일로 묶습니다.

아래 내용을 `daily_check.sql`로 저장합니다. 모든 문장이 `SELECT`입니다.

```sql
set lines 130 pages 100 tab off trimspool on feedback off
prompt == 1. 인스턴스 · DB
col instance_name for a10
select instance_name, status, database_status, to_char(startup_time,'YYYY-MM-DD HH24:MI') startup from v$instance;
select name, open_mode, log_mode, database_role from v$database;

prompt == 2. PDB
col name for a12
select con_id, name, open_mode, restricted from v$pdbs order by con_id;

prompt == 3. 최근 24시간 경고 로그 ORA- 오류
col t for a11
col msg for a100
select to_char(originating_timestamp,'MM-DD HH24:MI') t, substr(message_text,1,100) msg
  from v$diag_alert_ext
 where originating_timestamp > systimestamp - interval '1' day
   and message_text like '%ORA-%'
 order by originating_timestamp;

prompt == 4. 테이블스페이스 사용률(최대 크기 기준, 상위 10)
col pdb for a10
col tablespace_name for a12
select * from (
 select c.name pdb, m.tablespace_name, round(m.used_space*t.block_size/1024/1024) used_mb,
        round(m.tablespace_size*t.block_size/1024/1024) max_mb, round(m.used_percent,1) pct
   from cdb_tablespace_usage_metrics m
   join v$containers c on c.con_id = m.con_id
   join cdb_tablespaces t on t.con_id = m.con_id and t.tablespace_name = m.tablespace_name
  order by m.used_percent desc)
 where rownum <= 10;

prompt == 5. FRA 사용률
col fra for a30
select name fra, round(space_limit/1024/1024) limit_mb, round(space_used/1024/1024) used_mb,
       round(space_reclaimable/1024/1024) reclaim_mb,
       round(space_used/nullif(space_limit,0)*100,1) pct, number_of_files files
  from v$recovery_file_dest;

prompt == 6. 일별 아카이브 생성량(최근 7일)
select to_char(trunc(first_time),'YYYY-MM-DD') day, count(*) logs,
       round(sum(blocks*block_size)/1024/1024) mb
  from v$archived_log
 where first_time > sysdate - 7 and dest_id = 1
   and nvl(name,'-') not in (select member from v$logfile)
 group by trunc(first_time) order by 1;

prompt == 7. 최근 2일 RMAN 백업 결과
col input_type for a12
col status for a24
col took for a10
select session_key, input_type, status, to_char(start_time,'MM-DD HH24:MI') st,
       to_char(end_time,'MM-DD HH24:MI') en, time_taken_display took
  from v$rman_backup_job_details
 where start_time > sysdate - 2
 order by start_time;

prompt == 8. 잠금 대기 세션
col username for a10
col event for a30
select con_id, sid, serial#, username, event, blocking_session blocker, seconds_in_wait sec
  from v$session where blocking_session is not null;

prompt == 9. 무효 객체(오라클 기본 계정 제외)
col owner for a12
select c.name pdb, o.owner, o.object_type, count(*) cnt
  from cdb_objects o join v$containers c on c.con_id = o.con_id
 where o.status = 'INVALID' and o.oracle_maintained = 'N'
 group by c.name, o.owner, o.object_type order by 1, 2;

prompt == 10. 10분 넘게 실행 중인 사용자 세션
select con_id, sid, serial#, username, sql_id, last_call_et sec, event
  from v$session
 where type = 'USER' and status = 'ACTIVE' and last_call_et > 600;
prompt == 점검 끝
```

### 2단계. 컨테이너에서 실행하기

확인할 것: 스크립트와 리스너 점검을 한 번에 실행합니다.

Windows에서 컨테이너로 파일을 넣고 실행했습니다(`MSYS_NO_PATHCONV=1`은 Git Bash가 경로를 바꾸지 않게 하는 설정입니다).

```bash
$ docker exec -i oaw-db bash -c "cat > /tmp/daily_check.sql" < daily_check.sql
$ docker exec oaw-db bash -lc 'sqlplus -s -L / as sysdba @/tmp/daily_check.sql </dev/null; lsnrctl status | grep -E "Uptime|Service|status READY"'
```

### 3단계. 살아 있는가: 인스턴스 · PDB · 리스너

확인할 것: 1~3번 항목의 결과.

```text
== 1. 인스턴스 · DB

INSTANCE_N STATUS       DATABASE_STATUS   STARTUP
---------- ------------ ----------------- ----------------
FREE       OPEN         ACTIVE            2026-12-18 01:55

NAME      OPEN_MODE            LOG_MODE     DATABASE_ROLE
--------- -------------------- ------------ ----------------
FREE      READ WRITE           ARCHIVELOG   PRIMARY
== 2. PDB

    CON_ID NAME         OPEN_MODE  RES
---------- ------------ ---------- ---
         2 PDB$SEED     READ ONLY  NO
         3 FREEPDB1     READ WRITE NO
```

```text
Uptime                    0 days 0 hr. 29 min. 18 sec
Default Service           FREE
Services Summary...
Service "607eba1b6be10e8ae0636402000a9bd7" has 1 instance(s).
  Instance "FREE", status READY, has 1 handler(s) for this service...
Service "FREE" has 1 instance(s).
  Instance "FREE", status READY, has 1 handler(s) for this service...
Service "FREEXDB" has 1 instance(s).
  Instance "FREE", status READY, has 1 handler(s) for this service...
Service "freepdb1" has 1 instance(s).
  Instance "FREE", status READY, has 1 handler(s) for this service...
```

- 인스턴스 `OPEN`, DB `READ WRITE` · `ARCHIVELOG`, 업무 PDB `FREEPDB1`이 `READ WRITE` · `RESTRICTED=NO`, 리스너에 `freepdb1` 서비스가 `READY` → **정상**입니다.
- `STARTUP` 시각 01:55는 [7-7 컨트롤 파일 손실 실습](../part7-backup/07-control-redo-loss)에서 재기동한 시각입니다. 계획에 없던 재기동이 보이면 경고 로그에서 이유를 찾습니다.
- 리스너 `Uptime`이 짧으면 리스너가 최근에 다시 시작되었다는 뜻입니다. 실습 컨테이너는 이 점검 직전에 리스너가 재시작되어 있었습니다.

### 4단계. 아픈 곳은: 경고 로그

확인할 것: 최근 24시간의 `ORA-` 메시지. 실제 출력은 70줄이 넘어 대표 줄만 남기고 `...`로 줄였습니다.

```text
== 3. 최근 24시간 경고 로그 ORA- 오류

T           MSG
----------- ----------------------------------------------------------------------------------------------------
12-17 07:59 ORA-29701: unable to connect to Cluster Synchronization Service
12-17 07:59 Errors in file /opt/oracle/diag/rdbms/free/FREE/trace/FREE_vktm_59.trc  (incident=41) (PDBNAME=CDB$R
12-17 07:59 Errors in file /opt/oracle/diag/rdbms/free/FREE/trace/FREE_lgwr_91.trc  (incident=161) (PDBNAME=CDB$
...
12-17 08:06 Errors in file /opt/oracle/diag/rdbms/free/FREE/trace/FREE_ora_1396.trc:
            ORA-65054: Cannot open a pl
...
12-17 23:25 ORA-32771 signalled during: alter tablespace oaw_small add datafile '/opt/oracle/oradata/FREE/FREEPD
12-17 23:25 ORA-1549 signalled during: drop tablespace oaw_small...
12-17 23:26 KILL SESSION for sid=(48, 14756):
              Reason = alter system kill session
              Mode = KILL HARD SAFE -/-/-

12-17 23:26 ORA-00060: Deadlock detected. See Note 60.1 at My Oracle Support for Troubleshooting ORA-60 Errors.
...
12-18 01:53 Errors in file /opt/oracle/diag/rdbms/free/FREE/trace/FREE_mz00_650.trc:
            ORA-01110: data file 23: '/
...
12-18 01:56 ORA-00210: cannot open the specified control file
            ORA-00202: control file: '/opt/oracle/oradata/FREE

12-18 01:56 ORA-205 signalled during: ALTER DATABASE   MOUNT...
...
12-18 01:59 Errors in file /opt/oracle/diag/rdbms/free/FREE/trace/FREE_arc3_965.trc:
            ORA-00313: open failed for
```

이 실습 DB는 일부러 장애를 많이 일으킨 DB라서 오류가 많습니다. 줄마다 어디서 왔는지 따져 보면 경고 로그를 읽는 연습이 됩니다.

| 메시지 | 출처 | 판정 |
|---|---|---|
| `ORA-65054`(PDB를 열 수 없음) | [2-2 STARTUP RESTRICT 실습](../part2-instance/02-startup-shutdown) | 실습 · 사례집 2번 |
| `ORA-32771`, `ORA-1549` | [3-2 테이블스페이스 실습](../part3-storage/02-tablespace) | 실습(명령 오류) |
| `KILL SESSION`, `ORA-00060` | [5-4 잠금 실습](../part5-objects/04-locks) | 실습 · 사례집 4번 |
| `ORA-01110`(데이터 파일 23) | [7-4 데이터 파일 손실 실습](../part7-backup/04-complete-recovery) | 실습 · 사례집 5번 |
| `ORA-00210` · `ORA-00202` · `ORA-205` | [7-7 컨트롤 파일 손실 실습](../part7-backup/07-control-redo-loss) | 실습 · 사례집 6번 |
| `ORA-00313`(리두 멤버 열기 실패) | [7-7 리두 멤버 손실 실습](../part7-backup/07-control-redo-loss) | 실습 · 사례집 7번 |
| `Errors in file ... vktm · lgwr ... (incident=...)` | 시작할 때마다 반복. [2-4 ADR 실습](../part2-instance/04-alert-log-adr)에서 `ORA-00800 Set Priority Failed`(프로세스 우선순위 설정 실패) 사고 기록으로 확인 | 컨테이너가 프로세스 우선순위 변경을 허용하지 않아 생기는 것으로 보임 |
| `ORA-29701`(클러스터 동기화 서비스 연결 실패) | 인스턴스 시작 시 1회 | 클러스터를 쓰지 않는 단일 인스턴스에서 나타나는 것으로 보임. 확정하려면 MOS로 확인 |
| `ORA-279 signalled during: alter database recover ...` | 7-7 복구 중 | 복구가 다음 아카이브를 요청한 정보성 메시지 |

운영에서는 **"알려진 메시지 목록"** 을 만들어 두고 그 밖의 메시지만 봅니다. 예를 들어 이 컨테이너라면 아래처럼 반복되는 시작 메시지를 걸러 낼 수 있습니다(판정이 확실하지 않은 메시지는 거르지 말고 확인부터 합니다).

```sql
select to_char(originating_timestamp,'MM-DD HH24:MI') t, substr(message_text,1,100) msg
  from v$diag_alert_ext
 where originating_timestamp > systimestamp - interval '1' day
   and message_text like '%ORA-%'
   and message_text not like '%ORA-00800%'      -- 컨테이너 우선순위 설정 실패(알려진 메시지)
   and message_text not like '%_vktm_%'
   and message_text not like '%_lgwr_%(incident=%'
 order by originating_timestamp;
```

::: warning 거르는 목록은 좁게
알려진 메시지를 넓게 거르면(예: `not like '%Errors in file%'`) 진짜 장애도 함께 사라집니다. 정확한 오류 번호나 프로세스 이름처럼 좁은 조건으로 거르고, 목록은 정기적으로 다시 검토합니다.
:::

### 5단계. 공간은: 테이블스페이스 · FRA · 아카이브

확인할 것: 4~6번 항목.

```text
== 4. 테이블스페이스 사용률(최대 크기 기준, 상위 10)

PDB        TABLESPACE_N    USED_MB     MAX_MB        PCT
---------- ------------ ---------- ---------- ----------
FREEPDB1   OAW_DATA             30        500        6.1
CDB$ROOT   SYSTEM             1079     933902         .1
CDB$ROOT   SYSAUX              622     933502         .1
FREEPDB1   SYSAUX              411     933252          0
FREEPDB1   SYSTEM              293     933122          0
CDB$ROOT   USERS                 6     932829          0
FREEPDB1   UNDOTBS1             95   33554432          0
FREEPDB1   USERS                 0      32768          0
CDB$ROOT   UNDOTBS1             30   33554432          0
CDB$ROOT   TEMP                  0      32768          0
== 5. FRA 사용률

FRA                              LIMIT_MB    USED_MB RECLAIM_MB        PCT      FILES
------------------------------ ---------- ---------- ---------- ---------- ----------
/opt/oracle/oradata/fra              6144       1652       1104       26.9         33
== 6. 일별 아카이브 생성량(최근 7일)

DAY              LOGS         MB
---------- ---------- ----------
2026-12-17          4        255
2026-12-18         32    4194328
```

- **테이블스페이스**: 가장 높은 `OAW_DATA`가 6.1%(최대 500MB 중 30MB) → 정상입니다. SYSTEM · SYSAUX의 `MAX_MB`가 90만 MB가 넘는 것은 26ai의 기본 BIGFILE 형식과 자동 확장 최대치 때문입니다. 이 값은 **디스크 여유와 무관한 이론상 최대치**이므로, 자동 확장 테이블스페이스는 OS 디스크 여유(`df -h`)를 함께 봐야 합니다.
- **FRA**: 6,144MB 중 1,652MB(26.9%) 사용, 그중 1,104MB는 보관 정책상 지워도 되는(reclaimable) 파일 → 정상입니다.
- **아카이브**: 2026-12-18에 **4,194,328MB(약 4TB)** 가 생성되었다고 나옵니다. 이 컨테이너의 디스크 크기로는 불가능한 값입니다. 6단계에서 원인을 찾습니다.

### 6단계. 함정: 아카이브 생성량 4TB의 정체

확인할 것: 비정상 수치가 나오면 원본 행을 직접 봅니다.

`V$ARCHIVED_LOG`의 행을 하나씩 조회해 보니(일부만 옮김), 이름이 **온라인 리두 로그**(`redo01.log` 등)인 행이 섞여 있었고 그중 두 행의 `BLOCKS`가 4294967294였습니다.

```text
     RECID  SEQUENCE#    DEST_ID     BLOCKS BLOCK_SIZE DEL S STA NAME
---------- ---------- ---------- ---------- ---------- --- - --- ----------------------------------------------------------------------
...
        17         22          1 4294967294        512 NO  A NO  oracle/oradata/FREE/redo01.log
        18         22          1 4294967294        512 NO  A NO  racle/oradata/FREE/redo01b.log
        19         20          1          6        512 NO  A NO  oracle/oradata/FREE/redo02.log
...
```

[7-7 실습](../part7-backup/07-control-redo-loss)에서 컨트롤 파일을 백업에서 되살린 뒤 `RECOVER DATABASE`를 하면서, RMAN이 복구에 쓴 **온라인 리두 로그를 아카이브 목록에 등록**했습니다(그 실습 출력의 `archived log for thread 1 with sequence 22 is already on disk as file /opt/oracle/oradata/FREE/redo01.log` 줄). 그 행의 블록 수가 실제 크기가 아닌 큰 값으로 기록되어 합계가 부풀었습니다. 블록 수가 이렇게 기록되는 정확한 내부 이유는 이 출력만으로는 알 수 없습니다.

온라인 리두 멤버 이름을 가진 행을 빼도록 고친 조건(`nvl(name,'-') not in (select member from v$logfile)`)으로 다시 실행한 결과가 아래이고, 1단계 스크립트는 이미 고친 쿼리입니다.

```text
DAY              LOGS         MB
---------- ---------- ----------
2026-12-17          4        255
2026-12-18         26         24
```

`NVL`을 쓴 이유: 지워진 아카이브는 `NAME`이 NULL인데, `NULL NOT IN (...)`은 참이 아니어서 그 행까지 빠지기 때문입니다. 교훈은 두 가지입니다.

- **점검 스크립트도 틀릴 수 있습니다.** 말이 안 되는 숫자가 나오면 집계하지 말고 원본 행을 봅니다.
- RESETLOGS · 컨트롤 파일 복구 같은 큰 작업 뒤에는 점검 결과가 평소와 다르게 나올 수 있으므로 그날의 결과를 따로 메모해 둡니다.

### 7단계. 지켜지나 · 막힌 곳은: 백업 · 잠금 · 무효 객체 · 장시간 세션

확인할 것: 7~10번 항목.

```text
== 7. 최근 2일 RMAN 백업 결과

SESSION_KEY INPUT_TYPE   STATUS                   ST          EN          TOOK
----------- ------------ ------------------------ ----------- ----------- ----------
          2 DB FULL      COMPLETED                12-18 01:42 12-18 01:43 00:01:22
         16 DB FULL      COMPLETED                12-18 01:45 12-18 01:45 00:00:17
         32 DB FULL      COMPLETED                12-18 01:54 12-18 01:55 00:01:08
         43 DB FULL      COMPLETED                12-18 01:56 12-18 01:57 00:01:09
== 8. 잠금 대기 세션
== 9. 무효 객체(오라클 기본 계정 제외)
== 10. 10분 넘게 실행 중인 사용자 세션
== 점검 끝
```

- **백업**: 최근 백업이 모두 `COMPLETED` → 정상입니다. `STATUS`가 `FAILED`, `COMPLETED WITH ERRORS`, `RUNNING`(끝났어야 할 시각이 지났는데)이면 RMAN 로그를 봅니다. 16번은 [7-3 실습](../part7-backup/03-retention-catalog)의 PDB 백업인데 `INPUT_TYPE`이 `DB FULL`로 나왔습니다. 이 뷰만으로는 PDB 백업과 전체 백업이 구분되지 않을 수 있으므로, 대상까지 확인하려면 RMAN의 `LIST BACKUP SUMMARY`를 함께 봅니다.
- **잠금 · 무효 객체 · 장시간 세션**: 머리줄만 있고 결과가 없습니다(`feedback off`라 "no rows selected"도 찍히지 않음) → 정상입니다.

### 8단계. 결과를 남기기

확인할 것: 매일 결과를 날짜별 파일로 남겨 어제와 비교할 수 있게 합니다.

점검 결과는 남겨야 "어제와 무엇이 달라졌는지"를 볼 수 있습니다. SQL*Plus의 `SPOOL`로 날짜가 들어간 파일에 저장하는 예입니다.

```sql
column dt new_value dt noprint
select to_char(sysdate,'YYYYMMDD') dt from dual;
spool /home/oracle/check/daily_&dt..log
@/home/oracle/check/daily_check.sql
spool off
```

이 스크립트를 OS의 cron이나 [DBMS_SCHEDULER의 EXECUTABLE 잡](../part8-operation/05-scheduler)으로 매일 아침 돌리고, 사람은 결과 파일을 읽어 판정합니다. 결과 파일을 메일 · 메신저로 보낼 때는 서버 이름 · 경로 · 계정 같은 정보가 외부로 나가지 않게 주의합니다.

::: info 19c에서는
스크립트의 뷰는 모두 19c에도 있습니다. 19c 비CDB라면 `CDB_` 뷰 대신 `DBA_` 뷰를 쓰고 `V$CONTAINERS` 조인을 빼면 됩니다. 19c의 테이블스페이스는 기본이 SMALLFILE이라 `MAX_MB`가 파일 개수 × 최대 32GB(8KB 블록 기준) 정도로 26ai보다 훨씬 작게 나옵니다.
:::

## 자주 하는 오해

- **많이 하는 생각:** "경고 로그에 ORA-가 있으면 모두 장애다."
  **실제로는:** 이 실습 DB처럼 사용자의 명령 오류(`ORA-32771`), 정보성 메시지(`ORA-279`), 환경 때문에 반복되는 메시지(`ORA-00800`)가 섞여 있습니다. 출처를 따져 판정하고, 알려진 메시지는 좁은 조건으로 거릅니다.
- **많이 하는 생각:** "점검 스크립트가 낸 숫자는 정확하다."
  **실제로는:** 6단계처럼 복구 작업의 부작용으로 집계가 4TB로 부풀 수 있습니다. 말이 안 되는 숫자는 원본 행으로 확인합니다.
- **많이 하는 생각:** "테이블스페이스 사용률이 낮으면 공간 걱정은 없다."
  **실제로는:** 자동 확장 테이블스페이스의 사용률은 이론상 최대치 기준이라 낮게 나옵니다. 실제로는 디스크가 먼저 찰 수 있으므로 OS 디스크 여유를 함께 봅니다.
- **많이 하는 생각:** "백업 작업이 돌았으면 성공한 것이다."
  **실제로는:** `STATUS`가 `COMPLETED`인지, 대상이 맞는지, 그리고 주기적으로 `RESTORE ... VALIDATE`로 복원 가능한지까지 확인해야 합니다([7-3](../part7-backup/03-retention-catalog)).

## 직접 해 보기

### 문제 1. 스크립트 실행하기 ⭐

1단계의 `daily_check.sql`을 내 실습 컨테이너에서 실행하고, 11개 항목 각각을 "정상 / 확인 필요"로 판정해 표로 적으세요.

::: details 정답 보기
리스너는 `lsnrctl status`로 따로 봅니다. 판정은 개념 설명의 "정상 기준" 표를 씁니다. 경고 로그는 실습 이력에 따라 메시지가 다르므로, 4단계의 출처 표처럼 메시지마다 "어느 실습에서 났는지"를 적어 봅니다. 출처를 모르는 메시지가 "확인 필요"입니다.
:::

### 문제 2. 실패한 스케줄러 잡 항목 추가 ⭐⭐

점검 스크립트에 "최근 24시간 동안 실패한 스케줄러 잡" 항목을 11번으로 추가하세요.

::: details 정답 보기
```sql
prompt == 11. 최근 24시간 실패한 스케줄러 잡
col job_name for a24
select con_id, owner, job_name, status, error#, to_char(log_date,'MM-DD HH24:MI') t
  from cdb_scheduler_job_run_details
 where status <> 'SUCCEEDED'
   and log_date > systimestamp - interval '1' day
 order by log_date;
```
루트에서 `CDB_` 뷰를 쓰면 모든 PDB의 잡을 함께 봅니다([8-5](../part8-operation/05-scheduler)).
:::

### 문제 3. 지금 파일 크기 기준 사용률 ⭐⭐

자동 확장 중인 테이블스페이스는 "지금 파일 크기" 기준 사용률도 보고 싶습니다. FREEPDB1에서 테이블스페이스별 할당 크기 · 남은 크기 · 사용률을 구하세요.

::: details 정답 보기
```sql
alter session set container = FREEPDB1;
select df.tablespace_name,
       round(sum(df.bytes)/1024/1024) alloc_mb,
       round(nvl(fs.free,0)/1024/1024) free_mb,
       round((1 - nvl(fs.free,0)/sum(df.bytes))*100,1) pct
  from dba_data_files df
  left join (select tablespace_name, sum(bytes) free from dba_free_space group by tablespace_name) fs
    on fs.tablespace_name = df.tablespace_name
 group by df.tablespace_name, fs.free
 order by pct desc;
```
[3-3 실습](../part3-storage/03-space-monitoring)에서 같은 방식으로 OAW_DATA 50MB 중 28MB가 남았던 것을 봤습니다. 이 값이 높아도 `AUTOEXTENSIBLE=YES`이고 디스크가 넉넉하면 급하지 않습니다.
:::

### 문제 4. 어제와 비교하기 ⭐⭐⭐

무효 객체 수를 매일 기록하고, 어제보다 늘었을 때만 보이게 하려면 어떻게 할까요? 테이블과 SQL로 설계하세요.

::: details 정답 보기
```sql
-- 점검 이력 테이블(점검 전용 계정에 만듭니다)
create table chk_invalid (chk_date date, pdb varchar2(128), owner varchar2(128), cnt number);

-- 매일 기록
insert into chk_invalid
  select trunc(sysdate), c.name, o.owner, count(*)
    from cdb_objects o join v$containers c on c.con_id = o.con_id
   where o.status = 'INVALID' and o.oracle_maintained = 'N'
   group by c.name, o.owner;
commit;

-- 어제보다 늘어난 것만
select t.pdb, t.owner, nvl(y.cnt,0) yesterday, t.cnt today
  from chk_invalid t
  left join chk_invalid y
    on y.pdb = t.pdb and y.owner = t.owner and y.chk_date = trunc(sysdate) - 1
 where t.chk_date = trunc(sysdate) and t.cnt > nvl(y.cnt,0);
```
점검 스크립트 자체는 조회만 하도록 두고, 기록용 INSERT는 별도 스크립트(또는 스케줄러 잡)로 분리하는 편이 안전합니다.
:::

## 확인 퀴즈

1. 일일 점검을 "살아 있나 → 아픈 곳 → 공간 → 백업 → 막힌 곳" 순서로 하는 이유는 무엇인가요?
2. 최근 백업이 성공했는지 확인하는 동적 성능 뷰는 무엇인가요?
3. 이 레슨의 실습에서 아카이브 생성량이 약 4TB로 나온 원인은 무엇이었나요?
4. 자동 확장 테이블스페이스의 사용률이 6%로 나왔을 때 함께 확인해야 할 것은 무엇인가요?
5. 경고 로그의 알려진 메시지를 거를 때 주의할 점은 무엇인가요?

::: details 정답 보기
1. 앞 단계(인스턴스 · PDB가 살아 있는지)가 실패하면 뒤 단계 점검이 의미가 없고, 바로 장애 대응으로 넘어가야 하기 때문입니다.
2. `V$RMAN_BACKUP_JOB_DETAILS`입니다(`STATUS`가 `COMPLETED`인지 확인).
3. 컨트롤 파일 복구 뒤 `RECOVER DATABASE`가 온라인 리두 로그를 아카이브 목록에 등록했고, 그 행의 블록 수가 비정상적으로 큰 값이었기 때문입니다. 온라인 리두 멤버 이름을 가진 행을 빼서 고쳤습니다.
4. OS 디스크 여유(`df -h`)입니다. 사용률은 이론상 최대 크기 기준이라 디스크가 먼저 찰 수 있습니다.
5. 오류 번호 · 프로세스 이름처럼 좁은 조건으로 거르고, 판정이 확실하지 않은 메시지는 거르지 않습니다. 넓게 거르면 진짜 장애도 사라집니다.
:::

## 정리

- 일일 점검은 인스턴스 · PDB · 리스너 → 경고 로그 → 테이블스페이스 · FRA · 아카이브 → 백업 → 잠금 · 무효 객체 · 장시간 세션 순서로 합니다.
- 항목마다 정상 기준을 정해 두고, 조회만 하는 스크립트 하나로 매일 같은 순서로 확인합니다.
- 경고 로그는 메시지마다 출처를 따지고, 알려진 메시지는 좁은 조건으로만 거릅니다.
- 말이 안 되는 숫자가 나오면 원본 행을 봅니다. 이 실습에서는 복구 부작용으로 아카이브 4TB가 나왔습니다.
- 결과는 날짜별로 남겨 어제와 비교합니다.

## 다음 단계

점검에서 문제가 나왔다면 정해진 순서로 원인을 좁혀야 합니다. [장애 대응 사례집](./02-incident-cases)으로 넘어갑니다.
