---
title: '초기화 파라미터: SPFILE과 PFILE'
---

# 초기화 파라미터: SPFILE과 PFILE

<LessonMeta level="초급" :minutes="40" prev="NOMOUNT · MOUNT · OPEN 단계와 네 가지 종료 모드를 실습했습니다." />

## 이번에 배울 것

- 초기화 파라미터가 무엇이고 어디에 저장되는지
- SPFILE(서버 파라미터 파일)과 PFILE(텍스트 파라미터 파일)의 차이
- 인스턴스가 파라미터 파일을 찾는 순서: `spfileSID.ora` → `spfile.ora` → `initSID.ora`
- `ALTER SYSTEM SET ... SCOPE=MEMORY | SPFILE | BOTH`
- 동적 파라미터(IMMEDIATE · DEFERRED)와 정적 파라미터
- `ALTER SESSION`으로 내 세션만 바꾸기
- `V$PARAMETER` · `V$SYSTEM_PARAMETER` · `V$SPPARAMETER`의 차이
- `CREATE PFILE FROM SPFILE`로 백업하고, 잘못 바꿔 DB가 안 뜰 때 되살리기
- `ALTER SYSTEM RESET`과 바꿀 수 없는 파라미터

## 먼저 알아 둘 것

- 인스턴스는 NOMOUNT 단계에서 파라미터 파일을 읽어 SGA를 잡고 프로세스를 띄웁니다([STARTUP과 SHUTDOWN 단계](./02-startup-shutdown)).
- 실습 DB는 SPFILE `$ORACLE_HOME/dbs/spfileFREE.ora`로 시작했습니다([인스턴스와 데이터베이스](../part1-architecture/01-instance-database)).
- 이 레슨의 실습은 파라미터를 실제로 바꿉니다. 실습 컨테이너에서만 합니다.

## 비유로 이해하기

파라미터는 **가게 운영 지침**입니다.

- **PFILE**은 **종이에 쓴 지침서**입니다. 누구나 펜(텍스트 편집기)으로 고칠 수 있지만, 가게 안에서 "오늘부터 영업시간 변경"이라고 말해도 종이에는 자동으로 적히지 않습니다. 다음 날 출근한 직원은 옛 지침을 읽습니다.
- **SPFILE**은 **매장 관리 시스템에 저장된 지침**입니다. 사람이 직접 열어 고치지 않고(바이너리 파일), 매장 안에서 "변경"이라고 입력하면(`ALTER SYSTEM`) 시스템에 바로 저장되어 다음 날에도 유지됩니다.
- **SCOPE**는 변경을 **오늘만**(MEMORY) 적용할지, **내일부터**(SPFILE) 적용할지, **오늘부터 계속**(BOTH) 적용할지 고르는 것입니다.
- 어떤 지침(정적 파라미터, 예: 매장 크기)은 영업 중에 바꿀 수 없고, 내일 아침 다시 열 때(재시작)만 바뀝니다.

## 개념 설명

### SPFILE과 PFILE

| 항목 | SPFILE(Server Parameter File) | PFILE(Parameter File, init.ora) |
|---|---|---|
| 형식 | 바이너리(직접 편집 금지) | 텍스트 |
| 파일 이름(기본) | `spfile<SID>.ora` | `init<SID>.ora` |
| 위치(기본) | `$ORACLE_HOME/dbs` | `$ORACLE_HOME/dbs` |
| 고치는 방법 | `ALTER SYSTEM SET ... SCOPE=SPFILE/BOTH` | 텍스트 편집기로 고친 뒤 재시작 |
| `ALTER SYSTEM` 변경이 파일에 남나 | 남음 | 남지 않음(메모리만) |
| 기본 SCOPE | BOTH | MEMORY |
| RMAN 자동 백업 | 가능(컨트롤 파일 자동 백업과 함께) | 불가 |
| 권장 | **운영 기본** | 백업 · 비상 복구용 |

SPFILE은 바이너리라 `cat`으로 보면 일부 깨진 문자가 섞입니다. **텍스트 편집기로 SPFILE을 고치면 파일이 망가질 수 있으므로** 절대 하지 않습니다. 내용을 보거나 고치고 싶으면 PFILE로 뽑아서 봅니다.

### 파라미터 파일을 찾는 순서

`STARTUP`에 `PFILE=`을 주지 않으면, 인스턴스는 `$ORACLE_HOME/dbs`(윈도우는 `%ORACLE_HOME%\database`)에서 다음 순서로 찾아 **처음 발견한 것**을 씁니다.

```mermaid
flowchart TD
  st["STARTUP (PFILE 지정 없음)"] --> a{"spfile#lt;SID#gt;.ora<br/>있나?"}
  a -->|"있음"| use1["이 SPFILE 사용"]
  a -->|"없음"| b{"spfile.ora<br/>있나?"}
  b -->|"있음"| use2["이 SPFILE 사용"]
  b -->|"없음"| c{"init#lt;SID#gt;.ora<br/>있나?"}
  c -->|"있음"| use3["이 PFILE 사용"]
  c -->|"없음"| err["시작 실패<br/>ORA-01078 · LRM-00109"]
```

| 순서 | 파일 | 실습 DB에서 |
|---|---|---|
| 1 | `spfileFREE.ora` | **있음**(볼륨으로 가는 링크) → 이것을 씀 |
| 2 | `spfile.ora` | 없음 |
| 3 | `initFREE.ora` | 없음 |

수료 평가 필기에 매우 자주 나오는 순서입니다. **spfileSID → spfile → initSID**로 외웁니다. 실습 DB의 `$ORACLE_HOME/dbs`에 있는 `init.ora`는 오라클이 넣어 둔 예제 파일(2015년 날짜)이라 이 순서에 해당하지 않습니다([실습 환경 만들기](../part0-start/02-lab-setup)의 `ls` 출력).

특정 PFILE로 시작하려면 경로를 줍니다.

```sql
startup pfile='/tmp/initFREE_bak.ora'
```

### SCOPE

`ALTER SYSTEM SET 파라미터=값 SCOPE=...`에서 SCOPE는 변경을 어디에 반영할지 정합니다.

| SCOPE | 지금 실행 중인 인스턴스(메모리) | SPFILE(다음 시작부터) | 쓰는 때 |
|---|---|---|---|
| **MEMORY** | 바뀜 | 안 바뀜 | 잠깐 시험해 볼 때. 재시작하면 원래대로 |
| **SPFILE** | 안 바뀜 | 바뀜 | 정적 파라미터를 바꿀 때(재시작 필요), 다음 시작부터 적용하고 싶을 때 |
| **BOTH** | 바뀜 | 바뀜 | 동적 파라미터를 영구히 바꿀 때. SPFILE로 시작했다면 **기본값** |

- PFILE로 시작한 인스턴스에서 `SCOPE=SPFILE`이나 `BOTH`를 쓰면 바꿀 SPFILE이 없으므로 오류가 납니다. PFILE로 시작했다면 기본 SCOPE는 MEMORY입니다.
- 변경에 설명을 남기려면 `COMMENT='...'`를 붙입니다. 이 설명은 SPFILE에 함께 저장됩니다. 문법 순서는 `값` 다음, `SCOPE` 앞입니다(실습 6단계에서 순서를 틀린 실제 오류를 봅니다).

### 동적 파라미터와 정적 파라미터

| 종류 | `V$PARAMETER.ISSYS_MODIFIABLE` | `ALTER SYSTEM`으로 | 적용 시점 | 예 |
|---|---|---|---|---|
| 동적(즉시) | `IMMEDIATE` | SCOPE 무엇이든 가능 | 바로 모든 세션 | `OPEN_CURSORS`, `SGA_TARGET`, `UNDO_RETENTION` |
| 동적(지연) | `DEFERRED` | `SCOPE=... DEFERRED` 키워드와 함께 | **새로 접속하는 세션부터** | `SORT_AREA_SIZE` |
| **정적** | `FALSE` | **`SCOPE=SPFILE`만** 가능 | **재시작 후** | `PROCESSES`, `DB_BLOCK_SIZE`, `LOG_BUFFER`, `CONTROL_FILES`, `SGA_MAX_SIZE` |

정적 파라미터를 `SCOPE=MEMORY`나 `BOTH`로 바꾸려 하면 `ORA-02095: specified initialization parameter cannot be modified`가 납니다. 실습 DB에서 세어 본 결과는 다음과 같습니다(이 레슨을 쓰면서 추가로 조회).

```sql
select issys_modifiable, count(*) from v$parameter group by issys_modifiable;
```

```text
ISSYS_MOD   COUNT(*)
--------- ----------
FALSE            135
IMMEDIATE        418
DEFERRED          12

3 rows selected.
```

대부분은 즉시 바꿀 수 있고, 135개는 재시작이 필요합니다. 대표 파라미터를 몇 개 보면 이렇습니다.

```sql
col name for a28
select name, issys_modifiable, isses_modifiable from v$parameter
 where name in ('sga_max_size','log_buffer','db_cache_size','shared_pool_size','sort_area_size','audit_trail','control_files','db_files') order by 1;
```

```text
NAME                         ISSYS_MOD ISSES
---------------------------- --------- -----
audit_trail                  FALSE     FALSE
control_files                FALSE     FALSE
db_cache_size                IMMEDIATE FALSE
db_files                     FALSE     FALSE
log_buffer                   FALSE     FALSE
sga_max_size                 FALSE     FALSE
shared_pool_size             IMMEDIATE FALSE
sort_area_size               DEFERRED  TRUE
```

`ISSES_MODIFIABLE`이 `TRUE`인 파라미터는 `ALTER SESSION`으로 **내 세션에서만** 바꿀 수 있습니다(예: `NLS_DATE_FORMAT`, `SORT_AREA_SIZE`).

### 파라미터를 보는 세 가지 뷰

| 뷰 | 보여 주는 값 |
|---|---|
| `V$PARAMETER` | **현재 세션**에 적용 중인 값(`ALTER SESSION` 반영). `SHOW PARAMETER`가 이 뷰를 봅니다 |
| `V$SYSTEM_PARAMETER` | **인스턴스 전체**에 적용 중인 값 |
| `V$SPPARAMETER` | **SPFILE에 적힌** 값. `ISSPECIFIED`가 `TRUE`면 SPFILE에 명시된 것 |

`SCOPE=MEMORY`로 바꾼 직후에는 `V$PARAMETER`와 `V$SPPARAMETER`의 값이 다릅니다. 이 차이를 보면 "재시작하면 값이 돌아갈 파라미터"를 찾을 수 있습니다(실습 7단계).

### PDB에서 바꾸는 파라미터

CDB에서 일부 파라미터는 PDB마다 다르게 둘 수 있습니다. `V$PARAMETER.ISPDB_MODIFIABLE`이 `TRUE`인 파라미터는 PDB에 들어가 `ALTER SYSTEM SET`으로 바꾸면 그 PDB에만 적용됩니다. `PROCESSES`, `SGA_TARGET`처럼 인스턴스 전체에 관한 것은 루트에서만 바꿉니다.

## 실습

### 1단계. 지금 값 보기

**무엇을 확인하나:** `SHOW PARAMETER`의 출력

```sql
show parameter open_cursors
```

```text
NAME                                 TYPE        VALUE
------------------------------------ ----------- ------------------------------
open_cursors                         integer     300
```

`OPEN_CURSORS`는 세션 하나가 동시에 열 수 있는 커서(실행 중인 SQL의 작업 공간) 수의 상한입니다. 애플리케이션이 커서를 닫지 않으면 `ORA-01000: maximum open cursors exceeded`가 나고, 그때 이 값을 봅니다.

### 2단계. 메모리에만 바꾸기

**무엇을 확인하나:** `SCOPE=MEMORY`는 바로 적용됨

```sql
alter system set open_cursors=400 scope=memory;
show parameter open_cursors
```

```text
System altered.


NAME                                 TYPE        VALUE
------------------------------------ ----------- ------------------------------
open_cursors                         integer     400
```

바로 400이 되었습니다. 하지만 SPFILE에는 적히지 않았으므로 재시작하면 원래 값으로 돌아갑니다(7단계에서 확인).

### 3단계. 정적 파라미터를 바꾸려고 하면

**무엇을 확인하나:** `PROCESSES`는 `SCOPE=BOTH`로 바꿀 수 없음

```sql
alter system set processes=250 scope=both;
```

```text
alter system set processes=250 scope=both
*
ERROR at line 1:
ORA-02097: parameter cannot be modified because specified value is invalid
ORA-02095: specified initialization parameter cannot be modified
Help: https://docs.oracle.com/error-help/db/ora-02097/
```

`PROCESSES`(인스턴스에 동시에 뜰 수 있는 OS 프로세스 수의 상한)는 SGA 크기 계산에 쓰이는 정적 파라미터라, 실행 중에는 바꿀 수 없습니다. 바꾸려면 `scope=spfile`로 SPFILE에만 넣고 재시작해야 합니다. 이 실습에서는 `scope=spfile`로 바꾸지 않았습니다.

### 4단계. 이름 일부로 검색하기

**무엇을 확인하나:** `SHOW PARAMETER`는 부분 일치로 찾음

```sql
show parameter processes
```

```text
NAME                                 TYPE        VALUE
------------------------------------ ----------- ------------------------------
aq_tm_processes                      integer     1
db_writer_processes                  integer     1
gcs_server_processes                 integer     0
global_txn_processes                 integer     1
job_queue_processes                  integer     1
log_archive_max_processes            integer     4
processes                            integer     200
```

`processes`가 이름에 들어간 파라미터가 모두 나옵니다. `PROCESSES`는 200 그대로입니다. Part 1-3에서 본 `DB_WRITER_PROCESSES`(1)도 여기 있습니다. `JOB_QUEUE_PROCESSES`가 1인 것은 Free 버전 이미지의 설정입니다.

### 5단계. 파라미터의 성격 한 번에 보기

**무엇을 확인하나:** 기본값 여부, 세션 · 시스템 변경 가능 여부

```sql
col name for a24
col value for a10
col display_value for a12
select name, display_value, isdefault, isses_modifiable ses, issys_modifiable sys_mod
  from v$parameter
 where name in ('open_cursors','processes','sga_target','nls_date_format','undo_retention','db_block_size');
```

```text
NAME                     DISPLAY_VALU ISDEFAULT SES   SYS_MOD
------------------------ ------------ --------- ----- ---------
processes                200          FALSE     FALSE IMMEDIATE
nls_date_format          DD-MON-RR    TRUE      TRUE  FALSE
sga_target               1536M        FALSE     FALSE IMMEDIATE
db_block_size            8192         FALSE     FALSE FALSE
undo_retention           900          TRUE      FALSE IMMEDIATE
open_cursors             400          FALSE     FALSE IMMEDIATE
```

- `ISDEFAULT`가 `FALSE`면 파라미터 파일에 값을 명시한 것입니다. `UNDO_RETENTION` 900, `NLS_DATE_FORMAT`은 기본값입니다.
- `NLS_DATE_FORMAT`은 `SES`가 `TRUE`라 세션에서 바꿀 수 있지만, `SYS_MOD`가 `FALSE`라 `ALTER SYSTEM`으로는 바꿀 수 없습니다(정적).
- `DB_BLOCK_SIZE`는 둘 다 `FALSE`입니다.

::: warning 이 출력의 `processes` 줄
이 출력에서 `PROCESSES`의 `SYS_MOD`가 `IMMEDIATE`로 나왔습니다. 그런데 바로 앞 3단계에서는 `SCOPE=BOTH` 변경이 `ORA-02095`로 거부되었습니다. 26ai에서 이 열의 값이 왜 이렇게 나오는지는 확인하지 못했습니다. **실제로 바꿀 수 있는지는 오류 결과(3단계)를 믿고, 수료 평가에서는 `PROCESSES`를 정적 파라미터로 답합니다.** 19c 문서에서도 `PROCESSES`는 정적(Modifiable: No) 파라미터입니다.
:::

### 6단계. COMMENT를 붙이다 문법을 틀리면

**무엇을 확인하나:** `COMMENT`의 위치

```sql
alter system set open_cursors=400 scope=both comment='lab';
```

```text
alter system set open_cursors=400 scope=both comment='lab'
                                             *
ERROR at line 1:
ORA-00922: missing or invalid option
Help: https://docs.oracle.com/error-help/db/ora-00922/
```

`*`가 `comment` 앞을 가리킵니다. `COMMENT`는 `SCOPE`보다 **앞에** 와야 합니다. 올바른 문법은 다음과 같습니다(이 위키에서는 실행하지 않았습니다).

```sql
alter system set open_cursors=400 comment='lab' scope=both;
```

이 문장이 실패했으므로 SPFILE은 바뀌지 않았습니다. 다음 단계에서 확인합니다.

### 7단계. 메모리 값과 SPFILE 값 비교

**무엇을 확인하나:** `SCOPE=MEMORY`로 바꾼 값은 SPFILE에 없음

```sql
col name for a24
col value for a10
select name, value, isspecified from v$spparameter where name='open_cursors';
```

```text
NAME                     VALUE      ISSPEC
------------------------ ---------- ------
open_cursors             300        TRUE
```

메모리(`V$PARAMETER`)는 400인데 SPFILE(`V$SPPARAMETER`)은 300입니다. 이 상태로 재시작하면 300으로 돌아갑니다. 운영에서 "어제 바꾼 값이 재시작 뒤 사라졌다"는 사고는 대부분 이 차이 때문입니다.

### 8단계. 내 세션에서만 바꾸기

**무엇을 확인하나:** `ALTER SESSION`

```sql
alter session set nls_date_format='YYYY-MM-DD HH24:MI:SS';
select sysdate from dual;
```

```text
Session altered.


SYSDATE
-------------------
2026-12-17 08:06:36

1 row selected.
```

이 세션에서만 날짜가 `YYYY-MM-DD HH24:MI:SS` 형식으로 나옵니다. 다른 세션과 인스턴스 설정에는 영향이 없고, 로그아웃하면 사라집니다.

### 9단계. 바꾸기 전에 PFILE로 백업하기

**무엇을 확인하나:** SPFILE의 내용을 텍스트로 뽑아 두기

```sql
create pfile='/tmp/initFREE_bak.ora' from spfile;
```

```text
File created.
```

```bash
$ cat /tmp/initFREE_bak.ora
```

```text
FREE.__data_transfer_cache_size=0
FREE.__datamemory_area_size=0
FREE.__db_cache_size=1056964608
FREE.__inmemory_ext_roarea=0
FREE.__inmemory_ext_rwarea=0
FREE.__java_pool_size=0
FREE.__large_pool_size=16777216
FREE.__oracle_base='/opt/oracle'#ORACLE_BASE set from environment
FREE.__pga_aggregate_target=536870912
FREE.__sga_target=1610612736
FREE.__shared_io_pool_size=83886080
FREE.__shared_pool_size=419430400
FREE.__streams_pool_size=0
FREE.__unified_pga_pool_size=0
*._enable_memory_protection_keys=FALSE
FREE._instance_recovery_bloom_filter_size=1048576
*.common_user_prefix=''
*.compatible='23.6.0'
*.control_files='/opt/oracle/oradata/FREE/control01.ctl','/opt/oracle/oradata/FREE/control02.ctl'
*.control_management_pack_access='DIAGNOSTIC+TUNING'
*.cpu_count='2'
*.db_block_size=8192
*.db_name='FREE'
*.diagnostic_dest='/opt/oracle'
*.dispatchers='(PROTOCOL=TCP) (SERVICE=FREEXDB)'
*.enable_pluggable_database=true
*.fast_start_parallel_rollback='FALSE'
*.job_queue_processes=1
*.local_listener=''
*.nls_language='AMERICAN'
*.nls_territory='AMERICA'
*.open_cursors=300
*.pga_aggregate_target=512m
*.processes=200
*.remote_login_passwordfile='EXCLUSIVE'
*.sga_target=1536m
*.timezone_version_upgrade_online=FALSE
*.undo_tablespace='UNDOTBS1'
```

이 파일에서 읽을 수 있는 것이 많습니다.

- `*.`은 모든 인스턴스에 적용, `FREE.`은 인스턴스 `FREE`에만 적용된다는 뜻입니다(RAC에서 인스턴스별로 다른 값을 줄 때 씀).
- `__`(밑줄 두 개)로 시작하는 줄은 ASMM이 마지막으로 정한 구성 요소 크기를 오라클이 스스로 기록해 둔 것입니다. 다음 시작 때 이 크기로 출발합니다.
- `_`(밑줄 하나)로 시작하는 것은 숨은 파라미터입니다. 지원 조직의 안내 없이 바꾸지 않습니다.
- `*.common_user_prefix=''` — Part 1-5에서 본 실습 이미지의 특이 설정이 여기 있습니다.
- `*.control_files=...` — MOUNT 단계에서 읽을 컨트롤 파일 위치입니다.
- `*.open_cursors=300` — 2단계에서 메모리에만 400으로 바꿨으므로 파일에는 300 그대로입니다.
- `*.control_management_pack_access='DIAGNOSTIC+TUNING'` — 이 값은 진단 · 튜닝 팩 기능을 켜는 설정입니다. 실제 사용 가능 여부는 라이선스에 달려 있습니다(Part 8-3).

### 10단계. SPFILE에서 파라미터 지우기

**무엇을 확인하나:** `ALTER SYSTEM RESET`

```sql
alter system reset open_cursors scope=spfile;
```

```text
System altered.
```

`RESET`은 SPFILE에서 그 파라미터 줄을 **지웁니다.** 다음 시작부터는 기본값이 적용됩니다. 실습 DB를 여러 번 재시작한 뒤 이 레슨을 쓰면서 다시 확인해 보니 실제로 기본값이 적용되어 있었습니다.

```sql
select value, isdefault from v$parameter where name='open_cursors';
select name, value, isspecified from v$spparameter where name='open_cursors';
```

```text
VALUE
--------------------------------------------------------------------------------
ISDEFAULT
---------
50
TRUE

NAME                     VALUE      ISSPEC
------------------------ ---------- ------
open_cursors                        FALSE
```

`OPEN_CURSORS`가 기본값 50이고(`ISDEFAULT` TRUE), SPFILE에는 더 이상 명시되어 있지 않습니다(`ISSPECIFIED` FALSE). 두 출력은 열 설정이 달라 모양이 다릅니다. 실습 DB를 이전 상태(300)로 되돌리려면 `alter system set open_cursors=300 scope=both;`를 실행합니다.

### 11단계. 바꿀 수 없는 파라미터

**무엇을 확인하나:** `DB_BLOCK_SIZE`는 SPFILE에도 넣을 수 없음

```sql
alter system set db_block_size=16384 scope=spfile;
```

```text
alter system set db_block_size=16384 scope=spfile
*
ERROR at line 1:
ORA-32017: failure in updating SPFILE
ORA-32016: parameter "db_block_size" cannot be updated in SPFILE
Help: https://docs.oracle.com/error-help/db/ora-32017/
```

정적 파라미터는 보통 `SCOPE=SPFILE`로 바꿀 수 있지만, `DB_BLOCK_SIZE`는 DB를 만들 때 정해져 데이터 파일 구조에 새겨지므로 SPFILE에도 넣을 수 없습니다([설치와 DB 생성](./01-install-dbca)).

### 12단계. 잘못 바꿔서 DB가 안 뜰 때

**무엇을 확인하나:** PFILE 백업으로 되살리는 절차

정적 파라미터를 `SCOPE=SPFILE`로 잘못 넣으면(예: `SGA_TARGET`을 Free 한도보다 크게, `CONTROL_FILES` 경로 오타) 다음 `STARTUP`에서 인스턴스가 뜨지 않을 수 있습니다.

::: danger 파라미터 복구 절차 (실습 컨테이너에서만)
아래 절차는 이 위키에서 실제로 DB를 망가뜨려 실행해 보지 않았습니다. 명령의 순서를 익히는 용도입니다.

1. 확인: 경고 로그(Part 2-4)에서 시작 실패 원인이 된 파라미터를 찾습니다.
2. 백업 사용: 9단계에서 만든 PFILE 사본으로 시작합니다.
   ```sql
   startup pfile='/tmp/initFREE_bak.ora'
   ```
3. SPFILE 다시 만들기: 정상 값으로 SPFILE을 덮어씁니다.
   ```sql
   create spfile from pfile='/tmp/initFREE_bak.ora';
   ```
4. 재시작 · 확인: `shutdown immediate` → `startup` → `show parameter spfile`로 SPFILE로 시작했는지 확인합니다.

PFILE 사본이 없다면, 인스턴스가 떠 있는 동안 `create pfile='...' from memory;`로 현재 메모리 값을 뽑아 둘 수 있습니다(11g부터). 그래서 **파라미터를 바꾸기 전에는 언제나 `CREATE PFILE FROM SPFILE`부터** 합니다.
:::

::: info 19c에서는
SPFILE · PFILE 탐색 순서, SCOPE, 동적 · 정적 구분, `CREATE PFILE/SPFILE` 문법은 19c와 같습니다. 파라미터 개수와 일부 기본값(예: `OPEN_CURSORS` 기본 50)은 버전 문서에서 확인합니다.
:::

## 자주 하는 오해

- **많이 하는 생각:** "`ALTER SYSTEM SET`을 하면 영구히 바뀐다."
  **실제로는:** SPFILE로 시작했고 SCOPE를 생략(기본 BOTH)하거나 `BOTH` · `SPFILE`을 줬을 때만 영구적입니다. `SCOPE=MEMORY`는 재시작하면 사라집니다(실습 7단계).
- **많이 하는 생각:** "SPFILE은 텍스트 편집기로 고쳐도 된다."
  **실제로는:** 바이너리 파일이라 손으로 고치면 망가질 수 있습니다. `ALTER SYSTEM`으로 고치거나, PFILE로 뽑아 고친 뒤 `CREATE SPFILE FROM PFILE`로 다시 만듭니다.
- **많이 하는 생각:** "PFILE과 SPFILE이 둘 다 있으면 PFILE을 먼저 읽는다."
  **실제로는:** `spfileSID.ora` → `spfile.ora` → `initSID.ora` 순서라 SPFILE이 먼저입니다. PFILE을 쓰려면 `STARTUP PFILE=`로 지정합니다.
- **많이 하는 생각:** "정적 파라미터는 절대 바꿀 수 없다."
  **실제로는:** 대부분은 `SCOPE=SPFILE`로 바꾸고 재시작하면 됩니다. `DB_BLOCK_SIZE`처럼 DB 생성 후 아예 못 바꾸는 것은 일부입니다.
- **많이 하는 생각:** "`SHOW PARAMETER`는 SPFILE 값을 보여 준다."
  **실제로는:** 현재 세션의 값(`V$PARAMETER`)을 보여 줍니다. SPFILE 값은 `V$SPPARAMETER`로 봅니다.

## 직접 해 보기

### 문제 1. 탐색 순서 ⭐

`ORACLE_SID=ORCL`인 리눅스 서버의 `$ORACLE_HOME/dbs`에 `initORCL.ora`와 `spfile.ora`가 있습니다. `STARTUP`만 치면 어느 파일을 쓰나요?

::: details 정답 보기
`spfile.ora`입니다. `spfileORCL.ora`가 없으므로 두 번째 순서인 `spfile.ora`를 씁니다. `initORCL.ora`는 세 번째라 쓰지 않습니다.
:::

### 문제 2. SCOPE 고르기 ⭐

다음 상황에서 알맞은 SCOPE는 무엇인가요?

1. `OPEN_CURSORS`를 지금 당장, 그리고 앞으로 계속 500으로
2. `PROCESSES`를 300으로(다음 점검 때 재시작 예정)
3. `UNDO_RETENTION`을 오늘 밤 배치 동안만 1800으로

::: details 정답 보기
1. `SCOPE=BOTH`(SPFILE로 시작했다면 생략해도 BOTH)
2. `SCOPE=SPFILE` — 정적 파라미터라 재시작 후 적용
3. `SCOPE=MEMORY` — 재시작하면 원래대로. 다만 재시작 없이 내일 돌려놓으려면 내일 다시 원래 값으로 바꿔야 합니다.
:::

### 문제 3. 재시작하면 바뀔 파라미터 찾기 ⭐⭐

메모리 값과 SPFILE 값이 다른 파라미터를 모두 찾는 SQL을 씁니다. (`V$SYSTEM_PARAMETER`와 `V$SPPARAMETER`를 이름으로 조인합니다)

::: details 정답 보기
```sql
select p.name, p.value mem_value, s.value spfile_value
  from v$system_parameter p join v$spparameter s on p.name = s.name
 where s.isspecified = 'TRUE'
   and nvl(p.value,'-') <> nvl(s.value,'-');
```

2단계 직후에 실행했다면 `open_cursors`가 400 / 300으로 나왔을 것입니다. 값 표기 방식(예: `1536M`과 `1610612736`)이 달라 같은 값이 다르게 보이는 줄도 있을 수 있으니 눈으로 확인합니다. 이 SQL은 이 위키에서 실행하지 않았습니다.
:::

### 문제 4. 안전하게 정적 파라미터 바꾸기 ⭐⭐

`PROCESSES`를 300으로 바꾸는 전체 절차를 확인 → 백업 → 실행 → 확인 순서로 씁니다. (실습 컨테이너에서 해 봐도 되지만, Free의 메모리 한도 안에서 하고 끝난 뒤 200으로 되돌립니다)

::: details 정답 보기
```sql
show parameter processes
create pfile='/tmp/init_before_processes.ora' from spfile;
alter system set processes=300 scope=spfile;
select name, value from v$spparameter where name='processes';
shutdown immediate
startup
show parameter processes
show pdbs
```

되돌릴 때는 `alter system set processes=200 scope=spfile;` 후 재시작합니다. 시작이 실패하면 `startup pfile='/tmp/init_before_processes.ora'`로 올린 뒤 `create spfile from pfile=...`. 이 절차는 이 위키에서 실행하지 않았습니다.
:::

### 문제 5. PFILE 읽기 ⭐⭐⭐

9단계의 PFILE을 보고 답합니다.

1. 컨트롤 파일은 몇 개이며 어디에 있나요?
2. 이 DB의 언두 테이블스페이스 이름은 무엇인가요?
3. `FREE.__shared_pool_size=419430400`은 몇 MB이며, 누가 기록한 값인가요?

::: details 정답 보기
1. 2개, `/opt/oracle/oradata/FREE/control01.ctl`과 `control02.ctl`입니다.
2. `UNDOTBS1`입니다(`*.undo_tablespace`).
3. 419430400 ÷ 1024 ÷ 1024 = 400MB입니다. 밑줄 두 개로 시작하므로 ASMM이 정한 크기를 오라클이 스스로 기록한 값입니다. Part 1-2에서 조회한 공유 풀 384MB와 다른 것은 기록 시점이 달라서입니다.
:::

## 확인 퀴즈

1. 인스턴스가 파라미터 파일을 찾는 순서를 쓰세요.
2. `SCOPE=MEMORY`, `SCOPE=SPFILE`, `SCOPE=BOTH`의 차이는 무엇인가요?
3. 정적 파라미터를 `SCOPE=BOTH`로 바꾸면 어떤 오류가 나며, 어떻게 바꿔야 하나요?
4. SPFILE의 현재 내용을 텍스트로 백업하는 명령은 무엇인가요?
5. `V$PARAMETER`와 `V$SPPARAMETER`는 각각 무엇을 보여 주나요?

::: details 정답 보기
1. `spfile<SID>.ora` → `spfile.ora` → `init<SID>.ora`입니다(`$ORACLE_HOME/dbs`).
2. MEMORY는 실행 중인 인스턴스에만, SPFILE은 SPFILE에만(다음 시작부터), BOTH는 둘 다 반영합니다.
3. `ORA-02095`(26ai에서는 `ORA-02097`과 함께)가 나며, `SCOPE=SPFILE`로 바꾼 뒤 재시작합니다.
4. `CREATE PFILE='경로' FROM SPFILE;`입니다.
5. `V$PARAMETER`는 현재 세션에 적용 중인 값, `V$SPPARAMETER`는 SPFILE에 적힌 값입니다.
:::

## 정리

- 초기화 파라미터는 SPFILE(바이너리, `ALTER SYSTEM`으로 관리, 운영 기본) 또는 PFILE(텍스트)에 저장되고, NOMOUNT 단계에서 읽힙니다.
- 탐색 순서는 `spfileSID.ora` → `spfile.ora` → `initSID.ora`이며, `STARTUP PFILE=`로 직접 지정할 수 있습니다.
- `SCOPE`는 MEMORY(지금만) · SPFILE(다음 시작부터) · BOTH(둘 다)이며, 정적 파라미터는 SPFILE만 가능하고 재시작이 필요합니다(`ORA-02095`).
- 메모리 값(`V$PARAMETER`)과 SPFILE 값(`V$SPPARAMETER`)이 다르면 재시작 때 값이 바뀝니다.
- 바꾸기 전에는 `CREATE PFILE FROM SPFILE`로 백업하고, 시작이 안 되면 그 PFILE로 올려 SPFILE을 다시 만듭니다.
- `DB_BLOCK_SIZE`처럼 SPFILE에도 넣을 수 없는 파라미터가 있습니다(`ORA-32016`).

## 다음 단계

파라미터를 바꾼 기록, 시작 · 종료 기록, 오류는 모두 한곳에 남습니다. [경고 로그와 ADR](./04-alert-log-adr)로 넘어갑니다.
