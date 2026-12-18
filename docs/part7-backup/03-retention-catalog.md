---
title: '보관 정책 · 백업 검증 · 복구 카탈로그'
---

# 보관 정책 · 백업 검증 · 복구 카탈로그

<LessonMeta level="고급" :minutes="45" prev="RMAN으로 압축 백업 셋을 받고, LIST BACKUP SUMMARY와 REPORT SCHEMA를 읽었습니다." />

## 이번에 배울 것

- 보관 정책 두 가지: **REDUNDANCY**와 **RECOVERY WINDOW**
- **OBSOLETE**(정책상 필요 없음)와 **EXPIRED**(파일이 실제로 없음)의 차이
- `VALIDATE DATABASE`와 `RESTORE DATABASE VALIDATE`: 데이터 파일과 백업을 각각 검증하기
- `CROSSCHECK`로 리포지토리와 실제 파일을 맞추기
- `REPORT NEED BACKUP`, `REPORT OBSOLETE`, `DELETE OBSOLETE`
- FRA 사용량(`V$RECOVERY_AREA_USAGE`)과 자동 정리
- 복구 카탈로그가 무엇이고 언제 필요한지

## 먼저 알아 둘 것

- 02 레슨에서 받은 전체 백업(키 2 ~ 7)이 있어야 합니다.
- 이 레슨은 `DELETE OBSOLETE`로 **백업 파일을 실제로 지웁니다.** 실습 컨테이너에서만 실행합니다. 운영에서 백업을 지우기 전에는 반드시 `REPORT OBSOLETE`로 범위를 먼저 확인합니다.
- 출력은 2026-12-18에 실제로 실행한 결과입니다. 키 · 조각 이름 · SCN은 실행할 때마다 다릅니다.

## 비유로 이해하기

냉장고에 반찬통을 넣는 규칙을 생각해 봅니다.

- **REDUNDANCY 2**: "김치는 통을 **2개까지만** 둔다." 새 통이 들어오면 가장 오래된 통은 버려도 됩니다.
- **RECOVERY WINDOW 7일**: "**지난 7일 중 어느 날**의 김치 맛으로든 돌아갈 수 있게 둔다." 그래서 7일보다 오래된 통도, 7일 전 맛을 내는 데 필요하다면 남겨 둡니다.
- **OBSOLETE**: 규칙상 **버려도 되는** 통. 아직 냉장고에 있습니다.
- **EXPIRED**: 장부에는 있는데 열어 보니 **통이 없는** 경우(누가 먹었거나 버림). `CROSSCHECK`는 장부와 냉장고를 대조하는 일입니다.

그리고 **VALIDATE**는 통을 열어 **상했는지 맛을 보는** 일입니다. 통이 있다고 먹을 수 있는 것은 아닙니다.

## 개념 설명

### 보관 정책: REDUNDANCY와 RECOVERY WINDOW

| 비교 | `REDUNDANCY n` | `RECOVERY WINDOW OF n DAYS` |
|---|---|---|
| 기준 | 파일마다 **백업 벌 수** | 되돌아갈 수 있어야 하는 **기간** |
| 예 | `REDUNDANCY 2`: 데이터 파일마다 백업 2벌 유지 | `RECOVERY WINDOW OF 7 DAYS`: 지난 7일 안 어느 시점으로든 복구 가능하게 유지 |
| 아카이브 로그 | 남은 가장 오래된 백업을 복구하는 데 필요한 것만 유지 | 창 안의 시점으로 복구하는 데 필요한 것 유지 |
| 장점 | 공간 예측이 쉬움 | 업무 요구(RPO)와 바로 연결됨 |
| 단점 | 하루에 여러 번 백업하면 금방 오래된 백업이 사라짐 | 백업 주기가 길면 창보다 오래된 백업도 남음 |
| 기본값 | `REDUNDANCY 1` | — |

`RECOVERY WINDOW OF 7 DAYS`에서 백업을 매주 일요일에만 받는다면, 오늘(토요일)에서 7일 전 시점(지난 일요일 이전)으로 가려면 **그 전 주 일요일 백업**이 필요하므로 8일 넘은 백업도 OBSOLETE가 아닙니다. 창은 "백업 나이"가 아니라 "복구 가능한 시점"을 기준으로 합니다.

```text
RMAN> configure retention policy to redundancy 2;
RMAN> configure retention policy to recovery window of 7 days;
RMAN> configure retention policy to none;
```

(예시, 실행하지 않음. `NONE`은 정책을 끄는 것으로 OBSOLETE 판단을 하지 않습니다.)

### OBSOLETE와 EXPIRED

```mermaid
flowchart TD
  bk["리포지토리에 기록된 백업"] --> q1{"보관 정책상<br/>필요한가?"}
  q1 -->|"아니요"| obs["OBSOLETE<br/>REPORT · DELETE OBSOLETE"]
  q1 -->|"예"| keep["유지"]
  bk --> q2{"CROSSCHECK 했을 때<br/>파일이 있는가?"}
  q2 -->|"없음"| exp["EXPIRED<br/>DELETE EXPIRED"]
  q2 -->|"있음"| avail["AVAILABLE"]
```

두 개념은 기준이 완전히 다릅니다. OBSOLETE는 **정책** 기준이고 파일은 아직 있습니다. EXPIRED는 **실제 파일** 기준이고 파일은 이미 없습니다.

| 비교 | OBSOLETE | EXPIRED |
|---|---|---|
| 뜻 | 보관 정책상 더는 필요 없음 | 리포지토리에는 있는데 파일이 없음 |
| 판단 기준 | 보관 정책 | `CROSSCHECK` 결과 |
| 파일 존재 | 있음 | 없음(OS에서 지워짐, 테이프 분실 등) |
| 확인 | `REPORT OBSOLETE` | `CROSSCHECK BACKUP` 후 `LIST EXPIRED BACKUP` |
| 정리 | `DELETE OBSOLETE`(**파일과 기록 모두 삭제**) | `DELETE EXPIRED`(기록만 삭제, 파일은 원래 없음) |
| 상태 표시 | `LIST`의 `S` 컬럼은 여전히 `A` | `S` 컬럼이 `X` |

### 검증 명령 세 가지

| 명령 | 무엇을 읽나 | 무엇을 확인하나 |
|---|---|---|
| `VALIDATE DATABASE` | **현재 데이터 파일**(+ 컨트롤 파일 · SPFILE) | 물리적 손상 블록이 있는지 |
| `BACKUP VALIDATE DATABASE` | 현재 데이터 파일 | 백업을 받는다면 문제없는지(실제로 쓰지 않음) |
| `RESTORE DATABASE VALIDATE` | **백업 조각** | 복원에 쓸 백업이 있고 읽을 수 있는지(실제로 복원하지 않음) |
| `CROSSCHECK BACKUP` | 백업 조각의 **존재 여부**만 | 리포지토리 기록과 실제 파일이 맞는지 |

`CROSSCHECK`는 파일이 있는지만 보고 내용을 읽지 않습니다. 백업이 **실제로 복원 가능한지**는 `RESTORE ... VALIDATE`로 확인합니다. 운영에서는 정기적으로(예: 주 1회) 이것을 돌리고, 가끔은 다른 서버에 **진짜로 복원**해 보는 연습까지 합니다.

### 복구 카탈로그

```mermaid
flowchart LR
  db1["운영 DB A<br/>컨트롤 파일"] -->|"RESYNC"| cat["카탈로그 DB<br/>RMAN 스키마"]
  db2["운영 DB B<br/>컨트롤 파일"] -->|"RESYNC"| cat
```

**복구 카탈로그**(recovery catalog)는 RMAN 기록을 **별도 DB의 스키마**에 저장하는 것입니다. 여러 DB의 백업 기록을 한곳에 모으고, 컨트롤 파일보다 오래 보관합니다.

| 비교 | 컨트롤 파일만 | 복구 카탈로그 추가 |
|---|---|---|
| 기록 보관 기간 | `CONTROL_FILE_RECORD_KEEP_TIME`(기본 7일) 이후 덮어쓰일 수 있음 | 원하는 만큼 |
| 저장 스크립트 | 불가 | `CREATE SCRIPT`로 RMAN 스크립트 저장 |
| 컨트롤 파일을 모두 잃었을 때 | 자동 백업에 의존 | 카탈로그에서 백업 위치를 알 수 있음 |
| `KEEP FOREVER` 백업 | 불가 | 가능 |
| 운영 부담 | 없음 | 카탈로그 DB 자체를 관리 · 백업해야 함 |

이번 실습 환경에는 DB가 하나뿐이라 카탈로그를 만들지 않았습니다. 형식은 아래와 같습니다(예시, 실행하지 않음).

```sql
-- 카탈로그 DB에서: 카탈로그 소유자 만들기
CREATE USER rcat IDENTIFIED BY "Oaw_Lab_2026" DEFAULT TABLESPACE rcat_ts QUOTA UNLIMITED ON rcat_ts;
GRANT recovery_catalog_owner TO rcat;
```

```bash
$ rman catalog rcat@//cathost:1521/RCATPDB
```

```text
RMAN> create catalog;
RMAN> connect target /
RMAN> register database;
RMAN> resync catalog;
```

카탈로그에 등록한 뒤에는 `rman target / catalog rcat@...`처럼 둘 다 붙어서 백업합니다. 카탈로그 DB가 내려가 있으면 `rman target /`만으로 붙어도 백업 · 복구는 할 수 있습니다(나중에 `RESYNC`).

::: info 19c에서는
보관 정책 · `CROSSCHECK` · `VALIDATE` · 복구 카탈로그의 사용법은 19c와 같습니다. 카탈로그 DB의 버전은 등록하는 대상 DB의 RMAN 클라이언트 버전 이상이어야 하는 것으로 알려져 있으니, 19c와 26ai를 한 카탈로그에 모을 때는 호환표를 확인합니다.
:::

## 실습

### 1. 데이터 파일 검증: VALIDATE DATABASE

**확인할 것:** 손상 블록(`Marked Corrupt`)이 0인지.

```text
RMAN> validate database;
Starting validate at 18-DEC-26
using target database control file instead of recovery catalog
allocated channel: ORA_DISK_1
channel ORA_DISK_1: SID=232 device type=DISK
channel ORA_DISK_1: starting validation of datafile
channel ORA_DISK_1: specifying datafile(s) for validation
input datafile file number=00001 name=/opt/oracle/oradata/FREE/system01.dbf
input datafile file number=00003 name=/opt/oracle/oradata/FREE/sysaux01.dbf
input datafile file number=00011 name=/opt/oracle/oradata/FREE/undotbs01.dbf
input datafile file number=00007 name=/opt/oracle/oradata/FREE/users01.dbf
channel ORA_DISK_1: validation complete, elapsed time: 00:00:03
List of Datafiles
=================
File Status Marked Corrupt Empty Blocks Blocks Examined High SCN
---- ------ -------------- ------------ --------------- ----------
1    OK     0              21554        138243          4274032
  File Name: /opt/oracle/oradata/FREE/system01.dbf
  Block Type Blocks Failing Blocks Processed
  ---------- -------------- ----------------
  Data       0              83618
  Index      0              15785
  Other      0              17283
...
File Status Marked Corrupt Empty Blocks Blocks Examined High SCN
---- ------ -------------- ------------ --------------- ----------
23   OK     0              9530         15360           3263316
  File Name: /opt/oracle/oradata/FREE/FREEPDB1/oaw_data01.dbf
  Block Type Blocks Failing Blocks Processed
  ---------- -------------- ----------------
  Data       0              1865
  Index      0              3012
  Other      0              953

channel ORA_DISK_1: starting validation of datafile
channel ORA_DISK_1: specifying datafile(s) for validation
including current control file for validation
including current SPFILE in backup set
channel ORA_DISK_1: validation complete, elapsed time: 00:00:01
List of Control File and SPFILE
===============================
File Type    Status Blocks Failing Blocks Examined
------------ ------ -------------- ---------------
SPFILE       OK     0              2
Control File OK     0              1146
Finished validate at 18-DEC-26
```

출력이 길어 파일 1과 23만 남기고 나머지 데이터 파일(2 · 3 · 4 · 7 · 9 · 11 · 16 ~ 19)은 `...`로 줄였습니다. 모든 파일이 `OK`, `Marked Corrupt 0`이었습니다.

- `Status OK`, `Marked Corrupt 0`, `Blocks Failing 0`이면 정상입니다.
- 손상 블록이 있으면 `V$DATABASE_BLOCK_CORRUPTION`에 기록되고, `RECOVER CORRUPTION LIST`로 그 블록만 복구할 수 있습니다(블록 미디어 복구).
- 마지막에 컨트롤 파일과 SPFILE도 검사합니다.

### 2. 백업 검증: RESTORE DATABASE VALIDATE

**확인할 것:** 복원에 쓰일 백업 조각이 무엇이고, 읽을 수 있는지.

```text
RMAN> restore database validate;
Starting restore at 18-DEC-26
using channel ORA_DISK_1

channel ORA_DISK_1: starting validation of datafile backup set
channel ORA_DISK_1: reading from backup piece /opt/oracle/oradata/fra/FREE/backupset/2026_12_18/o1_mf_nnndf_TAG20261218T014247_ol93wr50_.bkp
channel ORA_DISK_1: piece handle=/opt/oracle/oradata/fra/FREE/backupset/2026_12_18/o1_mf_nnndf_TAG20261218T014247_ol93wr50_.bkp tag=TAG20261218T014247
channel ORA_DISK_1: restored backup piece 1
channel ORA_DISK_1: validation complete, elapsed time: 00:00:35
channel ORA_DISK_1: starting validation of datafile backup set
channel ORA_DISK_1: reading from backup piece /opt/oracle/oradata/fra/FREE/607EBA1B6BE10E8AE0636402000A9BD7/backupset/2026_12_18/o1_mf_nnndf_TAG20261218T014247_ol93xvbr_.bkp
channel ORA_DISK_1: piece handle=/opt/oracle/oradata/fra/FREE/607EBA1B6BE10E8AE0636402000A9BD7/backupset/2026_12_18/o1_mf_nnndf_TAG20261218T014247_ol93xvbr_.bkp tag=TAG20261218T014247
channel ORA_DISK_1: restored backup piece 1
channel ORA_DISK_1: validation complete, elapsed time: 00:00:15
channel ORA_DISK_1: starting validation of datafile backup set
channel ORA_DISK_1: reading from backup piece /opt/oracle/oradata/fra/FREE/5E13D23F519B9F8BE063E89B5E6492A1/backupset/2026_12_18/o1_mf_nnndf_TAG20261218T014247_ol93yb8y_.bkp
channel ORA_DISK_1: piece handle=/opt/oracle/oradata/fra/FREE/5E13D23F519B9F8BE063E89B5E6492A1/backupset/2026_12_18/o1_mf_nnndf_TAG20261218T014247_ol93yb8y_.bkp tag=TAG20261218T014247
channel ORA_DISK_1: restored backup piece 1
channel ORA_DISK_1: validation complete, elapsed time: 00:00:15
Finished restore at 18-DEC-26
```

- RMAN이 복원에 쓸 조각 세 개(루트 · FREEPDB1 · PDB$SEED)를 **끝까지 읽어** 확인했습니다. `restored backup piece 1`은 "읽기에 성공했다"는 뜻이고, 실제로 파일을 덮어쓰지는 않았습니다.
- 백업이 망가졌거나 없으면 여기서 `RMAN-06023`(복원할 백업 없음) 같은 오류가 납니다. 장애가 나기 **전에** 알아내는 것이 이 명령의 목적입니다.

### 3. 리포지토리와 실제 파일 대조: CROSSCHECK

**확인할 것:** 기록된 백업 조각과 아카이브 로그가 실제로 모두 있는지.

```text
RMAN> crosscheck backup;
using channel ORA_DISK_1
crosschecked backup piece: found to be 'AVAILABLE'
backup piece handle=/opt/oracle/oradata/fra/FREE/autobackup/2026_12_17/o1_mf_s_1252280076_ol8wdf4w_.bkp RECID=1 STAMP=1252280077
crosschecked backup piece: found to be 'AVAILABLE'
backup piece handle=/opt/oracle/oradata/fra/FREE/backupset/2026_12_18/o1_mf_annnn_TAG20261218T014232_ol93w8pv_.bkp RECID=2 STAMP=1252287752
...
crosschecked backup piece: found to be 'AVAILABLE'
backup piece handle=/opt/oracle/oradata/fra/FREE/autobackup/2026_12_18/o1_mf_s_1252287834_ol93ytt6_.bkp RECID=7 STAMP=1252287834
Crosschecked 7 objects



RMAN> crosscheck archivelog all;
released channel: ORA_DISK_1
allocated channel: ORA_DISK_1
channel ORA_DISK_1: SID=232 device type=DISK
validation succeeded for archived log
archived log file name=/opt/oracle/oradata/fra/FREE/archivelog/2026_12_17/o1_mf_1_6_ol8vj9w1_.arc RECID=1 STAMP=1252279178
...
validation succeeded for archived log
archived log file name=/opt/oracle/oradata/fra/FREE/archivelog/2026_12_18/o1_mf_1_11_ol93yscz_.arc RECID=6 STAMP=1252287833
Crosschecked 6 objects
```

(백업 조각 7개 · 아카이브 로그 6개 가운데 처음과 끝만 남기고 줄였습니다.)

모두 `AVAILABLE`입니다. 누군가 OS에서 `rm`으로 조각을 지웠다면 그 조각은 `EXPIRED`로 바뀌고, `LIST EXPIRED BACKUP`으로 보고 `DELETE EXPIRED`로 기록을 정리합니다.

### 4. 백업이 모자란 파일 찾기: REPORT NEED BACKUP

**확인할 것:** 보관 정책을 만족하지 못하는 데이터 파일이 있는지.

```text
RMAN> report need backup;
RMAN retention policy will be applied to the command
RMAN retention policy is set to redundancy 1
Report of files with less than 1 redundant backups
File #bkps Name
---- ----- -----------------------------------------------------
```

목록이 비어 있으므로 모든 데이터 파일이 백업 1벌 이상을 가지고 있습니다. 새 테이블스페이스를 만든 뒤 이 명령을 돌리면 그 파일이 목록에 나옵니다.

### 5. PDB만 한 번 더 백업하기

**확인할 것:** 새 백업이 생기면 무엇이 OBSOLETE가 되는지 보려고 FREEPDB1만 백업합니다.

```text
RMAN> backup as compressed backupset pluggable database freepdb1 tag 'PDB_LV0';
Starting backup at 18-DEC-26
using target database control file instead of recovery catalog
allocated channel: ORA_DISK_1
channel ORA_DISK_1: SID=63 device type=DISK
channel ORA_DISK_1: starting compressed full datafile backup set
channel ORA_DISK_1: specifying datafile(s) in backup set
input datafile file number=00017 name=/opt/oracle/oradata/FREE/FREEPDB1/sysaux01.dbf
input datafile file number=00016 name=/opt/oracle/oradata/FREE/FREEPDB1/system01.dbf
input datafile file number=00023 name=/opt/oracle/oradata/FREE/FREEPDB1/oaw_data01.dbf
input datafile file number=00018 name=/opt/oracle/oradata/FREE/FREEPDB1/undotbs01.dbf
input datafile file number=00019 name=/opt/oracle/oradata/FREE/FREEPDB1/users01.dbf
channel ORA_DISK_1: starting piece 1 at 18-DEC-26
channel ORA_DISK_1: finished piece 1 at 18-DEC-26
piece handle=/opt/oracle/oradata/fra/FREE/607EBA1B6BE10E8AE0636402000A9BD7/backupset/2026_12_18/o1_mf_nnndf_PDB_LV0_ol941dtd_.bkp tag=PDB_LV0 comment=NONE
channel ORA_DISK_1: backup set complete, elapsed time: 00:00:15
Finished backup at 18-DEC-26

Starting Control File and SPFILE Autobackup at 18-DEC-26
piece handle=/opt/oracle/oradata/fra/FREE/autobackup/2026_12_18/o1_mf_s_1252287931_ol941w2p_.bkp comment=NONE
Finished Control File and SPFILE Autobackup at 18-DEC-26
```

태그 `PDB_LV0`를 붙였습니다(이름만 그럴 뿐 실제로는 증분 레벨 0이 아닌 전체 백업입니다). 다음 레슨에서 파일 23을 복원할 때 이 백업이 쓰입니다.

### 6. 정책상 필요 없는 백업 보기: REPORT OBSOLETE

**확인할 것:** `REDUNDANCY 1`일 때 무엇이 OBSOLETE로 판정되는지.

```text
RMAN> report obsolete;
RMAN retention policy will be applied to the command
RMAN retention policy is set to redundancy 1
Report of obsolete backups and copies
Type                 Key    Completion Time    Filename/Handle
-------------------- ------ ------------------ --------------------
Control File Copy     1      17-DEC-26          /tmp/control_bak.ctl
Archive Log          2      17-DEC-26          /opt/oracle/oradata/fra/FREE/archivelog/2026_12_17/o1_mf_1_7_ol8vjb59_.arc
Archive Log          1      17-DEC-26          /opt/oracle/oradata/fra/FREE/archivelog/2026_12_17/o1_mf_1_6_ol8vj9w1_.arc
Archive Log          3      17-DEC-26          /opt/oracle/oradata/fra/FREE/archivelog/2026_12_17/o1_mf_1_8_ol8wd747_.arc
Archive Log          4      18-DEC-26          /opt/oracle/oradata/fra/FREE/archivelog/2026_12_18/o1_mf_1_9_ol93r0hz_.arc
Backup Set           1      17-DEC-26
  Backup Piece       1      17-DEC-26          /opt/oracle/oradata/fra/FREE/autobackup/2026_12_17/o1_mf_s_1252280076_ol8wdf4w_.bkp
Archive Log          5      18-DEC-26          /opt/oracle/oradata/fra/FREE/archivelog/2026_12_18/o1_mf_1_10_ol93w81z_.arc
Backup Set           2      18-DEC-26
  Backup Piece       2      18-DEC-26          /opt/oracle/oradata/fra/FREE/backupset/2026_12_18/o1_mf_annnn_TAG20261218T014232_ol93w8pv_.bkp
Backup Set           4      18-DEC-26
  Backup Piece       4      18-DEC-26          /opt/oracle/oradata/fra/FREE/607EBA1B6BE10E8AE0636402000A9BD7/backupset/2026_12_18/o1_mf_nnndf_TAG20261218T014247_ol93xvbr_.bkp
Backup Set           7      18-DEC-26
  Backup Piece       7      18-DEC-26          /opt/oracle/oradata/fra/FREE/autobackup/2026_12_18/o1_mf_s_1252287834_ol93ytt6_.bkp
```

왜 이것들이 OBSOLETE인지 하나씩 따져 봅니다.

| 항목 | OBSOLETE인 이유 |
|---|---|
| 백업 셋 4(FREEPDB1, 02 레슨) | 방금 받은 `PDB_LV0`이 더 최신이라, `REDUNDANCY 1`에서는 FREEPDB1 백업이 1벌이면 충분 |
| 백업 셋 3 · 5(루트 · PDB$SEED) | **목록에 없음**. 이 파일들의 백업은 아직 이것 한 벌뿐이라 필요함 |
| 아카이브 로그 6 ~ 10과 그 백업 셋 2 | 남은 가장 오래된 데이터 파일 백업(02 레슨, 01:42:47 시작)보다 **앞의** 리두라 복구에 필요 없음 |
| 아카이브 로그 11과 백업 셋 6 | **목록에 없음**. 02 레슨 백업 이후의 리두라 복구에 필요 |
| 자동 백업 1 · 7 | 더 최신 자동 백업(`PDB_LV0` 뒤에 생긴 것)이 있음 |
| `/tmp/control_bak.ctl` | Part 3에서 `ALTER DATABASE BACKUP CONTROLFILE TO`로 만든 컨트롤 파일 복사본. 더 최신 컨트롤 파일 백업이 있음 |

RMAN이 기록만 가지고 "복구에 필요한가"를 판단한다는 것이 핵심입니다. SQL로 만든 컨트롤 파일 복사본도 RMAN 리포지토리에 기록되어 판단 대상이 됩니다.

### 7. OBSOLETE 정리: DELETE OBSOLETE

**확인할 것:** 지운 뒤 남은 백업이 복구에 충분한지.

::: danger 백업 삭제는 되돌릴 수 없습니다
`DELETE OBSOLETE`는 파일과 기록을 **모두** 지웁니다. 반드시 바로 앞에서 `REPORT OBSOLETE`로 범위를 확인하고, 보관 정책이 의도한 값인지(`SHOW RETENTION POLICY`) 확인한 뒤 실행합니다. 실수로 정책을 `REDUNDANCY 1`로 낮춘 채 실행하면 필요한 백업까지 지울 수 있습니다. 실습 컨테이너에서만 실행합니다.
:::

```text
RMAN> delete noprompt obsolete;
RMAN retention policy will be applied to the command
RMAN retention policy is set to redundancy 1
using channel ORA_DISK_1
Deleting the following obsolete backups and copies:
Type                 Key    Completion Time    Filename/Handle
-------------------- ------ ------------------ --------------------
Control File Copy     1      17-DEC-26          /tmp/control_bak.ctl
...
deleted control file copy
control file copy file name=/tmp/control_bak.ctl RECID=1 STAMP=1252279129
deleted archived log
archived log file name=/opt/oracle/oradata/fra/FREE/archivelog/2026_12_17/o1_mf_1_7_ol8vjb59_.arc RECID=2 STAMP=1252279178
...
deleted backup piece
backup piece handle=/opt/oracle/oradata/fra/FREE/autobackup/2026_12_18/o1_mf_s_1252287834_ol93ytt6_.bkp RECID=7 STAMP=1252287834
Deleted 10 objects
```

(삭제 목록은 `REPORT OBSOLETE`와 같아서 줄였습니다.) `NOPROMPT`가 없으면 `Do you really want to delete the above objects (enter YES or NO)?`라고 묻습니다. 스크립트가 아니라면 `NOPROMPT` 없이 실행해 한 번 더 확인하는 편이 안전합니다.

```text
RMAN> list backup summary;

List of Backups
===============
Key     TY LV S Device Type Completion Time #Pieces #Copies Compressed Tag
------- -- -- - ----------- --------------- ------- ------- ---------- ---
3       B  F  A DISK        18-DEC-26       1       1       YES        TAG20261218T014247
5       B  F  A DISK        18-DEC-26       1       1       YES        TAG20261218T014247
6       B  A  A DISK        18-DEC-26       1       1       YES        TAG20261218T014353
8       B  F  A DISK        18-DEC-26       1       1       YES        PDB_LV0
9       B  F  A DISK        18-DEC-26       1       1       NO         TAG20261218T014531
```

남은 것: 루트(3) · PDB$SEED(5) · FREEPDB1(8) 데이터 파일 백업 각 1벌, 그 뒤의 아카이브 로그 백업(6), 최신 자동 백업(9). 모든 파일을 지금까지 복구하기에 충분합니다.

### 8. FRA 사용량 확인

**확인할 것:** FRA에서 무엇이 얼마나 공간을 쓰는지.

```sql
SELECT file_type, percent_space_used, number_of_files
FROM   v$recovery_area_usage
WHERE  number_of_files > 0;
```

```text
FILE_TYPE               PERCENT_SPACE_USED NUMBER_OF_FILES
----------------------- ------------------ ---------------
ARCHIVED LOG                             0               1
BACKUP PIECE                          8.49               5

2 rows selected.
```

- 백업 조각 5개가 FRA(6GB)의 8.49%를 씁니다.
- `PERCENT_SPACE_RECLAIMABLE` 컬럼은 "공간이 모자라면 오라클이 **자동으로 지울 수 있는**(OBSOLETE 등) 비율"입니다. FRA는 가득 차기 전에 OBSOLETE 파일을 스스로 지우므로, 보관 정책이 곧 FRA의 청소 규칙이기도 합니다.
- 반대로 정책상 필요한 파일로 FRA가 꽉 차면 아카이브를 쓸 수 없어 DB가 멈춥니다(ORA-00257 · ORA-19809). 그 전에 경고 로그에 알림이 남습니다.

### 9. 오래 보관할 백업과 기타 관리 명령(예시)

**확인할 것:** 보관 정책의 예외를 만드는 방법.

이번 실습에서는 실행하지 않았습니다.

```text
RMAN> backup database tag 'YEAR_END_2026' keep until time 'SYSDATE+365';
RMAN> change backup tag 'YEAR_END_2026' nokeep;
RMAN> list expired backup;
RMAN> delete expired backup;
RMAN> catalog start with '/backup/moved/';
RMAN> configure archivelog deletion policy to backed up 1 times to disk;
```

- `KEEP UNTIL`: 보관 정책과 상관없이 정해진 날까지 지키는 **보존 백업**(결산 · 감사용). `KEEP` 백업은 그것만으로 복구할 수 있도록 필요한 아카이브 로그도 함께 백업합니다.
- `CATALOG START WITH`: 다른 곳으로 옮긴 백업 조각을 리포지토리에 다시 등록합니다.
- `ARCHIVELOG DELETION POLICY`: 백업되지 않은 아카이브 로그가 지워지지 않도록 막습니다.

## 자주 하는 오해

- **많이 하는 생각:** "OBSOLETE와 EXPIRED는 같은 말이다."
  **실제로는:** OBSOLETE는 **정책상 필요 없음**(파일은 있음), EXPIRED는 **파일이 없음**(기록만 있음)입니다. 판단 기준이 다릅니다.
- **많이 하는 생각:** "`CROSSCHECK`가 `AVAILABLE`이면 백업으로 복원할 수 있다."
  **실제로는:** `CROSSCHECK`는 파일이 있는지만 봅니다. 내용이 읽히는지는 `RESTORE ... VALIDATE`로 확인합니다.
- **많이 하는 생각:** "`RECOVERY WINDOW OF 7 DAYS`면 7일 넘은 백업은 모두 지워진다."
  **실제로는:** 7일 전 시점으로 복구하는 데 필요하면 그보다 오래된 백업과 아카이브 로그도 남습니다.
- **많이 하는 생각:** "OS에서 백업 파일을 지워도 RMAN이 알아서 안다."
  **실제로는:** RMAN은 `CROSSCHECK` 전까지 모릅니다. 백업 파일은 RMAN 명령(`DELETE`)으로 지우는 것이 원칙입니다.
- **많이 하는 생각:** "복구 카탈로그가 없으면 RMAN을 쓸 수 없다."
  **실제로는:** 컨트롤 파일만으로 충분히 쓸 수 있습니다. 카탈로그는 여러 DB의 기록을 오래 모으거나 스크립트를 저장할 때 더합니다.

## 직접 해 보기

### 문제 1. 정책 해석 ⭐

`REDUNDANCY 2`에서 매일 밤 전체 백업을 받습니다. 목요일 아침 기준으로 OBSOLETE가 아닌 데이터 파일 백업은 어느 날 것인가요?

::: details 정답 보기
가장 최근 2벌, 즉 **화요일 밤과 수요일 밤** 백업입니다. 월요일 밤 이전 백업은 OBSOLETE입니다.
:::

### 문제 2. EXPIRED 만들기와 정리 ⭐⭐

누군가 OS에서 백업 조각 하나를 지웠습니다. 이를 찾아내고 기록을 정리하는 RMAN 명령 순서를 씁니다.

::: details 정답 보기
```text
RMAN> crosscheck backup;
RMAN> list expired backup;
RMAN> delete expired backup;
```
그리고 그 조각이 필요했던 백업이었다면 **새 백업을 바로 받습니다**(`REPORT NEED BACKUP`으로 확인).
:::

### 문제 3. 실습 결과 해석 ⭐⭐

실습 6단계에서 FREEPDB1의 02 레슨 백업(키 4)은 OBSOLETE였지만 루트(키 3)는 아니었습니다. 이유는 무엇인가요?

::: details 정답 보기
5단계에서 FREEPDB1만 새로 백업(`PDB_LV0`)했기 때문입니다. `REDUNDANCY 1`에서는 파일마다 가장 최근 1벌만 있으면 되므로 FREEPDB1 파일의 이전 백업은 필요 없어졌고, 루트 파일은 백업이 여전히 1벌뿐이라 필요합니다. 보관 정책은 **파일 단위**로 판단합니다.
:::

### 문제 4. 검증 명령 고르기 ⭐⭐

다음 각각에 맞는 명령은? ① 현재 데이터 파일에 손상 블록이 있는지 ② 어젯밤 백업으로 정말 복원할 수 있는지 ③ 백업 파일이 디스크에 그대로 있는지

::: details 정답 보기
① `VALIDATE DATABASE`(또는 `BACKUP VALIDATE DATABASE`) ② `RESTORE DATABASE VALIDATE` ③ `CROSSCHECK BACKUP`
:::

### 문제 5. 업무 요구를 정책으로 ⭐⭐⭐

업무 요구가 "지난 14일 안의 어느 시점으로든 복구할 수 있어야 하고, 매년 12월 31일 백업은 5년 보관"입니다. RMAN 설정과 연말 백업 명령을 씁니다.

::: details 정답 보기
```text
RMAN> configure retention policy to recovery window of 14 days;
RMAN> backup database tag 'YEAR_END' keep until time 'SYSDATE+1826';
```
14일 창에는 `RECOVERY WINDOW`, 연말 백업은 정책과 별개인 `KEEP UNTIL`이 맞습니다. 5년치 기록을 지키려면 컨트롤 파일(기본 7일 이후 덮어쓰일 수 있음)보다 **복구 카탈로그**를 두는 것이 좋습니다.
:::

## 확인 퀴즈

1. REDUNDANCY와 RECOVERY WINDOW의 기준은 각각 무엇인가요?
2. OBSOLETE와 EXPIRED의 차이를 판단 기준과 파일 존재 여부로 설명해 보세요.
3. `CROSSCHECK BACKUP`과 `RESTORE DATABASE VALIDATE`는 무엇이 다른가요?
4. `DELETE OBSOLETE`와 `DELETE EXPIRED`를 실행하면 각각 무엇이 지워지나요?
5. 복구 카탈로그를 두면 좋은 점 두 가지는 무엇인가요?

::: details 정답 보기
1. REDUNDANCY는 파일마다 지킬 **백업 벌 수**, RECOVERY WINDOW는 복구할 수 있어야 하는 **기간**입니다.
2. OBSOLETE는 **보관 정책** 기준으로 필요 없는 백업이며 파일은 있습니다. EXPIRED는 **CROSSCHECK** 결과 파일이 없는 백업이며 기록만 남아 있습니다.
3. `CROSSCHECK`는 파일이 있는지만 확인하고, `RESTORE ... VALIDATE`는 백업 조각을 실제로 읽어 복원 가능한지 확인합니다.
4. `DELETE OBSOLETE`는 **파일과 기록**을 모두 지우고, `DELETE EXPIRED`는 이미 없는 파일의 **기록**만 지웁니다.
5. 예: 백업 기록을 컨트롤 파일 보관 기간(기본 7일)보다 오래 지킴, 여러 DB의 기록을 한곳에 모음, RMAN 스크립트 저장, `KEEP FOREVER` 백업 가능.
:::

## 정리

- 보관 정책은 REDUNDANCY(벌 수) 또는 RECOVERY WINDOW(기간)로 정하며, **파일 단위**로 OBSOLETE를 판단합니다.
- OBSOLETE는 정책상 필요 없음(파일 있음), EXPIRED는 파일 없음(기록만 있음)입니다.
- `VALIDATE`는 현재 파일, `RESTORE ... VALIDATE`는 백업 조각, `CROSSCHECK`는 파일 존재만 확인합니다.
- `DELETE OBSOLETE` 전에는 반드시 `REPORT OBSOLETE`로 범위를 확인합니다.
- FRA는 공간이 모자라면 OBSOLETE 파일부터 자동으로 지우므로 보관 정책이 곧 FRA 청소 규칙입니다.
- 복구 카탈로그는 기록을 오래 · 한곳에 보관할 때 더하는 선택 요소입니다.

## 다음 단계

검증된 백업이 준비됐습니다. 이제 실제로 데이터 파일을 지우고 되살립니다. [완전 복구: 데이터 파일을 잃었을 때](./04-complete-recovery)로 넘어갑니다.
