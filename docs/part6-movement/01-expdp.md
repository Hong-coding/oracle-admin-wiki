---
title: 'Data Pump로 내보내기: expdp'
---

# Data Pump로 내보내기: expdp

<LessonMeta level="중급" :minutes="45" prev="잠금 대기와 읽기 일관성, ORA-01555의 원인을 배웠습니다." />

## 이번에 배울 것

- Data Pump가 무엇이고, 구형 `exp`/`imp`와 무엇이 다른지
- **디렉터리 객체**(directory object): DB가 OS 폴더를 가리키는 이름
- `expdp`의 내보내기 모드(FULL · SCHEMAS · TABLES · TABLESPACES)
- 스키마 전체 내보내기와 출력 읽기
- `QUERY`로 일부 행만, `CONTENT=METADATA_ONLY`로 구조만 내보내기
- `ESTIMATE_ONLY`로 크기만 미리 보기(그리고 ORA-39201)
- 덤프 파일을 다룰 때의 보안 · 라이선스 주의점

## 먼저 알아 둘 것

- **스키마**는 사용자 한 명이 가진 객체(테이블 · 인덱스 · 뷰 등)의 묶음입니다. 이 레슨은 `SHOP` 스키마(`CUSTOMERS` 1,000행, `ORDERS` 200,000행)를 내보냅니다.
- 명령은 컨테이너 안에서 `oracle` 사용자로 실행합니다. `docker exec -it oaw-db bash`로 들어갑니다.
- 내보내기를 실행하는 계정은 `SYSTEM`입니다. 다른 스키마를 내보내려면 `DATAPUMP_EXP_FULL_DATABASE` 롤이 필요한데, `SYSTEM`은 이미 가지고 있습니다.
- **논리 백업**(logical backup)은 테이블 · 행 같은 "논리적 내용"을 꺼내 두는 백업, **물리 백업**(physical backup)은 데이터 파일 자체를 복사하는 백업입니다. Data Pump는 논리 백업, Part 7의 RMAN은 물리 백업입니다.

## 비유로 이해하기

이사를 생각해 봅니다. 집(데이터베이스)을 통째로 옮기는 방법도 있지만(물리 백업, RMAN), 보통은 **짐을 상자에 싸서**(덤프 파일) 옮깁니다. 상자에는 "거실 책장(테이블 정의)", "책 200권(행 데이터)", "책장 조립 설명서(인덱스 · 제약 조건)"가 함께 들어갑니다. 상자만 있으면 새 집이 구조가 달라도(다른 DB, 다른 버전, 다른 OS) 짐을 풀 수 있습니다.

단, 이삿짐 센터(Data Pump)는 **우리 집 창고(DB 서버의 폴더)** 에만 상자를 쌓아 둡니다. 내 차(클라이언트 PC)에 실어 주지는 않습니다. 어느 창고에 쌓을지는 미리 정해 둔 창고 이름표(디렉터리 객체)로 지정합니다.

## 개념 설명

### Data Pump의 구조

```mermaid
flowchart LR
  cli["expdp 클라이언트<br/>명령 전달만"] -->|"접속"| db["DB 서버"]
  db --> master["마스터 테이블<br/>SYS_EXPORT_SCHEMA_01"]
  db --> worker["워커 프로세스<br/>실제 읽기 · 쓰기"]
  worker --> dir["디렉터리 객체 DP_DIR"]
  dir --> file["OS 폴더의 덤프 파일<br/>shop_01.dmp"]
```

`expdp`는 명령을 전달하는 **클라이언트**일 뿐이고, 실제 작업은 **DB 서버 안의 프로세스**가 합니다. 서버는 작업 진행 상황을 **마스터 테이블**(작업을 실행한 사용자의 스키마에 작업 이름으로 만들어지는 테이블)에 기록하고, 워커 프로세스가 데이터를 읽어 디렉터리 객체가 가리키는 폴더에 덤프 파일을 씁니다. 그래서 덤프 파일은 언제나 **DB 서버 쪽**에 생깁니다.

### 구형 exp/imp와 Data Pump

| 구분 | 구형 `exp` / `imp` | Data Pump `expdp` / `impdp` |
|---|---|---|
| 실행 위치 | 클라이언트가 데이터를 받아 파일로 씀 | 서버 프로세스가 직접 씀 |
| 파일 위치 | 클라이언트의 아무 경로 | **디렉터리 객체**가 가리키는 서버 폴더 |
| 파일 호환 | `exp` 파일은 `imp`로만 | `expdp` 파일은 `impdp`로만(서로 호환 안 됨) |
| 작업 제어 | 중간에 멈추면 처음부터 | `ATTACH`로 붙어서 멈춤 · 재시작 · 상태 확인 |
| 이름 바꾸기 | `FROMUSER`/`TOUSER` 정도 | `REMAP_SCHEMA` · `REMAP_TABLESPACE` · `REMAP_TABLE` 등 |
| 지원 상태 | `exp`는 10g 이후 지원 중단(desupport). `imp`는 옛 덤프를 읽는 용도로 남아 있음 | 현재 표준 |

시험에서 자주 나오는 핵심은 두 가지입니다. **덤프 파일은 서버에 생긴다**, 그리고 **`exp` 파일을 `impdp`로 읽을 수 없다**(반대도 마찬가지)입니다.

::: info 19c에서는
디렉터리 객체를 만들고 권한을 주는 방법, `expdp`/`impdp`의 파라미터는 19c와 26ai가 같습니다. 멀티테넌트에서 **PDB마다 디렉터리 객체가 따로** 있고, PDB 서비스로 접속해야 그 PDB의 스키마가 보이는 것도 같습니다. 이 레슨의 명령은 19c에서도 그대로 쓸 수 있습니다.
:::

### 디렉터리 객체

**디렉터리 객체**는 "이 이름은 서버의 이 폴더"라는 별명입니다. Data Pump · 외부 테이블 · `UTL_FILE`이 모두 이것으로 파일 위치를 지정합니다. 객체이므로 권한(`READ`, `WRITE`)으로 누가 그 폴더를 쓸 수 있는지 통제합니다.

| 항목 | 설명 |
|---|---|
| 만들기 | `CREATE [OR REPLACE] DIRECTORY 이름 AS '/서버/경로'` (`CREATE ANY DIRECTORY` 권한 필요) |
| 권한 | `GRANT READ, WRITE ON DIRECTORY 이름 TO 사용자` |
| 확인 | `DBA_DIRECTORIES` (`DIRECTORY_NAME`, `DIRECTORY_PATH`) |
| 주의 | DB는 **폴더가 실제로 있는지 검사하지 않습니다.** OS 폴더는 따로 만들고, `oracle` OS 사용자가 쓸 수 있어야 합니다 |
| 기본값 | 설치 시 `DATA_PUMP_DIR`이 만들어집니다. PDB에서는 GUID가 붙은 폴더를 가리킵니다 |

### 내보내기 모드

| 모드 | 파라미터 | 내보내는 것 | 필요한 권한 |
|---|---|---|---|
| 전체 | `FULL=Y` | DB 전체(사용자 · 롤 · 모든 스키마) | `DATAPUMP_EXP_FULL_DATABASE` |
| 스키마 | `SCHEMAS=SHOP` | 그 스키마의 모든 객체와 사용자 정의 · 권한 | 자기 스키마는 기본, 남의 것은 위 롤 |
| 테이블 | `TABLES=SHOP.CUSTOMERS` | 지정한 테이블과 그 인덱스 · 제약 조건 · 통계 | 자기 테이블은 기본 |
| 테이블스페이스 | `TABLESPACES=OAW_DATA` | 그 테이블스페이스에 있는 테이블 | 위 롤 |

아무 모드도 지정하지 않으면 **접속한 사용자의 스키마**를 내보냅니다.

### 자주 쓰는 파라미터

| 파라미터 | 뜻 | 예 |
|---|---|---|
| `DIRECTORY` | 덤프 · 로그를 쓸 디렉터리 객체 | `DIRECTORY=DP_DIR` |
| `DUMPFILE` | 덤프 파일 이름. `%U`는 01, 02 … 일련번호 | `DUMPFILE=shop_%U.dmp` |
| `LOGFILE` / `NOLOGFILE` | 작업 로그 파일 이름 / 로그 안 남김 | `LOGFILE=shop_exp.log` |
| `CONTENT` | `ALL`(기본) · `METADATA_ONLY`(구조만) · `DATA_ONLY`(행만) | `CONTENT=METADATA_ONLY` |
| `QUERY` | 테이블별 `WHERE` 조건 | `QUERY=SHOP.CUSTOMERS:"WHERE grade='GOLD'"` |
| `EXCLUDE` / `INCLUDE` | 객체 종류로 빼기 / 넣기 | `EXCLUDE=STATISTICS` |
| `ESTIMATE_ONLY` | 파일을 만들지 않고 크기만 추정 | `ESTIMATE_ONLY=YES` |
| `FILESIZE` | 덤프 파일 하나의 최대 크기(넘으면 `%U`로 다음 파일) | `FILESIZE=2G` |
| `FLASHBACK_TIME` / `FLASHBACK_SCN` | 그 시점 기준으로 일관된 데이터 내보내기 | `FLASHBACK_TIME=SYSTIMESTAMP` |
| `PARFILE` | 파라미터를 파일에서 읽기 | `PARFILE=exp_shop.par` |
| `VERSION` | 더 낮은 버전 DB가 읽을 수 있게 내보내기 | `VERSION=19` |

::: tip 일관성 있는 덤프
기본 `expdp`는 테이블마다 내보내는 시점이 조금씩 다릅니다. 주문과 주문 상세처럼 서로 맞아야 하는 테이블이 있다면 `FLASHBACK_TIME=SYSTIMESTAMP`를 붙여 **한 시점의 모습**으로 내보냅니다. 이 기능은 UNDO 데이터를 쓰므로(Part 5 읽기 일관성) 작업이 길면 ORA-01555가 날 수 있습니다.
:::

## 실습

이 레슨의 출력은 `oaw-db` 컨테이너에서 2026-12-17에 실제로 실행한 결과입니다. 시각 · 경과 시간 · 파일 크기는 실행할 때마다 다릅니다.

### 1. 디렉터리 객체 만들기

**확인할 것:** 디렉터리 객체가 OS 폴더를 가리키는지.

먼저 OS 폴더를 만듭니다. 디렉터리 객체는 폴더를 만들어 주지 않습니다.

```bash
$ mkdir -p /opt/oracle/oradata/dpump
```

SYSDBA로 접속해 PDB로 들어간 뒤 디렉터리 객체를 만들고 `SYSTEM`에게 권한을 줍니다.

```sql
ALTER SESSION SET CONTAINER = FREEPDB1;
CREATE OR REPLACE DIRECTORY dp_dir AS '/opt/oracle/oradata/dpump';
GRANT READ, WRITE ON DIRECTORY dp_dir TO system;

COL directory_name FOR a20
COL directory_path FOR a40
SELECT directory_name, directory_path
FROM   dba_directories
WHERE  directory_name IN ('DP_DIR', 'DATA_PUMP_DIR');
```

```text
Session altered.

Directory created.

Grant succeeded.

DIRECTORY_NAME       DIRECTORY_PATH
-------------------- ----------------------------------------
DATA_PUMP_DIR        /opt/oracle/admin/FREE/dpdump/607EBA1B6B
                     E10E8AE0636402000A9BD7

DP_DIR               /opt/oracle/oradata/dpump

2 rows selected.
```

- `DATA_PUMP_DIR`은 설치 때 만들어진 기본 디렉터리입니다. PDB에서는 경로 끝에 **PDB의 GUID**(`607EBA1B…`)가 붙어 PDB마다 폴더가 나뉩니다.
- 실습에서는 찾기 쉬운 경로를 쓰려고 `DP_DIR`을 새로 만들었습니다.

### 2. 스키마 전체 내보내기

**확인할 것:** 어떤 객체 종류가 처리되고, 행이 몇 개 내보내졌는지.

```bash
$ expdp system/Oaw_Lab_2026@//localhost:1521/FREEPDB1 schemas=SHOP directory=DP_DIR dumpfile=shop_%U.dmp logfile=shop_exp.log
```

```text
Export: Release 23.26.4.0.0 - Production on Thu Dec 17 23:28:07 2026
Version 23.26.4.0.0

Copyright (c) 1982, 2026, Oracle and/or its affiliates.  All rights reserved.

Connected to: Oracle AI Database 26ai Free Release 23.26.4.0.0 - Develop, Learn, and Run for Free
Starting "SYSTEM"."SYS_EXPORT_SCHEMA_01":  system/********@//localhost:1521/FREEPDB1 schemas=SHOP directory=DP_DIR dumpfile=shop_%U.dmp logfile=shop_exp.log
Processing object type SCHEMA_EXPORT/TABLE/TABLE_DATA
Processing object type SCHEMA_EXPORT/TABLE/INDEX/STATISTICS/INDEX_STATISTICS
Processing object type SCHEMA_EXPORT/TABLE/STATISTICS/TABLE_STATISTICS
Processing object type SCHEMA_EXPORT/USER
Processing object type SCHEMA_EXPORT/SYSTEM_GRANT
Processing object type SCHEMA_EXPORT/DEFAULT_ROLE
Processing object type SCHEMA_EXPORT/TABLESPACE_QUOTA
Processing object type SCHEMA_EXPORT/PRE_SCHEMA/PROCACT_SCHEMA/LOGREP
Processing object type SCHEMA_EXPORT/TABLE/TABLE
Processing object type SCHEMA_EXPORT/TABLE/GRANT/OWNER_GRANT/OBJECT_GRANT
Processing object type SCHEMA_EXPORT/TABLE/INDEX/INDEX
Processing object type SCHEMA_EXPORT/TABLE/CONSTRAINT/CONSTRAINT
Processing object type SCHEMA_EXPORT/TABLE/CONSTRAINT/REF_CONSTRAINT
. . exported "SHOP"."ORDERS"                               5.9 MB  200000 rows
. . exported "SHOP"."CUSTOMERS"                           36.5 KB    1000 rows
Master table "SYSTEM"."SYS_EXPORT_SCHEMA_01" successfully loaded/unloaded
******************************************************************************
Dump file set for SYSTEM.SYS_EXPORT_SCHEMA_01 is:
  /opt/oracle/oradata/dpump/shop_01.dmp
Job "SYSTEM"."SYS_EXPORT_SCHEMA_01" successfully completed at Thu Dec 17 23:29:57 2026 elapsed 0 00:01:43
```

출력을 위에서부터 읽어 봅니다.

| 줄 | 뜻 |
|---|---|
| `Starting "SYSTEM"."SYS_EXPORT_SCHEMA_01"` | 작업 이름. `SYSTEM` 스키마에 같은 이름의 마스터 테이블이 생깁니다. 암호는 `********`로 가려집니다 |
| `Processing object type SCHEMA_EXPORT/USER` | 사용자 `SHOP`의 생성 문장도 들어갑니다. 그래서 들여올 때 사용자가 자동으로 만들어집니다 |
| `.../SYSTEM_GRANT`, `TABLESPACE_QUOTA` | 시스템 권한과 할당량도 함께 갑니다 |
| `. . exported "SHOP"."ORDERS" 5.9 MB 200000 rows` | 실제로 내보낸 행 수. 원본 `COUNT(*)`와 맞는지 확인하는 줄입니다 |
| `Dump file set ... is:` | 만들어진 덤프 파일 목록 |
| `successfully completed` | 오류 없이 끝남. 오류가 있으면 `completed with N error(s)`가 나옵니다 |

파일이 실제로 생겼는지 확인합니다.

```bash
$ ls -l /opt/oracle/oradata/dpump
```

```text
total 6532
-rw-r----- 1 oracle oinstall 6680576 Dec 17 23:29 shop_01.dmp
-rw-r--r-- 1 oracle oinstall    1721 Dec 17 23:29 shop_exp.log
```

덤프 파일(약 6.4MB)과 로그 파일이 서버 폴더에 생겼습니다. 덤프 파일은 `oracle` 사용자만 읽을 수 있는 권한(`-rw-r-----`)으로 만들어졌습니다.

::: warning 명령줄의 암호
실습에서는 편의상 `system/Oaw_Lab_2026@...`처럼 암호를 명령줄에 썼습니다. 운영 서버에서는 같은 서버의 다른 사용자가 `ps` 명령으로 암호를 볼 수 있고, 셸 히스토리에도 남습니다. 운영에서는 `expdp system@//host:1521/서비스`처럼 암호를 빼고 실행해 **프롬프트에서 입력**하거나, 접속 정보를 지갑(wallet)에 두는 방법을 씁니다.
:::

### 3. 테이블 하나의 일부 행만 내보내기

**확인할 것:** `QUERY`로 조건에 맞는 행만 내보내지는지.

`GRADE='GOLD'`인 고객만 내보냅니다. 셸에서 작은따옴표 · 큰따옴표를 함께 써야 해서 따옴표가 복잡합니다.

```bash
$ expdp system/Oaw_Lab_2026@//localhost:1521/FREEPDB1 tables=SHOP.CUSTOMERS directory=DP_DIR dumpfile=cust_gold.dmp logfile=cust_gold.log query='SHOP.CUSTOMERS:"WHERE grade='"'"'GOLD'"'"'"'
```

출력의 마지막 부분만 옮깁니다(앞부분은 2단계와 같은 머리말이라 줄였습니다).

```text
...
Master table "SYSTEM"."SYS_EXPORT_TABLE_01" successfully loaded/unloaded
******************************************************************************
Dump file set for SYSTEM.SYS_EXPORT_TABLE_01 is:
  /opt/oracle/oradata/dpump/cust_gold.dmp
Job "SYSTEM"."SYS_EXPORT_TABLE_01" successfully completed at Thu Dec 17 23:31:09 2026 elapsed 0 00:01:00
```

작업 이름이 `SYS_EXPORT_TABLE_01`로 바뀐 것은 테이블 모드이기 때문입니다.

셸 따옴표가 헷갈린다면 **파라미터 파일**을 씁니다. 아래는 같은 작업을 파라미터 파일로 쓴 예입니다(실습에서는 위의 명령줄 방식으로 실행했습니다).

```text
# cust_gold.par  (예시, 실행하지 않음)
tables=SHOP.CUSTOMERS
directory=DP_DIR
dumpfile=cust_gold.dmp
logfile=cust_gold.log
query=SHOP.CUSTOMERS:"WHERE grade='GOLD'"
```

```bash
$ expdp system@//localhost:1521/FREEPDB1 parfile=cust_gold.par
```

### 4. 구조만 내보내기

**확인할 것:** `CONTENT=METADATA_ONLY`로 행 없이 DDL만 담긴 덤프를 만드는지.

```bash
$ expdp system/Oaw_Lab_2026@//localhost:1521/FREEPDB1 schemas=SHOP directory=DP_DIR dumpfile=shop_meta.dmp content=METADATA_ONLY logfile=shop_meta.log
```

마지막 줄만 옮깁니다.

```text
...
  /opt/oracle/oradata/dpump/shop_meta.dmp
Job "SYSTEM"."SYS_EXPORT_SCHEMA_01" successfully completed at Thu Dec 17 23:32:03 2026 elapsed 0 00:00:46
```

이 덤프에는 `exported ... rows` 줄이 없습니다. 테이블 구조 · 인덱스 · 제약 조건 · 권한만 있고 행은 없습니다. 다음 레슨에서 이 파일로 **DDL 스크립트를 뽑아** 봅니다.

### 5. 크기만 미리 보기: ESTIMATE_ONLY와 ORA-39201

**확인할 것:** `ESTIMATE_ONLY`에 덤프 파일을 함께 주면 어떻게 되는지.

큰 스키마를 내보내기 전에 디스크가 충분한지 알고 싶을 때 `ESTIMATE_ONLY=YES`를 씁니다. 실습에서는 일부러 `DUMPFILE`도 함께 줬습니다.

```bash
$ expdp system/Oaw_Lab_2026@//localhost:1521/FREEPDB1 schemas=SHOP directory=DP_DIR dumpfile=shop_est.dmp estimate_only=yes nologfile=yes
```

오류 줄만 옮깁니다.

```text
ORA-39201: Dump files are not supported for estimate only jobs.
```

크기만 추정하는 작업은 파일을 만들지 않으므로 `DUMPFILE`을 주면 오류입니다. 올바른 형태는 `DUMPFILE`을 빼는 것입니다. 아래 명령은 이번 실습에서 실행하지 않았으므로 출력은 싣지 않습니다.

```bash
$ expdp system@//localhost:1521/FREEPDB1 schemas=SHOP directory=DP_DIR estimate_only=yes nologfile=yes
```

실행하면 테이블별 추정 크기와 `Total estimation using BLOCKS method:` 줄로 합계가 나옵니다. 기본 추정 방법은 블록 수 기준(`ESTIMATE=BLOCKS`)이고, `ESTIMATE=STATISTICS`를 주면 통계 정보로 추정합니다.

### 6. 작업 상태 보기와 중단 · 재시작

**확인할 것:** 긴 작업을 어디서 지켜보고, 어떻게 멈추는지.

이번 실습의 작업은 금방 끝나서 실행하지 않았습니다. 아래는 형식만 보여 주는 예시입니다.

```sql
-- 예시(실행하지 않음): 지금 돌고 있는 Data Pump 작업
SELECT owner_name, job_name, operation, job_mode, state
FROM   dba_datapump_jobs;
```

```bash
$ expdp system@//localhost:1521/FREEPDB1 attach=SYS_EXPORT_SCHEMA_01
```

`ATTACH`로 붙으면 `Export>` 프롬프트가 나오고 `STATUS`(진행률), `STOP_JOB`(멈춤, 나중에 재시작 가능), `START_JOB`(재시작), `KILL_JOB`(취소, 마스터 테이블 삭제)을 입력할 수 있습니다. 실행 중인 화면에서 `Ctrl+C`를 눌러도 같은 프롬프트로 들어갑니다. `Ctrl+C`는 **작업을 멈추지 않고** 대화형 모드로 바꿀 뿐입니다.

::: warning 라이선스
`PARALLEL`을 2 이상으로 주는 병렬 Data Pump, `COMPRESSION=ALL`(데이터까지 압축), `ENCRYPTION`(덤프 파일 암호화)은 에디션이나 별도 옵션(Enterprise Edition, Advanced Compression, Advanced Security 등)이 필요한 것으로 알려져 있습니다. 메타데이터만 압축하는 기본값(`COMPRESSION=METADATA_ONLY`)은 별도 옵션이 필요 없습니다. 운영에서 쓰기 전에 **담당 부서 · 라이선스 계약을 확인**하세요.
:::

::: danger 덤프 파일은 데이터 그 자체입니다
덤프 파일에는 테이블의 모든 행과 **사용자 암호의 해시 값**까지 들어 있습니다(다음 레슨의 `SQLFILE` 출력에서 확인합니다). 운영 덤프를 개발 서버로 옮길 때는 개인정보를 마스킹(`REMAP_DATA`나 적재 후 갱신)하고, 파일 권한을 좁히고, 다 쓴 덤프는 지웁니다. 회사 규정상 반출 승인이 필요한지도 확인합니다.
:::

## 자주 하는 오해

- **많이 하는 생각:** "내 PC에서 `expdp`를 실행하면 덤프 파일이 내 PC에 생긴다."
  **실제로는:** 덤프 파일은 디렉터리 객체가 가리키는 **DB 서버의 폴더**에 생깁니다. 클라이언트는 명령만 전달합니다.
- **많이 하는 생각:** "디렉터리 객체를 만들면 폴더도 생긴다."
  **실제로는:** DB는 경로가 있는지 검사하지 않습니다. 폴더가 없으면 `expdp` 실행 때 ORA-39002 · ORA-39070 같은 오류로 실패합니다.
- **많이 하는 생각:** "`exp`로 받은 파일을 `impdp`로 넣으면 된다."
  **실제로는:** 형식이 달라 서로 읽을 수 없습니다. 옛 `exp` 파일은 `imp`로 읽습니다.
- **많이 하는 생각:** "Data Pump 덤프가 있으면 RMAN 백업은 없어도 된다."
  **실제로는:** 덤프는 **내보낸 순간**의 모습만 담습니다. 그 뒤의 변경은 되살릴 수 없고(아카이브 로그를 적용할 수 없음), 데이터 파일 손실 복구에도 쓸 수 없습니다. Data Pump는 물리 백업을 **보완**하는 수단입니다.
- **많이 하는 생각:** "`Ctrl+C`를 누르면 작업이 취소된다."
  **실제로는:** 대화형 모드로 바뀔 뿐 작업은 서버에서 계속 돕니다. 취소하려면 `KILL_JOB`을 입력합니다.

## 직접 해 보기

### 문제 1. 디렉터리 객체 확인 ⭐

`FREEPDB1`에 있는 모든 디렉터리 객체의 이름과 경로를 조회하는 SQL을 씁니다.

::: details 정답 보기
```sql
ALTER SESSION SET CONTAINER = FREEPDB1;
SELECT directory_name, directory_path FROM dba_directories ORDER BY 1;
```
CDB 루트에서 조회하면 루트의 디렉터리 객체가 나옵니다. PDB의 디렉터리 객체는 PDB로 들어가서 봅니다.
:::

### 문제 2. 테이블 두 개만 ⭐

`SHOP.CUSTOMERS`와 `SHOP.ORDERS` 두 테이블만 `shop_tabs.dmp`로 내보내는 명령을 씁니다.

::: details 정답 보기
```bash
$ expdp system@//localhost:1521/FREEPDB1 tables=SHOP.CUSTOMERS,SHOP.ORDERS directory=DP_DIR dumpfile=shop_tabs.dmp logfile=shop_tabs.log
```
테이블 모드는 사용자 생성 문장(`SCHEMA_EXPORT/USER`)을 담지 않습니다. 들여올 곳에 사용자가 미리 있어야 합니다.
:::

### 문제 3. 통계 빼고 내보내기 ⭐⭐

`SHOP` 스키마를 내보내되 옵티마이저 통계는 빼고 싶습니다. 어떤 파라미터를 쓰나요? 왜 통계를 빼기도 하나요?

::: details 정답 보기
`EXCLUDE=STATISTICS`를 씁니다. 들여온 뒤 대상 DB에서 통계를 새로 수집하는 편이 대상 환경에 맞고, 통계 처리 시간도 줄어듭니다.
:::

### 문제 4. 한 시점으로 일관되게 ⭐⭐

`CUSTOMERS`와 `ORDERS`를 같은 시점의 모습으로 내보내야 합니다. 어떤 파라미터를 추가하고, 그 파라미터는 무엇에 기대어 동작하나요?

::: details 정답 보기
`FLASHBACK_TIME=SYSTIMESTAMP`(또는 `FLASHBACK_SCN=값`)를 추가합니다. UNDO 데이터로 그 시점의 행을 다시 만들어 읽으므로, 작업이 길고 UNDO 보존 시간이 짧으면 ORA-01555가 날 수 있습니다.
:::

### 문제 5. 오류 읽기 ⭐⭐⭐

동료가 아래 명령을 실행했더니 ORA-39201이 났습니다. 원인과 고친 명령을 씁니다.

```bash
$ expdp system@//localhost:1521/FREEPDB1 full=y directory=DP_DIR dumpfile=full.dmp estimate_only=y
```

::: details 정답 보기
`ESTIMATE_ONLY=Y`는 파일을 만들지 않는 작업이라 `DUMPFILE`을 함께 줄 수 없습니다.

```bash
$ expdp system@//localhost:1521/FREEPDB1 full=y directory=DP_DIR estimate_only=y nologfile=y
```
:::

## 확인 퀴즈

1. Data Pump의 덤프 파일은 어디에 만들어지나요? 위치는 무엇으로 지정하나요?
2. 구형 `exp`와 Data Pump `expdp`의 차이를 두 가지 말해 보세요.
3. `CONTENT=METADATA_ONLY`로 내보낸 덤프에는 무엇이 들어 있나요?
4. 스키마 모드로 내보낸 덤프를 들여오면 사용자가 자동으로 만들어지는 이유는 무엇인가요?
5. Data Pump 덤프가 RMAN 백업을 대신할 수 없는 이유는 무엇인가요?

::: details 정답 보기
1. **DB 서버**의 폴더에 만들어지며, **디렉터리 객체**(`DIRECTORY=`)로 지정합니다.
2. 예: `expdp`는 서버 프로세스가 파일을 직접 쓰고 `exp`는 클라이언트가 씁니다. `expdp`는 `ATTACH`로 멈춤 · 재시작이 됩니다. 두 형식은 서로 호환되지 않습니다. `REMAP_*` 계열 기능이 풍부합니다.
3. 테이블 · 인덱스 · 제약 조건 · 권한 같은 **객체 정의(DDL)** 만 있고 행 데이터는 없습니다.
4. 스키마 모드 덤프에는 `SCHEMA_EXPORT/USER` 객체, 즉 사용자 생성 문장과 권한 · 할당량이 함께 들어 있기 때문입니다(권한이 있는 계정으로 내보낸 경우).
5. 덤프는 내보낸 순간의 논리적 모습만 담아서, 그 뒤의 변경을 아카이브 로그로 이어 붙여 복구할 수 없고 데이터 파일 손실 복구에도 쓸 수 없기 때문입니다.
:::

## 정리

- Data Pump는 서버에서 실행되는 논리 백업 · 이동 도구이고, 덤프 파일은 **디렉터리 객체**가 가리키는 서버 폴더에 생깁니다.
- 디렉터리 객체는 OS 폴더를 대신 만들어 주지 않으며, `READ` · `WRITE` 권한으로 사용을 통제합니다.
- 모드는 FULL · SCHEMAS · TABLES · TABLESPACES이고, `QUERY` · `CONTENT` · `EXCLUDE`로 범위를 좁힙니다.
- 출력의 `exported ... rows` 줄로 행 수를 확인하고, 마지막 줄의 `successfully completed`로 성공을 확인합니다.
- `ESTIMATE_ONLY`에는 `DUMPFILE`을 줄 수 없습니다(ORA-39201).
- 덤프 파일에는 데이터와 암호 해시가 들어 있으므로 반출 · 보관에 주의합니다.

## 다음 단계

만들어 둔 `shop_01.dmp`를 다른 이름의 스키마로 들여옵니다. [Data Pump로 들여오기: impdp와 REMAP](./02-impdp)으로 넘어갑니다.
