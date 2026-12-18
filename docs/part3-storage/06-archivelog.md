---
title: '아카이브 로그 모드와 FRA'
---

# 아카이브 로그 모드와 FRA

<LessonMeta level="중급" :minutes="45" prev="컨트롤 파일과 온라인 리두 로그를 다중화하고, 리두 로그 그룹 상태를 읽는 법을 배웠습니다." />

## 이번에 배울 것

- 아카이브 로그가 무엇이고, 왜 운영 DB는 **아카이브 로그 모드**로 두는지
- NOARCHIVELOG와 ARCHIVELOG 모드의 장단점 비교
- **FRA**(Fast Recovery Area, 빠른 복구 영역)와 파라미터 `DB_RECOVERY_FILE_DEST` · `DB_RECOVERY_FILE_DEST_SIZE`
- 아카이브 로그 모드로 바꾸는 순서: FRA 지정 → 종료 → MOUNT → `ALTER DATABASE ARCHIVELOG` → OPEN
- `ARCHIVE LOG LIST`, `V$ARCHIVED_LOG`, `V$RECOVERY_FILE_DEST`, `V$RECOVERY_AREA_USAGE`로 점검하기
- FRA가 가득 차면 생기는 일과 대응

## 먼저 알아 둘 것

- 온라인 리두 로그는 그룹을 돌려 가며 쓰고, 마지막 그룹 다음에는 첫 그룹을 덮어쓴다는 것을 [컨트롤 파일과 온라인 리두 로그 다중화](./05-controlfile-redo)에서 배웠습니다.
- STARTUP의 MOUNT 단계(컨트롤 파일만 열고 데이터 파일은 열지 않은 상태)를 [STARTUP과 SHUTDOWN 단계](../part2-instance/02-startup-shutdown)에서 봤습니다. 아카이브 모드 전환은 MOUNT 단계에서만 할 수 있습니다.
- 아카이브 모드는 CDB 전체의 설정입니다. 이 레슨의 SQL은 SYSDBA로 CDB 루트에서 실행합니다.

## 비유로 이해하기

CCTV 녹화기를 생각해 봅니다.

- 녹화기 하드디스크에는 3일치만 들어가서, 3일이 지나면 가장 오래된 영상을 지우고 덮어씁니다. 이것이 **온라인 리두 로그**입니다.
- 덮어쓰기 전에 영상을 **외장 디스크에 옮겨 보관**하면 한 달 전 영상도 볼 수 있습니다. 이 보관본이 **아카이브 로그**이고, 옮겨 두는 운영 방식이 **아카이브 로그 모드**입니다.
- 외장 디스크를 꽂아 두는 전용 선반이 **FRA**입니다. 선반에는 크기 제한이 있어서, 꽉 차면 녹화기는 "옮길 곳이 없으니 더 덮어쓸 수 없다"며 **녹화를 멈춥니다**. 오라클도 똑같이, 아카이브할 곳이 없으면 변경 작업이 멈춥니다.
- 보관 영상이 있으면 "어제 오후 3시 상태"를 재현할 수 있습니다. 보관을 안 했다면 마지막 전체 백업 시점으로만 돌아갈 수 있습니다.

## 개념 설명

### 아카이브 로그가 만들어지는 흐름

```mermaid
flowchart LR
  lgwr["LGWR"] --> cur["CURRENT 그룹"]
  cur -->|"로그 스위치"| full["다 쓴 그룹"]
  full -->|"ARCn이 복사"| arc["아카이브 로그<br/>FRA 안 archivelog 폴더"]
  full -->|"아카이브 끝난 뒤에만"| reuse["재사용(덮어쓰기)"]
  arc --> rman["RMAN 백업 · 복구에 사용"]
```

로그 스위치가 일어나면 다 쓴 그룹을 ARCn(아카이버 프로세스)이 아카이브 로그 파일로 복사합니다. 아카이브 모드에서는 **복사가 끝나기 전에는 그 그룹을 덮어쓰지 않습니다.** 아카이브 로그는 RMAN 백업과 함께 쓰여, 백업 시점 이후의 변경을 다시 적용(복구)하는 데 씁니다.

### NOARCHIVELOG와 ARCHIVELOG 비교

수료 평가에 자주 나오는 비교표입니다.

| 항목 | NOARCHIVELOG | ARCHIVELOG |
|---|---|---|
| 리두 로그 처리 | 다 쓴 그룹을 그냥 덮어씀 | 아카이브한 뒤에 덮어씀 |
| 온라인(열린 상태) 백업 | **불가**. DB를 정상 종료하고 백업해야 함 | 가능. 업무 중 RMAN 백업 |
| 복구 범위 | 마지막 백업 시점까지만(그 뒤 변경은 잃음) | 완전 복구(장애 직전까지) · 시점 복구 가능 |
| 데이터 파일 하나 손실 | 전체 DB를 백업 시점으로 되돌림 | 그 파일만 복원 · 복구, 나머지는 운영 계속 가능 |
| 플래시백 데이터베이스 · Data Guard | 사용 불가 | 사용 가능(전제 조건) |
| 추가 부담 | 없음 | 아카이브 로그 저장 공간, ARCn 입출력, 아카이브 로그 관리(백업 · 삭제) |
| 위험 | 장애 시 데이터 손실 | 아카이브 대상이 가득 차면 DB가 멈춤 |
| 쓰는 곳 | 다시 만들 수 있는 개발 · 테스트 DB | 운영 DB |

정리하면 아카이브 모드의 장점은 **온라인 백업과 장애 직전 · 특정 시점으로의 복구**, 단점은 **저장 공간과 관리 부담, 공간이 차면 DB가 멈추는 위험**입니다.

### FRA: 복구 파일을 한곳에

FRA는 복구에 필요한 파일을 오라클이 알아서 모으고 관리하는 디렉터리(또는 ASM 디스크 그룹)입니다.

| 파라미터 | 뜻 | 설정 순서 |
|---|---|---|
| `DB_RECOVERY_FILE_DEST_SIZE` | FRA에 쓸 수 있는 최대 크기 | **먼저** 설정 |
| `DB_RECOVERY_FILE_DEST` | FRA 위치 | 크기를 정한 다음 설정 |

FRA에 들어가는 파일은 아카이브 로그, RMAN 백업 조각, 컨트롤 파일 자동 백업, 플래시백 로그, (설정에 따라) 다중화된 컨트롤 파일 · 리두 로그 사본입니다. 오라클은 FRA 크기 한도 안에서 **보관 정책상 지워도 되는 파일**(이미 백업된 아카이브 로그, 오래된 백업 등)을 공간이 모자랄 때 자동으로 지웁니다. 보관 정책은 [보관 정책 · 백업 검증 · 복구 카탈로그](../part7-backup/03-retention-catalog)에서 다룹니다.

::: tip FRA 크기와 디스크 크기
`DB_RECOVERY_FILE_DEST_SIZE`는 오라클이 지키는 **논리적 한도**입니다. 실제 디스크가 그보다 작으면 한도에 닿기 전에 디스크가 먼저 찹니다. FRA 한도는 디스크 여유보다 작게 잡고, 다른 용도의 파일이 같은 디스크를 쓰지 않게 합니다.
:::

### FRA가 가득 차면

FRA가 가득 차 아카이브할 수 없으면 ARCn이 멈추고, 모든 리두 그룹이 "아카이브 대기"가 되어 LGWR가 더 쓸 곳이 없게 됩니다. 그러면 **COMMIT과 DML이 멈춥니다**(조회는 됩니다). 경고 로그에는 ORA-19809 · ORA-19815(FRA 한도 초과) 같은 오류가, 새로 접속하는 사용자에게는 ORA-00257(아카이버 오류) 계열 메시지가 나오는 것으로 알려져 있습니다. 이 레슨에서는 이 상황을 재현하지 않았습니다.

대응 순서는 이렇습니다.

1. **확인**: `V$RECOVERY_FILE_DEST`, `V$RECOVERY_AREA_USAGE`로 무엇이 공간을 차지하는지 봅니다.
2. **급한 불**: `DB_RECOVERY_FILE_DEST_SIZE`를 디스크 여유 안에서 늘리면 바로 아카이브가 재개됩니다.
3. **정리**: RMAN으로 아카이브 로그를 백업한 뒤 지웁니다(`BACKUP ARCHIVELOG ALL DELETE INPUT` 등). **OS 명령으로 아카이브 로그를 직접 지우지 않습니다.** 컨트롤 파일 기록과 어긋나 RMAN이 혼란스러워집니다.
4. **재발 방지**: 보관 정책 · 아카이브 백업 주기 · FRA 크기를 다시 정하고 사용률 경보를 겁니다.

## 실습

출력은 2026-12-17에 실습 컨테이너(26ai Free 23.26.4)에서 실행한 결과입니다. 로그 시퀀스 번호 · 아카이브 파일 이름 · 크기는 실행할 때마다 다릅니다.

::: warning 이 실습은 인스턴스를 내렸다 올립니다
아카이브 모드 전환은 `SHUTDOWN` → `STARTUP MOUNT`가 필요합니다. **실습 컨테이너에서만** 하고, 같은 DB를 쓰는 사람이 있으면 미리 알립니다.

- **범위 확인**: `archive log list`, `show parameter db_recovery_file_dest`, FRA로 쓸 디렉터리의 디스크 여유(`df -h`)
- **백업**: `create pfile='/tmp/init_bak.ora' from spfile;`로 파라미터를 백업합니다. 운영이라면 전환 전 마지막 정상 종료 백업을 받아 둡니다.
- **되돌리기**: MOUNT 상태에서 `alter database noarchivelog;` 후 `alter database open;`(아래 "되돌리는 방법" 참고)
:::

### 1단계: 현재 모드 확인

무엇을 확인하는지: 아카이브 모드인지, 아카이브 위치가 어디인지.

```bash
$ mkdir -p /opt/oracle/oradata/fra
```

FRA로 쓸 디렉터리를 먼저 만들었습니다(oracle 사용자가 쓸 수 있어야 합니다).

```sql
archive log list
```

```text
Database log mode              No Archive Mode
Automatic archival             Disabled
Archive destination            /opt/oracle/product/26ai/dbhomeFree/dbs/arch
Oldest online log sequence     6
Current log sequence           5
```

`No Archive Mode`입니다. 아카이브 위치가 오라클 홈 아래 `dbs/arch`로 나오는 것은 FRA도, `LOG_ARCHIVE_DEST_n`도 설정하지 않았을 때의 기본 위치입니다. 시퀀스 번호는 출력 그대로 옮겼으며, 이 단계에서는 첫 두 줄만 보면 됩니다.

### 2단계: FRA 설정

크기를 먼저, 위치를 나중에 정합니다. 무엇을 확인하는지: 두 파라미터가 바뀌는지.

```sql
alter system set db_recovery_file_dest_size=6g scope=both;
alter system set db_recovery_file_dest='/opt/oracle/oradata/fra' scope=both;
```

```text
System altered.

System altered.
```

크기를 정하지 않고 위치부터 설정하면 오류가 납니다(크기가 필요하다는 오류, 이 실습에서는 재현하지 않았습니다). `SCOPE=BOTH`이므로 지금 메모리와 spfile에 모두 반영됩니다. 6GB는 실습용 값입니다. 운영은 하루 아카이브 생성량 × 보관 일수 + 백업 크기로 계산합니다.

### 3단계: MOUNT 상태에서 아카이브 모드로 전환

무엇을 확인하는지: `ALTER DATABASE ARCHIVELOG`는 MOUNT에서 실행합니다.

```sql
shutdown immediate
startup mount
alter database archivelog;
alter database open;
```

```text
Database closed.
Database dismounted.
ORACLE instance shut down.
ORACLE instance started.

Total System Global Area 1603452272 bytes
Fixed Size                  5086576 bytes
Variable Size             452984832 bytes
Database Buffers         1140850688 bytes
Redo Buffers                4530176 bytes
Database mounted.

Database altered.

Database altered.
```

- `SHUTDOWN IMMEDIATE`로 **정상 종료**합니다. `SHUTDOWN ABORT` 후에는 아카이브 모드로 바꿀 수 없다고 알려져 있습니다(인스턴스 복구가 필요한 상태이기 때문).
- 첫 `Database altered.`가 아카이브 모드 전환, 두 번째가 OPEN입니다.

### 4단계: 바뀐 모드 확인

```sql
archive log list
```

```text
Database log mode              Archive Mode
Automatic archival             Enabled
Archive destination            USE_DB_RECOVERY_FILE_DEST
Oldest online log sequence     6
Next log sequence to archive   6
Current log sequence           5
```

`Archive Mode`, 자동 아카이브 `Enabled`, 아카이브 위치는 `USE_DB_RECOVERY_FILE_DEST`(FRA)입니다. 출력에 `Next log sequence to archive` 줄이 새로 생겼습니다.

### 5단계: 아카이브 로그 만들어 보기

로그 스위치를 일으켜 아카이브 로그가 생기는지 봅니다.

```sql
alter system switch logfile;
alter system archive log current;
col name for a90
select sequence#, name, round(blocks*block_size/1024) kb from v$archived_log order by 1;
```

```text
System altered.

System altered.

 SEQUENCE# NAME                                                                                               KB
---------- ------------------------------------------------------------------------------------------ ----------
         6 /opt/oracle/oradata/fra/FREE/archivelog/2026_12_17/o1_mf_1_6_ol8vj9w1_.arc                       1510
         7 /opt/oracle/oradata/fra/FREE/archivelog/2026_12_17/o1_mf_1_7_ol8vjb59_.arc                          1

2 rows selected.
```

| 관찰 | 뜻 |
|---|---|
| `fra/FREE/archivelog/2026_12_17/` | FRA 아래 DB 이름 · 파일 종류 · 날짜별 폴더를 오라클이 만듭니다. |
| `o1_mf_1_6_...arc` | OMF 이름 규칙: 스레드 1, 시퀀스 6. 뒤의 문자열은 실행마다 다릅니다. |
| 시퀀스 6은 1510KB, 7은 1KB | 200MB 그룹이지만 아카이브 로그는 **실제로 쓴 만큼만** 복사합니다. 7번은 바로 스위치해서 거의 비어 있습니다. |

`SWITCH LOGFILE`은 스위치만 하고 아카이브는 백그라운드로 진행하며, `ARCHIVE LOG CURRENT`는 스위치한 그룹의 아카이브가 끝날 때까지 기다립니다. 백업 스크립트에서 "지금까지의 변경을 아카이브로 확정"할 때 뒤의 것을 씁니다.

### 6단계: FRA 사용량 점검

무엇을 확인하는지: FRA 한도 · 사용량 · 파일 종류별 비율.

```sql
select space_limit/1024/1024 lim_mb, space_used/1024/1024 used_mb, number_of_files from v$recovery_file_dest;
select file_type, percent_space_used, number_of_files from v$recovery_area_usage where number_of_files>0;
```

```text
    LIM_MB    USED_MB NUMBER_OF_FILES
---------- ---------- ---------------
      6144 1.47509766               2

1 row selected.

FILE_TYPE               PERCENT_SPACE_USED NUMBER_OF_FILES
----------------------- ------------------ ---------------
ARCHIVED LOG                           .02               2

1 row selected.
```

한도 6,144MB 중 약 1.5MB를 아카이브 로그 2개가 쓰고 있습니다. 운영에서는 `V$RECOVERY_AREA_USAGE`의 `PERCENT_SPACE_RECLAIMABLE`(자동으로 지울 수 있는 비율)도 함께 봅니다. 사용률이 높아도 회수 가능 비율이 높으면 오라클이 알아서 공간을 만듭니다.

### 7단계: PDB 상태 확인

인스턴스를 내렸다 올린 뒤에는 PDB가 열렸는지 확인합니다.

```sql
show pdbs
```

```text
    CON_ID CON_NAME                       OPEN MODE  RESTRICTED
---------- ------------------------------ ---------- ----------
         2 PDB$SEED                       READ ONLY  NO
         3 FREEPDB1                       READ WRITE NO
```

`FREEPDB1`이 `READ WRITE`로 열렸습니다. 이 실습 DB는 앞서 `alter pluggable database freepdb1 save state;`로 PDB 상태를 저장해 두었기 때문에 CDB를 열 때 PDB도 자동으로 열립니다. 저장하지 않았다면 `MOUNTED`로 남아 `alter pluggable database freepdb1 open;`이 필요합니다.

이틀째(2026-12-18)에 다시 확인하면 이 DB는 계속 아카이브 모드이며, 리두 그룹의 `ARC`가 아카이브가 끝난 그룹은 `YES`로 바뀌어 있습니다.

```sql
select group#, sequence#, members, archived, status from v$log order by 1;
select log_mode from v$database;
```

```text
    GROUP#  SEQUENCE#    MEMBERS ARC STATUS
---------- ---------- ---------- --- ----------------
         1         10          2 YES INACTIVE
         2         11          2 YES INACTIVE
         3         12          2 NO  CURRENT

3 rows selected.

LOG_MODE
------------
ARCHIVELOG

1 row selected.
```

CURRENT 그룹은 아직 다 쓰지 않았으니 `ARC = NO`가 정상입니다.

### 되돌리는 방법(실행하지 않음)

이 DB는 Part 7(백업과 복구) 실습에서 아카이브 모드가 필요하므로 되돌리지 않았습니다. 형태만 봅니다.

```sql
shutdown immediate
startup mount
alter database noarchivelog;
alter database open;
archive log list
```

::: danger NOARCHIVELOG로 되돌리면
되돌린 순간부터 온라인 백업을 할 수 없고, 이전에 받은 온라인 백업으로는 완전 복구를 할 수 없게 됩니다. 운영 DB에서는 하지 않습니다. 실습 컨테이너에서만 합니다.
:::

## 자주 하는 오해

- **많이 하는 생각:** "아카이브 로그 모드면 백업이 자동으로 된다."
  **실제로는:** 아카이브 로그는 백업 **이후의 변경**을 담을 뿐입니다. 기준이 되는 데이터 파일 백업(RMAN)이 따로 있어야 복구할 수 있습니다.
- **많이 하는 생각:** "FRA가 차면 오래된 아카이브 로그가 알아서 지워진다."
  **실제로는:** 보관 정책상 지워도 되는 파일(이미 백업된 것 등)만 지웁니다. 아카이브 로그를 한 번도 백업하지 않았다면 지울 수 있는 파일이 없어 DB가 멈춥니다.
- **많이 하는 생각:** "아카이브 로그는 OS에서 `rm`으로 지워도 된다."
  **실제로는:** 컨트롤 파일에는 여전히 "있다"고 기록돼 FRA 사용량 계산과 RMAN 복구가 어긋납니다. RMAN의 `DELETE` 명령으로 지웁니다. 이미 지웠다면 RMAN `CROSSCHECK ARCHIVELOG ALL` 후 `DELETE EXPIRED ARCHIVELOG ALL`로 기록을 정리합니다.
- **많이 하는 생각:** "아카이브 모드는 열린 상태에서 바로 켤 수 있다."
  **실제로는:** 정상 종료 후 MOUNT 상태에서만 바꿀 수 있습니다. 그래서 운영 DB는 처음 만들 때부터 아카이브 모드로 둡니다.

## 직접 해 보기

### 문제 1. 모드 확인 ⭐

SQL*Plus 명령 없이 SQL만으로 지금 DB가 아카이브 모드인지 확인합니다.

::: details 정답 보기
```sql
select log_mode from v$database;
```

이 실습 DB는 2026-12-18 기준 `ARCHIVELOG`입니다.
:::

### 문제 2. 오늘 만든 아카이브 로그 크기 ⭐⭐

오늘 생성된 아카이브 로그의 개수와 합계 크기(MB)를 구합니다.

::: details 정답 보기
```sql
select count(*) cnt, round(sum(blocks*block_size)/1024/1024,1) mb
  from v$archived_log where first_time >= trunc(sysdate) and deleted='NO';
```

하루 생성량을 며칠 기록해 두면 FRA 크기를 계산할 수 있습니다. 이 SQL은 이 레슨에서 실행하지 않았습니다.
:::

### 문제 3. FRA 크기 계산 ⭐⭐

하루 아카이브 생성량이 평균 20GB, 아카이브 로그를 FRA에 3일 보관, 그 밖에 FRA에 두는 백업이 100GB입니다. `DB_RECOVERY_FILE_DEST_SIZE`를 얼마로 잡고, 무엇을 더 확인하나요?

::: details 정답 보기
20GB × 3일 + 100GB = 160GB가 최소입니다. 생성량이 몰리는 날(월말 배치 등)을 감안해 여유를 더해 200GB 정도로 잡고, 실제 디스크 여유가 그보다 넉넉한지 확인합니다. 그리고 `V$RECOVERY_AREA_USAGE` 사용률에 경보를 겁니다. 숫자는 예시입니다.
:::

### 문제 4. 순서 맞히기 ⭐

다음을 아카이브 모드 전환 순서대로 놓습니다. (가) `alter database open` (나) `startup mount` (다) `alter system set db_recovery_file_dest=...` (라) `shutdown immediate` (마) `alter database archivelog` (바) `alter system set db_recovery_file_dest_size=...`

::: details 정답 보기
(바) → (다) → (라) → (나) → (마) → (가)

FRA 크기 → FRA 위치 → 정상 종료 → MOUNT → 아카이브 모드 → OPEN
:::

### 문제 5. DB가 멈췄다 ⭐⭐⭐

오전 10시부터 사용자들이 "저장 버튼을 누르면 화면이 멈춘다"고 합니다. 조회는 됩니다. 경고 로그에 ORA-19815가 보입니다. 원인과 조치 순서를 씁니다.

::: details 정답 보기
FRA가 한도에 닿아 아카이브할 수 없고, 그래서 리두 그룹을 재사용하지 못해 COMMIT · DML이 멈춘 상황입니다.

1. `select * from v$recovery_area_usage;`로 무엇이 공간을 쓰는지 확인
2. 급한 불: 디스크 여유가 있으면 `alter system set db_recovery_file_dest_size=더큰값 scope=both;` → 아카이브가 재개되면서 업무가 풀림
3. 정리: RMAN으로 아카이브 로그를 백업하고 지움(OS `rm` 금지)
4. 재발 방지: 아카이브 백업 주기 · 보관 정책 · FRA 크기 재산정, 사용률 경보

[장애 대응 사례집](../part9-completion/02-incident-cases)에서 비슷한 사례를 더 다룹니다.
:::

## 확인 퀴즈

1. 아카이브 로그 모드의 장점 두 가지와 단점 두 가지를 쓰세요.
2. NOARCHIVELOG 모드에서 데이터 파일 하나를 잃으면 어디까지 복구할 수 있나요?
3. FRA를 설정할 때 두 파라미터 중 무엇을 먼저 설정하나요?
4. `ALTER DATABASE ARCHIVELOG`는 어느 상태에서 실행하나요?
5. FRA가 가득 차면 DB에 어떤 일이 생기나요?

::: details 정답 보기
1. 장점: 온라인 백업 가능, 장애 직전까지 완전 복구 · 시점 복구 가능(플래시백 데이터베이스 · Data Guard의 전제). 단점: 아카이브 로그 저장 공간과 관리 부담, 아카이브 대상이 가득 차면 DB가 멈춤.
2. 마지막 (정상 종료 상태에서 받은) 전체 백업 시점까지만 복구할 수 있고, 그 뒤 변경은 잃습니다.
3. `DB_RECOVERY_FILE_DEST_SIZE`(크기)를 먼저, `DB_RECOVERY_FILE_DEST`(위치)를 다음에 설정합니다.
4. 정상 종료 후 MOUNT 상태에서 실행합니다.
5. 아카이브할 수 없어 리두 그룹을 재사용하지 못하고, COMMIT과 DML이 멈춥니다(조회는 됨).
:::

## 정리

- 아카이브 로그는 덮어쓰기 전의 온라인 리두 로그 사본이며, 온라인 백업과 완전 · 시점 복구를 가능하게 합니다.
- 아카이브 모드의 대가는 저장 공간 · 관리 부담과, 공간이 차면 DB가 멈추는 위험입니다.
- FRA는 크기 → 위치 순서로 설정하고, 아카이브 모드는 정상 종료 → MOUNT → `ALTER DATABASE ARCHIVELOG` → OPEN 순서로 켭니다.
- `ARCHIVE LOG LIST`, `V$ARCHIVED_LOG`, `V$RECOVERY_FILE_DEST`, `V$RECOVERY_AREA_USAGE`로 점검합니다.
- 아카이브 로그는 OS에서 지우지 않고 RMAN으로 관리합니다.

## 다음 단계

저장 구조를 마쳤습니다. 이제 이 공간을 쓸 사람을 만들고 권한을 줍니다. [Part 4. 사용자와 보안](../part4-security/)으로 넘어갑니다.
