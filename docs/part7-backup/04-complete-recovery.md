---
title: '완전 복구: 데이터 파일을 잃었을 때'
---

# 완전 복구: 데이터 파일을 잃었을 때

<LessonMeta level="고급" :minutes="50" prev="보관 정책으로 백업을 정리하고, VALIDATE와 CROSSCHECK로 백업을 검증했습니다." />

## 이번에 배울 것

- 데이터 파일이 사라지면 어떤 오류가 언제 나는지(ORA-01116 · ORA-01110 · ORA-27041)
- 왜 파일을 지운 직후에는 조회가 성공하기도 하는지(버퍼 캐시)
- PDB를 연 채로 **데이터 파일 하나만** 오프라인 → 복원 → 복구 → 온라인하는 완전 복구
- 백업 **이후에** 커밋한 행이 아카이브 로그로 되살아나는 것 확인
- SYSTEM · UNDO 파일을 잃었을 때, 원래 위치에 쓸 수 없을 때(`SET NEWNAME`)의 차이
- 26ai에서 사라진 Data Recovery Advisor(`LIST FAILURE`)

## 먼저 알아 둘 것

- DB가 ARCHIVELOG 모드이고, 03 레슨에서 받은 FREEPDB1 백업(태그 `PDB_LV0`)이 있어야 합니다.
- 지울 파일은 **파일 번호 23**, `FREEPDB1:OAW_DATA` 테이블스페이스의 `/opt/oracle/oradata/FREE/FREEPDB1/oaw_data01.dbf`입니다. `SHOP.CUSTOMERS`와 `SHOP.ORDERS`가 들어 있습니다(02 레슨 `REPORT SCHEMA`).
- 01 레슨의 결정 표에서 "미디어: 일반 데이터 파일" 줄입니다. 데이터 손실 없음, `RESETLOGS` 불필요.
- 출력은 2026-12-18에 실제로 실행한 결과입니다. SID · 시각 · 조각 이름은 실행할 때마다 다릅니다.

::: danger 실습 컨테이너에서만
이 레슨은 `rm`으로 **데이터 파일을 실제로 지웁니다.** 반드시 이 위키의 실습 컨테이너(`oaw-db`)에서만 하고, 회사 서버나 다른 사람이 함께 쓰는 DB에서는 절대 하지 않습니다. 시작하기 전에 아래 1단계의 **사전 백업 확인**을 건너뛰지 않습니다.
:::

## 비유로 이해하기

도서관 서고(테이블스페이스)의 책장 하나(데이터 파일)가 무너졌습니다. 도서관 전체를 닫을 필요는 없습니다.

1. 무너진 책장 앞에 "**이용 중지**" 줄을 칩니다(`OFFLINE`). 다른 서고는 계속 엽니다.
2. 창고에서 지난주에 찍어 둔 **책장 사진대로 책을 다시 꽂습니다**(`RESTORE`). 지난주 모습입니다.
3. 지난주 이후의 **대출 · 반납 기록부**를 보며 바뀐 것을 하나씩 반영합니다(`RECOVER`, 아카이브 로그와 온라인 리두 적용).
4. 줄을 걷습니다(`ONLINE`). 무너지기 직전과 똑같은 책장입니다.

기록부가 한 장도 빠지지 않았기 때문에 잃은 책이 없습니다. 이것이 **완전 복구**입니다.

## 개념 설명

### 데이터 파일 손실이 드러나는 때

```mermaid
flowchart TD
  rm["데이터 파일이 사라짐"] --> cache{"필요한 블록이<br/>버퍼 캐시에 있나?"}
  cache -->|"있음"| ok["조회 성공<br/>아직 모름"]
  cache -->|"없음"| read["파일을 열려고 함"]
  read --> err["ORA-01116 · ORA-01110<br/>ORA-27041"]
  ok -->|"체크포인트 · 캐시 비우기"| read
```

오라클은 블록이 **버퍼 캐시에 있으면 파일을 읽지 않습니다.** 그래서 파일이 사라진 직후에는 조회가 성공할 수 있고, 캐시에서 밀려나거나 DBWn이 그 파일에 쓰려고 할 때 비로소 오류가 납니다. 실습에서는 오류를 바로 보려고 `ALTER SYSTEM FLUSH BUFFER_CACHE`로 캐시를 비웁니다. 운영에서 이 명령을 쓰면 모든 세션이 디스크에서 다시 읽느라 느려지므로 쓰지 않습니다.

### 복구 절차와 DB 상태

| 잃은 파일 | DB · PDB 상태 | 절차 |
|---|---|---|
| 일반 데이터 파일(사용자 데이터) | **열린 채로** | 파일 `OFFLINE` → `RESTORE` → `RECOVER` → `ONLINE` |
| PDB의 SYSTEM · UNDO 파일 | 그 **PDB를 닫고**(다른 PDB는 계속) | `ALTER PLUGGABLE DATABASE ... CLOSE ABORT` → 복원 · 복구 → `OPEN` |
| CDB 루트의 SYSTEM · UNDO 파일 | **MOUNT** 상태 | `SHUTDOWN ABORT` → `STARTUP MOUNT` → 복원 · 복구 → `OPEN` |
| 테이블스페이스 전체 | 열린 채로 | `ALTER TABLESPACE ... OFFLINE IMMEDIATE` → `RESTORE TABLESPACE` → `RECOVER TABLESPACE` → `ONLINE` |
| 디스크가 망가져 원래 경로를 쓸 수 없음 | 열린 채로 | `SET NEWNAME`으로 새 위치에 복원 → `SWITCH DATAFILE` → 복구 |

SYSTEM 테이블스페이스는 데이터 딕셔너리가 있어서 열린 상태로 오프라인할 수 없고, UNDO는 진행 중인 트랜잭션이 쓰고 있어서 마찬가지입니다. 그래서 그 컨테이너를 닫거나 MOUNT 상태에서 복구합니다.

### OFFLINE이 필요한 이유

열려 있는 파일에 RMAN이 복원 파일을 덮어쓸 수는 없습니다. `OFFLINE`하면 오라클이 그 파일을 더는 쓰지 않고, 그 파일의 객체를 쓰는 SQL만 오류(ORA-00376)를 받습니다. 다른 테이블스페이스의 업무는 계속됩니다. 파일을 `OFFLINE`하면 `V$DATAFILE.STATUS`가 `RECOVER`로 바뀌는데, "다시 온라인하려면 복구가 필요하다"는 표시입니다.

::: info NOARCHIVELOG라면
NOARCHIVELOG 모드에서는 데이터 파일 하나를 `OFFLINE`할 수 없고 `OFFLINE DROP`만 가능하며, 백업 이후의 리두가 없으므로 이 레슨처럼 최신으로 되살릴 수 없습니다. 01 레슨의 "NOARCHIVELOG 모드에서 가능한 복구" 표를 다시 봅니다.
:::

### Data Recovery Advisor가 없어졌다

19c까지는 RMAN에 장애를 진단하고 복구 스크립트를 만들어 주는 **Data Recovery Advisor**가 있었습니다(`LIST FAILURE` → `ADVISE FAILURE` → `REPAIR FAILURE`). 이 기능은 23ai에서 지원이 중단(desupport)된 것으로 알려져 있고, 이 실습 환경(26ai 23.26.4)의 RMAN에서 실행하면 **명령 자체를 모른다는 구문 오류**가 납니다. 아래는 상태를 바꾸지 않는 명령이라 2026-12-18에 직접 실행한 결과입니다.

```text
RMAN> list failure;
RMAN-00571: ===========================================================
RMAN-00569: =============== ERROR MESSAGE STACK FOLLOWS ===============
RMAN-00571: ===========================================================
RMAN-00558: error encountered while parsing input commands
RMAN-01009: syntax error: found "failure": expecting one of: "all, archivelog, backed, backuppiece, backupset, backup, blocking, completed, connected_users, controlfilecopy, copy, datafilecopy, db_unique_name, device, expired, foreign, global, guid, incarnation, like, proxy, preplugin, raftlog, recoverable, restore, script, tag, waiting"
RMAN-01007: at line 1 column 6 file: standard input
```

`LIST` 뒤에 올 수 있는 단어 목록에 `failure`가 없습니다. 26ai에서는 이 레슨처럼 **오류 메시지와 경고 로그로 직접 판단**하고, `RESTORE ... PREVIEW`나 `VALIDATE`로 필요한 백업을 확인합니다.

::: info 19c에서는
19c에서는 `LIST FAILURE`, `ADVISE FAILURE`, `REPAIR FAILURE PREVIEW`, `REPAIR FAILURE`를 쓸 수 있습니다(단일 인스턴스 기준으로 알려져 있음). 이 레슨의 수동 절차(OFFLINE → RESTORE → RECOVER → ONLINE)는 19c와 26ai 모두에서 같고, Advisor가 만들어 주던 스크립트도 결국 이 절차입니다.
:::

## 실습

### 1. 사전 백업 확인

**확인할 것:** 파일 23을 복원할 백업이 있고 읽을 수 있는지. **이 단계가 확인되지 않으면 2단계로 넘어가지 않습니다.**

```text
RMAN> list backup of datafile 23 summary;
RMAN> restore datafile 23 validate;
RMAN> report need backup;
```

이번 실습에서는 03 레슨에서 이미 확인한 결과로 갈음했습니다. 03 레슨 7단계 `LIST BACKUP SUMMARY`에 FREEPDB1 백업(키 8, 태그 `PDB_LV0`)이 있었고, 2단계 `RESTORE DATABASE VALIDATE`와 4단계 `REPORT NEED BACKUP`이 문제없이 끝났습니다. 직접 따라 할 때는 위 세 명령을 실행해 파일 23의 백업이 목록에 나오는지, `validate`가 오류 없이 끝나는지 확인합니다.

### 2. 백업 이후에 행 추가하기

**확인할 것:** 백업에 없는 변경이 복구 후에도 살아 있는지 보려고 표시용 행을 넣습니다.

```sql
ALTER SESSION SET CONTAINER = FREEPDB1;
INSERT INTO shop.customers VALUES (5001, 'AFTER_BACKUP', 'GOLD', SYSDATE);
COMMIT;
SELECT COUNT(*) FROM shop.customers;
```

```text
Session altered.

1 row created.

Commit complete.

  COUNT(*)
----------
      1001

1 row selected.
```

CDB 루트에서 현재 리두를 아카이브합니다. 이 행의 리두가 아카이브 로그에 확실히 들어가게 하려는 것입니다(하지 않아도 온라인 리두에서 복구됩니다).

```sql
ALTER SYSTEM ARCHIVE LOG CURRENT;
```

```text
System altered.
```

### 3. 데이터 파일 지우기(장애 만들기)

**확인할 것:** 파일이 사라진 뒤 조회하면 어떤 오류가 나는지.

```bash
$ rm -v /opt/oracle/oradata/FREE/FREEPDB1/oaw_data01.dbf
```

```text
removed '/opt/oracle/oradata/FREE/FREEPDB1/oaw_data01.dbf'
```

버퍼 캐시를 비워, 다음 조회가 파일을 직접 읽게 만듭니다(실습 전용).

```sql
ALTER SYSTEM FLUSH BUFFER_CACHE;
```

```text
System altered.
```

`SHOP`으로 접속해 조회합니다.

```bash
$ sqlplus shop/Oaw_Lab_2026@//localhost:1521/FREEPDB1
```

```sql
SELECT COUNT(*) FROM customers;
```

```text
select count(*) from customers
                     *
ERROR at line 1:
ORA-01116: error in opening database file 23
ORA-01110: data file 23: '/opt/oracle/oradata/FREE/FREEPDB1/oaw_data01.dbf'
ORA-27041: unable to open file
Linux-x86_64 Error: 2: No such file or directory
Additional information: 3
Help: https://docs.oracle.com/error-help/db/ora-01116/
```

오류 스택을 아래에서 위로 읽으면 원인이 분명합니다.

| 줄 | 뜻 |
|---|---|
| `Linux-x86_64 Error: 2: No such file or directory` | OS가 "파일이 없다"고 답함(errno 2) |
| `ORA-27041: unable to open file` | 오라클의 OS 계층이 파일을 열지 못함 |
| `ORA-01110: data file 23: '...'` | 문제의 **파일 번호와 경로** |
| `ORA-01116: error in opening database file 23` | 데이터 파일을 여는 데 실패 |

이 세 오류가 함께 나오면 "파일 23이 디스크에 없다"는 미디어 장애입니다. 파일 번호 23을 기억해 둡니다.

### 4. 파일 오프라인

**확인할 것:** 파일 하나만 오프라인되고 상태가 `RECOVER`로 바뀌는지.

```sql
-- SYSDBA로 접속
ALTER SESSION SET CONTAINER = FREEPDB1;
ALTER DATABASE DATAFILE 23 OFFLINE;
SELECT file#, status FROM v$datafile WHERE file# = 23;
```

```text
Session altered.

Database altered.

     FILE# STATUS
---------- -------
        23 RECOVER

1 row selected.
```

PDB 안에서 실행했으므로 FREEPDB1의 파일 23만 오프라인됩니다. FREEPDB1의 다른 테이블스페이스와 다른 PDB는 계속 쓸 수 있습니다.

### 5. 복원과 복구

**확인할 것:** 어느 백업 조각에서 복원하고, 리두가 적용되는지.

```bash
$ rman target /
```

```text
RMAN> restore datafile 23;
Starting restore at 18-DEC-26
using target database control file instead of recovery catalog
allocated channel: ORA_DISK_1
channel ORA_DISK_1: SID=34 device type=DISK

channel ORA_DISK_1: starting datafile backup set restore
channel ORA_DISK_1: specifying datafile(s) to restore from backup set
channel ORA_DISK_1: restoring datafile 00023 to /opt/oracle/oradata/FREE/FREEPDB1/oaw_data01.dbf
channel ORA_DISK_1: reading from backup piece /opt/oracle/oradata/fra/FREE/607EBA1B6BE10E8AE0636402000A9BD7/backupset/2026_12_18/o1_mf_nnndf_PDB_LV0_ol941dtd_.bkp
channel ORA_DISK_1: piece handle=/opt/oracle/oradata/fra/FREE/607EBA1B6BE10E8AE0636402000A9BD7/backupset/2026_12_18/o1_mf_nnndf_PDB_LV0_ol941dtd_.bkp tag=PDB_LV0
channel ORA_DISK_1: restored backup piece 1
channel ORA_DISK_1: restore complete, elapsed time: 00:00:03
Finished restore at 18-DEC-26


RMAN> recover datafile 23;
Starting recover at 18-DEC-26
using channel ORA_DISK_1

starting media recovery
media recovery complete, elapsed time: 00:00:01

Finished recover at 18-DEC-26
```

- `restoring datafile 00023 to ...`: 원래 경로에 파일을 다시 만듭니다.
- `reading from backup piece ...PDB_LV0...`: 03 레슨에서 받은 FREEPDB1 백업을 RMAN이 **스스로 골랐습니다.** 어떤 백업을 쓸지 지정하지 않아도 리포지토리를 보고 가장 알맞은 것을 고릅니다.
- `media recovery complete`: 백업 이후의 리두(아카이브 로그 + 온라인 리두)를 적용했습니다. 필요한 아카이브 로그가 FRA에 있어서 따로 복원할 필요가 없었고, 변경이 적어 1초 만에 끝났습니다. 아카이브 로그가 백업에만 있으면 RMAN이 그것도 자동으로 복원해 적용합니다.

복원만 하고 복구하지 않은 채 `ONLINE`하면 파일이 백업 시점이라 ORA-01113(복구 필요)이 납니다.

### 6. 온라인하고 데이터 확인

**확인할 것:** 파일이 `ONLINE`이 되고, 백업 **이후에** 넣은 5001번 행이 살아 있는지.

```sql
ALTER SESSION SET CONTAINER = FREEPDB1;
ALTER DATABASE DATAFILE 23 ONLINE;
SELECT file#, status FROM v$datafile WHERE file# = 23;
SELECT COUNT(*) FROM shop.customers;
SELECT cust_name FROM shop.customers WHERE cust_id = 5001;
```

```text
Session altered.

Database altered.

     FILE# STATUS
---------- -------
        23 ONLINE

1 row selected.

  COUNT(*)
----------
      1001

1 row selected.

CUST_NAME
--------------------------------------------------
AFTER_BACKUP

1 row selected.
```

- 행 수가 장애 전과 같은 1,001입니다.
- `AFTER_BACKUP` 행은 **백업에는 없던 행**입니다. 리두를 적용해 되살아났으므로 **데이터 손실이 없는 완전 복구**입니다.
- `RESETLOGS`도, DB 재시작도 없었습니다. 장애 동안 영향을 받은 것은 `OAW_DATA` 테이블스페이스를 쓰는 SQL뿐이었습니다.

### 7. 복구 후 할 일

**확인할 것:** 같은 장애에 다시 대비합니다.

1. 경고 로그에서 파일이 사라진 원인(디스크 오류, 사람의 실수)을 찾습니다.
2. `VALIDATE DATAFILE 23`으로 복구한 파일에 손상이 없는지 확인합니다.
3. 새 백업이 필요하지는 않지만(백업 + 아카이브 로그가 그대로 유효), 원인이 디스크라면 다른 파일도 점검하고 백업을 받아 둡니다.

### 8. 다른 경우의 명령(예시)

**확인할 것:** 결정 표의 다른 줄에 해당하는 명령 모양.

이번 실습에서는 실행하지 않았습니다.

**원래 디스크를 쓸 수 없어 새 위치에 복원할 때**

파일 `OFFLINE` · `ONLINE`은 4 · 6단계처럼 SQL\*Plus에서 PDB로 들어가 실행하고, 그 사이에 RMAN에서 아래 블록을 실행합니다.

```text
RMAN> run {
  set newname for datafile 23 to '/u02/oradata/FREEPDB1/oaw_data01.dbf';
  restore datafile 23;
  switch datafile 23;
  recover datafile 23;
}
```

`SET NEWNAME`은 복원할 위치를 바꾸고, `SWITCH`는 컨트롤 파일에 기록된 파일 경로를 새 위치로 바꿉니다. `SET NEWNAME`은 `RUN` 블록 안에서만 쓸 수 있습니다.

**CDB 루트의 SYSTEM 파일(파일 1)을 잃었을 때**

```text
RMAN> shutdown abort;
RMAN> startup mount;
RMAN> restore datafile 1;
RMAN> recover datafile 1;
RMAN> alter database open;
```

SYSTEM을 잃으면 인스턴스가 스스로 내려가는 경우가 많고, 모든 PDB가 함께 멈춥니다. 그래서 루트의 SYSTEM · UNDO는 다중화된 스토리지에 두고 백업을 자주 검증합니다.

## 자주 하는 오해

- **많이 하는 생각:** "데이터 파일이 하나 사라지면 DB를 내리고 전체를 복원해야 한다."
  **실제로는:** ARCHIVELOG 모드에서 일반 데이터 파일이라면 DB를 연 채로 그 파일만 복원 · 복구합니다. 다른 업무는 계속됩니다.
- **많이 하는 생각:** "파일을 지웠는데 조회가 되니 문제없다."
  **실제로는:** 블록이 버퍼 캐시에 있어서 성공했을 뿐입니다. 캐시에서 밀려나는 순간 ORA-01116이 납니다. 파일이 없다는 사실을 알면 바로 복구합니다.
- **많이 하는 생각:** "백업 이후의 데이터는 잃는다."
  **실제로는:** 백업 이후의 리두(아카이브 + 온라인)가 모두 있으면 마지막 커밋까지 되살아납니다. 실습의 `AFTER_BACKUP` 행이 그 증거입니다.
- **많이 하는 생각:** "`RESTORE`만 하면 바로 `ONLINE`할 수 있다."
  **실제로는:** 복원한 파일은 백업 시점이라 `RECOVER`로 리두를 적용해야 합니다. 건너뛰면 ORA-01113이 납니다.
- **많이 하는 생각:** "26ai에서도 `LIST FAILURE`로 진단하면 된다."
  **실제로는:** 이 실습 환경에서는 구문 오류(RMAN-01009)입니다. 오류 스택의 `ORA-01110`에서 파일 번호를 읽고 직접 절차를 진행합니다.

## 직접 해 보기

### 문제 1. 오류 읽기 ⭐

아래 오류에서 잃은 파일의 번호와 경로, 원인을 읽어 냅니다.

```text
ORA-01116: error in opening database file 19
ORA-01110: data file 19: '/opt/oracle/oradata/FREE/FREEPDB1/users01.dbf'
ORA-27041: unable to open file
Linux-x86_64 Error: 2: No such file or directory
```

::: details 정답 보기
파일 번호 **19**, 경로 `/opt/oracle/oradata/FREE/FREEPDB1/users01.dbf`(`FREEPDB1:USERS`), 원인은 OS에 파일이 없음(errno 2)입니다.
:::

### 문제 2. 복구 명령 쓰기 ⭐⭐

문제 1의 파일을 PDB를 연 채로 복구하는 명령을 SQL과 RMAN으로 순서대로 씁니다.

::: details 정답 보기
```sql
ALTER SESSION SET CONTAINER = FREEPDB1;
ALTER DATABASE DATAFILE 19 OFFLINE;
```
```text
RMAN> restore datafile 19;
RMAN> recover datafile 19;
```
```sql
ALTER SESSION SET CONTAINER = FREEPDB1;
ALTER DATABASE DATAFILE 19 ONLINE;
```
:::

### 문제 3. 테이블스페이스 단위로 ⭐⭐

`FREEPDB1:OAW_DATA`에 데이터 파일이 여러 개이고 모두 같은 디스크에 있었는데 그 디스크가 고장 났습니다(다른 경로에 새 디스크 `/u02` 준비됨). 어떤 방법으로 복구하나요?

::: details 정답 보기
테이블스페이스를 `OFFLINE IMMEDIATE`하고, `RUN` 블록 안에서 파일마다 `SET NEWNAME`으로 `/u02` 경로를 지정한 뒤 `RESTORE TABLESPACE freepdb1:oaw_data` → `SWITCH DATAFILE ALL` → `RECOVER TABLESPACE freepdb1:oaw_data` → `ONLINE`합니다. 파일이 많으면 `SET NEWNAME FOR TABLESPACE ... TO '/u02/%b'`처럼 한 번에 지정할 수도 있습니다.
:::

### 문제 4. 결정 표 적용 ⭐⭐

다음 각각의 DB 상태(열린 채 · PDB만 닫음 · MOUNT)를 고릅니다. ① FREEPDB1의 `UNDOTBS1` 파일 손실 ② CDB 루트의 `SYSTEM` 파일 손실 ③ FREEPDB1의 `OAW_DATA` 파일 손실

::: details 정답 보기
① FREEPDB1만 닫고 복구(로컬 언두라 그 PDB의 언두) ② MOUNT 상태 ③ 열린 채로(파일 OFFLINE)
:::

### 문제 5. 복구 시간 줄이기 ⭐⭐⭐

어떤 데이터 파일의 백업이 2주 전 것이고, 그 뒤 아카이브 로그가 수천 개입니다. 복구가 몇 시간 걸릴 것으로 보입니다. 다음 장애 때 복구 시간을 줄일 방법 두 가지를 제안합니다.

::: details 정답 보기
예:
- 백업 주기를 줄이거나 **증분 레벨 1**을 매일 받아, 적용할 아카이브 로그 양을 줄입니다(RMAN은 복구 때 증분 백업을 먼저 적용해 리두 적용량을 줄입니다).
- **이미지 카피**를 두고 매일 증분으로 갱신해 두면(incrementally updated backup), 장애 때 `SWITCH`로 바로 바꿔 끼우고 짧은 리두만 적용할 수 있습니다.
- 그 밖에 블록 변경 추적(라이선스 확인 필요), 병렬 채널 등.
:::

## 확인 퀴즈

1. 데이터 파일이 디스크에서 사라졌을 때 함께 나오는 세 오류 번호와, 파일 번호를 알려 주는 오류는 무엇인가요?
2. 파일을 지운 직후에는 조회가 성공할 수 있는 이유는 무엇인가요?
3. 일반 데이터 파일의 완전 복구 순서 네 단계를 쓰세요.
4. 실습에서 `AFTER_BACKUP` 행이 복구 후에도 남아 있던 이유는 무엇인가요?
5. 이 복구에서 `RESETLOGS`가 필요 없었던 이유는 무엇인가요?

::: details 정답 보기
1. ORA-01116 · ORA-01110 · ORA-27041이며, **ORA-01110**이 파일 번호와 경로를 알려 줍니다.
2. 필요한 블록이 **버퍼 캐시**에 있으면 오라클이 파일을 읽지 않기 때문입니다.
3. `OFFLINE` → `RESTORE` → `RECOVER` → `ONLINE`.
4. 백업 이후의 리두(아카이브 로그 + 온라인 리두)를 `RECOVER`가 모두 적용했기 때문입니다.
5. 마지막 리두까지 모두 적용한 **완전 복구**여서, 리두 흐름을 끊고 새로 시작할 필요가 없었기 때문입니다.
:::

## 정리

- 데이터 파일 손실은 ORA-01116 · ORA-01110 · ORA-27041로 드러나며, ORA-01110에서 파일 번호를 읽습니다.
- 일반 데이터 파일은 DB를 연 채로 `OFFLINE` → `RESTORE` → `RECOVER` → `ONLINE`합니다. SYSTEM · UNDO는 그 컨테이너를 닫거나 MOUNT에서 합니다.
- RMAN은 알맞은 백업과 필요한 아카이브 로그를 스스로 찾아 적용합니다.
- 백업 이후의 커밋도 리두로 되살아나므로 데이터 손실이 없고 `RESETLOGS`도 필요 없습니다.
- 26ai 실습 환경에는 Data Recovery Advisor(`LIST FAILURE`)가 없으므로 오류 메시지로 직접 판단합니다.

## 다음 단계

파일이 사라진 것이 아니라 **사람이 테이블을 지웠다면** 리두를 끝까지 적용하면 안 됩니다. 지우기 직전에서 멈춰야 합니다. [불완전 복구: 특정 시점으로 되돌리기](./05-pitr)로 넘어갑니다.
