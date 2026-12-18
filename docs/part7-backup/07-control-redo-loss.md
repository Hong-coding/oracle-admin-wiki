---
title: '컨트롤 파일 · 리두 로그를 잃었을 때'
---

# 컨트롤 파일 · 리두 로그를 잃었을 때

<LessonMeta level="고급" :minutes="45" prev="UNDO · 휴지통 · 플래시백 로그를 쓰는 플래시백 기술로 사용자 실수를 되돌렸습니다." />

## 이번에 배울 것

- 컨트롤 파일을 **일부** 잃었을 때와 **전부** 잃었을 때의 차이
- 컨트롤 파일이 모두 없을 때의 증상(ORA-00205)과, 자동 백업에서 복원하는 절차
- 백업 컨트롤 파일로 연 뒤 `RECOVER DATABASE`와 `OPEN RESETLOGS`가 필요한 이유
- 리두 로그 **멤버 하나**를 잃었을 때의 증상(경고 로그의 ORA-00312 · ORA-00313)과 복구
- 리두 **그룹 전체**를 잃었을 때: INACTIVE · ACTIVE · CURRENT별 대응
- DBID를 적어 두어야 하는 이유

## 먼저 알아 둘 것

- Part 3에서 컨트롤 파일을 세 개(`control01.ctl` ~ `control03.ctl`)로, 리두 로그를 그룹마다 멤버 두 개(`redo01.log` · `redo01b.log` …)로 다중화했습니다.
- 02 레슨에서 확인한 대로 `CONTROLFILE AUTOBACKUP`이 켜져 있고, 자동 백업은 FRA의 `autobackup` 폴더에 생깁니다. DBID는 `1521642697`이었습니다.
- 01 레슨 결정 표의 "컨트롤 파일", "리두" 줄을 실습합니다.
- 출력은 2026-12-18에 실제로 실행한 결과입니다. SCN · 로그 순번 · 조각 이름 · 경고 로그 줄 번호는 실행할 때마다 다릅니다.

::: danger 실습 컨테이너에서만
이 레슨은 리두 로그 파일과 **컨트롤 파일 전부**를 `rm`으로 지우고, `SHUTDOWN ABORT`와 `OPEN RESETLOGS`를 실행합니다. 반드시 실습 컨테이너(`oaw-db`)에서만 하고, 각 실습 앞의 **사전 백업 확인**을 건너뛰지 않습니다.
:::

## 비유로 이해하기

- **컨트롤 파일**은 건물의 **설계도 겸 관리 대장**입니다. 방(데이터 파일)이 어디 있는지, 일지(리두 로그)가 몇 번까지 썼는지, 창고에 무엇을 맡겼는지(백업 기록)가 다 들어 있습니다. 사본 세 부(다중화) 가운데 하나만 찢어졌다면 남은 사본을 복사하면 됩니다. 세 부가 모두 탔다면, 창고에 맡겨 둔 **지난번 대장 사본**(자동 백업)을 찾아와야 합니다. 그 사본은 조금 옛날 것이라, 그 뒤의 일지를 보며 대장을 최신으로 맞추고(복구), 일지 번호를 새로 시작합니다(`RESETLOGS`).
- **리두 로그 멤버**는 같은 일지를 **두 권에 동시에** 쓰는 것과 같습니다. 한 권을 잃어버려도 다른 한 권이 있으니 업무는 멈추지 않고, 새 공책을 사서 다시 두 권으로 맞추면 됩니다. 하지만 **지금 쓰고 있는 일지 두 권을 모두** 잃으면, 거기 적힌 최신 기록은 되살릴 방법이 없습니다.

## 개념 설명

### 컨트롤 파일 손실의 두 경우

```mermaid
flowchart TD
  loss["컨트롤 파일 손실"] --> q{"다중화된 복사본이<br/>하나라도 남았나?"}
  q -->|"예"| part["남은 복사본을 복사<br/>또는 CONTROL_FILES에서 제외"]
  part --> p2["STARTUP · 손실 없음<br/>RESETLOGS 불필요"]
  q -->|"아니요"| all["자동 백업에서 RESTORE"]
  all --> a2["MOUNT → RECOVER DATABASE"]
  a2 --> a3["OPEN RESETLOGS"]
```

| 경우 | 증상 | 복구 | 데이터 손실 | `RESETLOGS` |
|---|---|---|---|---|
| 다중화 중 **일부** 손실 | 인스턴스가 내려가거나 다음 시작 때 ORA-00205 | 인스턴스 종료 → 남은 복사본을 같은 이름으로 OS 복사 → `STARTUP`(또는 `CONTROL_FILES` 파라미터에서 뺌) | 없음 | 불필요 |
| **전부** 손실, 자동 백업 있음 | `STARTUP` 시 ORA-00205, NOMOUNT에서 멈춤 | `RESTORE CONTROLFILE FROM AUTOBACKUP` → `MOUNT` → `RECOVER DATABASE` → `OPEN RESETLOGS` | 없음(온라인 리두가 남아 있으면) | **필요** |
| 전부 손실, 백업 없음 | 같음 | `CREATE CONTROLFILE` 스크립트(`BACKUP CONTROLFILE TO TRACE`로 미리 만들어 둔 것)로 다시 생성 | 없음(리두가 남아 있으면) | `NORESETLOGS`로 만들면 불필요 |

컨트롤 파일 하나가 망가져도 인스턴스는 **모든** 컨트롤 파일에 똑같이 쓰려 하므로, 하나라도 쓰기에 실패하면 인스턴스가 멈춥니다. 다중화는 "멈추지 않게"가 아니라 "**잃지 않게**" 해 주는 장치입니다.

### 자동 백업으로 복원한 뒤 왜 복구가 필요한가

자동 백업의 컨트롤 파일은 **백업을 받은 순간**의 것입니다. 그 뒤에 생긴 로그 스위치 · 아카이브 로그 · 체크포인트 정보가 없습니다. 그래서 데이터 파일은 멀쩡해도, 복원한 컨트롤 파일과 데이터 파일 헤더의 SCN이 맞지 않습니다. `RECOVER DATABASE`로 그 뒤의 리두(아카이브 로그 + 온라인 리두)를 적용해 맞추고, 컨트롤 파일이 "백업본"이었으므로 리두 흐름을 새로 시작하는 `OPEN RESETLOGS`가 필요합니다. 리두를 끝까지 적용했다면 **데이터 손실은 없습니다.** `RESETLOGS`가 곧 데이터 손실을 뜻하지는 않는다는 점이 이 장애의 특징입니다.

### DBID가 필요한 때

RMAN이 자동 백업을 찾는 방법은 두 가지입니다.

| 상황 | RMAN이 자동 백업을 찾는 방법 |
|---|---|
| FRA를 쓰고 있음(실습 환경) | FRA의 `autobackup` 폴더에서 DB 이름으로 찾음. DBID 없이도 됨 |
| FRA가 없고 `'%F'` 형식으로 다른 곳에 저장 | 파일 이름에 DBID가 들어 있어(`c-DBID-날짜-순번`) **`SET DBID`가 필요** |

컨트롤 파일이 없으면 DB가 자기 DBID를 모릅니다. 그래서 DBID를 운영 문서에 적어 두거나, RMAN 로그에 남겨 둡니다(RMAN 접속 첫 줄의 `DBID=`).

### 리두 로그 손실의 경우

| 잃은 것 | 그룹 상태 | 증상 | 복구 | 데이터 손실 | `RESETLOGS` |
|---|---|---|---|---|---|
| **멤버 하나**(같은 그룹의 다른 멤버는 정상) | 상관없음 | DB는 계속 동작, 경고 로그에 ORA-00312 · ORA-00313 | 그룹이 CURRENT가 아닐 때 `DROP LOGFILE MEMBER` → `ADD LOGFILE MEMBER` | 없음 | 불필요 |
| 그룹 전체 | INACTIVE, 아카이브 완료 | 그 그룹으로 스위치할 때 멈춤 | `ALTER DATABASE CLEAR LOGFILE GROUP n` | 없음 | 불필요 |
| 그룹 전체 | INACTIVE, 아카이브 안 됨 | 같음 | `CLEAR UNARCHIVED LOGFILE GROUP n` → **즉시 전체 백업** | 없음(단, 이전 백업으로는 그 구간을 넘어 복구 불가) | 불필요 |
| 그룹 전체 | ACTIVE | 같음 | `ALTER SYSTEM CHECKPOINT` 후 INACTIVE가 되면 위와 같이. 실패하면 불완전 복구 | 체크포인트 성공 시 없음 | 실패 시 필요 |
| 그룹 전체 | **CURRENT** | 인스턴스 중단 | **불완전 복구**: 그 그룹 직전까지(`UNTIL CANCEL` · `UNTIL SEQUENCE`) | **그 그룹의 커밋 손실** | **필요** |

멤버를 다중화해 두면 첫 줄의 상황으로 끝납니다. CURRENT 그룹 전체 손실은 커밋된 데이터를 잃는 몇 안 되는 장애이므로, 멤버를 **서로 다른 디스크**에 두는 것이 중요합니다.

::: info 19c에서는
`RESTORE CONTROLFILE FROM AUTOBACKUP`, `CLEAR LOGFILE`, 멤버 `DROP`/`ADD` 절차는 19c와 같습니다. 19c에서는 `CONTROLFILE AUTOBACKUP` 설정을 먼저 확인합니다(02 레슨). 꺼져 있었다면 자동 백업 조각이 없어 이 레슨의 방법을 쓸 수 없습니다.
:::

## 실습

### 1. 사전 백업 확인: 새 전체 백업

**확인할 것:** 05 · 06 레슨의 `RESETLOGS` 이후 기준 백업과 최신 컨트롤 파일 자동 백업이 있는지.

```text
RMAN> backup as compressed backupset database plus archivelog delete input;
```

`Finished` 줄만 골라 옮깁니다.

```text
Finished backup at 18-DEC-26
Finished backup at 18-DEC-26
Finished backup at 18-DEC-26
Finished Control File and SPFILE Autobackup at 18-DEC-26
```

데이터 파일 · 아카이브 로그 백업과 함께 **컨트롤 파일 · SPFILE 자동 백업**이 만들어졌습니다. 이 자동 백업이 3단계에서 쓰입니다. `DELETE INPUT`은 백업한 아카이브 로그를 FRA에서 지워 공간을 확보합니다.

### 2. 컨트롤 파일 전부 잃기

**확인할 것:** 컨트롤 파일이 모두 없을 때 `STARTUP`이 어디서 멈추는지.

1단계에서 새 자동 백업이 만들어진 것을 다시 확인한 뒤 진행합니다. 인스턴스를 강제로 내리고, 컨트롤 파일 세 개를 모두 지웁니다.

```sql
SHUTDOWN ABORT
```

```text
ORACLE instance shut down.
```

```bash
$ rm -v /opt/oracle/oradata/FREE/control0*.ctl
```

```text
removed '/opt/oracle/oradata/FREE/control01.ctl'
removed '/opt/oracle/oradata/FREE/control02.ctl'
removed '/opt/oracle/oradata/FREE/control03.ctl'
```

```sql
STARTUP
```

```text
ORACLE instance started.

Total System Global Area 1603452272 bytes
Fixed Size                  5086576 bytes
Variable Size             553648128 bytes
Database Buffers         1040187392 bytes
Redo Buffers                4530176 bytes
ORA-00205: error in identifying control file, check alert log for more info
Help: https://docs.oracle.com/error-help/db/ora-00205/
```

- `ORACLE instance started`까지는 성공했습니다. 인스턴스 시작(NOMOUNT)에는 SPFILE만 있으면 되기 때문입니다.
- MOUNT 단계에서 컨트롤 파일을 열지 못해 **ORA-00205**로 멈췄습니다. 인스턴스는 NOMOUNT 상태로 떠 있습니다(Part 2의 시작 단계).

### 3. 자동 백업에서 컨트롤 파일 복원

**확인할 것:** RMAN이 FRA에서 자동 백업을 찾아 세 위치에 복원하는지.

```bash
$ rman target /
```

```text
connected to target database: FREE (not mounted)

RMAN> restore controlfile from autobackup;
Starting restore at 18-DEC-26
using target database control file instead of recovery catalog
allocated channel: ORA_DISK_1
channel ORA_DISK_1: SID=4 device type=DISK

recovery area destination: /opt/oracle/oradata/fra
database name (or database unique name) used for search: FREE
channel ORA_DISK_1: AUTOBACKUP /opt/oracle/oradata/fra/FREE/autobackup/2026_12_18/o1_mf_s_1252288556_ol94odvo_.bkp found in the recovery area
AUTOBACKUP search with format "%F" not attempted because DBID was not set
channel ORA_DISK_1: restoring control file from AUTOBACKUP /opt/oracle/oradata/fra/FREE/autobackup/2026_12_18/o1_mf_s_1252288556_ol94odvo_.bkp
channel ORA_DISK_1: control file restore from AUTOBACKUP complete
output file name=/opt/oracle/oradata/FREE/control01.ctl
output file name=/opt/oracle/oradata/FREE/control02.ctl
output file name=/opt/oracle/oradata/FREE/control03.ctl
Finished restore at 18-DEC-26
```

(RMAN 머리말은 줄였습니다.)

| 줄 | 뜻 |
|---|---|
| `connected to target database: FREE (not mounted)` | NOMOUNT 상태. DBID가 표시되지 않음(컨트롤 파일이 없어 모름) |
| `recovery area destination`, `database name ... used for search: FREE` | FRA에서 DB 이름 `FREE`로 자동 백업을 찾음 |
| `AUTOBACKUP ... found in the recovery area` | 1단계에서 만든 자동 백업을 찾음 |
| `AUTOBACKUP search with format "%F" not attempted because DBID was not set` | DBID를 모르므로 `%F` 형식(파일 이름에 DBID가 든 형식) 검색은 하지 않음. FRA가 없었다면 `SET DBID 1521642697;`이 필요했음 |
| `output file name=...control01.ctl` 등 세 줄 | `CONTROL_FILES` 파라미터의 세 위치에 모두 복원 |

### 4. MOUNT · 복구 · RESETLOGS

**확인할 것:** 복구 중 RMAN이 FRA를 다시 카탈로그하고, 아카이브 로그와 온라인 리두를 적용하는지.

```text
RMAN> alter database mount;
released channel: ORA_DISK_1
Statement processed


RMAN> recover database;
Starting recover at 18-DEC-26
Starting implicit crosscheck backup at 18-DEC-26
allocated channel: ORA_DISK_1
channel ORA_DISK_1: SID=199 device type=DISK
Crosschecked 12 objects
Finished implicit crosscheck backup at 18-DEC-26

Starting implicit crosscheck copy at 18-DEC-26
using channel ORA_DISK_1
Finished implicit crosscheck copy at 18-DEC-26

searching for all files in the recovery area
cataloging files...
cataloging done

List of Cataloged Files
=======================
File Name: /opt/oracle/oradata/fra/FREE/archivelog/2026_12_18/o1_mf_1_16_ol94og79_.arc
File Name: /opt/oracle/oradata/fra/FREE/archivelog/2026_12_18/o1_mf_1_18_ol94ogfj_.arc
File Name: /opt/oracle/oradata/fra/FREE/archivelog/2026_12_18/o1_mf_1_20_ol94ogyh_.arc
File Name: /opt/oracle/oradata/fra/FREE/archivelog/2026_12_18/o1_mf_1_17_ol94ogdw_.arc
File Name: /opt/oracle/oradata/fra/FREE/archivelog/2026_12_18/o1_mf_1_21_ol94oh42_.arc
File Name: /opt/oracle/oradata/fra/FREE/archivelog/2026_12_18/o1_mf_1_19_ol94ogy2_.arc
File Name: /opt/oracle/oradata/fra/FREE/autobackup/2026_12_18/o1_mf_s_1252288556_ol94odvo_.bkp

using channel ORA_DISK_1

starting media recovery

archived log for thread 1 with sequence 16 is already on disk as file /opt/oracle/oradata/fra/FREE/archivelog/2026_12_18/o1_mf_1_16_ol94og79_.arc
...
archived log for thread 1 with sequence 21 is already on disk as file /opt/oracle/oradata/fra/FREE/archivelog/2026_12_18/o1_mf_1_21_ol94oh42_.arc
archived log for thread 1 with sequence 22 is already on disk as file /opt/oracle/oradata/FREE/redo01.log
recovery status time_needed 2026-12-18 01:55:55
archived log file name=/opt/oracle/oradata/fra/FREE/archivelog/2026_12_18/o1_mf_1_16_ol94og79_.arc thread=1 sequence=16
...
archived log file name=/opt/oracle/oradata/fra/FREE/archivelog/2026_12_18/o1_mf_1_21_ol94oh42_.arc thread=1 sequence=21
recovery status time_needed 2026-12-18 01:55:59
archived log file name=/opt/oracle/oradata/FREE/redo01.log thread=1 sequence=22
media recovery complete, elapsed time: 00:00:01
Finished recover at 18-DEC-26


RMAN> alter database open resetlogs;
Statement processed
```

(순번 17 ~ 20의 같은 형식 줄은 `...`로 줄였습니다.)

- `implicit crosscheck`, `cataloging files`: 복원한 컨트롤 파일은 자동 백업 **이후**에 생긴 파일을 모릅니다. RMAN이 FRA를 뒤져 아카이브 로그 16 ~ 21과 자동 백업 조각을 **스스로 다시 등록**했습니다. FRA를 쓰는 큰 이점입니다. FRA 밖에 있는 파일이라면 `CATALOG START WITH '경로'`로 직접 등록합니다.
- `sequence 22 is already on disk as file .../redo01.log`: 마지막 순번 22는 아카이브 로그가 아니라 **온라인 리두 로그**에서 읽었습니다. 온라인 리두가 살아 있으니 마지막 커밋까지 적용할 수 있었습니다.
- `media recovery complete` 후 `OPEN RESETLOGS`: 백업 컨트롤 파일을 썼으므로 `RESETLOGS`가 필요합니다.

### 5. 결과 확인

**확인할 것:** DB가 열리고, 새 incarnation이 생기고, 데이터가 그대로인지.

```sql
SELECT name, open_mode, log_mode FROM v$database;
SHOW PDBS
SELECT incarnation#, resetlogs_change#, status FROM v$database_incarnation ORDER BY 1;
```

```text
NAME      OPEN_MODE            LOG_MODE
--------- -------------------- ------------
FREE      READ WRITE           ARCHIVELOG

1 row selected.


    CON_ID CON_NAME                       OPEN MODE  RESTRICTED
---------- ------------------------------ ---------- ----------
         2 PDB$SEED                       READ ONLY  NO
         3 FREEPDB1                       READ WRITE NO

INCARNATION# RESETLOGS_CHANGE# STATUS
------------ ----------------- -------
           1                 1 PARENT
           2           2081653 PARENT
           3           4280692 CURRENT

3 rows selected.
```

```sql
ALTER SESSION SET CONTAINER = FREEPDB1;
SELECT COUNT(*) FROM shop.orders;
```

```text
Session altered.

  COUNT(*)
----------
    200000

1 row selected.
```

- DB가 `READ WRITE`, ARCHIVELOG 모드로 열렸고 FREEPDB1도 열렸습니다.
- **DB incarnation 3**이 SCN 4280692에서 시작했습니다. 05 레슨은 PDB incarnation이었지만, 이번에는 CDB 전체의 `RESETLOGS`라 `V$DATABASE_INCARNATION`에 새 줄이 생겼습니다.
- `ORDERS` 200,000행이 그대로입니다. 온라인 리두까지 적용했으므로 **데이터 손실이 없습니다.**

### 6. 복구 후 할 일 · 다음 실습의 사전 백업

**확인할 것:** 새 incarnation의 기준 백업.

```text
RMAN> backup as compressed backupset database plus archivelog delete input;
```

```text
Finished backup at 18-DEC-26
Finished backup at 18-DEC-26
Finished backup at 18-DEC-26
Finished Control File and SPFILE Autobackup at 18-DEC-26
```

(`Finished` 줄만 골라 옮겼습니다.) `RESETLOGS` 직후 새 incarnation의 전체 백업과 자동 백업을 받았습니다. 이 백업이 다음 리두 멤버 실습의 **사전 백업**이기도 합니다. 리두 멤버 실습은 컨트롤 파일 실습을 마친 뒤 이어서 실행했습니다.

### 7. 리두 로그 멤버 하나 잃기

**확인할 것:** 멤버 하나가 없어도 DB가 계속 동작하는지, 어디에 흔적이 남는지.

6단계의 백업이 끝난 것을 확인한 뒤 진행합니다. 먼저 그룹 상태를 봅니다. `RESETLOGS`로 로그 순번이 새로 시작된 뒤라 그룹 상태가 앞 레슨과 다를 수 있습니다.

```sql
SELECT group#, status FROM v$log ORDER BY 1;
```

```text
    GROUP# STATUS
---------- ----------------
         1 INACTIVE
         2 INACTIVE
         3 CURRENT

3 rows selected.
```

INACTIVE인 그룹 1의 두 번째 멤버를 지웁니다.

```bash
$ rm -v /opt/oracle/oradata/FREE/redo01b.log
```

```text
removed '/opt/oracle/oradata/FREE/redo01b.log'
```

로그 스위치를 세 번 일으켜 그룹 1이 다시 쓰이게 한 뒤 체크포인트를 합니다. 그리고 그룹 1의 멤버를 봅니다.

```sql
ALTER SYSTEM SWITCH LOGFILE;
ALTER SYSTEM SWITCH LOGFILE;
ALTER SYSTEM SWITCH LOGFILE;
ALTER SYSTEM CHECKPOINT;

COL member FOR a45
SELECT group#, status, member FROM v$logfile WHERE group# = 1 ORDER BY member;
```

```text
    GROUP# STATUS  MEMBER
---------- ------- ---------------------------------------------
         1         /opt/oracle/oradata/FREE/redo01.log
         1         /opt/oracle/oradata/FREE/redo01b.log

2 rows selected.
```

(스위치 · 체크포인트 명령의 출력은 `System altered.`뿐이라 생략했습니다.)

- 로그 스위치가 모두 성공했습니다. 그룹 1에 남은 멤버 `redo01.log`에 쓰면 되기 때문에 **DB는 멈추지 않았습니다.**
- 이 실행에서는 `V$LOGFILE.STATUS`가 비어 있어 이 뷰만으로는 문제를 알 수 없었습니다. 환경과 시점에 따라 `INVALID`로 표시되기도 하는 것으로 알려져 있지만, 확실한 흔적은 경고 로그입니다.

```bash
$ grep -n -E 'ORA-00313|ORA-00312|ORA-00321' /opt/oracle/diag/rdbms/free/FREE/trace/alert_FREE.log | tail -3
```

```text
2627:ORA-00312: online log 1 thread 1: '/opt/oracle/oradata/FREE/redo01b.log'
2633:ORA-00313: open failed for members of log group 1 of thread 1
2634:ORA-00312: online log 1 thread 1: '/opt/oracle/oradata/FREE/redo01b.log'
```

(앞의 숫자는 `grep -n`이 붙인 경고 로그의 줄 번호입니다.)

| 오류 | 뜻 |
|---|---|
| ORA-00313 | 로그 그룹 1의 멤버를 여는 데 실패 |
| ORA-00312 | 그 멤버가 `redo01b.log`임 |

이렇게 사용자는 아무것도 느끼지 못하는 장애라서, **경고 로그를 매일 점검**하지 않으면 다중화가 깨진 채로 지내다가 남은 멤버마저 잃을 수 있습니다.

### 8. 리두 로그 멤버 다시 만들기

**확인할 것:** 그룹이 CURRENT가 아닐 때 멤버를 지우고 다시 추가하는지.

```sql
SELECT group#, status FROM v$log WHERE group# = 1;
ALTER DATABASE DROP LOGFILE MEMBER '/opt/oracle/oradata/FREE/redo01b.log';
ALTER DATABASE ADD LOGFILE MEMBER '/opt/oracle/oradata/FREE/redo01b.log' TO GROUP 1;
```

```text
    GROUP# STATUS
---------- ----------------
         1 INACTIVE

1 row selected.

Database altered.

Database altered.
```

- 그룹 1이 `INACTIVE`인 것을 먼저 확인했습니다. CURRENT 그룹의 멤버는 지울 수 없으므로, CURRENT라면 `ALTER SYSTEM SWITCH LOGFILE`로 넘긴 뒤 합니다.
- `DROP LOGFILE MEMBER`는 컨트롤 파일의 기록만 지웁니다(OS 파일은 이미 없음). `ADD LOGFILE MEMBER`가 새 파일을 만듭니다.

다시 로그 스위치를 몇 번 일으킨 뒤 전체 멤버를 확인합니다.

```sql
SELECT group#, status, member FROM v$logfile ORDER BY group#, member;
```

```text
    GROUP# STATUS
---------- -------
MEMBER
----------------------------------------------------------------------------------------------------------------------------------
         1
/opt/oracle/oradata/FREE/redo01.log

         1
/opt/oracle/oradata/FREE/redo01b.log

         2
/opt/oracle/oradata/FREE/redo02.log

         2
/opt/oracle/oradata/FREE/redo02b.log

         3
/opt/oracle/oradata/FREE/redo03.log

         3
/opt/oracle/oradata/FREE/redo03b.log


6 rows selected.
```

세 그룹 모두 멤버 두 개로 다중화가 복구됐습니다. 데이터 손실도, `RESETLOGS`도 없었습니다. 이것으로 Part 7의 실습을 마칩니다. 리두 로그 추가 같은 DB 구조 변경 뒤에는 자동 백업이 켜져 있으면 컨트롤 파일 자동 백업이 새로 만들어지는 것으로 알려져 있습니다. `LIST BACKUP OF CONTROLFILE`로 확인해 봅니다.

### 9. CURRENT 리두 그룹 전체를 잃었을 때(예시)

**확인할 것:** 데이터 손실이 생기는 리두 장애의 절차.

이 장애는 실습 환경을 크게 망가뜨려서 이번에는 실행하지 않았습니다. 아래는 절차 예시입니다.

1. 인스턴스가 멈춥니다. `STARTUP` 시 MOUNT까지는 되지만 OPEN에서 ORA-00313 · ORA-00312로 실패합니다.
2. `V$LOG`에서 잃은 그룹이 `CURRENT`인지, 그 그룹의 `SEQUENCE#`가 몇 번인지 확인합니다.
3. 그 순번 **직전까지** 불완전 복구를 합니다.

```text
RMAN> startup mount;
RMAN> run {
  set until sequence 25 thread 1;
  restore database;
  recover database;
}
RMAN> alter database open resetlogs;
```

(`25`는 잃은 CURRENT 그룹의 순번이라고 가정한 값입니다.) SQL\*Plus에서 사용자 관리 방식으로 할 때는 `RECOVER DATABASE UNTIL CANCEL`로 아카이브 로그를 하나씩 적용하다가, 잃은 순번을 물어볼 때 `CANCEL`을 입력하고 `ALTER DATABASE OPEN RESETLOGS`로 엽니다. 어느 쪽이든 **잃은 그룹에만 있던 커밋은 사라집니다.**

INACTIVE 그룹 전체를 잃었다면 복원 없이 다시 만듭니다(예시, 실행하지 않음).

```sql
ALTER DATABASE CLEAR LOGFILE GROUP 2;
-- 아카이브되지 않은 그룹이었다면
ALTER DATABASE CLEAR UNARCHIVED LOGFILE GROUP 2;
```

`CLEAR UNARCHIVED`를 쓴 뒤에는 그 구간의 리두가 사라져 이전 백업으로는 그 너머로 복구할 수 없으므로, **바로 전체 백업**을 받습니다.

::: warning 컨트롤 파일 재생성 스크립트도 준비해 두기
자동 백업마저 없을 때를 대비해, 구조가 바뀔 때마다 `ALTER DATABASE BACKUP CONTROLFILE TO TRACE AS '/경로/ctl_trace.sql';`로 `CREATE CONTROLFILE` 스크립트를 뽑아 둡니다(Part 3). 리두 로그가 살아 있다면 `NORESETLOGS` 쪽 스크립트로 컨트롤 파일을 다시 만들어 데이터 손실 없이 열 수 있습니다.
:::

## 자주 하는 오해

- **많이 하는 생각:** "컨트롤 파일을 다중화했으니 하나가 망가져도 DB는 계속 돈다."
  **실제로는:** 하나라도 쓰기에 실패하면 인스턴스가 멈출 수 있습니다. 다중화는 **잃지 않게** 해 줄 뿐이고, 남은 복사본을 복사해 바로 다시 시작합니다.
- **많이 하는 생각:** "`RESETLOGS`를 했으니 데이터를 잃었다."
  **실제로는:** 컨트롤 파일 전부 손실 복구처럼 온라인 리두까지 모두 적용했다면 손실은 없습니다. `RESETLOGS`는 리두 흐름을 새로 시작한다는 뜻일 뿐입니다.
- **많이 하는 생각:** "리두 멤버가 하나 없어지면 DB가 바로 멈춘다."
  **실제로는:** 같은 그룹에 정상 멤버가 하나라도 있으면 계속 동작하고, 경고 로그에만 ORA-00312 · ORA-00313이 남습니다. 그래서 경고 로그 점검이 중요합니다.
- **많이 하는 생각:** "자동 백업에서 컨트롤 파일을 복원했으면 바로 `OPEN`하면 된다."
  **실제로는:** 복원한 컨트롤 파일은 과거 것이라 `RECOVER DATABASE`가 필요하고, `OPEN RESETLOGS`로 열어야 합니다.
- **많이 하는 생각:** "어떤 리두 그룹을 잃든 대처는 같다."
  **실제로는:** INACTIVE는 `CLEAR`로 끝나지만 CURRENT는 불완전 복구가 필요하고 커밋을 잃습니다. 먼저 `V$LOG.STATUS`를 확인합니다.

## 직접 해 보기

### 문제 1. 증상으로 판단하기 ⭐

`STARTUP` 출력이 `ORACLE instance started.` 다음 ORA-00205로 끝났습니다. 인스턴스는 어느 단계이고, 무엇이 없나요?

::: details 정답 보기
NOMOUNT 단계입니다. SPFILE로 인스턴스는 시작했지만 **컨트롤 파일**을 열지 못해 MOUNT하지 못했습니다. 경고 로그에서 어느 컨트롤 파일이 없는지 확인합니다.
:::

### 문제 2. 일부만 잃었을 때 ⭐⭐

컨트롤 파일 세 개 가운데 `control02.ctl`만 지워졌습니다. `RESETLOGS` 없이 복구하는 절차를 씁니다.

::: details 정답 보기
```sql
SHUTDOWN ABORT
```
```bash
$ cp /opt/oracle/oradata/FREE/control01.ctl /opt/oracle/oradata/FREE/control02.ctl
```
```sql
STARTUP
```
인스턴스를 내린 상태에서 남은 복사본을 같은 이름으로 복사합니다. 모든 복사본이 같은 내용이므로 복구가 필요 없습니다. 바로 복사할 수 없다면 `CONTROL_FILES` 파라미터에서 그 경로를 빼고(SPFILE 수정) 시작한 뒤 나중에 다시 다중화합니다.
:::

### 문제 3. FRA가 없을 때 ⭐⭐

FRA를 쓰지 않고 자동 백업을 `/backup/%F`로 받는 DB에서 컨트롤 파일을 모두 잃었습니다. `RESTORE CONTROLFILE FROM AUTOBACKUP` 전에 무엇을 해야 하나요?

::: details 정답 보기
```text
RMAN> set dbid 1521642697;
RMAN> run {
  set controlfile autobackup format for device type disk to '/backup/%F';
  restore controlfile from autobackup;
}
```
컨트롤 파일이 없으면 DBID를 모르므로 `SET DBID`로 알려 주고, 자동 백업 위치 · 형식을 지정합니다. DBID를 운영 문서에 적어 두어야 하는 이유입니다.
:::

### 문제 4. 리두 그룹 상태별 대처 ⭐⭐

그룹 2의 멤버 두 개가 모두 지워졌습니다. `V$LOG`에서 그룹 2의 상태가 ① `INACTIVE`, `ARCHIVED=YES` ② `CURRENT`일 때 각각 어떻게 하나요?

::: details 정답 보기
① `ALTER DATABASE CLEAR LOGFILE GROUP 2;`로 다시 만듭니다. 데이터 손실도 `RESETLOGS`도 없습니다.
② 그 그룹의 순번 직전까지 **불완전 복구**(`SET UNTIL SEQUENCE` 또는 `RECOVER DATABASE UNTIL CANCEL`) 후 `OPEN RESETLOGS`. 그 그룹에만 있던 커밋은 잃습니다.
:::

### 문제 5. 점검 항목 만들기 ⭐⭐⭐

이 레슨의 장애를 미리 막거나 빨리 알아채기 위해 일일 점검표에 넣을 항목을 세 가지 이상 씁니다.

::: details 정답 보기
예:
- `V$CONTROLFILE`로 컨트롤 파일이 셋 이상, 서로 다른 디스크에 있는지
- `V$LOGFILE`로 그룹마다 멤버가 둘 이상인지, 경고 로그에 ORA-00312 · ORA-00313이 없는지
- `SHOW ALL`에서 `CONTROLFILE AUTOBACKUP ON`, 최근 자동 백업 조각이 있는지(`LIST BACKUP OF CONTROLFILE`)
- DBID가 운영 문서에 기록되어 있는지
- 구조 변경 후 `BACKUP CONTROLFILE TO TRACE`를 받았는지
:::

## 확인 퀴즈

1. 컨트롤 파일을 **전부** 잃었을 때 복구 순서를 네 단계로 쓰세요.
2. 자동 백업에서 컨트롤 파일을 복원한 뒤 `RECOVER DATABASE`가 필요한 이유는 무엇인가요?
3. 실습에서 컨트롤 파일 전부 손실을 복구한 뒤 데이터 손실이 없었던 이유는 무엇인가요?
4. 리두 멤버 하나를 잃었을 때 DB가 계속 동작한 이유와, 흔적이 남는 곳은 어디인가요?
5. 리두 그룹 전체 손실 가운데 `RESETLOGS`와 데이터 손실이 생기는 경우는 어떤 상태의 그룹인가요?

::: details 정답 보기
1. `RESTORE CONTROLFILE FROM AUTOBACKUP`(NOMOUNT) → `ALTER DATABASE MOUNT` → `RECOVER DATABASE` → `ALTER DATABASE OPEN RESETLOGS`.
2. 복원한 컨트롤 파일은 백업 시점의 것이라 그 뒤의 로그 · 체크포인트 정보가 없어 데이터 파일과 SCN이 맞지 않기 때문입니다.
3. 아카이브 로그(16 ~ 21)와 **온라인 리두 로그**(순번 22)까지 모두 적용했기 때문입니다.
4. 같은 그룹의 다른 멤버(`redo01.log`)가 정상이라 그쪽에 쓸 수 있었기 때문이며, 흔적은 **경고 로그**의 ORA-00312 · ORA-00313입니다.
5. **CURRENT** 그룹입니다(ACTIVE도 체크포인트로 해결되지 않으면 마찬가지).
:::

## 정리

- 컨트롤 파일 일부 손실은 남은 복사본으로 해결하고, 전부 손실은 자동 백업 복원 → MOUNT → `RECOVER DATABASE` → `OPEN RESETLOGS`로 복구합니다.
- 온라인 리두가 살아 있으면 컨트롤 파일 전부 손실도 데이터 손실 없이 복구되며, FRA가 있으면 RMAN이 필요한 파일을 스스로 다시 카탈로그합니다.
- FRA가 없으면 자동 백업을 찾는 데 DBID가 필요하므로 DBID를 기록해 둡니다.
- 리두 멤버 하나 손실은 DB를 멈추지 않고 경고 로그에만 남으므로, 경고 로그 점검으로 찾아 `DROP` → `ADD`합니다.
- 리두 그룹 전체 손실은 INACTIVE면 `CLEAR`, CURRENT면 불완전 복구로 커밋을 잃습니다.

## 다음 단계

Part 7을 마쳤습니다. 01 레슨의 장애 유형별 복구 결정 표를 다시 보며 각 줄을 어느 레슨에서 실습했는지 짚어 봅니다. 이제 DB가 "살아 있는지"를 넘어 "잘 돌고 있는지"를 보는 법을 배웁니다. [Part 8. 모니터링과 운영](../part8-operation/)으로 넘어갑니다.
