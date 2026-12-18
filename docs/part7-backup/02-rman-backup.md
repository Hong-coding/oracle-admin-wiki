---
title: RMAN 백업 시작하기
---

# RMAN 백업 시작하기

<LessonMeta level="고급" :minutes="50" prev="장애 종류, SCN과 체크포인트, 완전 · 불완전 복구, 백업 셋과 증분 백업의 개념을 정리했습니다." />

## 이번에 배울 것

- RMAN(Recovery Manager)의 구성 요소: 대상 DB · 채널 · 리포지토리 · FRA
- `SHOW ALL`로 기본 설정 읽기, `CONFIGURE`로 바꾸기
- 컨트롤 파일 자동 백업(`CONTROLFILE AUTOBACKUP`)이 왜 중요한지
- `BACKUP AS COMPRESSED BACKUPSET DATABASE PLUS ARCHIVELOG` 한 줄이 하는 일
- 백업이 CDB 루트 · `PDB$SEED` · `FREEPDB1`별로 나뉘어 저장되는 모습
- `LIST BACKUP SUMMARY`, `REPORT SCHEMA`, `V$RMAN_BACKUP_JOB_DETAILS` 읽기
- 증분 레벨 0/1 · 이미지 카피 · PDB 백업 명령
- 사용자 관리 백업(`BEGIN BACKUP`)이 무엇이었는지
- RMAN 압축 · 암호화의 라이선스 주의점

## 먼저 알아 둘 것

- DB가 **ARCHIVELOG** 모드이고 FRA가 `/opt/oracle/oradata/fra`(6GB)로 설정되어 있어야 합니다(Part 3).
- RMAN은 컨테이너 안에서 `rman target /`로 실행합니다. `/`는 OS 인증(`oracle` 사용자가 `dba` 그룹)으로 CDB 루트에 접속한다는 뜻입니다.
- RMAN 명령은 SQL이 아니라서 `RMAN>` 프롬프트에서 입력하고, 끝에 세미콜론을 붙입니다.
- 이 레슨의 출력은 2026-12-18에 실제로 실행한 결과입니다. **백업 조각 이름 · 태그 · SID · 크기 · 경과 시간은 실행할 때마다 다릅니다.**

## 비유로 이해하기

RMAN은 **전문 이삿짐 보관 업체**입니다.

- 고객(대상 DB)의 짐을 **직원**(채널)이 포장해 **창고**(FRA 또는 테이프)에 넣습니다. 직원 수를 늘리면(병렬) 빨리 끝납니다.
- 업체는 어떤 짐을 언제 어느 칸에 넣었는지 **장부**(리포지토리)에 적습니다. 장부는 기본적으로 고객 집의 **컨트롤 파일**에 있고, 원하면 업체 본사 장부(복구 카탈로그)에도 적습니다.
- 빈 상자는 포장하지 않고(사용 블록만), 원하면 진공 압축(압축 백업 셋)도 해 줍니다.
- 무엇보다, 짐을 맡길 때마다 **장부 사본**(컨트롤 파일 자동 백업)을 창고에 같이 넣어 둡니다. 고객 집에 불이 나서 장부까지 타 버려도 창고에서 장부 사본을 찾아 짐을 돌려줄 수 있습니다.

## 개념 설명

### RMAN의 구성 요소

```mermaid
flowchart LR
  rman["RMAN 클라이언트<br/>rman target /"] --> tgt["대상 DB<br/>CDB FREE"]
  tgt --> ch["채널 ORA_DISK_1<br/>서버 프로세스"]
  ch --> fra["FRA<br/>/opt/oracle/oradata/fra"]
  tgt --> repo["리포지토리<br/>컨트롤 파일"]
  repo -.->|"선택"| cat["복구 카탈로그 DB"]
```

RMAN 클라이언트는 명령을 해석해 대상 DB에 일을 시키고, 실제 읽기 · 쓰기는 **채널**(대상 DB에 생기는 서버 프로세스)이 합니다. 어떤 백업을 받았는지는 **리포지토리**에 기록되는데, 기본은 대상 DB의 **컨트롤 파일**이고 선택적으로 **복구 카탈로그**(다음 레슨)를 둘 수 있습니다. 백업 파일은 따로 지정하지 않으면 **FRA**에 쌓입니다.

| 구성 요소 | 설명 |
|---|---|
| 대상 DB(target) | 백업 · 복구할 DB. 멀티테넌트에서는 CDB 루트에 붙으면 모든 PDB를 다룸 |
| 채널(channel) | 디스크 · 테이프에 읽고 쓰는 서버 프로세스. `ORA_DISK_1`처럼 자동 할당 |
| 리포지토리 | 백업 기록. 컨트롤 파일(기본) 또는 복구 카탈로그 |
| 백업 조각(piece) | 실제 백업 파일(`.bkp`). 백업 셋 하나는 조각 하나 이상 |
| 태그(tag) | 백업에 붙는 이름표. 지정하지 않으면 `TAG날짜T시각` |

### 컨트롤 파일 자동 백업

`CONTROLFILE AUTOBACKUP ON`이면 **백업이 끝날 때마다**, 그리고 DB 구조가 바뀔 때(테이블스페이스 · 데이터 파일 추가 등) RMAN이 **컨트롤 파일과 SPFILE**을 별도 조각으로 백업합니다. 컨트롤 파일은 백업 기록 자체를 담고 있으므로, 컨트롤 파일을 전부 잃었을 때 이 자동 백업이 없으면 "백업이 어디 있는지"부터 모르게 됩니다. 07 레슨에서 이 자동 백업으로 컨트롤 파일을 되살립니다.

### PLUS ARCHIVELOG가 하는 일

```mermaid
flowchart TD
  s1["1 현재 리두를 아카이브<br/>current log archived"] --> s2["2 아카이브 로그 백업"]
  s2 --> s3["3 데이터 파일 백업<br/>루트 · FREEPDB1 · PDB$SEED"]
  s3 --> s4["4 다시 현재 리두 아카이브"]
  s4 --> s5["5 새 아카이브 로그 백업"]
  s5 --> s6["6 컨트롤 파일 · SPFILE 자동 백업"]
```

`BACKUP DATABASE PLUS ARCHIVELOG`는 데이터 파일 백업 **앞뒤로** 리두를 아카이브하고 백업합니다. DB가 열린 채로 받는 백업은 받는 동안에도 블록이 바뀌므로(비일관 백업), 복원한 뒤 **백업 중에 생긴 리두**를 적용해야 일관된 상태가 됩니다. 4 · 5단계가 그 리두를 확실히 챙기는 단계입니다.

### SHOW ALL의 주요 설정

| 설정 | 기본값(26ai) | 뜻 |
|---|---|---|
| `RETENTION POLICY` | `REDUNDANCY 1` | 파일마다 백업을 몇 벌 지킬지(다음 레슨) |
| `BACKUP OPTIMIZATION` | `OFF` | 이미 같은 내용이 백업된 파일(읽기 전용 테이블스페이스 · 아카이브 로그)을 건너뛸지 |
| `DEFAULT DEVICE TYPE` | `DISK` | 기본 백업 장치 |
| `CONTROLFILE AUTOBACKUP` | `ON` | 백업 · 구조 변경 때 컨트롤 파일 · SPFILE 자동 백업 |
| `AUTOBACKUP FORMAT` | `'%F'` | FRA가 없을 때의 자동 백업 이름 형식(`c-DBID-날짜-순번`) |
| `PARALLELISM 1 BACKUP TYPE TO BACKUPSET` | 채널 1개, 백업 셋 | 병렬도와 기본 형식 |
| `ENCRYPTION FOR DATABASE` | `OFF` | 백업 암호화 |
| `COMPRESSION ALGORITHM` | `'BASIC'` | 압축 백업 셋의 알고리즘 |
| `ARCHIVELOG DELETION POLICY` | `NONE` | 아카이브 로그를 언제 지워도 되는지 |
| `SNAPSHOT CONTROLFILE NAME` | `$ORACLE_HOME/dbs/snapcf_FREE.f` | 백업 중 읽기 일관성을 위한 컨트롤 파일 임시 복사본 |

`# default`가 붙은 줄은 아직 바꾸지 않은 기본값입니다. `CONFIGURE ... CLEAR`로 기본값으로 되돌립니다.

::: info 19c에서는
`CONTROLFILE AUTOBACKUP`은 11g까지 `OFF`가 기본이었고 12.2부터 `ON`이 기본으로 바뀐 것으로 알려져 있습니다. 19c 서버에서도 `SHOW ALL`로 직접 확인하고, `OFF`라면 반드시 켭니다. 26ai의 `SHOW ALL`에 있는 `RAFTLOG DELETION POLICY` 줄은 23ai에서 새로 생긴 Raft 복제 기능과 관련된 것으로, 19c에는 없습니다.
:::

### 백업 명령 모음

| 하고 싶은 것 | RMAN 명령 |
|---|---|
| DB 전체 + 아카이브 로그(압축) | `BACKUP AS COMPRESSED BACKUPSET DATABASE PLUS ARCHIVELOG;` |
| 백업한 아카이브 로그는 지우기 | `... PLUS ARCHIVELOG DELETE INPUT;` |
| PDB 하나 | `BACKUP PLUGGABLE DATABASE freepdb1;` |
| 테이블스페이스 하나(PDB의) | `BACKUP TABLESPACE freepdb1:oaw_data;` |
| 데이터 파일 하나 | `BACKUP DATAFILE 23;` |
| 증분 레벨 0(기준) | `BACKUP INCREMENTAL LEVEL 0 DATABASE;` |
| 증분 레벨 1 차등 | `BACKUP INCREMENTAL LEVEL 1 DATABASE;` |
| 증분 레벨 1 누적 | `BACKUP INCREMENTAL LEVEL 1 CUMULATIVE DATABASE;` |
| 이미지 카피 | `BACKUP AS COPY DATABASE;` |
| 컨트롤 파일만 | `BACKUP CURRENT CONTROLFILE;` |
| 태그 · 위치 지정 | `BACKUP DATABASE TAG 'WEEKLY' FORMAT '/backup/%U';` |
| 백업 없이 손상만 검사 | `BACKUP VALIDATE DATABASE;` |

::: warning 라이선스
- RMAN 압축의 `BASIC` 알고리즘은 별도 옵션 없이 쓸 수 있지만, `LOW` · `MEDIUM` · `HIGH` 알고리즘은 **Advanced Compression 옵션**이 필요한 것으로 알려져 있습니다.
- 디스크 백업의 **암호화**(`CONFIGURE ENCRYPTION`)는 Advanced Security 옵션이 필요한 경우가 있는 것으로 알려져 있습니다.
- **병렬 백업**(채널 2개 이상), 증분 백업을 빠르게 하는 **블록 변경 추적**(block change tracking)은 Enterprise Edition 기능입니다.
- 실습 이미지(Free)의 기능 범위와 운영 DB의 에디션은 다릅니다. 운영에서 쓰기 전에 **담당 부서 · 라이선스 계약을 확인**하세요.
:::

### 사용자 관리 백업: BEGIN BACKUP

RMAN 이전에는 OS 명령으로 데이터 파일을 복사했습니다. DB가 열린 채로 파일을 복사하면 복사 도중 블록이 바뀌어 반쯤 바뀐 블록(fractured block)이 생길 수 있으므로, 복사 전에 **백업 모드**로 바꿨습니다. 이번 실습에서는 실행하지 않았습니다.

```sql
-- 예시(실행하지 않음): 사용자 관리 온라인 백업
ALTER DATABASE BEGIN BACKUP;          -- 백업 모드: 바뀌는 블록은 블록 전체를 리두에 기록
-- OS에서 데이터 파일 복사 (cp 등)
ALTER DATABASE END BACKUP;            -- 백업 모드 해제
ALTER SYSTEM ARCHIVE LOG CURRENT;     -- 백업 중의 리두를 아카이브
ALTER DATABASE BACKUP CONTROLFILE TO '/backup/control.bkp';
```

| 비교 | 사용자 관리 백업 | RMAN |
|---|---|---|
| 백업 모드 | `BEGIN BACKUP` 필요(리두 급증) | 필요 없음(블록을 읽으며 검사) |
| 빈 블록 · 압축 · 증분 | 불가 | 가능 |
| 손상 블록 검사 | 없음 | 백업 중 자동 검사 |
| 기록 | 사람이 관리 | 리포지토리가 관리 |

`END BACKUP`을 잊으면 리두가 계속 많이 생기고, 그 상태로 인스턴스가 죽으면 다시 열 때 복구를 요구합니다. 지금은 RMAN을 쓰고, 이 방식은 "왜 RMAN이 나은가"를 설명할 때나 스토리지 스냅숏과 함께 쓸 때 만납니다.

## 실습

### 1. 기본 설정 보기

**확인할 것:** 자동 백업 · 보관 정책 · 압축 알고리즘의 기본값.

```bash
$ rman target /
```

```text
Recovery Manager: Release 23.26.4.0.0 - Production on Fri Dec 18 01:42:26 2026
Version 23.26.4.0.0

Copyright (c) 1982, 2026, Oracle and/or its affiliates.  All rights reserved.

connected to target database: FREE (DBID=1521642697)

RMAN> show all;
using target database control file instead of recovery catalog
RMAN configuration parameters for database with db_unique_name FREE are:
CONFIGURE RETENTION POLICY TO REDUNDANCY 1; # default
CONFIGURE BACKUP OPTIMIZATION OFF; # default
CONFIGURE DEFAULT DEVICE TYPE TO DISK; # default
CONFIGURE CONTROLFILE AUTOBACKUP ON; # default
CONFIGURE CONTROLFILE AUTOBACKUP FORMAT FOR DEVICE TYPE DISK TO '%F'; # default
CONFIGURE DEVICE TYPE DISK PARALLELISM 1 BACKUP TYPE TO BACKUPSET; # default
CONFIGURE DATAFILE BACKUP COPIES FOR DEVICE TYPE DISK TO 1; # default
CONFIGURE ARCHIVELOG BACKUP COPIES FOR DEVICE TYPE DISK TO 1; # default
CONFIGURE MAXSETSIZE TO UNLIMITED; # default
CONFIGURE ENCRYPTION FOR DATABASE OFF; # default
CONFIGURE ENCRYPTION ALGORITHM 'AES256'; # default
CONFIGURE COMPRESSION ALGORITHM 'BASIC' AS OF RELEASE 'DEFAULT' OPTIMIZE FOR LOAD TRUE ; # default
CONFIGURE RMAN OUTPUT TO KEEP FOR 7 DAYS; # default
CONFIGURE ARCHIVELOG DELETION POLICY TO NONE; # default
CONFIGURE RAFTLOG DELETION POLICY TO NONE; # default
CONFIGURE SNAPSHOT CONTROLFILE NAME TO '/opt/oracle/product/26ai/dbhomeFree/dbs/snapcf_FREE.f'; # default
```

- `connected to target database: FREE (DBID=1521642697)`: **DBID**는 DB의 고유 번호입니다. 컨트롤 파일을 모두 잃고 FRA도 없을 때 자동 백업을 찾으려면 이 번호가 필요하므로 **어딘가에 적어 둡니다**(07 레슨).
- `using target database control file instead of recovery catalog`: 리포지토리로 컨트롤 파일을 쓰고 있다는 뜻입니다.
- 모든 줄에 `# default`가 붙어 있어, 아직 아무것도 바꾸지 않은 상태입니다. 26ai는 `CONTROLFILE AUTOBACKUP ON`이 기본입니다.

### 2. 설정을 명시하고 전체 백업 받기

**확인할 것:** 백업이 어떤 순서로 진행되고, 조각이 어디에 생기는지.

기본값과 같더라도 운영 스크립트에서는 설정을 **명시해 두는** 편이 안전합니다. 누가 바꿔 놓았어도 의도대로 동작하기 때문입니다.

```text
RMAN> configure controlfile autobackup on;
using target database control file instead of recovery catalog
new RMAN configuration parameters:
CONFIGURE CONTROLFILE AUTOBACKUP ON;
new RMAN configuration parameters are successfully stored


RMAN> configure retention policy to redundancy 1;
new RMAN configuration parameters:
CONFIGURE RETENTION POLICY TO REDUNDANCY 1;
new RMAN configuration parameters are successfully stored
```

이제 `# default`가 사라지고 "명시적으로 설정한 값"이 됩니다. 이어서 DB 전체를 압축 백업 셋으로 받습니다.

```text
RMAN> backup as compressed backupset database plus archivelog;

Starting backup at 18-DEC-26
current log archived
allocated channel: ORA_DISK_1
channel ORA_DISK_1: SID=232 device type=DISK
channel ORA_DISK_1: starting compressed archived log backup set
channel ORA_DISK_1: specifying archived log(s) in backup set
input archived log thread=1 sequence=6 RECID=1 STAMP=1252279178
input archived log thread=1 sequence=7 RECID=2 STAMP=1252279178
input archived log thread=1 sequence=8 RECID=3 STAMP=1252280072
input archived log thread=1 sequence=9 RECID=4 STAMP=1252287616
input archived log thread=1 sequence=10 RECID=5 STAMP=1252287752
channel ORA_DISK_1: starting piece 1 at 18-DEC-26
channel ORA_DISK_1: finished piece 1 at 18-DEC-26
piece handle=/opt/oracle/oradata/fra/FREE/backupset/2026_12_18/o1_mf_annnn_TAG20261218T014232_ol93w8pv_.bkp tag=TAG20261218T014232 comment=NONE
channel ORA_DISK_1: backup set complete, elapsed time: 00:00:15
Finished backup at 18-DEC-26

Starting backup at 18-DEC-26
using channel ORA_DISK_1
channel ORA_DISK_1: starting compressed full datafile backup set
channel ORA_DISK_1: specifying datafile(s) in backup set
input datafile file number=00001 name=/opt/oracle/oradata/FREE/system01.dbf
input datafile file number=00003 name=/opt/oracle/oradata/FREE/sysaux01.dbf
input datafile file number=00011 name=/opt/oracle/oradata/FREE/undotbs01.dbf
input datafile file number=00007 name=/opt/oracle/oradata/FREE/users01.dbf
channel ORA_DISK_1: starting piece 1 at 18-DEC-26
channel ORA_DISK_1: finished piece 1 at 18-DEC-26
piece handle=/opt/oracle/oradata/fra/FREE/backupset/2026_12_18/o1_mf_nnndf_TAG20261218T014247_ol93wr50_.bkp tag=TAG20261218T014247 comment=NONE
channel ORA_DISK_1: backup set complete, elapsed time: 00:00:36
channel ORA_DISK_1: starting compressed full datafile backup set
channel ORA_DISK_1: specifying datafile(s) in backup set
input datafile file number=00017 name=/opt/oracle/oradata/FREE/FREEPDB1/sysaux01.dbf
input datafile file number=00016 name=/opt/oracle/oradata/FREE/FREEPDB1/system01.dbf
input datafile file number=00023 name=/opt/oracle/oradata/FREE/FREEPDB1/oaw_data01.dbf
input datafile file number=00018 name=/opt/oracle/oradata/FREE/FREEPDB1/undotbs01.dbf
input datafile file number=00019 name=/opt/oracle/oradata/FREE/FREEPDB1/users01.dbf
channel ORA_DISK_1: starting piece 1 at 18-DEC-26
channel ORA_DISK_1: finished piece 1 at 18-DEC-26
piece handle=/opt/oracle/oradata/fra/FREE/607EBA1B6BE10E8AE0636402000A9BD7/backupset/2026_12_18/o1_mf_nnndf_TAG20261218T014247_ol93xvbr_.bkp tag=TAG20261218T014247 comment=NONE
channel ORA_DISK_1: backup set complete, elapsed time: 00:00:15
channel ORA_DISK_1: starting compressed full datafile backup set
channel ORA_DISK_1: specifying datafile(s) in backup set
input datafile file number=00004 name=/opt/oracle/oradata/FREE/pdbseed/sysaux01.dbf
input datafile file number=00002 name=/opt/oracle/oradata/FREE/pdbseed/system01.dbf
input datafile file number=00009 name=/opt/oracle/oradata/FREE/pdbseed/undotbs01.dbf
channel ORA_DISK_1: starting piece 1 at 18-DEC-26
channel ORA_DISK_1: finished piece 1 at 18-DEC-26
piece handle=/opt/oracle/oradata/fra/FREE/5E13D23F519B9F8BE063E89B5E6492A1/backupset/2026_12_18/o1_mf_nnndf_TAG20261218T014247_ol93yb8y_.bkp tag=TAG20261218T014247 comment=NONE
channel ORA_DISK_1: backup set complete, elapsed time: 00:00:15
Finished backup at 18-DEC-26

Starting backup at 18-DEC-26
current log archived
using channel ORA_DISK_1
channel ORA_DISK_1: starting compressed archived log backup set
channel ORA_DISK_1: specifying archived log(s) in backup set
input archived log thread=1 sequence=11 RECID=6 STAMP=1252287833
channel ORA_DISK_1: starting piece 1 at 18-DEC-26
channel ORA_DISK_1: finished piece 1 at 18-DEC-26
piece handle=/opt/oracle/oradata/fra/FREE/backupset/2026_12_18/o1_mf_annnn_TAG20261218T014353_ol93yskw_.bkp tag=TAG20261218T014353 comment=NONE
channel ORA_DISK_1: backup set complete, elapsed time: 00:00:01
Finished backup at 18-DEC-26

Starting Control File and SPFILE Autobackup at 18-DEC-26
piece handle=/opt/oracle/oradata/fra/FREE/autobackup/2026_12_18/o1_mf_s_1252287834_ol93ytt6_.bkp comment=NONE
Finished Control File and SPFILE Autobackup at 18-DEC-26
```

`Starting backup`이 세 번, 자동 백업이 한 번 나옵니다. 앞의 그림 순서와 맞춰 읽어 봅니다.

| 구간 | 출력의 표시 | 내용 |
|---|---|---|
| 1 · 2 | `current log archived`, `archived log backup set`, sequence 6 ~ 10 | 현재 리두를 아카이브하고, 지금까지의 아카이브 로그를 백업(조각 이름의 `annnn`) |
| 3 | `full datafile backup set` 세 번 | 데이터 파일 백업(조각 이름의 `nnndf`). 루트 · FREEPDB1 · PDB$SEED 각각 한 백업 셋 |
| 4 · 5 | `current log archived`, sequence 11 | 데이터 파일 백업 중에 생긴 리두를 아카이브하고 백업 |
| 6 | `Control File and SPFILE Autobackup` | 컨트롤 파일 · SPFILE 자동 백업(`autobackup` 폴더, 조각 이름의 `s_`) |

백업 조각이 놓인 폴더를 보면 **컨테이너별로** 나뉘어 있습니다.

| 폴더 | 무엇의 백업 |
|---|---|
| `fra/FREE/backupset/` | CDB 루트 데이터 파일(1 · 3 · 7 · 11)과 아카이브 로그 |
| `fra/FREE/607EBA1B6BE10E8AE0636402000A9BD7/backupset/` | **FREEPDB1**(파일 16 ~ 19, 23). 폴더 이름은 PDB의 GUID |
| `fra/FREE/5E13D23F519B9F8BE063E89B5E6492A1/backupset/` | **PDB$SEED**(파일 2 · 4 · 9) |
| `fra/FREE/autobackup/` | 컨트롤 파일 · SPFILE 자동 백업 |

`607EBA1B…`는 01 레슨(Part 6)의 `DATA_PUMP_DIR` 경로에서도 봤던 FREEPDB1의 GUID입니다. PDB의 GUID는 `SELECT name, guid FROM v$pdbs`로 확인할 수 있습니다.

### 3. 백업 목록과 DB 구조 확인

**확인할 것:** 방금 받은 백업이 리포지토리에 어떻게 기록됐는지.

```text
RMAN> list backup summary;
using target database control file instead of recovery catalog

List of Backups
===============
Key     TY LV S Device Type Completion Time #Pieces #Copies Compressed Tag
------- -- -- - ----------- --------------- ------- ------- ---------- ---
1       B  F  A DISK        17-DEC-26       1       1       NO         TAG20261217T233436
2       B  A  A DISK        18-DEC-26       1       1       YES        TAG20261218T014232
3       B  F  A DISK        18-DEC-26       1       1       YES        TAG20261218T014247
4       B  F  A DISK        18-DEC-26       1       1       YES        TAG20261218T014247
5       B  F  A DISK        18-DEC-26       1       1       YES        TAG20261218T014247
6       B  A  A DISK        18-DEC-26       1       1       YES        TAG20261218T014353
7       B  F  A DISK        18-DEC-26       1       1       NO         TAG20261218T014354
```

| 컬럼 | 값 | 뜻 |
|---|---|---|
| `Key` | 1, 2 … | 백업 셋 번호. `LIST BACKUP SET 3`, `DELETE BACKUPSET 3`처럼 지정할 때 씀 |
| `TY` | `B` | 백업 셋(Backup set) |
| `LV` | `F` · `A` · `0` · `1` | Full · Archivelog · 증분 레벨 0 · 1 |
| `S` | `A` | 상태 Available(`X`면 Expired, 다음 레슨) |
| `Compressed` | `YES` · `NO` | 압축 여부. 자동 백업(키 1 · 7)은 압축하지 않음 |
| `Tag` | | 같은 명령의 데이터 파일 백업 셋 3 · 4 · 5는 태그가 같음 |

키 1은 이 레슨보다 앞서(2026-12-17) 생긴 압축하지 않은 자동 백업으로, 앞 파트 실습 중에 만들어진 것으로 보입니다. 자동 백업은 백업 명령이 없어도 **DB 구조가 바뀌면** 생길 수 있습니다.

```text
RMAN> report schema;
Report of database schema for database with db_unique_name FREE

List of Permanent Datafiles
===========================
File Size(MB) Tablespace           RB segs Datafile Name
---- -------- -------------------- ------- ------------------------
1    1080     SYSTEM               YES     /opt/oracle/oradata/FREE/system01.dbf
2    290      PDB$SEED:SYSTEM      NO      /opt/oracle/oradata/FREE/pdbseed/system01.dbf
3    680      SYSAUX               NO      /opt/oracle/oradata/FREE/sysaux01.dbf
4    400      PDB$SEED:SYSAUX      NO      /opt/oracle/oradata/FREE/pdbseed/sysaux01.dbf
7    7        USERS                NO      /opt/oracle/oradata/FREE/users01.dbf
9    100      PDB$SEED:UNDOTBS1    NO      /opt/oracle/oradata/FREE/pdbseed/undotbs01.dbf
11   40       UNDOTBS1             YES     /opt/oracle/oradata/FREE/undotbs01.dbf
16   300      FREEPDB1:SYSTEM      YES     /opt/oracle/oradata/FREE/FREEPDB1/system01.dbf
17   430      FREEPDB1:SYSAUX      NO      /opt/oracle/oradata/FREE/FREEPDB1/sysaux01.dbf
18   100      FREEPDB1:UNDOTBS1    YES     /opt/oracle/oradata/FREE/FREEPDB1/undotbs01.dbf
19   1        FREEPDB1:USERS       NO      /opt/oracle/oradata/FREE/FREEPDB1/users01.dbf
23   120      FREEPDB1:OAW_DATA    NO      /opt/oracle/oradata/FREE/FREEPDB1/oaw_data01.dbf

List of Temporary Files
=======================
File Size(MB) Tablespace           Maxsize(MB) Tempfile Name
---- -------- -------------------- ----------- --------------------
1    20       TEMP                 32767       /opt/oracle/oradata/FREE/temp01.dbf
2    20       PDB$SEED:TEMP        32767       /opt/oracle/oradata/FREE/pdbseed/temp01.dbf
3    20       FREEPDB1:TEMP        32767       /opt/oracle/oradata/FREE/FREEPDB1/temp01.dbf
```

- RMAN에서는 PDB의 테이블스페이스를 `FREEPDB1:OAW_DATA`처럼 **PDB이름:테이블스페이스**로 씁니다.
- 파일 번호 **23**(`FREEPDB1:OAW_DATA`)이 `SHOP` 스키마가 있는 파일입니다. 04 레슨에서 이 파일을 지우고 되살립니다.
- `RB segs`가 `YES`인 파일은 롤백(언두) 세그먼트가 있는 파일입니다. FREEPDB1에도 `UNDOTBS1`이 따로 있어 **로컬 언두**를 쓰고 있다는 것을 알 수 있습니다(05 레슨).
- 임시 파일(TEMP)은 백업하지 않습니다. 복구 뒤 DB를 열 때 다시 만들어집니다.

### 4. 백업 작업 결과와 압축률

**확인할 것:** 백업 작업이 얼마나 읽고, 얼마나 썼는지.

다음 레슨에서 PDB만 한 번 더 백업한 뒤 조회한 결과입니다(같은 날 실행).

```sql
SELECT session_key, input_type, status,
       TO_CHAR(start_time, 'MM-DD HH24:MI') st,
       ROUND(input_bytes/1024/1024) in_mb,
       ROUND(output_bytes/1024/1024) out_mb,
       time_taken_display
FROM   v$rman_backup_job_details
ORDER  BY session_key;
```

```text
SESSION_KEY INPUT_TYPE    STATUS                  ST               IN_MB     OUT_MB
----------- ------------- ----------------------- ----------- ---------- ----------
TIME_TAKEN_DISPLAY
----------------------------------------------------------------------------------------------------------------------------------
          2 DB FULL       COMPLETED               12-18 01:42       3503        583
00:01:22

         16 DB FULL       COMPLETED               12-18 01:45        849        121
00:00:17


2 rows selected.
```

- 세션 2가 이 레슨의 전체 백업입니다. 3,503MB를 읽어 583MB로 썼습니다. 사용 블록만 담고 압축까지 해서 **약 6분의 1** 크기가 됐습니다.
- 세션 16은 다음 레슨의 PDB 백업입니다. `INPUT_TYPE`이 `DB FULL`로 나오지만 FREEPDB1만 백업한 것입니다.
- 매일 아침 이 뷰에서 `STATUS`가 `COMPLETED`가 아닌 행(`FAILED`, `COMPLETED WITH ERRORS` 등)을 찾는 것이 일일 점검의 기본입니다(Part 9).

### 5. 증분 · 이미지 카피 명령(예시)

**확인할 것:** 운영에서 쓰는 백업 전략의 모양.

이번 실습에서는 아래 명령을 실행하지 않았습니다. 형식만 익혀 둡니다.

```text
RMAN> backup incremental level 0 as compressed backupset database plus archivelog tag 'WEEKLY_L0';
RMAN> backup incremental level 1 as compressed backupset database plus archivelog tag 'DAILY_L1';
RMAN> backup incremental level 1 cumulative database tag 'DAILY_L1C';
RMAN> backup as copy tablespace freepdb1:oaw_data;
RMAN> backup archivelog all not backed up 1 times delete input;
```

흔한 전략은 **주 1회 레벨 0 + 매일 레벨 1 + 아카이브 로그 수시 백업**입니다. 마지막 줄은 "아직 한 번도 백업되지 않은 아카이브 로그만 백업하고, 백업한 원본은 지운다"는 뜻으로, FRA가 아카이브 로그로 차는 것을 막습니다.

## 자주 하는 오해

- **많이 하는 생각:** "백업 셋은 데이터 파일 크기만큼 공간이 필요하다."
  **실제로는:** 백업 셋은 사용 중인 블록만 담고, 압축하면 더 작아집니다. 실습에서는 3,503MB를 583MB로 썼습니다. 파일 크기 그대로 필요한 것은 이미지 카피입니다.
- **많이 하는 생각:** "데이터 파일만 백업하면 복구할 수 있다."
  **실제로는:** 열린 채로 받은 백업은 **아카이브 로그**가 있어야 일관된 상태가 되고, 컨트롤 파일을 잃으면 **컨트롤 파일 백업**이 있어야 합니다. 그래서 `PLUS ARCHIVELOG`와 자동 백업이 함께 필요합니다.
- **많이 하는 생각:** "RMAN 백업 중에는 DB를 쓸 수 없다."
  **실제로는:** ARCHIVELOG 모드에서는 DB가 열린 채로 백업합니다. 사용자 관리 백업처럼 `BEGIN BACKUP`도 필요 없습니다.
- **많이 하는 생각:** "`BACKUP DATABASE`로 받은 전체 백업 위에 레벨 1을 쌓을 수 있다."
  **실제로는:** 증분의 기준은 **레벨 0**이어야 합니다. 전체 백업은 내용이 같아도 증분 전략의 기준이 되지 않습니다.
- **많이 하는 생각:** "PDB 백업은 PDB에 접속해서 받는다."
  **실제로는:** 보통 CDB 루트에 `rman target /`로 붙어 `BACKUP PLUGGABLE DATABASE 이름`으로 받습니다. 루트에 붙으면 모든 PDB를 다룰 수 있습니다.

## 직접 해 보기

### 문제 1. 설정 바꾸고 되돌리기 ⭐

백업 최적화를 켰다가 기본값으로 되돌리는 RMAN 명령을 씁니다.

::: details 정답 보기
```text
RMAN> configure backup optimization on;
RMAN> configure backup optimization clear;
```
`CLEAR`는 기본값으로 되돌리며, `SHOW ALL`에 다시 `# default`가 붙습니다.
:::

### 문제 2. 조각 이름 읽기 ⭐

`o1_mf_annnn_TAG20261218T014232_ol93w8pv_.bkp`와 `o1_mf_nnndf_TAG20261218T014247_ol93wr50_.bkp`는 각각 무엇의 백업인가요?

::: details 정답 보기
`annnn`은 **아카이브 로그** 백업 셋, `nnndf`는 **데이터 파일** 백업 셋입니다. 자동 백업은 `o1_mf_s_숫자_...bkp`입니다. `o1_mf_`로 시작하는 이름은 OMF(오라클이 관리하는 파일 이름)로 FRA에 만들어졌다는 뜻입니다.
:::

### 문제 3. PDB 하나와 루트만 ⭐⭐

FREEPDB1과 CDB 루트만 백업하고 PDB$SEED는 빼고 싶습니다. RMAN 명령을 씁니다.

::: details 정답 보기
```text
RMAN> backup pluggable database freepdb1, "CDB$ROOT";
```
`CDB$ROOT`는 `$`가 있어 큰따옴표로 감쌉니다. PDB$SEED는 바뀌지 않으므로 가끔만 백업해도 됩니다(백업 최적화를 켜면 같은 내용은 건너뜁니다).
:::

### 문제 4. 실패한 백업 찾기 ⭐⭐

최근 7일 동안 성공하지 못한 RMAN 작업만 보는 SQL을 씁니다.

::: details 정답 보기
```sql
SELECT session_key, input_type, status, start_time, end_time
FROM   v$rman_backup_job_details
WHERE  start_time > SYSDATE - 7
AND    status <> 'COMPLETED'
ORDER  BY start_time;
```
:::

### 문제 5. 전략 세우기 ⭐⭐⭐

DB 크기 500GB, 하루 변경량이 약 5%입니다. 백업 시간은 매일 밤 2시간이 한계이고, 복구는 가능한 빨라야 합니다. 일요일 레벨 0 · 평일 레벨 1을 쓴다면 차등과 누적 가운데 무엇을 고르겠습니까? 이유를 씁니다.

::: details 정답 보기
예: **누적**을 고릅니다. 하루 변경이 5%라 토요일 누적 L1도 최대 약 30%(150GB 안팎) 수준이어서 압축하면 시간 안에 들어갈 가능성이 높고, 복구 때 L0 + 최근 L1 하나만 적용하면 되어 빠릅니다. 백업 시간이 더 빠듯하면 차등을 쓰고 복구 시간을 감수합니다. 정답은 하나가 아니며, 실제 백업 속도를 측정해 결정합니다.
:::

## 확인 퀴즈

1. RMAN 리포지토리는 기본적으로 어디에 있나요?
2. `BACKUP DATABASE PLUS ARCHIVELOG`가 데이터 파일 백업 **뒤에도** 리두를 아카이브하는 이유는 무엇인가요?
3. 컨트롤 파일 자동 백업은 언제 만들어지나요? (두 가지)
4. 26ai 실습 환경에서 PDB의 백업 조각은 FRA의 어느 폴더에 생겼나요?
5. RMAN 압축 알고리즘 가운데 별도 옵션 없이 쓸 수 있는 것은 무엇인가요?

::: details 정답 보기
1. 대상 DB의 **컨트롤 파일**입니다(선택적으로 복구 카탈로그에도 기록).
2. 열린 채로 받은 백업은 받는 동안에도 블록이 바뀌므로, 복원 뒤 **백업 중에 생긴 리두**를 적용해야 일관된 상태가 되기 때문입니다.
3. ① RMAN 백업이 끝날 때 ② 테이블스페이스 · 데이터 파일 추가 같은 DB 구조 변경이 있을 때(`CONTROLFILE AUTOBACKUP ON`일 때).
4. `fra/FREE/<PDB GUID>/backupset/` 폴더입니다. FREEPDB1은 `607EBA1B…`, PDB$SEED는 `5E13D23F…` 폴더였습니다.
5. **BASIC**입니다. LOW · MEDIUM · HIGH는 Advanced Compression 옵션이 필요한 것으로 알려져 있으니 담당 부서에 확인합니다.
:::

## 정리

- RMAN은 채널로 백업을 받고, 기록은 컨트롤 파일(리포지토리)에 남기며, 파일은 기본적으로 FRA에 둡니다.
- `SHOW ALL`로 설정을 확인하고, 26ai는 컨트롤 파일 자동 백업이 기본으로 켜져 있습니다. DBID는 따로 적어 둡니다.
- `BACKUP AS COMPRESSED BACKUPSET DATABASE PLUS ARCHIVELOG`는 아카이브 로그 → 데이터 파일 → 새 아카이브 로그 → 자동 백업 순서로 진행됩니다.
- 멀티테넌트 백업은 컨테이너별 백업 셋으로 나뉘고, PDB 백업은 GUID 폴더에 저장됩니다.
- 증분 전략의 기준은 레벨 0이며, 레벨 1은 차등(기본) · 누적 중에서 고릅니다.
- 압축 알고리즘 · 암호화 · 병렬 백업은 라이선스를 확인하고 씁니다.

## 다음 단계

백업은 쌓이기만 하면 FRA를 가득 채웁니다. 몇 벌을 지킬지 정하고, 백업이 정말 쓸 수 있는지 검증합니다. [보관 정책 · 백업 검증 · 복구 카탈로그](./03-retention-catalog)로 넘어갑니다.
