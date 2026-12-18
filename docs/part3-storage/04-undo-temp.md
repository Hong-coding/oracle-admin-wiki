---
title: 'UNDO와 TEMP 테이블스페이스'
---

# UNDO와 TEMP 테이블스페이스

<LessonMeta level="중급" :minutes="45" prev="공간 사용률을 두 기준으로 점검하고, UNDO · TEMP는 꽉 차 보여도 정상일 수 있다는 것을 배웠습니다." />

## 이번에 배울 것

- UNDO가 하는 **세 가지 일**: 롤백 · 읽기 일관성 · 인스턴스 복구
- 자동 UNDO 관리와 파라미터 `UNDO_MANAGEMENT` · `UNDO_TABLESPACE` · `UNDO_RETENTION`
- UNDO 익스텐트의 상태 ACTIVE · UNEXPIRED · EXPIRED
- `V$TRANSACTION`으로 트랜잭션 하나가 쓰는 UNDO 보기
- `V$UNDOSTAT`의 `TUNED_UNDORETENTION`과 `RETENTION GUARANTEE`
- UNDO와 리두(REDO)의 차이
- TEMP 테이블스페이스의 쓰임, 임시 파일(tempfile)의 특징, ORA-01652

## 먼저 알아 둘 것

- `UPDATE` 한 번에 버퍼 캐시 · UNDO · 리두 로그 버퍼에서 일어나는 일을 [SELECT · UPDATE · COMMIT이 처리되는 과정](../part1-architecture/04-sql-commit-flow)에서 배웠습니다. 이 레슨은 그중 UNDO가 저장되는 공간을 다룹니다.
- UNDO 테이블스페이스와 TEMP 테이블스페이스는 사용률이 높아 보여도 정상일 수 있다는 것을 [공간 사용률 점검과 부족 대응](./03-space-monitoring)에서 봤습니다.
- 이 레슨의 SQL은 SYSDBA로 접속해 `alter session set container=FREEPDB1;` 후 실행합니다(`show parameter`는 CDB 루트에서 실행했습니다).

## 비유로 이해하기

문서를 고치는 상황을 생각해 봅니다.

- **UNDO는 "고치기 전 원본의 복사본"** 입니다. 문서를 고치기 전에 원래 문장을 메모지에 적어 둡니다.
  - 고친 것을 취소하고 싶으면 메모지를 보고 되돌립니다(**롤백**).
  - 내가 고치는 중에 다른 사람이 문서를 보면, 아직 확정하지 않은 내 수정본이 아니라 메모지의 원본을 보여 줍니다(**읽기 일관성**).
  - 고치던 중 정전이 나면, 다시 켰을 때 확정하지 않은 수정을 메모지로 되돌립니다(**인스턴스 복구**).
- 수정을 확정(COMMIT)한 뒤에도 메모지를 바로 버리지 않고 **일정 시간(`UNDO_RETENTION`)** 보관합니다. 그 사이에 원본을 보려는 사람이 있을 수 있기 때문입니다.
- **TEMP는 "책상 위 연습장"** 입니다. 큰 표를 정렬하거나 두 목록을 맞춰 보는데 머릿속(메모리, PGA)에 다 안 들어가면 연습장에 펼쳐 놓고 작업합니다. 작업이 끝나면 지웁니다. 연습장에 쓴 내용은 문서 기록(리두)에 남기지 않습니다.

## 개념 설명

### UNDO의 세 가지 역할

```mermaid
flowchart TD
  upd["UPDATE 실행"] --> und["변경 전 값을<br/>UNDO 세그먼트에 기록"]
  und --> r1["1 롤백<br/>ROLLBACK 시 되돌림"]
  und --> r2["2 읽기 일관성<br/>다른 세션에 변경 전 값 제공"]
  und --> r3["3 인스턴스 복구<br/>커밋 안 된 변경 되돌림"]
  und --> r4["덤 플래시백 질의<br/>AS OF TIMESTAMP"]
```

변경 전 값은 UNDO 세그먼트에 기록되고, 이 한 가지 기록이 세 가지 일에 쓰입니다. 플래시백 질의(과거 시점 데이터 조회)도 UNDO를 쓰지만, 수료 평가에서 "UNDO의 역할 세 가지"를 물으면 롤백 · 읽기 일관성 · 복구를 답합니다.

| 역할 | 언제 | UNDO가 없으면 |
|---|---|---|
| 트랜잭션 롤백 | `ROLLBACK`, 문장 실패, 세션 비정상 종료 | 변경을 되돌릴 수 없음 |
| 읽기 일관성 | 다른 세션이 아직 커밋 안 된(또는 조회 시작 뒤 커밋된) 블록을 읽을 때 | 조회 결과가 중간에 바뀜. 오래된 값이 없으면 ORA-01555 |
| 인스턴스 복구 | 비정상 종료 후 `STARTUP` 시 | 커밋 안 된 변경이 데이터 파일에 남음 |

읽기 일관성과 ORA-01555는 [읽기 일관성과 ORA-01555](../part5-objects/05-read-consistency)에서 자세히 다룹니다.

### UNDO와 리두는 다르다

수료 평가에서 자주 헷갈리는 두 가지를 비교합니다.

| 구분 | UNDO | 리두(REDO) |
|---|---|---|
| 담는 것 | 변경 **전** 값 | 변경 **후** 값(변경 내용) |
| 목적 | 되돌리기(롤백 · 읽기 일관성) | 다시 하기(복구 때 재적용) |
| 저장 위치 | UNDO 테이블스페이스(데이터 파일) | 온라인 리두 로그 파일 → 아카이브 로그 |
| 쓰는 프로세스 | 서버 프로세스가 버퍼 캐시에 쓰고 DBWn이 파일로 | LGWR |
| 서로의 관계 | UNDO 블록의 변경도 리두로 기록됨 | |

마지막 줄이 중요합니다. UNDO 블록도 데이터 블록이므로, UNDO를 쓰는 일 자체가 리두로 기록됩니다. 그래서 인스턴스 복구는 먼저 리두로 UNDO까지 되살린 다음(롤 포워드), 그 UNDO로 커밋 안 된 변경을 되돌립니다(롤백).

### 자동 UNDO 관리와 보존 시간

| 파라미터 | 뜻 | 실습 DB 값 |
|---|---|---|
| `UNDO_MANAGEMENT` | `AUTO`면 오라클이 UNDO 세그먼트를 알아서 만들고 관리 | AUTO |
| `UNDO_TABLESPACE` | 지금 쓰는 UNDO 테이블스페이스 | UNDOTBS1 |
| `UNDO_RETENTION` | 커밋 후 UNDO를 남겨 두려는 **목표** 시간(초) | 900 |

UNDO 익스텐트는 세 가지 상태를 오갑니다.

```mermaid
flowchart LR
  act["ACTIVE<br/>진행 중 트랜잭션이 사용"] -->|"COMMIT"| unexp["UNEXPIRED<br/>보존 시간 안"]
  unexp -->|"UNDO_RETENTION 지남"| exp["EXPIRED<br/>재사용 가능"]
  exp -->|"새 트랜잭션이 재사용"| act
```

진행 중인 트랜잭션이 쓰는 익스텐트는 ACTIVE이고 절대 덮어쓰지 않습니다. 커밋하면 UNEXPIRED가 되어 보존 시간 동안 남고, 시간이 지나면 EXPIRED가 되어 재사용됩니다. 공간이 모자라면 오라클은 UNEXPIRED도 덮어씁니다. 이때 그 UNDO가 필요한 오래된 조회가 ORA-01555로 실패할 수 있습니다.

| 설정 | 동작 |
|---|---|
| `RETENTION NOGUARANTEE`(기본) | 공간이 모자라면 UNEXPIRED를 덮어씀. DML은 계속되고, 오래된 조회가 ORA-01555로 실패할 수 있음 |
| `RETENTION GUARANTEE` | UNEXPIRED를 덮어쓰지 않음. 대신 공간이 모자라면 **DML이** ORA-30036으로 실패 |

또 자동 확장이 켜진 UNDO 테이블스페이스에서는 오라클이 실제 가장 긴 조회 시간을 보고 보존 시간을 자동으로 조정합니다. 그 값이 `V$UNDOSTAT.TUNED_UNDORETENTION`입니다.

### TEMP 테이블스페이스

TEMP는 SQL이 작업 중간에 잠깐 쓰는 공간입니다.

| TEMP를 쓰는 작업 | 예 |
|---|---|
| 메모리(PGA)를 넘는 정렬 | 큰 `ORDER BY`, `GROUP BY`, `DISTINCT` |
| 메모리를 넘는 해시 조인 | 큰 테이블끼리의 조인 |
| 인덱스 생성 중 정렬 | `CREATE INDEX` |
| 전역 임시 테이블(GTT) | `CREATE GLOBAL TEMPORARY TABLE`의 데이터 |

TEMP의 특징을 정리합니다.

- 데이터 파일이 아니라 **임시 파일(tempfile)** 로 이루어지며 `DBA_TEMP_FILES`, `V$TEMPFILE`에서 봅니다.
- TEMP의 변경은 리두를 거의 만들지 않고, 백업 대상도 아닙니다. 임시 파일을 잃으면 새로 만들면 됩니다.
- 익스텐트는 `UNIFORM`(같은 크기)으로 관리합니다(01 레슨 5단계에서 확인).
- 사용자마다 `TEMPORARY TABLESPACE`를 지정하며, 지정하지 않으면 DB 기본 임시 테이블스페이스(`DEFAULT_TEMP_TABLESPACE`)를 씁니다.
- 공간이 모자라면 ORA-01652(unable to extend temp segment)가 납니다. 보통 "TEMP를 늘린다"보다 "왜 그렇게 큰 정렬을 하는지(SQL)"를 먼저 봅니다.

## 실습

출력은 2026-12-17(일부는 2026-12-18)에 실습 컨테이너(26ai Free 23.26.4)에서 실행한 결과입니다. 시각 · 크기 · 트랜잭션 번호는 실행할 때마다 다릅니다.

### 1단계: UNDO 파라미터 확인

무엇을 확인하는지: 자동 UNDO 관리와 보존 시간.

```sql
show parameter undo
```

```text
NAME                                 TYPE        VALUE
------------------------------------ ----------- ------------------------------
temp_undo_enabled                    boolean     FALSE
undo_management                      string      AUTO
undo_retention                       integer     900
undo_tablespace                      string      UNDOTBS1
```

자동 관리(AUTO)이고, 보존 목표는 900초(15분)입니다. `TEMP_UNDO_ENABLED`가 `TRUE`면 전역 임시 테이블의 UNDO를 TEMP에 둡니다. 여기서는 꺼져 있습니다.

### 2단계: UNDO 익스텐트 상태 보기

무엇을 확인하는지: ACTIVE · UNEXPIRED · EXPIRED 비율.

```sql
col tablespace_name for a10
select tablespace_name, status, round(sum(bytes)/1024/1024,1) mb
  from dba_undo_extents group by tablespace_name, status;
```

```text
TABLESPACE STATUS            MB
---------- --------- ----------
UNDOTBS1   EXPIRED         20.7
UNDOTBS1   UNEXPIRED        3.4

2 rows selected.
```

진행 중인 트랜잭션이 없어 ACTIVE가 없습니다. 하루 뒤(2026-12-18)에 다른 실습을 여러 번 거친 뒤 다시 보면 이렇습니다.

```text
TABLESPACE STATUS            MB    EXTENTS
---------- --------- ---------- ----------
UNDOTBS1   EXPIRED         87.7        233
UNDOTBS1   UNEXPIRED        6.3         11

2 rows selected.
```

(이 출력은 `count(*) extents` 열을 더하고 상태 순으로 정렬해 실행했습니다.) EXPIRED가 20.7MB → 87.7MB로 늘었습니다. 지난 트랜잭션이 쓴 UNDO가 재사용 대기 상태로 남아 있는 것이며, 오라클은 다음 트랜잭션에서 이 공간을 재사용합니다. 그래서 UNDO 테이블스페이스는 `DBA_FREE_SPACE` 기준으로는 "꽉 차 보이지만" 정상입니다.

### 3단계: 트랜잭션 하나가 쓰는 UNDO

무엇을 확인하는지: `UPDATE` 후 커밋 전까지 UNDO가 사용되는 모습. 이 출력은 Part 1 실습 때 실행한 것입니다.

```sql
col name for a30
select name, value from v$mystat m join v$statname n using(statistic#)
 where name in ('redo size','undo change vector size','user commits');
update shop.orders set amount=amount+1 where order_id<=1000;
select name, value from v$mystat m join v$statname n using(statistic#)
 where name in ('redo size','undo change vector size','user commits');
select xidusn, xidslot, xidsqn, used_ublk, used_urec, status from v$transaction;
commit;
```

```text
NAME                                VALUE
------------------------------ ----------
user commits                            0
redo size                               0
undo change vector size                 0

1000 rows updated.

NAME                                VALUE
------------------------------ ----------
user commits                            0
redo size                          105864
undo change vector size             48752

    XIDUSN    XIDSLOT     XIDSQN  USED_UBLK  USED_UREC STATUS
---------- ---------- ---------- ---------- ---------- ----------------
         5          7        535          7         80 ACTIVE

Commit complete.
```

`rows selected` 줄은 줄였습니다.

- 1,000행을 고치자 UNDO 변경 약 48KB, 리두 약 103KB가 생겼습니다. 리두가 UNDO보다 큰 것은 데이터 블록 변경과 **UNDO 블록 변경까지** 리두에 기록되기 때문입니다.
- `V$TRANSACTION`에 트랜잭션 하나가 ACTIVE로 보입니다. `XIDUSN` 5는 UNDO 세그먼트 번호, `USED_UBLK` 7은 쓰고 있는 UNDO 블록 수입니다.
- 1,000행을 바꿨는데 UNDO 레코드(`USED_UREC`)는 80개입니다. 같은 블록의 여러 행 변경을 한 레코드로 묶는 최적화 때문으로 알려져 있습니다. 행 수와 레코드 수가 늘 같지는 않습니다.
- 커밋하면 이 트랜잭션은 `V$TRANSACTION`에서 사라지고, 쓰던 UNDO 익스텐트는 UNEXPIRED가 됩니다.

운영에서 "UNDO를 많이 쓰는 세션"을 찾을 때는 `V$TRANSACTION`을 `V$SESSION`과 조인합니다.

```sql
select s.sid, s.username, t.used_ublk, t.used_urec, t.start_time
  from v$transaction t join v$session s on s.taddr = t.addr
 order by t.used_ublk desc;
```

이 질의는 이 레슨에서 실행하지 않았습니다.

### 4단계: V$UNDOSTAT로 보존 시간 점검

무엇을 확인하는지: 10분 단위 UNDO 사용량, 가장 긴 조회, 자동 조정된 보존 시간, 오류 횟수(2026-12-18 추가 실행).

```sql
alter session set nls_date_format='MM-DD HH24:MI';
select * from (
  select begin_time, end_time, undoblks, txncount, maxquerylen, tuned_undoretention,
         ssolderrcnt, nospaceerrcnt
    from v$undostat order by begin_time desc)
 where rownum<=4;
```

```text
BEGIN_TIME  END_TIME      UNDOBLKS   TXNCOUNT MAXQUERYLEN TUNED_UNDORETENTION SSOLDERRCNT NOSPACEERRCNT
----------- ----------- ---------- ---------- ----------- ------------------- ----------- -------------
12-18 02:16 12-18 02:21         29         47           0                 900           0             0
12-18 02:06 12-18 02:16          8        224           0                 900           0             0
12-18 01:56 12-18 02:06         63        345           0                 900           0             0

3 rows selected.
```

| 열 | 뜻 | 이 출력에서 |
|---|---|---|
| `UNDOBLKS` | 그 구간에 쓴 UNDO 블록 수 | 8 ~ 63 |
| `TXNCOUNT` | 트랜잭션 수 | 47 ~ 345 |
| `MAXQUERYLEN` | 가장 오래 걸린 조회 시간(초) | 0(긴 조회 없음) |
| `TUNED_UNDORETENTION` | 자동 조정된 보존 시간(초) | 900 |
| `SSOLDERRCNT` | ORA-01555(snapshot too old) 횟수 | 0 |
| `NOSPACEERRCNT` | UNDO 공간 부족 횟수 | 0 |

긴 조회가 없어서 보존 시간이 `UNDO_RETENTION` 값 900초 그대로입니다. `MAXQUERYLEN`이 900보다 크고 `SSOLDERRCNT`가 0보다 크면 UNDO 크기 또는 보존 시간을 늘리는 것을 검토합니다. 필요한 UNDO 크기는 대략 "초당 UNDO 블록 수 × 보존 시간(초) × 블록 크기"로 어림합니다.

### 5단계: UNDO와 TEMP 테이블스페이스 속성

무엇을 확인하는지: 보존 보장 여부, TEMP 임시 파일(2026-12-18 추가 실행).

```sql
select tablespace_name, contents, retention, bigfile
  from dba_tablespaces where contents in ('UNDO','TEMPORARY');
col file_name for a48
select file_name, tablespace_name, round(bytes/1024/1024) mb, autoextensible,
       round(maxbytes/1024/1024) max_mb from dba_temp_files;
```

```text
TABLESPACE CONTENTS              RETENTION   BIG
---------- --------------------- ----------- ---
UNDOTBS1   UNDO                  NOGUARANTEE YES
TEMP       TEMPORARY             NOT APPLY   NO

2 rows selected.

FILE_NAME                                        TABLESPACE         MB AUT     MAX_MB
------------------------------------------------ ---------- ---------- --- ----------
/opt/oracle/oradata/FREE/FREEPDB1/temp01.dbf     TEMP               20 YES      32768

1 row selected.
```

- UNDO는 `NOGUARANTEE`(기본)입니다. 공간이 모자라면 UNEXPIRED를 덮어쓰고 DML을 계속합니다.
- TEMP는 임시 파일 하나, 20MB이고 자동 확장으로 32GB까지 늘 수 있습니다.

### 6단계: DB 기본 테이블스페이스

무엇을 확인하는지: 사용자를 만들 때 테이블스페이스를 지정하지 않으면 어디로 가는지.

```sql
select property_name, property_value from database_properties
 where property_name like 'DEFAULT_%TABLESPACE';
```

```text
PROPERTY_NAME
--------------------------------------------------------------------------------
PROPERTY_VALUE
--------------------------------------------------------------------------------
DEFAULT_PERMANENT_TABLESPACE
USERS

DEFAULT_TEMP_TABLESPACE
TEMP

2 rows selected.
```

출력의 구분선은 원래 더 길어 줄였습니다. 기본 영구 테이블스페이스는 `USERS`, 기본 임시 테이블스페이스는 `TEMP`입니다.

### 바꿀 때의 명령(실행하지 않음)

아래 명령은 다른 작업자도 쓰는 실습 DB라서 실행하지 않았습니다. 형태만 익힙니다.

::: warning 파라미터 · UNDO 테이블스페이스 변경
`ALTER SYSTEM`은 인스턴스 전체에 영향을 줍니다. 바꾸기 전 현재 값을 기록하고(`show parameter undo`), 변경 후 `V$UNDOSTAT`을 지켜봅니다. 되돌릴 때는 기록한 값으로 다시 `ALTER SYSTEM SET`을 실행합니다.
:::

```sql
-- 보존 목표를 30분으로(되돌리기: 900으로 다시 설정)
alter system set undo_retention=1800 scope=both;
-- 보존 보장(되돌리기: retention noguarantee)
alter tablespace undotbs1 retention guarantee;
-- 새 UNDO 테이블스페이스로 바꾸기: 만들고 → 전환 → 기존 것의 트랜잭션이 끝난 뒤 삭제
create undo tablespace undotbs2 datafile '/opt/oracle/oradata/FREE/FREEPDB1/undotbs02.dbf' size 200m autoextend on maxsize 2g;
alter system set undo_tablespace=undotbs2 scope=both;
-- TEMP 늘리기: 임시 파일 추가(TEMP는 SMALLFILE이라 가능)
alter tablespace temp add tempfile '/opt/oracle/oradata/FREE/FREEPDB1/temp02.dbf' size 100m autoextend on maxsize 2g;
```

## 자주 하는 오해

- **많이 하는 생각:** "커밋하면 UNDO는 바로 지워진다."
  **실제로는:** 커밋 후에도 UNEXPIRED 상태로 `UNDO_RETENTION` 동안 남습니다. 다른 세션의 읽기 일관성과 플래시백 질의를 위해서입니다.
- **많이 하는 생각:** "`UNDO_RETENTION`을 900으로 두면 15분은 반드시 보장된다."
  **실제로는:** 기본(NOGUARANTEE)에서는 목표일 뿐입니다. 공간이 모자라면 덮어씁니다. 반드시 보장하려면 `RETENTION GUARANTEE`가 필요하고, 그 대가로 DML이 실패할 수 있습니다.
- **많이 하는 생각:** "UNDO와 리두는 같은 것을 두 곳에 저장한다."
  **실제로는:** UNDO는 변경 전 값(되돌리기용), 리두는 변경 내용(다시 하기용)입니다. 그리고 UNDO의 변경도 리두에 기록됩니다.
- **많이 하는 생각:** "ORA-01652가 나면 TEMP를 늘리면 된다."
  **실제로는:** 대부분 큰 정렬 · 해시 조인을 하는 SQL이 원인입니다. 어떤 SQL이 TEMP를 많이 쓰는지(`V$TEMPSEG_USAGE`) 먼저 확인합니다. 무작정 늘리면 다음에는 더 큰 TEMP를 다 써 버립니다.

## 직접 해 보기

### 문제 1. UNDO의 세 가지 역할 ⭐

UNDO가 쓰이는 세 가지 상황을 각각 한 문장으로 씁니다.

::: details 정답 보기
1. **롤백**: `ROLLBACK`이나 문장 실패 시 변경 전 값으로 되돌립니다.
2. **읽기 일관성**: 다른 세션이 조회할 때, 조회 시작 시점 이후의 변경 대신 변경 전 값을 보여 줍니다.
3. **인스턴스 복구**: 비정상 종료 후 시작할 때 커밋되지 않은 변경을 되돌립니다.
:::

### 문제 2. 커밋 전후 V$TRANSACTION ⭐⭐

`SHOP` 사용자로 `update customers set grade=grade where cust_id<=10;`을 실행한 뒤, 다른 SYSDBA 세션에서 그 트랜잭션의 UNDO 사용량을 확인하고, 원래 세션에서 `rollback`합니다. 어떤 SQL로 확인하나요?

::: details 정답 보기
```sql
alter session set container=FREEPDB1;
select s.sid, s.username, t.used_ublk, t.used_urec, t.status
  from v$transaction t join v$session s on s.taddr=t.addr where s.username='SHOP';
```

값을 바꾸지 않는 `UPDATE`(grade=grade)도 행을 고친 것으로 처리되어 UNDO를 씁니다. `rollback` 후 다시 조회하면 행이 사라집니다. 이 실습은 이 레슨에서 실행하지 않았습니다.
:::

### 문제 3. 보존 시간 판단 ⭐⭐

`V$UNDOSTAT`에서 `MAXQUERYLEN`이 2400, `TUNED_UNDORETENTION`이 900, `SSOLDERRCNT`가 3이었습니다. 무슨 일이 있었고 무엇을 검토하나요?

::: details 정답 보기
40분(2400초) 걸린 조회가 있었는데 UNDO는 15분(900초)만큼만 보존돼, 오래된 조회가 ORA-01555로 세 번 실패했습니다. UNDO 테이블스페이스 크기와 자동 확장 여부를 점검하고, `UNDO_RETENTION`을 조회 시간 이상으로 늘리는 것과 그 조회를 빠르게 만드는 것(튜닝)을 함께 검토합니다.
:::

### 문제 4. TEMP를 쓰는 세션 찾기 ⭐⭐

지금 TEMP를 쓰고 있는 세션과 사용량을 보는 SQL을 씁니다.

::: details 정답 보기
```sql
select s.sid, s.username, u.tablespace, u.segtype, u.blocks*8192/1024/1024 mb, u.sql_id
  from v$tempseg_usage u join v$session s on s.saddr=u.session_addr
 order by u.blocks desc;
```

2026-12-18에 실습 DB에서 `select count(*) from v$tempseg_usage;`를 실행했을 때는 0건(TEMP를 쓰는 세션 없음)이었습니다.
:::

### 문제 5. GUARANTEE의 대가 ⭐⭐⭐

`RETENTION GUARANTEE`를 켠 UNDO 테이블스페이스가 자동 확장 없이 가득 찼습니다. 큰 `UPDATE`를 실행하면 어떤 일이 일어나고, 켜지 않았다면 어땠을지 비교합니다.

::: details 정답 보기
GUARANTEE에서는 UNEXPIRED 익스텐트를 덮어쓰지 못하므로, 새 UNDO 공간을 얻지 못한 `UPDATE`가 ORA-30036으로 실패합니다. NOGUARANTEE였다면 UNEXPIRED를 덮어써서 `UPDATE`는 성공하고, 대신 그 UNDO가 필요했던 오래된 조회나 플래시백 질의가 ORA-01555로 실패할 수 있습니다. "조회를 보호할 것인가, DML을 보호할 것인가"의 선택입니다.
:::

## 확인 퀴즈

1. UNDO의 역할 세 가지는 무엇인가요?
2. UNDO 익스텐트의 세 가지 상태를 순서대로 쓰고, 어느 상태를 절대 덮어쓰지 않나요?
3. `UNDO_RETENTION=900`인데 공간이 부족하면 기본 설정에서는 어떻게 되나요?
4. UNDO와 리두는 각각 무엇을 담고, 어느 파일에 저장되나요?
5. TEMP 테이블스페이스를 쓰는 작업 두 가지와, TEMP 파일을 잃었을 때의 대응은?

::: details 정답 보기
1. 트랜잭션 롤백, 읽기 일관성, 인스턴스 복구입니다.
2. ACTIVE → UNEXPIRED → EXPIRED. 진행 중 트랜잭션이 쓰는 ACTIVE는 절대 덮어쓰지 않습니다.
3. NOGUARANTEE이므로 UNEXPIRED를 덮어씁니다. DML은 계속되고, 그 UNDO가 필요한 오래된 조회가 ORA-01555로 실패할 수 있습니다.
4. UNDO는 변경 전 값을 UNDO 테이블스페이스(데이터 파일)에, 리두는 변경 내용을 온라인 리두 로그 파일에 담습니다.
5. 메모리를 넘는 정렬(`ORDER BY` · `GROUP BY`), 해시 조인, 인덱스 생성 중 정렬 등. TEMP 파일은 백업 대상이 아니며 잃으면 새 임시 파일을 추가(`ADD TEMPFILE`)하면 됩니다.
:::

## 정리

- UNDO는 변경 전 값을 담아 롤백 · 읽기 일관성 · 인스턴스 복구에 쓰입니다.
- UNDO 익스텐트는 ACTIVE → UNEXPIRED → EXPIRED로 바뀌고, 기본(NOGUARANTEE)에서는 공간이 모자라면 UNEXPIRED를 덮어씁니다.
- `V$UNDOSTAT`의 `MAXQUERYLEN` · `TUNED_UNDORETENTION` · `SSOLDERRCNT`로 보존 시간이 충분한지 판단합니다.
- UNDO는 변경 전 값, 리두는 변경 내용이며, UNDO의 변경도 리두에 기록됩니다.
- TEMP는 정렬 · 해시 조인용 임시 공간으로, 리두를 거의 만들지 않고 백업하지 않습니다. ORA-01652는 SQL부터 봅니다.

## 다음 단계

리두가 저장되는 곳과, DB의 목차인 컨트롤 파일을 다룹니다. [컨트롤 파일과 온라인 리두 로그 다중화](./05-controlfile-redo)로 넘어갑니다.
