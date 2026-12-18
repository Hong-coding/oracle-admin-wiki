---
title: '컨트롤 파일과 온라인 리두 로그 다중화'
---

# 컨트롤 파일과 온라인 리두 로그 다중화

<LessonMeta level="중급" :minutes="50" prev="UNDO의 세 가지 역할과 TEMP의 쓰임, UNDO와 리두의 차이를 배웠습니다." />

## 이번에 배울 것

- 컨트롤 파일이 담고 있는 것과, 잃었을 때 왜 DB가 열리지 않는지
- 컨트롤 파일 다중화: `CONTROL_FILES` 파라미터 → 종료 → OS 복사 → 시작
- 컨트롤 파일 백업 두 가지: 바이너리 사본과 trace(재생성 스크립트)
- 온라인 리두 로그의 **그룹**과 **멤버**, 순환 사용과 로그 스위치
- 리두 로그 그룹 상태 CURRENT · ACTIVE · INACTIVE · UNUSED와 멤버 상태 INVALID
- 리두 로그 멤버 추가(다중화), 그룹 추가 · 삭제
- 로그 스위치 빈도 점검

## 먼저 알아 둘 것

- LGWR(Log Writer)가 리두 로그 버퍼의 내용을 온라인 리두 로그 파일에 쓰고, COMMIT은 LGWR가 쓰기를 마쳐야 끝난다는 것을 [프로세스 구조](../part1-architecture/03-processes)에서 배웠습니다.
- STARTUP의 NOMOUNT → MOUNT → OPEN 단계에서 **MOUNT가 컨트롤 파일을 여는 단계**라는 것을 [STARTUP과 SHUTDOWN 단계](../part2-instance/02-startup-shutdown)에서 봤습니다.
- 컨트롤 파일과 리두 로그는 PDB가 아니라 **CDB 전체**에 속합니다. 이 레슨의 SQL은 SYSDBA로 CDB 루트에서 실행합니다.

## 비유로 이해하기

도서관을 생각해 봅니다.

- **컨트롤 파일은 도서관의 "대장(臺帳)"** 입니다. 어느 서가(데이터 파일)가 어디 있는지, 반납 기록부(리두 로그)가 몇 권인지, 마지막 점검(체크포인트)이 언제였는지가 적혀 있습니다. 대장을 잃으면 책이 다 있어도 도서관 문을 열 수 없습니다. 그래서 대장은 **여러 부 복사해 다른 방에 보관**합니다(다중화).
- **온라인 리두 로그는 "반납 · 대출 기록부"** 입니다. 모든 변경을 시간 순서로 적습니다. 기록부는 몇 권(그룹)을 돌려 가며 씁니다. 1권이 차면 2권, 2권이 차면 3권, 3권이 차면 다시 1권을 지우고 씁니다(**순환 사용**, 넘어가는 순간이 **로그 스위치**).
- 기록부를 쓸 때 **먹지를 대고 두 장에 동시에** 씁니다(멤버 다중화). 한 장이 찢어져도 다른 장으로 복구할 수 있습니다. 그룹은 "몇 번째 권", 멤버는 "그 권의 사본"입니다.

## 개념 설명

### 컨트롤 파일에 들어 있는 것

| 내용 | 왜 필요한가 |
|---|---|
| DB 이름, DBID, 생성 시각 | 이 파일들이 같은 DB의 것인지 확인 |
| 데이터 파일 · 리두 로그 파일의 이름과 위치 | MOUNT 단계에서 파일을 찾음 |
| 테이블스페이스 정보 | 파일과 테이블스페이스 연결 |
| 현재 로그 시퀀스 번호, 체크포인트 정보(SCN) | 인스턴스 복구가 어디서 시작할지 결정 |
| 아카이브 로그 기록 | 어떤 아카이브 로그가 있는지 |
| RMAN 백업 기록(백업 세트 · 조각) | 복구 카탈로그가 없을 때 RMAN의 저장소 |

컨트롤 파일은 바이너리 파일이며 사람이 직접 고치지 않습니다. 어떤 항목을 몇 개까지 담을 수 있는지는 `V$CONTROLFILE_RECORD_SECTION`에서 봅니다.

```mermaid
flowchart LR
  inst["인스턴스<br/>MOUNT 단계"] -->|"CONTROL_FILES 파라미터"| c1["control01.ctl"]
  inst --> c2["control02.ctl"]
  inst --> c3["control03.ctl"]
  c1 -->|"파일 위치 · SCN"| df["데이터 파일들"]
  c1 --> rl["리두 로그 파일들"]
```

인스턴스는 파라미터 `CONTROL_FILES`에 적힌 모든 컨트롤 파일에 **똑같은 내용을 동시에** 씁니다. 읽을 때는 첫 번째 파일을 읽습니다. 다중화된 파일 중 **하나라도** 없거나 깨지면 인스턴스가 멈추거나 MOUNT하지 못하므로, 다중화는 "하나가 깨져도 계속 동작"이 아니라 "**하나가 깨져도 나머지로 바로 복구**"하기 위한 것입니다. 사본은 서로 다른 디스크에 둬야 의미가 있습니다.

### 리두 로그의 그룹과 멤버

```mermaid
flowchart LR
  lgwr["LGWR"] --> g1["그룹 1<br/>redo01.log · redo01b.log"]
  g1 -->|"로그 스위치"| g2["그룹 2<br/>redo02.log · redo02b.log"]
  g2 -->|"로그 스위치"| g3["그룹 3<br/>redo03.log · redo03b.log"]
  g3 -->|"다시 처음으로"| g1
```

LGWR는 한 번에 **한 그룹(CURRENT)** 에만 쓰고, 그 그룹의 **모든 멤버에 동시에** 씁니다. 그룹이 가득 차면 다음 그룹으로 넘어가며(로그 스위치), 마지막 그룹 다음에는 첫 그룹을 덮어씁니다. 최소 두 그룹이 필요합니다.

| 용어 | 뜻 | 확인하는 뷰 |
|---|---|---|
| 그룹(group) | 같은 내용을 담는 멤버들의 묶음. 순환 단위 | `V$LOG` |
| 멤버(member) | 그룹 안의 실제 파일. 같은 그룹의 멤버는 내용이 같음 | `V$LOGFILE` |
| 로그 시퀀스 번호 | 로그 스위치마다 1씩 늘어나는 번호. 그룹을 재사용하면 새 번호를 받음 | `V$LOG.SEQUENCE#` |
| 로그 스위치 | CURRENT 그룹을 다음 그룹으로 바꾸는 것. 이때 체크포인트와 아카이브가 시작됨 | `V$LOG_HISTORY` |

### 리두 로그 그룹 상태

수료 평가에 단골로 나오는 표입니다.

| `V$LOG.STATUS` | 뜻 | 지울 수 있나 |
|---|---|---|
| CURRENT | LGWR가 지금 쓰고 있는 그룹 | 아니요(먼저 로그 스위치) |
| ACTIVE | 이미 다 썼지만, 그 내용이 아직 데이터 파일에 반영되지 않아(체크포인트 미완료) **인스턴스 복구에 필요**한 그룹 | 아니요(체크포인트 후) |
| INACTIVE | 인스턴스 복구에 더는 필요 없는 그룹. 아카이브 모드라면 아카이브도 끝나야 재사용 가능 | 예 |
| UNUSED | 새로 추가하고 아직 한 번도 쓰지 않은 그룹 | 예 |
| CLEARING · CLEARING_CURRENT | `ALTER DATABASE CLEAR LOGFILE` 중 | |

멤버 상태(`V$LOGFILE.STATUS`)도 구분합니다.

| `V$LOGFILE.STATUS` | 뜻 |
|---|---|
| (빈 값) | 정상 사용 중 |
| INVALID | 접근할 수 없거나, **새로 추가해서 아직 한 번도 쓰지 않은** 멤버 |
| STALE | 내용이 불완전한 멤버 |
| DELETED | 더 이상 쓰지 않는 멤버 |

### 다중화 원칙

- 컨트롤 파일: **최소 2개, 권장 3개**를 서로 다른 디스크에 둡니다.
- 리두 로그: **그룹은 최소 2개(권장 3개 이상), 그룹마다 멤버 2개 이상**을 서로 다른 디스크에 둡니다. 같은 그룹의 멤버는 크기가 같아야 합니다.
- 로그 스위치는 보통 **시간당 몇 번(대략 15 ~ 30분에 한 번)** 정도가 적당하다고 알려져 있습니다. 너무 잦으면 체크포인트가 몰려 성능이 떨어지고, 너무 드물면 장애 때 잃는 양(아카이브되지 않은 양)이 커집니다.

## 실습

출력은 2026-12-17에 실습 컨테이너(26ai Free 23.26.4)에서 실행한 결과입니다. 로그 시퀀스 번호 · 시각 · 상태는 실행할 때마다 다릅니다.

### 1단계: 컨트롤 파일과 리두 로그 현황

무엇을 확인하는지: 실습 이미지가 다중화돼 있는지.

```sql
col name for a50
select name, block_size, file_size_blks from v$controlfile;
select group#, thread#, sequence#, bytes/1024/1024 mb, members, archived, status from v$log order by 1;
col member for a45
select group#, status, type, member from v$logfile order by 1;
```

```text
NAME                                               BLOCK_SIZE FILE_SIZE_BLKS
-------------------------------------------------- ---------- --------------
/opt/oracle/oradata/FREE/control01.ctl                  16384           1146
/opt/oracle/oradata/FREE/control02.ctl                  16384           1146

2 rows selected.

    GROUP#    THREAD#  SEQUENCE#         MB    MEMBERS ARC STATUS
---------- ---------- ---------- ---------- ---------- --- ----------------
         1          1          1        200          1 NO  INACTIVE
         2          1          2        200          1 NO  INACTIVE
         3          1          3        200          1 NO  CURRENT

3 rows selected.

    GROUP# STATUS  TYPE    MEMBER
---------- ------- ------- ---------------------------------------------
         1         ONLINE  /opt/oracle/oradata/FREE/redo01.log
         2         ONLINE  /opt/oracle/oradata/FREE/redo02.log
         3         ONLINE  /opt/oracle/oradata/FREE/redo03.log

3 rows selected.
```

- 컨트롤 파일은 2개지만 **같은 디렉터리**에 있습니다. 디스크가 하나 깨지면 둘 다 잃습니다. 실습 이미지라서 이렇게 돼 있습니다.
- 리두 로그는 200MB 그룹 3개, 그룹마다 **멤버가 1개**입니다. 멤버 파일 하나가 깨지면 그 그룹을 잃습니다.
- 그룹 3이 CURRENT, 1 · 2는 INACTIVE입니다. `ARC`가 모두 `NO`인 것은 아직 아카이브 모드가 아니기 때문입니다(다음 레슨).

### 2단계: 리두 로그 멤버 추가하기

각 그룹에 두 번째 멤버를 붙입니다. 무엇을 확인하는지: 추가 직후 멤버 상태.

```sql
alter database add logfile member
  '/opt/oracle/oradata/FREE/redo01b.log' to group 1,
  '/opt/oracle/oradata/FREE/redo02b.log' to group 2,
  '/opt/oracle/oradata/FREE/redo03b.log' to group 3;
select group#, status, member from v$logfile order by 1, member;
```

```text
Database altered.

    GROUP# STATUS  MEMBER
---------- ------- ---------------------------------------------
         1         /opt/oracle/oradata/FREE/redo01.log
         1 INVALID /opt/oracle/oradata/FREE/redo01b.log
         2         /opt/oracle/oradata/FREE/redo02.log
         2 INVALID /opt/oracle/oradata/FREE/redo02b.log
         3         /opt/oracle/oradata/FREE/redo03.log
         3 INVALID /opt/oracle/oradata/FREE/redo03b.log

6 rows selected.
```

새 멤버가 모두 **INVALID**입니다. 놀랄 필요는 없습니다. 아직 한 번도 쓰이지 않았다는 뜻입니다. 크기는 지정하지 않았고 그룹의 기존 멤버와 같은 크기(200MB)로 만들어집니다. 이 실습에서는 같은 디렉터리에 두었지만, 운영에서는 **다른 디스크**의 경로를 씁니다.

### 3단계: 로그 스위치 후 다시 보기

모든 그룹을 한 번씩 쓰도록 로그 스위치를 세 번 합니다. 무엇을 확인하는지: INVALID가 사라지는지.

```sql
alter system switch logfile;
alter system switch logfile;
alter system switch logfile;
select group#, status, member from v$logfile order by 1, member;
```

```text
System altered.

System altered.

System altered.

    GROUP# STATUS  MEMBER
---------- ------- ---------------------------------------------
         1         /opt/oracle/oradata/FREE/redo01.log
         1         /opt/oracle/oradata/FREE/redo01b.log
         2         /opt/oracle/oradata/FREE/redo02.log
         2         /opt/oracle/oradata/FREE/redo02b.log
         3         /opt/oracle/oradata/FREE/redo03.log
         3         /opt/oracle/oradata/FREE/redo03b.log

6 rows selected.
```

상태가 비어 있습니다. 정상입니다. 이제 LGWR는 그룹마다 두 파일에 동시에 씁니다.

### 4단계: 그룹 추가 · 삭제와 상태 읽기

무엇을 확인하는지: UNUSED · ACTIVE 상태, 그룹 삭제 조건.

```sql
alter database add logfile group 4
  ('/opt/oracle/oradata/FREE/redo04.log','/opt/oracle/oradata/FREE/redo04b.log') size 200m;
select group#, sequence#, members, status from v$log order by 1;
alter database drop logfile group 4;
```

```text
Database altered.

    GROUP#  SEQUENCE#    MEMBERS STATUS
---------- ---------- ---------- ----------------
         1          4          2 ACTIVE
         2          5          2 ACTIVE
         3          6          2 CURRENT
         4          0          2 UNUSED

4 rows selected.

Database altered.
```

- 그룹 4는 아직 쓰지 않아 **UNUSED**, 시퀀스 0입니다.
- 방금 스위치한 그룹 1 · 2가 **ACTIVE**입니다. 로그 스위치가 연달아 일어나 체크포인트(버퍼 캐시의 변경 블록을 데이터 파일에 쓰기)가 아직 끝나지 않았기 때문입니다. 이 상태에서 그룹 1을 지우려 하면 거부됩니다. 시간이 지나거나 `alter system checkpoint;`를 하면 INACTIVE가 됩니다(이 실습에서는 실행하지 않았습니다).
- UNUSED인 그룹 4는 바로 지울 수 있었습니다. 단, `DROP LOGFILE`은 컨트롤 파일에서만 지우며 **OS 파일은 남습니다**(OMF가 아닌 경우). OS 파일은 지울 대상인지 경로를 다시 확인한 뒤 따로 지웁니다.

::: warning 리두 로그 그룹 삭제 전 확인
지우려는 그룹이 INACTIVE 또는 UNUSED인지, 아카이브 모드라면 `ARCHIVED = YES`인지, 삭제 후에도 그룹이 2개 이상 남는지 확인합니다. CURRENT 그룹을 지우려 하면 오류가 납니다. 되돌릴 때는 같은 이름 · 크기로 `ADD LOGFILE GROUP`을 다시 실행합니다.

```sql
select group#, sequence#, members, archived, status from v$log order by 1;
```
:::

### 5단계: 로그 스위치 빈도 보기

무엇을 확인하는지: 시간당 로그 스위치 횟수.

```sql
select to_char(first_time,'YYYY-MM-DD HH24') hr, count(*) switches
  from v$log_history group by to_char(first_time,'YYYY-MM-DD HH24') order by 1;
```

```text
HR              SWITCHES
------------- ----------
2026-11-17 19          1
2026-12-17 08          2
2026-12-17 23          2

3 rows selected.
```

실습 DB라서 스위치가 거의 없습니다. 운영 DB에서 특정 시간대에 수십 번씩 나온다면 그 시간에 대량 변경이 몰리는 것이고, 리두 로그 크기를 키우는 것을 검토합니다(리두 로그는 크기를 바꿀 수 없어 **큰 그룹을 새로 추가하고 작은 그룹을 지우는** 방식으로 바꿉니다).

### 6단계: 컨트롤 파일 백업하기

무엇을 확인하는지: 두 가지 백업 방식의 결과물.

```sql
alter database backup controlfile to trace as '/tmp/ctl_trace.sql';
alter database backup controlfile to '/tmp/control_bak.ctl';
```

```text
Database altered.

Database altered.
```

trace 백업은 컨트롤 파일을 새로 만드는 SQL 스크립트입니다. 내용 일부를 봅니다.

```bash
$ grep -A12 'CREATE CONTROLFILE' /tmp/ctl_trace.sql | head -30
```

```text
CREATE CONTROLFILE REUSE DATABASE "FREE" NORESETLOGS  NOARCHIVELOG
    MAXLOGFILES 16
    MAXLOGMEMBERS 3
    MAXDATAFILES 1024
    MAXINSTANCES 8
    MAXLOGHISTORY 292
LOGFILE
  GROUP 1 (
    '/opt/oracle/oradata/FREE/redo01.log',
    '/opt/oracle/oradata/FREE/redo01b.log'
  ) SIZE 200M BLOCKSIZE 512,
  GROUP 2 (
    '/opt/oracle/oradata/FREE/redo02.log',
--
CREATE CONTROLFILE REUSE DATABASE "FREE" RESETLOGS  NOARCHIVELOG
    MAXLOGFILES 16
...
```

뒷부분은 줄였습니다.

| 백업 방식 | 결과물 | 쓰는 때 |
|---|---|---|
| `BACKUP CONTROLFILE TO '파일'` | 바이너리 사본 | 컨트롤 파일을 모두 잃었을 때 복원 후 복구(RESETLOGS 필요) |
| `BACKUP CONTROLFILE TO TRACE` | `CREATE CONTROLFILE` 스크립트 | 사본도 없을 때 새로 만들기. 리두 로그가 살아 있으면 NORESETLOGS, 아니면 RESETLOGS 버전 사용 |
| RMAN `CONFIGURE CONTROLFILE AUTOBACKUP ON` | 백업할 때마다 자동 사본 | 운영의 기본 방법(Part 7) |

스크립트에 방금 추가한 `redo01b.log`가 들어 있습니다. **구조를 바꿀 때마다(파일 추가 · 삭제) 컨트롤 파일을 다시 백업**해야 하는 이유입니다. `MAXLOGMEMBERS 3`은 그룹당 멤버를 3개까지 둘 수 있다는 뜻입니다.

### 7단계: 컨트롤 파일 다중화하기(2개 → 3개)

::: warning 인스턴스를 내렸다 올립니다
이 단계는 `SHUTDOWN`이 포함됩니다. **실습 컨테이너에서만** 하고, 같은 DB를 쓰는 사람이 있으면 미리 알립니다. 운영에서는 작업 시간을 잡고 진행합니다.

- **범위 확인**: `select name from v$controlfile;`, `show parameter control_files`
- **백업**: 6단계처럼 컨트롤 파일을 백업하고, `create pfile='/tmp/init_bak.ora' from spfile;`로 파라미터 파일도 백업합니다.
- **되돌리기**: 시작에 실패하면(경로 오타 등) NOMOUNT에서 `alter system set control_files=원래 값 scope=spfile;` 후 다시 시작하거나, 백업한 pfile로 `startup pfile=...`합니다.
:::

순서는 **spfile 변경 → 정상 종료 → OS 복사 → 시작**입니다. 인스턴스가 떠 있는 동안 파일을 복사하면 내용이 어긋나므로 반드시 종료한 뒤 복사합니다.

```sql
alter system set control_files=
  '/opt/oracle/oradata/FREE/control01.ctl',
  '/opt/oracle/oradata/FREE/control02.ctl',
  '/opt/oracle/oradata/FREE/control03.ctl' scope=spfile;
shutdown immediate
```

```text
System altered.

Database closed.
Database dismounted.
ORACLE instance shut down.
```

인스턴스가 내려간 상태에서 OS에서 복사합니다.

```bash
$ cp /opt/oracle/oradata/FREE/control01.ctl /opt/oracle/oradata/FREE/control03.ctl
```

```sql
startup
select name from v$controlfile;
```

```text
ORACLE instance started.

Total System Global Area 1603452272 bytes
Fixed Size                  5086576 bytes
Variable Size             452984832 bytes
Database Buffers         1140850688 bytes
Redo Buffers                4530176 bytes
Database mounted.
Database opened.

NAME
--------------------------------------------------------------------------------
/opt/oracle/oradata/FREE/control01.ctl
/opt/oracle/oradata/FREE/control02.ctl
/opt/oracle/oradata/FREE/control03.ctl

3 rows selected.
```

출력의 구분선은 원래 더 길어 줄였습니다. 컨트롤 파일이 3개가 됐습니다. 운영에서는 `control03.ctl`을 다른 디스크(예: `/u02/...`)에 둡니다.

### 8단계: 컨트롤 파일 안의 기록 칸

무엇을 확인하는지: 컨트롤 파일이 담는 항목과 사용량(2026-12-18 추가 실행. 그 사이 아카이브 모드 전환과 Part 7 백업 실습이 있어 기록이 늘었습니다).

```sql
col type for a28
select type, record_size, records_total, records_used from v$controlfile_record_section
 where type in ('DATABASE','DATAFILE','TABLESPACE','REDO LOG','LOG HISTORY','ARCHIVED LOG',
                'BACKUP PIECE','CKPT PROGRESS','RMAN CONFIGURATION') order by type;
```

```text
TYPE                         RECORD_SIZE RECORDS_TOTAL RECORDS_USED
---------------------------- ----------- ------------- ------------
ARCHIVED LOG                         584           280           36
BACKUP PIECE                         780          1006           25
CKPT PROGRESS                       8180            11            0
DATABASE                             316             1            1
DATAFILE                             520          1024           25
LOG HISTORY                           56           292           33
REDO LOG                              72            16            4
RMAN CONFIGURATION                  1108            50            2
TABLESPACE                           180          1024           18

9 rows selected.
```

`DATAFILE` 1024칸은 trace의 `MAXDATAFILES 1024`, `REDO LOG` 16칸은 `MAXLOGFILES 16`, `LOG HISTORY` 292칸은 `MAXLOGHISTORY 292`와 같습니다. 아카이브 로그 · 백업 기록 칸은 가득 차면 오래된 것부터 재사용되며, 얼마나 보관할지는 `CONTROL_FILE_RECORD_KEEP_TIME`(기본 7일로 알려져 있음)이 정합니다.

## 자주 하는 오해

- **많이 하는 생각:** "컨트롤 파일을 3개로 다중화하면 하나가 깨져도 DB는 계속 돈다."
  **실제로는:** 인스턴스는 모든 컨트롤 파일에 동시에 쓰므로 하나라도 깨지면 멈춥니다. 다중화의 이점은 **남은 사본을 복사해 바로 다시 시작**할 수 있다는 것입니다(백업 복원과 복구가 필요 없음).
- **많이 하는 생각:** "새로 추가한 리두 멤버가 INVALID면 실패한 것이다."
  **실제로는:** 아직 한 번도 쓰지 않았다는 뜻입니다. 로그 스위치로 그 그룹이 쓰이면 상태가 빈 값(정상)이 됩니다.
- **많이 하는 생각:** "ACTIVE 그룹은 지금 쓰고 있는 그룹이다."
  **실제로는:** 지금 쓰는 그룹은 CURRENT입니다. ACTIVE는 다 썼지만 체크포인트가 끝나지 않아 인스턴스 복구에 필요한 그룹입니다.
- **많이 하는 생각:** "리두 로그 크기를 `ALTER`로 키울 수 있다."
  **실제로는:** 크기를 바꾸는 명령은 없습니다. 원하는 크기로 새 그룹을 추가하고, 기존 그룹이 INACTIVE가 되면 지웁니다.

## 직접 해 보기

### 문제 1. 상태 읽기 ⭐

`V$LOG`에서 그룹 2가 ACTIVE입니다. 지금 그룹 2를 지울 수 있나요? 지우려면 어떻게 해야 하나요?

::: details 정답 보기
지울 수 없습니다. ACTIVE는 인스턴스 복구에 필요한 상태입니다. `alter system checkpoint;`로 체크포인트를 끝내 INACTIVE로 만든 뒤(아카이브 모드라면 `ARCHIVED = YES`도 확인) 지웁니다.
:::

### 문제 2. 멤버 하나 지우기 ⭐⭐

2단계에서 추가한 `redo03b.log`를 다시 지우는 명령과, 지우기 전 확인할 것을 씁니다.

::: details 정답 보기
```sql
select l.group#, l.status, f.member from v$log l join v$logfile f on f.group#=l.group# where l.group#=3;
alter database drop logfile member '/opt/oracle/oradata/FREE/redo03b.log';
```

그룹 3이 CURRENT면 멤버를 지울 수 없으므로 먼저 `alter system switch logfile;`을 합니다. 그룹의 마지막 멤버는 지울 수 없습니다. OS 파일은 남으므로 따로 지웁니다. 다중화를 깨는 작업이므로 운영에서는 하지 않습니다. 이 명령은 이 레슨에서 실행하지 않았습니다.
:::

### 문제 3. 리두 로그를 더 크게 바꾸기 ⭐⭐⭐

200MB 그룹 3개를 500MB 그룹 3개로 바꾸는 순서를 씁니다(멤버는 2개씩, 그룹 번호 4 · 5 · 6).

::: details 정답 보기
1. 새 그룹 추가
```sql
alter database add logfile group 4 ('/경로/redo04a.log','/경로2/redo04b.log') size 500m;
alter database add logfile group 5 ('/경로/redo05a.log','/경로2/redo05b.log') size 500m;
alter database add logfile group 6 ('/경로/redo06a.log','/경로2/redo06b.log') size 500m;
```
2. 기존 그룹이 CURRENT가 아니게 로그 스위치, 그리고 체크포인트
```sql
alter system switch logfile;
alter system checkpoint;
select group#, archived, status from v$log order by 1;
```
3. 1 · 2 · 3이 INACTIVE(아카이브 모드면 `ARCHIVED = YES`)인 것을 확인하고 하나씩 지움
```sql
alter database drop logfile group 1;
```
4. OS 파일 삭제, 컨트롤 파일 백업(`backup controlfile to trace`)

이 절차는 이 레슨에서 실행하지 않았습니다.
:::

### 문제 4. 컨트롤 파일 하나가 깨졌을 때 ⭐⭐⭐

컨트롤 파일 3개 중 `control02.ctl`이 들어 있는 디스크가 고장 나 인스턴스가 멈췄습니다. 다른 두 파일은 멀쩡합니다. 복구 순서를 씁니다.

::: details 정답 보기
1. `shutdown abort`(이미 멈춰 있으면 생략)
2. 멀쩡한 사본을 복사해 다른 정상 디스크에 둠: `cp control01.ctl /새경로/control02.ctl`
3. 경로가 바뀌었다면 NOMOUNT에서 `alter system set control_files=... scope=spfile;` 후 재시작, 같은 경로에 복원했다면 바로 `startup`

복원이나 미디어 복구가 필요 없다는 것이 다중화의 이점입니다. 컨트롤 파일을 모두 잃은 경우는 [컨트롤 파일 · 리두 로그를 잃었을 때](../part7-backup/07-control-redo-loss)에서 다룹니다.
:::

## 확인 퀴즈

1. 컨트롤 파일에 들어 있는 정보를 세 가지 이상 쓰세요.
2. 컨트롤 파일은 STARTUP의 어느 단계에서 읽나요?
3. 리두 로그의 그룹과 멤버의 차이는?
4. 리두 로그 그룹 상태 CURRENT · ACTIVE · INACTIVE의 차이를 설명하세요.
5. 컨트롤 파일을 다중화하는 순서 네 단계를 쓰세요.

::: details 정답 보기
1. DB 이름과 DBID, 데이터 파일 · 리두 로그 파일의 위치, 현재 로그 시퀀스와 체크포인트 SCN, 아카이브 로그 기록, RMAN 백업 기록 등.
2. MOUNT 단계입니다(NOMOUNT에서 `CONTROL_FILES` 파라미터로 위치를 알고, MOUNT에서 엽니다).
3. 그룹은 순환 사용 단위이고, 멤버는 그룹 안의 실제 파일로 같은 그룹의 멤버는 같은 내용을 담습니다.
4. CURRENT는 LGWR가 지금 쓰는 그룹, ACTIVE는 다 썼지만 체크포인트가 끝나지 않아 인스턴스 복구에 필요한 그룹, INACTIVE는 인스턴스 복구에 필요 없어 재사용할 수 있는 그룹입니다.
5. `CONTROL_FILES` 파라미터를 spfile에 변경 → `SHUTDOWN IMMEDIATE` → OS에서 컨트롤 파일 복사 → `STARTUP`.
:::

## 정리

- 컨트롤 파일은 DB의 구조(파일 위치)와 상태(SCN, 로그 시퀀스, 백업 기록)를 담고, MOUNT 단계에서 읽습니다.
- 컨트롤 파일은 2 ~ 3개를 다른 디스크에 두며, spfile 변경 → 종료 → OS 복사 → 시작 순서로 다중화합니다.
- 리두 로그는 그룹 단위로 순환하고, 그룹마다 멤버를 2개 이상 두어 다중화합니다. 새 멤버는 처음에 INVALID로 보입니다.
- 그룹 상태는 CURRENT(쓰는 중) · ACTIVE(복구에 필요) · INACTIVE(재사용 가능) · UNUSED(새 그룹)입니다.
- 구조를 바꾼 뒤에는 컨트롤 파일을 다시 백업합니다.

## 다음 단계

로그 스위치로 덮어쓰이는 리두 로그를 보관하면 시점 복구가 가능해집니다. [아카이브 로그 모드와 FRA](./06-archivelog)로 넘어갑니다.
