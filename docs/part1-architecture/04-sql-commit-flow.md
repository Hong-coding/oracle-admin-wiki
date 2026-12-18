---
title: 'SELECT · UPDATE · COMMIT이 처리되는 과정'
---

# SELECT · UPDATE · COMMIT이 처리되는 과정

<LessonMeta level="초급" :minutes="45" prev="서버 프로세스와 백그라운드 프로세스(DBWn · LGWR · CKPT · SMON · PMON)의 역할을 배웠습니다." />

## 이번에 배울 것

- 실습 스키마 `SHOP` 만들기(이 위키 전체에서 씁니다)
- SELECT 처리 3단계: 파싱 → 실행 → 인출
- 하드 파싱과 소프트 파싱, 논리적 읽기와 물리적 읽기를 숫자로 확인하기
- UPDATE가 언두와 리두를 만드는 과정
- COMMIT이 빠른 이유와 COMMIT 순간에 일어나는 일
- SCN(System Change Number)
- ROLLBACK과 장애 뒤 인스턴스 복구(롤 포워드 → 롤백)

## 먼저 알아 둘 것

- SGA의 버퍼 캐시 · 공유 풀 · 리두 로그 버퍼([메모리 구조](./02-sga-pga))
- DBWn은 더티 버퍼를 데이터 파일에, LGWR은 리두를 리두 로그 파일에 쓰고, COMMIT은 LGWR만 기다린다([프로세스 구조](./03-processes))
- **언두**(undo)는 바꾸기 **전** 값입니다. ROLLBACK과 읽기 일관성(다른 세션이 커밋 전 값을 보게 하는 것)에 씁니다. UNDO 테이블스페이스에 저장됩니다.
- **리두**(redo)는 바꾼 **내용**의 기록입니다. 장애 뒤 변경을 다시 적용하는 데 씁니다.

## 비유로 이해하기

은행 창구의 **입출금 처리**를 떠올려 봅니다.

- 손님이 "내 계좌에서 1만 원 빼서 동생 계좌로 보내 주세요(UPDATE)"라고 하면, 창구 직원은 먼저 **원래 잔액을 메모**해 둡니다(언두). 손님이 마음을 바꾸면 이 메모로 되돌립니다(ROLLBACK).
- 그다음 **"무엇을 얼마나 바꿨는지"를 거래 일지에 적고**(리두), 장부(버퍼 캐시의 블록)를 고칩니다.
- 손님이 "확정합니다(COMMIT)"라고 하면, 직원은 **거래 일지를 금고에 넣는 것**(LGWR이 리두 로그 파일에 쓰기)만 확인하고 "처리되었습니다"라고 말합니다. 장부 원본을 서고(데이터 파일)에 정리해 넣는 일은 나중에 정리 담당(DBWn)이 몰아서 합니다.
- 밤에 정전이 나서 서고 정리가 덜 됐어도, 금고의 거래 일지를 보고 다시 처리하면 장부를 되살릴 수 있습니다(인스턴스 복구).

## 실습 준비: SHOP 스키마 만들기

이 레슨부터 이 위키 전체에서 쓰는 실습 스키마를 만듭니다. SYS로 접속해 `FREEPDB1`로 이동한 뒤 실행합니다.

::: warning 실습 컨테이너에서만
아래 명령은 테이블스페이스와 사용자를 만듭니다. 반드시 실습 컨테이너 `oaw-db`에서만 실행합니다. 이미 만들었다면 `ORA-01543`(테이블스페이스가 이미 있음) 같은 오류가 나므로 다시 실행하지 않아도 됩니다.
:::

```sql
alter session set container=FREEPDB1;
create tablespace oaw_data datafile '/opt/oracle/oradata/FREE/FREEPDB1/oaw_data01.dbf'
  size 50m autoextend on next 10m maxsize 500m;
create user shop identified by Oaw_Lab_2026 default tablespace oaw_data quota unlimited on oaw_data;
grant create session, create table, create view, create sequence, create procedure to shop;
create table shop.customers (
  cust_id   number constraint customers_pk primary key,
  cust_name varchar2(50) not null,
  grade     varchar2(10),
  reg_dt    date default sysdate);
create table shop.orders (
  order_id number constraint orders_pk primary key,
  cust_id  number constraint orders_cust_fk references shop.customers,
  order_dt date,
  amount   number(12),
  status   varchar2(10));
insert into shop.customers
  select level, 'CUST_'||level, decode(mod(level,3),0,'GOLD',1,'SILVER','BASIC'),
         date '2026-01-01'+mod(level,300)
    from dual connect by level<=1000;
insert into shop.orders
  select level, mod(level,1000)+1, date '2025-01-01'+mod(level,700),
         mod(level*37,100000), decode(mod(level,10),0,'CANCEL','DONE')
    from dual connect by level<=200000;
commit;
create index shop.orders_cust_ix on shop.orders(cust_id);
exec dbms_stats.gather_schema_stats('SHOP')
```

```text
Session altered.


Tablespace created.


User created.


Grant succeeded.


Table created.


Table created.


1000 rows created.


200000 rows created.


Commit complete.


Index created.


PL/SQL procedure successfully completed.
```

고객 1,000명, 주문 200,000건이 만들어졌습니다. `CONNECT BY LEVEL`은 1부터 N까지 행을 만들어 내는 오라클 문법입니다. 테이블스페이스 · 사용자 · 권한은 Part 3 · 4에서 자세히 배웁니다.

## 개념 설명

### SELECT가 처리되는 과정

```mermaid
sequenceDiagram
  participant U as 사용자 프로세스
  participant S as 서버 프로세스
  participant SP as 공유 풀
  participant BC as 버퍼 캐시
  participant DF as 데이터 파일
  U->>S: SELECT 문 전송
  S->>SP: 같은 SQL의 실행 계획이 있는가
  SP-->>S: 있으면 재사용 (소프트 파싱)
  S->>BC: 필요한 블록이 캐시에 있는가
  BC-->>S: 있으면 바로 읽음 (논리적 읽기)
  S->>DF: 없으면 디스크에서 읽어 캐시에 올림 (물리적 읽기)
  S-->>U: 결과 행 전송 (인출)
```

서버 프로세스는 먼저 공유 풀에서 같은 SQL의 실행 계획을 찾고, 그 계획대로 버퍼 캐시에서 블록을 찾으며, 캐시에 없는 블록만 데이터 파일에서 읽어 옵니다. 마지막으로 결과를 사용자에게 보냅니다.

| 단계 | 하는 일 | 쓰는 메모리 |
|---|---|---|
| **파싱**(Parse) | 문법 검사 → 객체 · 권한 확인(딕셔너리 캐시) → 공유 풀에서 같은 SQL 찾기 → 없으면 실행 계획 생성 | 공유 풀 |
| **바인드**(Bind) | 바인드 변수에 값 대입 | PGA |
| **실행**(Execute) | 실행 계획대로 블록 읽기. 캐시에 없으면 데이터 파일에서 읽어 버퍼 캐시에 올림 | 버퍼 캐시 |
| **인출**(Fetch) | 결과 행을 사용자 프로세스로 보냄. 정렬이 필요하면 PGA에서 | PGA |

- **하드 파싱**: 공유 풀에 같은 SQL이 없어서 실행 계획을 새로 만드는 것. 비용이 큽니다.
- **소프트 파싱**: 공유 풀에서 같은 SQL을 찾아 실행 계획을 재사용하는 것.
- **논리적 읽기**: 버퍼 캐시에서 블록을 읽는 것.
- **물리적 읽기**: 캐시에 없어서 데이터 파일에서 블록을 읽어 오는 것.

### UPDATE가 처리되는 과정

```mermaid
flowchart TD
  s1["1 서버 프로세스가 대상 블록을<br/>버퍼 캐시로 읽음"] --> s2["2 행에 잠금(TX)을 걸음"]
  s2 --> s3["3 바꾸기 전 값을<br/>언두 블록에 기록"]
  s3 --> s4["4 언두 변경 + 데이터 변경의 리두를<br/>리두 로그 버퍼에 기록"]
  s4 --> s5["5 버퍼 캐시의 데이터 블록을 바꿈<br/>(더티 버퍼)"]
```

UPDATE 한 번에 서버 프로세스는 데이터 블록만 바꾸는 것이 아니라, 언두(바꾸기 전 값)를 남기고, 그 두 가지 변경 모두에 대한 리두를 리두 로그 버퍼에 씁니다. **언두 블록을 바꾸는 것도 변경이므로 리두가 생긴다**는 점이 중요합니다. 그래야 장애 뒤에 언두까지 되살려 커밋되지 않은 변경을 되돌릴 수 있습니다.

이 시점에 디스크에는 아무것도 쓰이지 않았을 수 있습니다. 바뀐 블록은 버퍼 캐시에, 리두는 리두 로그 버퍼에 있습니다(LGWR이 3초마다 쓰므로 일부는 이미 파일에 갔을 수도 있습니다).

### COMMIT이 처리되는 과정

```mermaid
sequenceDiagram
  participant S as 서버 프로세스
  participant RB as 리두 로그 버퍼
  participant LG as LGWR
  participant RL as 리두 로그 파일
  participant DW as DBWn
  S->>RB: 커밋 레코드와 SCN 기록
  S->>LG: 버퍼를 디스크에 써 달라고 요청
  LG->>RL: 리두 로그 버퍼 내용 기록
  LG-->>S: 기록 완료
  S-->>S: 사용자에게 Commit complete 반환
  DW->>DW: 더티 버퍼는 나중에 체크포인트 등에서 기록
```

COMMIT 하면 서버 프로세스는 커밋 레코드(트랜잭션에 SCN을 붙인 표시)를 리두 로그 버퍼에 넣고, LGWR이 리두 로그 파일에 쓰기를 마칠 때까지 기다린 뒤 `Commit complete`를 돌려줍니다. DBWn은 이 과정에 끼지 않습니다.

| COMMIT 때 일어나는 일 | COMMIT 때 일어나지 **않는** 일 |
|---|---|
| 트랜잭션에 SCN 부여 | 더티 버퍼를 데이터 파일에 쓰기 |
| 커밋 레코드를 리두 로그 버퍼에 기록 | 언두 데이터 삭제(읽기 일관성을 위해 한동안 남음) |
| **LGWR이 리두 로그 파일에 기록**(사용자는 이것을 기다림) | 체크포인트 |
| 행 잠금 해제, 트랜잭션 종료 | |

그래서 COMMIT은 바꾼 행이 많든 적든 **비슷하게 빠릅니다.** 이미 리두 대부분이 3초 주기나 버퍼 3분의 1 조건으로 파일에 가 있고, COMMIT 때는 남은 조금과 커밋 레코드만 쓰면 되기 때문입니다. 아래 실습에서 이것을 숫자로 봅니다.

### SCN

**SCN**(System Change Number)은 DB 안에서 일어나는 변경에 매기는 **계속 커지는 일련번호**입니다. 커밋마다 SCN이 붙고, 체크포인트 · 백업 · 복구가 모두 SCN을 기준으로 "어디까지 반영됐는지"를 판단합니다. 시계처럼 생각하면 됩니다(Part 7-1).

### ROLLBACK과 인스턴스 복구

- **ROLLBACK**은 언두에 남은 "바꾸기 전 값"으로 블록을 되돌립니다. 되돌리는 것도 변경이라 리두가 생깁니다.
- **인스턴스 복구**는 정전이나 `SHUTDOWN ABORT` 뒤 다시 시작할 때 SMON이 자동으로 합니다.
  1. **롤 포워드**: 리두 로그를 읽어 마지막 체크포인트 이후의 모든 변경(커밋 여부와 상관없이)을 데이터 파일에 다시 적용합니다. 언두 블록도 이때 되살아납니다.
  2. **롤백**: 커밋되지 않았던 트랜잭션을 되살아난 언두로 되돌립니다.

결과적으로 **커밋된 변경은 모두 남고, 커밋되지 않은 변경은 모두 사라집니다.** COMMIT 때 리두를 디스크에 확실히 쓰는 이유가 이것입니다.

## 실습

### 1단계. SELECT의 파싱과 읽기를 숫자로 보기

**무엇을 확인하나:** 처음 실행(하드 파싱 · 물리적 읽기)과 두 번째 실행(소프트 파싱 · 캐시 읽기)의 차이

`V$MYSTAT`은 내 세션의 누적 통계를 보여 줍니다. SQL 전후로 값을 조회해 차이를 봅니다. 이 단계는 이 레슨을 쓰면서 `FREEPDB1`에서 추가로 실행한 결과입니다.

```sql
col name for a30
select name, value from v$mystat m join v$statname n using(statistic#)
 where name in ('parse count (total)','parse count (hard)','session logical reads','physical reads') order by name;
select count(*), sum(amount) from shop.orders where cust_id = 77;
-- 통계를 다시 조회한 뒤, 같은 SELECT를 한 번 더 실행하고 다시 조회
```

| 통계 | 실행 전 | 1회 실행 후 | 2회 실행 후 |
|---|---|---|---|
| `parse count (hard)` | 5 | 6 | 6 |
| `parse count (total)` | 71 | 74 | 76 |
| `physical reads` | 0 | 200 | 200 |
| `session logical reads` | 208 | 415 | 612 |

실제 출력에서 숫자만 모아 표로 옮겼습니다. 쿼리 결과는 두 번 모두 같았습니다.

```text
  COUNT(*) SUM(AMOUNT)
---------- -----------
       200    10062401

1 row selected.
```

- **첫 실행**: `parse count (hard)`가 1 늘었습니다. 공유 풀에 이 SQL이 없어 실행 계획을 새로 만들었습니다. `physical reads`가 200 늘었습니다. 고객 77의 주문 200건이 담긴 블록이 버퍼 캐시에 없어서 데이터 파일에서 읽어 왔습니다.
- **두 번째 실행**: 하드 파싱이 늘지 않았습니다(소프트 파싱). 물리적 읽기도 0입니다. 첫 실행 때 올려 둔 블록을 버퍼 캐시에서 그대로 읽었습니다. 논리적 읽기는 두 번 모두 약 200씩 늘었습니다.
- `parse count (total)`과 논리적 읽기에는 통계 조회 SQL 자체의 몫도 섞여 있습니다.

공유 풀에 저장된 SQL도 확인합니다.

```sql
col sql_text for a60
select sql_text, parse_calls, executions from v$sql
 where sql_text like 'select count(*), sum(amount) from shop.orders where cust_id = 77%';
```

```text
SQL_TEXT                                                     PARSE_CALLS EXECUTIONS
------------------------------------------------------------ ----------- ----------
select count(*), sum(amount) from shop.orders where cust_id            2          2
= 77


1 row selected.
```

같은 SQL이 공유 풀에 **한 줄**로 남아 있고 두 번 실행되었습니다. `cust_id = 78`로 바꿔 실행하면 문자가 달라 다른 SQL로 취급되어 새 줄이 생기고 다시 하드 파싱합니다. 바인드 변수를 쓰는 이유입니다.

### 2단계. UPDATE 전의 통계

**무엇을 확인하나:** 리두 · 언두 · 커밋 횟수의 시작값

여기부터는 실습 DB에서 새 세션을 열어 실행한 결과입니다.

```sql
alter session set container=FREEPDB1;
col name for a30
select name, value from v$mystat m join v$statname n using(statistic#)
 where name in ('redo size','undo change vector size','user commits');
```

```text
NAME                                VALUE
------------------------------ ----------
user commits                            0
redo size                               0
undo change vector size                 0

3 rows selected.
```

새 세션이라 모두 0입니다.

### 3단계. UPDATE 1,000행

**무엇을 확인하나:** UPDATE가 리두와 언두를 만드는지

```sql
update shop.orders set amount=amount+1 where order_id<=1000;
select name, value from v$mystat m join v$statname n using(statistic#)
 where name in ('redo size','undo change vector size','user commits');
```

```text
1000 rows updated.


NAME                                VALUE
------------------------------ ----------
user commits                            0
redo size                          105864
undo change vector size             48752

3 rows selected.
```

- `redo size` 105,864바이트: 1,000행 변경에 대한 리두가 약 103KB 생겼습니다. 여기에는 데이터 블록 변경과 언두 블록 변경의 리두가 모두 들어 있습니다.
- `undo change vector size` 48,752바이트: 리두 가운데 언두 블록 변경에 해당하는 부분입니다. 바꾸기 전 값을 언두에 남겼다는 증거입니다.
- `user commits`는 아직 0입니다.

### 4단계. 진행 중인 트랜잭션 보기

**무엇을 확인하나:** 커밋 전 트랜잭션이 언두를 얼마나 쓰고 있는지

```sql
select xidusn, xidslot, xidsqn, used_ublk, used_urec, status from v$transaction;
```

```text
    XIDUSN    XIDSLOT     XIDSQN  USED_UBLK  USED_UREC STATUS
---------- ---------- ---------- ---------- ---------- ----------------
         5          7        535          7         80 ACTIVE

1 row selected.
```

- `XIDUSN` · `XIDSLOT` · `XIDSQN` 세 값이 트랜잭션 ID입니다(언두 세그먼트 번호 · 슬롯 · 순번).
- `USED_UBLK` 7: 언두 블록 7개를 쓰고 있습니다.
- `USED_UREC` 80: 언두 레코드 80개입니다. 1,000행을 바꿨는데 레코드가 80개인 것은, 한 블록 안의 여러 행을 한꺼번에 바꾸는 배열 처리에서는 여러 행의 변경이 하나의 언두 레코드에 묶일 수 있기 때문으로 알려져 있습니다. 정확한 묶음 방식은 버전과 실행 방식에 따라 다릅니다.
- `STATUS` ACTIVE: 아직 커밋도 롤백도 하지 않았습니다. 이 동안 다른 세션은 이 1,000행을 바꿀 수 없고(잠금), 조회하면 언두를 이용해 바꾸기 전 값을 봅니다(읽기 일관성, Part 5-5).

### 5단계. COMMIT

**무엇을 확인하나:** COMMIT이 만드는 리두의 양

```sql
commit;
select name, value from v$mystat m join v$statname n using(statistic#)
 where name in ('redo size','undo change vector size','user commits');
```

```text
Commit complete.


NAME                                VALUE
------------------------------ ----------
user commits                            1
redo size                          105996
undo change vector size             48752

3 rows selected.
```

- `user commits`가 1이 되었습니다.
- `redo size`는 105,864 → 105,996으로 **132바이트**만 늘었습니다. COMMIT이 만든 리두는 커밋 레코드 정도의 아주 작은 양입니다. 1,000행이든 100만 행이든 COMMIT 자체가 쓰는 양은 거의 같습니다.
- 언두 양은 그대로입니다. 커밋해도 언두는 바로 지워지지 않고, 다른 세션의 읽기 일관성을 위해 `UNDO_RETENTION`(기본 900초) 동안 남아 있으려 합니다(Part 3-4).

### 6단계. 현재 SCN

**무엇을 확인하나:** 변경의 일련번호

```sql
select current_scn from v$database;
```

```text
CURRENT_SCN
-----------
    2124117

1 row selected.
```

SCN은 실행할 때마다 다르고 계속 커집니다. Part 7의 시점 복구에서는 "SCN 2124117 시점으로 되돌려라" 같은 명령을 씁니다.

::: info 19c에서는
SELECT · UPDATE · COMMIT의 처리 순서, 언두 · 리두의 역할, 선 기록 원칙은 19c와 같습니다. `V$MYSTAT`의 통계 이름(`redo size`, `undo change vector size`, `parse count (hard)`)도 19c에서 그대로 쓸 수 있습니다.
:::

## 자주 하는 오해

- **많이 하는 생각:** "COMMIT 하면 바뀐 데이터가 데이터 파일에 저장된다."
  **실제로는:** COMMIT 때 디스크에 확실히 쓰이는 것은 리두 로그 파일의 리두입니다. 데이터 블록은 버퍼 캐시에 남아 있다가 나중에 DBWn이 씁니다. 리두가 있으므로 그 사이에 장애가 나도 잃지 않습니다.
- **많이 하는 생각:** "많은 행을 바꾼 COMMIT일수록 오래 걸린다."
  **실제로는:** COMMIT이 쓰는 리두는 커밋 레코드 정도라(실습에서 132바이트) 행 수와 거의 무관합니다. 오래 걸리는 것은 UPDATE 자체입니다.
- **많이 하는 생각:** "언두는 ROLLBACK 할 때만 쓴다."
  **실제로는:** 다른 세션이 커밋 전 값을 읽을 때(읽기 일관성)와 인스턴스 복구의 롤백 단계에서도 씁니다.
- **많이 하는 생각:** "같은 결과를 내는 SQL이면 공유 풀에서 재사용된다."
  **실제로는:** SQL 문자가 한 글자라도 다르면(대소문자, 공백, 상수 값) 다른 SQL입니다. `cust_id = 77`과 `cust_id = 78`은 따로 하드 파싱합니다.
- **많이 하는 생각:** "인스턴스 복구는 DBA가 명령으로 해야 한다."
  **실제로는:** 비정상 종료 뒤 `STARTUP` 하면 SMON이 자동으로 합니다. DBA가 명령으로 하는 것은 파일을 잃었을 때의 **매체 복구**(Part 7)입니다.

## 직접 해 보기

### 문제 1. 순서 맞히기 ⭐

UPDATE 처리 순서로 바르게 늘어놓습니다: (가) 리두 로그 버퍼에 리두 기록 (나) 블록을 버퍼 캐시로 읽음 (다) 언두에 바꾸기 전 값 기록 (라) 버퍼 캐시의 블록 변경 (마) 행 잠금

::: details 정답 보기
(나) → (마) → (다) → (가) → (라)

언두를 먼저 남기고, 그 변경과 데이터 변경의 리두를 기록한 뒤 블록을 바꿉니다. 리두 기록과 블록 변경은 내부적으로 거의 동시에 일어나지만, 리두가 먼저라는 원칙(선 기록)을 기억합니다.
:::

### 문제 2. COMMIT 때 하는 일 ⭐

다음 중 COMMIT 순간에 반드시 일어나는 것을 모두 고릅니다: SCN 부여, DBWn의 데이터 파일 쓰기, LGWR의 리두 로그 파일 쓰기, 언두 삭제, 잠금 해제, 체크포인트

::: details 정답 보기
SCN 부여, LGWR의 리두 로그 파일 쓰기, 잠금 해제입니다.
:::

### 문제 3. ROLLBACK도 리두를 만들까 ⭐⭐

2~3단계처럼 통계를 본 뒤 UPDATE를 하고, COMMIT 대신 ROLLBACK을 한 다음 `redo size`가 어떻게 바뀌는지 직접 확인해 봅니다. 결과를 예상해 적어 봅니다.

::: details 정답 보기
ROLLBACK 뒤에 `redo size`가 더 늘어납니다. ROLLBACK은 언두를 이용해 블록을 원래 값으로 **다시 바꾸는** 작업이고, 그 변경에도 리두가 생기기 때문입니다. 정확한 값은 직접 실행해 확인합니다(이 위키에는 ROLLBACK의 실행 출력을 싣지 않았습니다). 실습 뒤에는 데이터가 원래대로 돌아가므로 SHOP 데이터에 영향이 없습니다.
:::

### 문제 4. 하드 파싱 줄이기 ⭐⭐

애플리케이션이 `select * from shop.customers where cust_id = 1`, `... = 2`, `... = 3`처럼 값을 바꿔 가며 1,000번 실행합니다. 공유 풀에서 무슨 일이 일어나며, 어떻게 고쳐야 하나요?

::: details 정답 보기
문자가 모두 달라 SQL 1,000개가 각각 하드 파싱되고 공유 풀에 1,000줄이 쌓입니다. 바인드 변수(`where cust_id = :id`)를 쓰도록 고치면 SQL 하나만 하드 파싱되고 나머지는 소프트 파싱으로 재사용됩니다.
:::

### 문제 5. 장애 시나리오 ⭐⭐⭐

세션 A가 UPDATE 후 COMMIT 했고, 세션 B는 UPDATE만 하고 COMMIT 하지 않았습니다. 이때 정전이 나서 DBWn은 두 세션의 블록을 아무것도 쓰지 못했습니다. 다시 시작하면 두 세션의 변경은 각각 어떻게 되나요? 근거와 함께 설명합니다.

::: details 정답 보기
- 세션 A의 변경은 **남습니다.** COMMIT 때 LGWR이 리두를 리두 로그 파일에 썼으므로, 시작 시 SMON이 롤 포워드로 다시 적용합니다.
- 세션 B의 변경은 **사라집니다.** B의 리두도 일부 파일에 있었다면 롤 포워드로 일단 적용되지만(언두와 함께), 커밋 레코드가 없으므로 롤백 단계에서 언두로 되돌려집니다.

이 과정은 모두 자동(인스턴스 복구)이며, 실제 `SHUTDOWN ABORT` 뒤 시작하는 모습은 [STARTUP과 SHUTDOWN 단계](../part2-instance/02-startup-shutdown)에서 봅니다.
:::

## 확인 퀴즈

1. SELECT 처리의 세 단계는 무엇인가요?
2. 하드 파싱과 소프트 파싱의 차이는 무엇인가요?
3. UPDATE 시 언두 블록 변경에도 리두가 생기는 이유는 무엇인가요?
4. COMMIT 할 때 사용자가 기다리는 백그라운드 프로세스와 그 프로세스가 쓰는 파일은 무엇인가요?
5. 인스턴스 복구의 두 단계를 순서대로 쓰세요.

::: details 정답 보기
1. 파싱 → 실행 → 인출입니다(바인드 단계를 넣어 네 단계로 보기도 합니다).
2. 하드 파싱은 공유 풀에 같은 SQL이 없어 실행 계획을 새로 만드는 것, 소프트 파싱은 공유 풀의 실행 계획을 재사용하는 것입니다.
3. 장애 뒤 롤 포워드 때 언두 블록도 되살려야, 커밋되지 않은 변경을 롤백할 수 있기 때문입니다.
4. LGWR이고, 온라인 리두 로그 파일에 씁니다.
5. 롤 포워드(리두 적용) → 롤백(커밋되지 않은 트랜잭션 되돌리기)입니다.
:::

## 정리

- SELECT는 파싱(공유 풀) → 실행(버퍼 캐시, 없으면 데이터 파일) → 인출 순서로 처리되며, 두 번째 실행은 소프트 파싱 · 캐시 읽기로 빨라집니다.
- UPDATE는 블록을 캐시로 읽고, 잠금을 걸고, 언두를 남기고, 리두를 쓰고, 캐시의 블록을 바꿉니다. 언두 변경에도 리두가 생깁니다.
- COMMIT은 커밋 레코드를 쓰고 LGWR이 리두 로그 파일에 기록을 마치면 끝납니다(실습에서 132바이트). DBWn은 기다리지 않습니다.
- SCN은 변경의 일련번호이며 체크포인트 · 복구의 기준입니다.
- 비정상 종료 뒤 SMON이 롤 포워드 → 롤백으로 인스턴스 복구를 해서 커밋된 변경만 남깁니다.

## 다음 단계

지금까지는 인스턴스 하나와 DB 하나를 봤습니다. 26ai와 19c의 DB는 그 안에 여러 PDB를 담습니다. [멀티테넌트: CDB와 PDB](./05-multitenant)로 넘어갑니다.
