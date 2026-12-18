---
title: STARTUP과 SHUTDOWN 단계
---

# STARTUP과 SHUTDOWN 단계

<LessonMeta level="초급" :minutes="45" prev="OUI로 소프트웨어를 설치하고 DBCA로 DB를 만드는 흐름을 봤습니다." />

## 이번에 배울 것

- 인스턴스 시작의 세 단계: **NOMOUNT → MOUNT → OPEN**
- 단계마다 **읽는 파일**과 할 수 있는 일, 조회할 수 있는 뷰
- 단계별로 올리기: `STARTUP NOMOUNT` → `ALTER DATABASE MOUNT` → `ALTER DATABASE OPEN`
- 종료 네 가지: **NORMAL · TRANSACTIONAL · IMMEDIATE · ABORT**
- `SHUTDOWN ABORT` 뒤의 인스턴스 복구
- 인스턴스가 꺼져 있을 때의 접속 오류(`ORA-01034`, `ORA-12514`)
- 제한 모드(`STARTUP RESTRICT`)와 PDB가 열리지 않았던 실제 사례

## 먼저 알아 둘 것

- 인스턴스는 파라미터 파일을 읽어 만들어지고, 데이터베이스는 컨트롤 파일 · 데이터 파일 · 리두 로그 파일이라는 것을 [인스턴스와 데이터베이스](../part1-architecture/01-instance-database)에서 배웠습니다.
- NOMOUNT · MOUNT · OPEN 상태에서 볼 수 있는 뷰가 다르다는 것을 [데이터 딕셔너리와 동적 성능 뷰](../part0-start/04-dictionary-views)에서 봤습니다.
- 인스턴스 복구(롤 포워드 → 롤백)는 [SELECT · UPDATE · COMMIT이 처리되는 과정](../part1-architecture/04-sql-commit-flow)에서 배웠습니다.
- 시작 · 종료는 SYSDBA나 SYSOPER로만 할 수 있습니다. 이 레슨은 컨테이너 안에서 `sqlplus / as sysdba`로 합니다.

## 비유로 이해하기

**가게 문 여는 순서**로 생각해 봅니다.

1. **NOMOUNT — 직원 출근**: 직원이 출근해 운영 지침서(파라미터 파일)를 읽고, 작업대(SGA)를 펴고, 각자 자리(백그라운드 프로세스)에 섭니다. 아직 가게 장부도 안 꺼냈습니다.
2. **MOUNT — 장부 확인**: 금고에서 가게 장부(컨트롤 파일)를 꺼내 "창고가 어디 있고, 어제 마감이 제대로 됐는지"를 확인합니다. 손님은 아직 못 들어옵니다. 창고 위치를 바꾸는 일(파일 이름 변경)이나 장부 방식 변경(아카이브 로그 모드)은 이때 합니다.
3. **OPEN — 개점**: 창고(데이터 파일)와 거래 일지(리두 로그)를 열고 손님을 받습니다. 어젯밤 갑자기 문을 닫았다면(ABORT) 이때 거래 일지로 정리를 마칩니다(인스턴스 복구).

문을 닫을 때는 이 순서를 거꾸로 밟습니다.

## 개념 설명

### 시작 세 단계

```mermaid
flowchart LR
  shut["SHUTDOWN<br/>인스턴스 없음"] -->|"파라미터 파일 읽기<br/>SGA 할당 · 프로세스 시작"| nm["NOMOUNT<br/>STARTED"]
  nm -->|"CONTROL_FILES 위치의<br/>컨트롤 파일 열기"| mt["MOUNT<br/>MOUNTED"]
  mt -->|"데이터 파일 · 리두 로그 열기<br/>필요하면 인스턴스 복구"| op["OPEN<br/>OPEN"]
```

`STARTUP` 한 줄은 이 세 단계를 한 번에 지나갑니다. 각 단계는 **읽는 파일**이 다르고, 앞 단계가 실패하면 다음 단계로 갈 수 없습니다. 수료 평가의 단골 표입니다.

| 단계 | `V$INSTANCE.STATUS` | 읽는 파일 | 일어나는 일 | 이 단계에서 하는 대표 작업 |
|---|---|---|---|---|
| **NOMOUNT** | STARTED | **파라미터 파일**(SPFILE 또는 PFILE) | SGA 할당, 백그라운드 프로세스 시작, 경고 로그 · 트레이스 파일 열기 | DB 생성, 컨트롤 파일 재생성 · 복원 |
| **MOUNT** | MOUNTED | **컨트롤 파일**(`CONTROL_FILES` 파라미터의 위치) | 데이터 파일 · 리두 로그 파일의 이름과 상태를 읽음(아직 열지 않음) | 데이터 파일 이름 변경, 아카이브 로그 모드 변경, 전체 DB 매체 복구, 플래시백 DB |
| **OPEN** | OPEN | **데이터 파일 · 온라인 리두 로그 파일** | 파일을 열고 일관성 검사, 필요하면 SMON이 인스턴스 복구, PDB 열기 | 일반 업무 |

- MOUNT에서 컨트롤 파일 하나라도 없거나 깨져 있으면 `ORA-00205` 같은 오류로 MOUNT가 실패합니다(Part 7-7).
- OPEN에서 데이터 파일이 없으면 `ORA-01157`, 리두 로그 그룹 전체가 없으면 `ORA-00313` 같은 오류로 OPEN이 실패합니다(Part 7-4, 7-7).
- 즉, **어느 단계에서 멈췄는지를 보면 어떤 파일에 문제가 있는지** 알 수 있습니다.

### STARTUP 옵션

| 명령 | 뜻 |
|---|---|
| `STARTUP` | OPEN까지 |
| `STARTUP NOMOUNT` | NOMOUNT에서 멈춤 |
| `STARTUP MOUNT` | MOUNT에서 멈춤 |
| `ALTER DATABASE MOUNT` | NOMOUNT → MOUNT |
| `ALTER DATABASE OPEN` | MOUNT → OPEN |
| `ALTER DATABASE OPEN READ ONLY` | 읽기 전용으로 엶 |
| `STARTUP RESTRICT` | OPEN 하되 `RESTRICTED SESSION` 권한이 있는 사용자만 접속 허용 |
| `STARTUP FORCE` | 떠 있으면 `SHUTDOWN ABORT` 후 다시 `STARTUP` |
| `STARTUP PFILE='경로'` | 지정한 PFILE로 시작(Part 2-3) |

### 종료 네 가지

종료는 시작의 반대입니다. **DB 닫기**(데이터 파일 · 리두 로그 닫기) → **DB 마운트 해제**(컨트롤 파일 닫기) → **인스턴스 종료**(SGA 해제, 프로세스 종료). SQL*Plus에는 이 세 줄이 그대로 찍힙니다.

```text
Database closed.
Database dismounted.
ORACLE instance shut down.
```

네 가지 모드는 **기존 세션과 트랜잭션을 얼마나 기다려 주느냐**가 다릅니다.

| 모드 | 새 접속 | 기존 세션이 끊길 때까지 기다림 | 진행 중 트랜잭션이 끝날 때까지 기다림 | 체크포인트 · 파일 정상 닫기 | 다음 시작 때 인스턴스 복구 |
|---|---|---|---|---|---|
| **NORMAL**(기본값) | 막음 | 예 | 예 | 예 | 필요 없음 |
| **TRANSACTIONAL** | 막음 | 아니요(트랜잭션 끝나면 끊음) | 예 | 예 | 필요 없음 |
| **IMMEDIATE** | 막음 | 아니요 | 아니요(**롤백**하고 끊음) | 예 | 필요 없음 |
| **ABORT** | 막음 | 아니요 | 아니요(롤백도 안 함) | **아니요** | **필요**(SMON이 자동) |

- NORMAL은 마지막 사용자가 로그아웃할 때까지 기다리므로, 접속한 채 퇴근한 사람이 있으면 끝나지 않습니다. 실무에서는 거의 쓰지 않습니다.
- **IMMEDIATE**가 운영에서 가장 많이 쓰는 정상 종료입니다. 진행 중인 트랜잭션을 롤백하므로, 큰 트랜잭션이 있으면 롤백 시간만큼 걸립니다.
- NORMAL · TRANSACTIONAL · IMMEDIATE 종료 뒤의 DB를 **일관된(consistent) 상태**라고 하고, ABORT 뒤를 **일관되지 않은(inconsistent) 상태**라고 합니다. 일관되지 않은 상태로 내린 DB도 다음 시작 때 인스턴스 복구로 일관되게 열립니다. 다만 Part 7의 일부 백업 방식(NOARCHIVELOG 모드의 콜드 백업)은 일관된 종료가 전제입니다.

::: danger SHUTDOWN ABORT
ABORT는 정전과 같은 효과입니다. 진행 중인 작업을 즉시 끊고, 체크포인트 없이 메모리를 버립니다. 커밋된 데이터는 리두가 있으므로 잃지 않지만, 다음 시작 때 인스턴스 복구 시간이 걸립니다.

1. 확인: IMMEDIATE가 멈춘 것처럼 오래 걸리는지, 정말 ABORT가 필요한지 먼저 확인합니다(`V$TRANSACTION`으로 롤백 중인 큰 트랜잭션이 있는지).
2. 백업: 운영 DB에서는 ABORT 전 마지막 백업이 있는지 확인합니다.
3. 실행: `SHUTDOWN ABORT`
4. 확인: 바로 `STARTUP` 해서 경고 로그(Part 2-4)에 인스턴스 복구가 끝났는지 봅니다.

이 레슨의 실습은 **실습 컨테이너에서만** 합니다.
:::

## 실습

### 1단계. 정상 종료 후 NOMOUNT까지만 올리기

**무엇을 확인하나:** NOMOUNT에서는 파라미터 파일만 읽어 SGA가 잡히고, 컨트롤 파일 · 데이터 파일은 아직 모름

```sql
shutdown immediate
startup nomount
select status from v$instance;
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

STATUS
------------------------------------
STARTED

1 row selected.
```

- 종료 세 줄(닫기 → 마운트 해제 → 인스턴스 종료)이 찍혔습니다.
- `ORACLE instance started.`와 SGA 크기가 찍힌 것이 NOMOUNT입니다. 파라미터 파일의 `SGA_TARGET`을 읽어 메모리를 잡았습니다.
- `V$INSTANCE`는 메모리 정보라 조회되고, `STATUS`는 `STARTED`입니다.

### 2단계. NOMOUNT에서 안 되는 것

**무엇을 확인하나:** 컨트롤 파일 · 딕셔너리 정보는 아직 볼 수 없음

```sql
select count(*) from v$datafile;
select count(*) from dba_users;
```

```text
select count(*) from v$datafile
                     *
ERROR at line 1:
ORA-01507: database not mounted
Help: https://docs.oracle.com/error-help/db/ora-01507/


select count(*) from dba_users
                     *
ERROR at line 1:
ORA-01219: Database or pluggable database not open. Queries allowed on fixed tables or views only.
Help: https://docs.oracle.com/error-help/db/ora-01219/
```

- `V$DATAFILE`은 컨트롤 파일에서 오는 정보라 `ORA-01507: database not mounted`.
- `DBA_USERS`는 데이터 파일의 딕셔너리를 읽어야 하므로 `ORA-01219`. 메시지에 "고정 테이블이나 뷰(`X$`, `V$`)만 조회할 수 있다"고 친절히 적혀 있습니다.

### 3단계. MOUNT로 올리기

**무엇을 확인하나:** 컨트롤 파일을 열면 `V$DATABASE`가 보이지만 딕셔너리는 여전히 안 보임

```sql
alter database mount;
select status from v$instance;
select open_mode from v$database;
select count(*) from dba_users;
```

```text
Database altered.


STATUS
------------
MOUNTED

1 row selected.


OPEN_MODE
--------------------
MOUNTED

1 row selected.

select count(*) from dba_users
                     *
ERROR at line 1:
ORA-01219: Database or pluggable database not open. Queries allowed on fixed tables or views only.
Help: https://docs.oracle.com/error-help/db/ora-01219/
```

- `STATUS`가 `MOUNTED`로 바뀌었고, 컨트롤 파일에서 오는 `V$DATABASE`가 조회됩니다.
- 데이터 파일은 아직 열지 않았으므로 `DBA_USERS`는 여전히 `ORA-01219`입니다.
- 이 상태에서 `V$DATAFILE`을 조회하면 파일 목록이 나옵니다(이 실습에서는 조회하지 않았습니다). 컨트롤 파일에 파일 이름이 적혀 있기 때문입니다.

### 4단계. OPEN으로 올리기

**무엇을 확인하나:** 데이터 파일과 리두 로그를 열면 업무가 가능

```sql
alter database open;
select status from v$instance;
select open_mode from v$database;
show pdbs
```

```text
Database altered.


STATUS
------------
OPEN

1 row selected.


OPEN_MODE
--------------------
READ WRITE

1 row selected.


    CON_ID CON_NAME                       OPEN MODE  RESTRICTED
---------- ------------------------------ ---------- ----------
         2 PDB$SEED                       READ ONLY  NO
         3 FREEPDB1                       READ WRITE NO
```

CDB가 열리면서, 저장 상태(`SAVE STATE`)가 `OPEN`인 `FREEPDB1`도 함께 열렸습니다([멀티테넌트](../part1-architecture/05-multitenant)).

### 5단계. ABORT로 내리고 다시 올리기

**무엇을 확인하나:** ABORT의 출력과, 이미 떠 있을 때 `STARTUP`을 치면 생기는 일

```sql
shutdown abort
startup
startup
```

```text
ORACLE instance shut down.
ORACLE instance started.

Total System Global Area 1603452272 bytes
Fixed Size                  5086576 bytes
Variable Size             452984832 bytes
Database Buffers         1140850688 bytes
Redo Buffers                4530176 bytes
Database mounted.
Database opened.
ORA-01081: cannot start already-running ORACLE - shut it down first
```

- ABORT는 `Database closed.`와 `Database dismounted.` 없이 바로 `ORACLE instance shut down.`입니다. 파일을 정상적으로 닫지 않았다는 뜻입니다.
- 이어진 `STARTUP`은 세 단계를 한 번에 지나 `Database mounted.` → `Database opened.`까지 갔습니다. 이 OPEN 과정에서 SMON이 인스턴스 복구를 합니다. 이 실습은 트랜잭션이 거의 없는 상태에서 ABORT 했으므로 복구할 양이 적어 금방 열렸습니다. 복구 과정은 경고 로그에 기록되지만, 이 실습에서는 그 부분을 따로 저장하지 않았습니다.
- 두 번째 `STARTUP`은 이미 떠 있으므로 `ORA-01081`로 거부되었습니다.

### 6단계. 인스턴스가 꺼져 있을 때 접속하면

**무엇을 확인하나:** 로컬 접속과 네트워크 접속의 오류가 다름

```sql
shutdown immediate
```

```text
Database closed.
Database dismounted.
ORACLE instance shut down.
```

인스턴스를 내린 채로, 먼저 로컬 OS 인증 접속에서 SQL을 실행해 봅니다.

```bash
$ echo 'select 1 from dual;' | sqlplus -s / as sysdba
```

```text
select 1 from dual
*
ERROR at line 1:
ORA-01034: The Oracle instance is not available for use. Start the instance.
Process ID: 0
Session ID: 0 Serial number: 0
Help: https://docs.oracle.com/error-help/db/ora-01034/
```

`/ as sysdba`는 인스턴스가 꺼져 있어도 **접속은 됩니다**(유휴 인스턴스에 연결됨). 그래서 `STARTUP`을 칠 수 있습니다. 하지만 SQL은 실행할 수 없어 `ORA-01034`가 납니다.

이번에는 리스너를 거치는 네트워크 접속입니다.

```bash
$ sqlplus -L system/x@//localhost:1521/FREEPDB1
```

```text
ERROR:
ORA-12514: Cannot connect to database. Service FREEPDB1 is not registered with
the listener at host 127.0.0.1 port 1521.
(CONNECTION_ID=YtDdYQsEBO/gYwIAEazVYQ==)
Help: https://docs.oracle.com/error-help/db/ora-12514/
```

리스너는 살아 있지만, 인스턴스가 내려가면서 서비스 등록이 사라져 `ORA-12514`가 났습니다. 실습 DB의 리스너는 **동적 등록**만 쓰기 때문입니다. 원격에서도 꺼진 인스턴스에 접속해 `STARTUP` 하려면 리스너에 **정적 등록**이 필요합니다([리스너와 접속](./05-listener-tns)).

::: info 19c에서는
19c의 `ORA-01034` 메시지는 `ORA-01034: ORACLE not available`이고, `ORA-27101: shared memory realm does not exist`가 함께 나오는 경우가 많습니다. 오류 번호와 의미는 같습니다.
:::

### 7단계. 제한 모드로 올리기

**무엇을 확인하나:** `STARTUP RESTRICT`와 `LOGINS` 상태

제한 모드는 점검 · 데이터 이관처럼 **일반 사용자가 들어오면 안 되는 작업**을 할 때 씁니다. `RESTRICTED SESSION` 시스템 권한이 있는 사용자(DBA)만 접속할 수 있습니다.

```sql
startup restrict
select logins from v$instance;
alter system disable restricted session;
alter system register;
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

LOGINS
----------
RESTRICTED

1 row selected.


System altered.


System altered.
```

- `LOGINS`가 `RESTRICTED`입니다. 일반 사용자는 이 동안 접속할 수 없습니다.
- `ALTER SYSTEM DISABLE RESTRICTED SESSION`으로 제한을 풀면 다시 `ALLOWED`가 됩니다. 반대로 열린 DB를 제한 모드로 바꿀 때는 `ENABLE RESTRICTED SESSION`을 씁니다(이미 접속한 세션은 끊기지 않습니다).
- `ALTER SYSTEM REGISTER`는 리스너에 서비스를 즉시 다시 등록하게 합니다(Part 2-5).

### 8단계. 실제로 겪은 문제: 제한 모드 뒤 FREEPDB1이 닫혀 있음

**무엇을 확인하나:** CDB가 열려도 PDB가 열리지 않을 수 있음

7단계 뒤, 다음 레슨들의 실습을 이어 가다가 `FREEPDB1`에 접속이 되지 않았습니다. 경고 로그(Part 2-4)에는 `STARTUP RESTRICT` 시각에 다음 오류가 남아 있었습니다.

```text
ORA-65054: Cannot open a pluggable database in the desired mode. PDB is opening in read write mode, CDB is opened in read write mode.
```

그 뒤 네트워크로 `FREEPDB1`에 접속하면 `ORA-01109`(DB가 열려 있지 않음)가 났습니다(Part 2-5 실습 마지막). 다음 날 상태를 확인하고 PDB를 직접 열었습니다.

```sql
show pdbs
alter pluggable database freepdb1 open;
alter pluggable database freepdb1 save state;
show pdbs
```

```text
    CON_ID CON_NAME                       OPEN MODE  RESTRICTED
---------- ------------------------------ ---------- ----------
         2 PDB$SEED                       READ ONLY  YES
         3 FREEPDB1                       MOUNTED

Pluggable database altered.


Pluggable database altered.


    CON_ID CON_NAME                       OPEN MODE  RESTRICTED
---------- ------------------------------ ---------- ----------
         2 PDB$SEED                       READ ONLY  YES
         3 FREEPDB1                       READ WRITE NO
```

- 처음 `SHOW PDBS`에서 `FREEPDB1`은 `MOUNTED`(닫힘)였고, `PDB$SEED`는 `RESTRICTED`가 `YES`였습니다. CDB를 제한 모드로 연 흔적입니다.
- `ALTER PLUGGABLE DATABASE FREEPDB1 OPEN`으로 열고, `SAVE STATE`로 다음 재시작 때도 열리도록 다시 저장했습니다.

**원인 추정:** 제한 모드로 연 CDB에서 저장 상태에 따라 PDB를 자동으로 여는 과정이 `ORA-65054`로 실패한 것으로 보입니다. 오류 메시지의 문구만으로는 정확한 원인을 확정할 수 없었습니다. 실무에서 기억할 점은 이것입니다. **CDB를 `STARTUP RESTRICT`나 특수 모드로 올린 뒤에는 반드시 `SHOW PDBS`로 PDB 상태를 확인합니다.**

### 9단계. 단계별 작업 정리

**무엇을 확인하나:** 어떤 작업을 어느 단계에서 하는지

| 하고 싶은 일 | 필요한 단계 | 배우는 곳 |
|---|---|---|
| 컨트롤 파일 복원 · 재생성 | NOMOUNT | Part 7-7 |
| 아카이브 로그 모드로 바꾸기 | MOUNT | Part 3-6 |
| 시스템 데이터 파일 복구 | MOUNT | Part 7-4 |
| 데이터 파일 이름 · 위치 변경(오프라인 방식) | MOUNT | Part 3-2 |
| 플래시백 데이터베이스 | MOUNT | Part 7-6 |
| 사용자 접속 · 일반 업무 | OPEN | - |

## 자주 하는 오해

- **많이 하는 생각:** "STARTUP은 데이터베이스를 켜는 명령이다."
  **실제로는:** NOMOUNT는 인스턴스만 만들고, MOUNT에서 컨트롤 파일을, OPEN에서 데이터 파일 · 리두 로그를 엽니다. 데이터베이스(파일)는 인스턴스가 여는 대상입니다.
- **많이 하는 생각:** "MOUNT 단계에서 데이터 파일을 연다."
  **실제로는:** MOUNT에서는 컨트롤 파일을 열어 데이터 파일의 **이름과 상태를 읽기만** 합니다. 데이터 파일을 실제로 여는 것은 OPEN입니다. 그래서 데이터 파일 이름 변경이나 복구를 MOUNT에서 할 수 있습니다.
- **많이 하는 생각:** "SHUTDOWN ABORT를 하면 커밋한 데이터를 잃는다."
  **실제로는:** 커밋된 변경은 리두 로그 파일에 있으므로, 다음 시작 때 인스턴스 복구로 모두 되살아납니다. 잃는 것은 커밋되지 않은 변경뿐이고, 그것은 어차피 롤백될 것입니다.
- **많이 하는 생각:** "SHUTDOWN IMMEDIATE는 즉시 끝난다."
  **실제로는:** 진행 중인 트랜잭션을 **롤백**한 뒤 끝나므로, 큰 트랜잭션이 있으면 오래 걸립니다. 그렇다고 바로 ABORT를 치기 전에 무엇을 롤백 중인지 확인합니다.
- **많이 하는 생각:** "CDB가 OPEN이면 PDB도 열려 있다."
  **실제로는:** PDB는 따로 열립니다. 저장 상태가 없거나, 8단계처럼 자동 열기가 실패하면 `MOUNTED`로 남습니다.

## 직접 해 보기

### 문제 1. 단계와 파일 ⭐

각 단계에서 읽는(여는) 파일을 짝지어 봅니다: NOMOUNT · MOUNT · OPEN / 컨트롤 파일 · 파라미터 파일 · 데이터 파일과 리두 로그 파일

::: details 정답 보기
- NOMOUNT — 파라미터 파일
- MOUNT — 컨트롤 파일
- OPEN — 데이터 파일과 온라인 리두 로그 파일
:::

### 문제 2. MOUNT에서 멈추기 ⭐

실습 DB를 정상 종료한 뒤 MOUNT 상태까지만 올리고, 상태를 확인하고, 다시 OPEN 하는 명령을 순서대로 씁니다. 실습 컨테이너에서 직접 해 봅니다.

::: details 정답 보기
```sql
shutdown immediate
startup mount
select status from v$instance;
alter database open;
show pdbs
```

`STATUS`가 `MOUNTED`로 나오고, OPEN 뒤에는 `FREEPDB1`이 READ WRITE인지 확인합니다. 열리지 않았다면 `alter pluggable database freepdb1 open;`
:::

### 문제 3. 종료 모드 고르기 ⭐⭐

다음 상황에 알맞은 종료 모드는 무엇인가요?

1. 정기 점검 시간. 접속한 사용자가 있지만 진행 중인 작업은 롤백해도 된다.
2. 월말 정산 트랜잭션이 끝나기를 기다렸다가 내리고 싶다. 새 작업은 받지 않는다.
3. 서버 디스크 장애로 DB가 응답하지 않고 IMMEDIATE도 멈춰 있다.

::: details 정답 보기
1. IMMEDIATE
2. TRANSACTIONAL
3. ABORT(그 뒤 원인을 확인하고 STARTUP, 필요하면 복구)
:::

### 문제 4. 오류로 상태 추정하기 ⭐⭐

동료가 다음 오류를 보내 왔습니다. 인스턴스는 지금 어느 단계에 있을까요?

1. `select * from dba_tablespaces` → `ORA-01219`, `select name from v$database` → 정상
2. `select name from v$database` → `ORA-01507`
3. `/ as sysdba`로 접속 후 `select 1 from dual` → `ORA-01034`

::: details 정답 보기
1. MOUNT — 컨트롤 파일 정보는 보이지만 딕셔너리는 안 보입니다.
2. NOMOUNT — 컨트롤 파일을 아직 열지 않았습니다.
3. 인스턴스가 꺼져 있습니다(SHUTDOWN 상태). `startup` 하면 됩니다.
:::

### 문제 5. 제한 모드 운영 ⭐⭐⭐

열려 있는 운영 DB에서 30분간 데이터 이관 작업을 하려 합니다. 새 일반 사용자 접속을 막았다가 작업 뒤 다시 여는 명령과, 이미 접속해 있는 사용자를 어떻게 처리할지 적습니다. 그리고 8단계에서 배운 점검 항목을 하나 덧붙입니다.

::: details 정답 보기
```sql
alter system enable restricted session;
-- 이관 작업
alter system disable restricted session;
```

`ENABLE RESTRICTED SESSION`은 이미 접속한 세션을 끊지 않으므로, `V$SESSION`으로 남은 일반 세션을 확인하고 업무 담당자와 협의해 정리(`ALTER SYSTEM KILL SESSION`, Part 8-1)합니다. 인스턴스를 `STARTUP RESTRICT`로 다시 올리는 방식을 썼다면, 끝난 뒤 `SHOW PDBS`로 업무 PDB가 READ WRITE로 열려 있는지 반드시 확인합니다.
:::

## 확인 퀴즈

1. NOMOUNT · MOUNT · OPEN 단계에서 각각 읽는 파일은 무엇인가요?
2. 아카이브 로그 모드 변경과 컨트롤 파일 재생성은 각각 어느 단계에서 하나요?
3. SHUTDOWN 네 가지 모드 중 다음 시작 때 인스턴스 복구가 필요한 것은 무엇이며, 누가 복구하나요?
4. SHUTDOWN IMMEDIATE와 TRANSACTIONAL의 차이는 무엇인가요?
5. 인스턴스가 꺼져 있을 때 `sqlplus / as sysdba`로는 접속되지만 `@//localhost:1521/FREEPDB1`로는 `ORA-12514`가 나는 이유는 무엇인가요?

::: details 정답 보기
1. NOMOUNT는 파라미터 파일, MOUNT는 컨트롤 파일, OPEN은 데이터 파일과 온라인 리두 로그 파일입니다.
2. 아카이브 로그 모드 변경은 MOUNT, 컨트롤 파일 재생성은 NOMOUNT입니다.
3. ABORT이며, 다음 STARTUP의 OPEN 단계에서 SMON이 자동으로 복구합니다.
4. IMMEDIATE는 진행 중인 트랜잭션을 롤백하고 바로 끊고, TRANSACTIONAL은 진행 중인 트랜잭션이 끝날 때까지 기다렸다가 끊습니다.
5. 로컬 OS 인증은 리스너를 거치지 않고 유휴 인스턴스에 바로 붙지만, 네트워크 접속은 리스너가 서비스를 알아야 하는데 인스턴스가 꺼지면 동적 등록된 서비스가 사라지기 때문입니다(정적 등록이 없을 때).
:::

## 정리

- 시작은 NOMOUNT(파라미터 파일 → SGA · 프로세스) → MOUNT(컨트롤 파일) → OPEN(데이터 파일 · 리두 로그, 필요하면 인스턴스 복구) 순서이며, 멈춘 단계로 문제 파일을 짐작할 수 있습니다.
- NOMOUNT에서는 메모리 기반 `V$`만, MOUNT에서는 컨트롤 파일 기반 `V$`까지, OPEN에서 딕셔너리 뷰까지 보입니다(`ORA-01507`, `ORA-01219`).
- 종료는 NORMAL · TRANSACTIONAL · IMMEDIATE(일관된 종료)와 ABORT(인스턴스 복구 필요)로 나뉘며, 운영의 정상 종료는 보통 IMMEDIATE입니다.
- 인스턴스가 꺼지면 로컬은 `ORA-01034`, 네트워크는 동적 등록이 사라져 `ORA-12514`가 납니다.
- CDB를 특수 모드로 올린 뒤에는 `SHOW PDBS`로 PDB가 열렸는지 꼭 확인합니다.

## 다음 단계

NOMOUNT 단계에서 읽는 파라미터 파일을 파고듭니다. [초기화 파라미터: SPFILE과 PFILE](./03-parameters)로 넘어갑니다.
