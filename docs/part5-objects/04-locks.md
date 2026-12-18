---
title: '잠금 대기와 데드락 해결'
---

# 잠금 대기와 데드락 해결

<LessonMeta level="중급" :minutes="45" prev="파티션 테이블을 만들고 실행 계획에서 파티션 프루닝을 확인했습니다." />

## 이번에 배울 것

- 오라클이 행을 바꿀 때 거는 잠금: TX(행 · 트랜잭션) 잠금과 TM(테이블) 잠금
- 잠금 모드 0 ~ 6(RS · RX · S · SRX · X)의 뜻과 어떤 SQL이 어떤 모드를 거는지
- 잠금 대기 재현: `enq: TX - row lock contention`
- `V$SESSION.BLOCKING_SESSION` · `V$LOCK` · `V$LOCKED_OBJECT`로 막고 있는 세션 찾기
- `ALTER SYSTEM KILL SESSION`으로 세션 정리하기와 그때 나오는 ORA-00031 · ORA-00028 · ORA-03114
- 데드락(ORA-00060)이 났을 때 실제로 롤백되는 범위와 경고 로그 기록

## 먼저 알아 둘 것

- **트랜잭션**은 첫 DML부터 COMMIT 또는 ROLLBACK까지입니다. 그 사이에 바꾼 행의 잠금은 트랜잭션이 끝날 때까지 풀리지 않습니다.
- 오라클은 **행 단위**로 잠급니다. 같은 테이블이라도 다른 행을 바꾸는 세션끼리는 서로 기다리지 않습니다.
- **읽기는 잠금을 걸지 않습니다.** SELECT는 바뀌는 중인 행도 UNDO를 이용해 기다리지 않고 읽습니다. 이 내용은 [다음 레슨](./05-read-consistency)에서 다룹니다.
- **대기 이벤트**(wait event)는 세션이 무엇을 기다리는지 나타내는 이름입니다. `V$SESSION.EVENT`에 보입니다. 자세한 내용은 Part 8에서 다룹니다.

## 비유로 이해하기

회의실 예약 시스템을 생각해 봅니다.

- 누군가 **회의실 10번**(CUST_ID=10 행)을 예약 중 상태로 잡아 두고 확정(COMMIT)도 취소(ROLLBACK)도 하지 않은 채 자리를 비웠습니다. 다른 사람이 같은 회의실을 잡으려 하면 **줄을 서서 기다립니다**. 이것이 잠금 대기입니다.
- 건물 관리자는 "누가 10번을 잡고 있는지" 장부(`V$LOCK`)를 보고 찾아갑니다. 연락이 안 되면 예약을 강제로 취소(KILL SESSION)합니다.
- A가 1번 방을 잡고 2번 방을 기다리는데, B는 2번 방을 잡고 1번 방을 기다리면 둘 다 영원히 기다립니다. 이것이 **데드락**입니다. 오라클은 이를 스스로 알아채고 한쪽의 **마지막 요청 하나만** 거절합니다.

## 개념 설명

### TX 잠금과 TM 잠금

```mermaid
flowchart TD
  upd["UPDATE customers<br/>WHERE cust_id = 10"] --> tm["TM 잠금<br/>테이블 CUSTOMERS, 모드 3 RX"]
  upd --> tx["TX 잠금<br/>내 트랜잭션, 모드 6 X"]
  tx --> row["행 헤더에<br/>내 트랜잭션 표시"]
  other["다른 세션이 같은 행 UPDATE"] -->|"행에 표시된 트랜잭션을 기다림"| tx
```

DML 한 문장은 잠금 두 종류를 겁니다.

- **TM 잠금**(DML enqueue): "이 테이블에서 DML 중"이라는 표시입니다. 모드 3(RX)이라서 다른 세션의 DML과는 함께 걸 수 있지만, 그 테이블을 DROP · ALTER하는 DDL(모드 6 필요)은 막습니다.
- **TX 잠금**(transaction enqueue): 트랜잭션 하나에 하나씩 생기고, 모드 6(X)으로 잡습니다. 바꾼 행의 블록 헤더에 "이 행은 그 트랜잭션이 바꾸는 중"이라고 표시해 둡니다. 다른 세션이 같은 행을 바꾸려 하면 그 **트랜잭션의 TX 잠금을 모드 6으로 요청**하며 기다립니다.

그래서 행 잠금 대기는 `V$LOCK`에서 "TX를 LMODE 6으로 가진 세션"과 "같은 TX를 REQUEST 6으로 요청하는 세션"으로 보입니다.

### 잠금 모드

| 값 | 이름 | 약어 | 대표적인 SQL |
|---|---|---|---|
| 0 | none | - | 잠금 없음(`V$LOCK`에서 요청만 하는 쪽은 LMODE 0) |
| 1 | null | N | 일부 내부 잠금 |
| 2 | row share | RS (SS) | `SELECT ... FOR UPDATE`(버전에 따라 3으로 보이기도 함), `LOCK TABLE ... IN ROW SHARE MODE` |
| 3 | row exclusive | RX (SX) | INSERT · UPDATE · DELETE · MERGE의 TM 잠금 |
| 4 | share | S | `LOCK TABLE ... IN SHARE MODE`, 외래 키 인덱스 없는 자식 테이블에 생기는 경우 |
| 5 | share row exclusive | SRX (SSX) | `LOCK TABLE ... IN SHARE ROW EXCLUSIVE MODE` |
| 6 | exclusive | X | TX 잠금, DDL(`DROP` · `ALTER` · 비온라인 `MOVE`), `LOCK TABLE ... IN EXCLUSIVE MODE` |

외울 것은 세 가지입니다. **DML은 TM 3(RX) + TX 6(X)**, **DDL은 TM 6(X)**, **같은 행을 기다리는 쪽은 TX REQUEST 6**.

`SELECT ... FOR UPDATE`의 TM 모드는 버전에 따라 2 또는 3으로 알려져 있습니다. 이 실습에서는 확인하지 않았습니다.

### V$LOCK 읽는 법

| 열 | 뜻 |
|---|---|
| SID | 세션 번호 |
| TYPE | TX(트랜잭션) · TM(테이블) 등 |
| LMODE | 지금 **가진** 모드 |
| REQUEST | 지금 **요청 중인** 모드(0이면 요청 없음) |
| BLOCK | 1이면 이 잠금 때문에 다른 세션이 기다리는 중 |
| CTIME | 현재 모드로 잡은(또는 요청한) 뒤 지난 초 |

## 실습

출력은 2026-12-17 실습 컨테이너(26ai Free 23.26.4)에서 실행한 결과이며, SID · SERIAL# · 파티션 이름(SYS_Pnnn) · 블록 수는 실행마다 다를 수 있습니다. 세션 A · B(그리고 C · D)는 `SHOP` 사용자로 `FREEPDB1`에 접속한 세션이고, 조회 · KILL은 SYSDBA로 접속해 `alter session set container=FREEPDB1;`을 먼저 실행한 뒤 돌렸습니다.

실습 스크립트는 세션들을 백그라운드로 동시에 띄웠습니다. 아래는 이를 **터미널 여러 개를 연 것처럼 시간 순서로 다시 배치**한 것이고, 각 세션의 출력은 로그 그대로입니다. 직접 따라 할 때는 터미널을 두 개(+ DBA 하나) 열고 순서대로 입력합니다.

```bash
$ sqlplus shop/Oaw_Lab_2026@//localhost:1521/FREEPDB1
```

실습은 모두 ROLLBACK으로 끝나므로 데이터는 바뀌지 않습니다. 마지막 단계에서 원래대로인지 확인합니다.

### 1단계. 세션 A가 행을 잡는다

확인할 것: CUST_ID=10 행을 바꾸고 커밋하지 않는다. 실습에서는 `dbms_session.sleep(25)`로 25초 동안 트랜잭션을 열어 두었습니다(사람이 자리를 비운 상황).

```sql
-- 세션 A
update customers set grade='GOLD' where cust_id=10;
exec dbms_session.sleep(25)
```

```text
1 row updated.
```

### 2단계. 세션 B가 같은 행을 바꾸려 한다

확인할 것: 약 3초 뒤 세션 B의 UPDATE가 응답 없이 멈춘다.

```sql
-- 세션 B
update customers set grade='BASIC' where cust_id=10;
```

(응답 없음. 기다리는 중)

### 3단계. DBA가 대기 세션과 막는 세션 찾기

확인할 것: 누가 무엇을 기다리고, 누가 막고 있는가.

```sql
-- DBA (SYSDBA, FREEPDB1)
col username for a6
col event for a32
select sid, serial#, username, status, event, blocking_session, seconds_in_wait sec
from v$session where username='SHOP' order by sid;
```

```text
       SID    SERIAL# USERNA STATUS   EVENT                            BLOCKING_SESSION        SEC
---------- ---------- ------ -------- -------------------------------- ---------------- ----------
        48      14756 SHOP   ACTIVE   PL/SQL lock timer                                          7
       209      12280 SHOP   ACTIVE   enq: TX - row lock contention                  48          4

2 rows selected.
```

- SID 209(세션 B)가 `enq: TX - row lock contention`으로 4초째 기다리고 있고, **BLOCKING_SESSION = 48**이 막고 있습니다.
- SID 48(세션 A)의 이벤트 `PL/SQL lock timer`는 `dbms_session.sleep` 중이라는 뜻입니다. 실무에서는 막는 세션이 대개 STATUS = INACTIVE, 이벤트 `SQL*Net message from client`(사용자가 아무것도 안 하고 있음)로 보입니다.

```sql
select sid, type, lmode, request, block
from v$lock
where sid in (select sid from v$session where username='SHOP') and type in ('TX','TM')
order by sid, type;
```

```text
       SID TY      LMODE    REQUEST      BLOCK
---------- -- ---------- ---------- ----------
        48 TM          3          0          0
        48 TX          6          0          1
       209 TM          3          0          0
       209 TX          0          6          0

4 rows selected.
```

- 두 세션 모두 CUSTOMERS에 **TM 모드 3(RX)** 를 가지고 있습니다. RX끼리는 함께 걸 수 있으므로 여기서는 충돌이 없습니다.
- 세션 A(48)는 **TX를 모드 6으로 가지고**(LMODE 6) 있고 **BLOCK = 1**입니다.
- 세션 B(209)는 **TX를 모드 6으로 요청 중**(REQUEST 6, LMODE 0)입니다.

```sql
col object_name for a10
select l.session_id sid, o.object_name, l.locked_mode
from v$locked_object l join dba_objects o on o.object_id=l.object_id;
```

```text
       SID OBJECT_NAM LOCKED_MODE
---------- ---------- -----------
        48 CUSTOMERS            3
       209 CUSTOMERS            3

2 rows selected.
```

`V$LOCKED_OBJECT`는 어떤 객체에 DML 잠금이 걸려 있는지 이름으로 보여 줍니다.

### 4단계. 막는 세션 정리하기

확인할 것: KILL SESSION의 응답과 양쪽 세션에 일어나는 일.

::: warning 세션 KILL은 업무 확인 뒤에 합니다
KILL된 세션의 트랜잭션은 **롤백**됩니다. 사용자가 몇 시간 동안 입력한 작업일 수도 있고, 배치라면 처음부터 다시 돌려야 할 수 있습니다. 운영에서는 ① `V$SESSION`의 USERNAME · MACHINE · PROGRAM · SQL_ID로 누구인지 확인 ② 가능하면 당사자에게 COMMIT · ROLLBACK을 요청 ③ 안 되면 담당자 승인을 받아 KILL ④ 대기가 풀렸는지 다시 조회하는 순서를 지킵니다. 롤백할 양이 많으면 정리에 오래 걸리고 그동안 잠금도 유지됩니다.
:::

KILL에는 `'SID,SERIAL#'`이 필요합니다. SID만으로는 이미 끝나고 같은 번호를 받은 다른 세션을 죽일 위험이 있기 때문입니다. 실습 스크립트는 BLOCKING_SESSION으로 막는 세션의 `SID,SERIAL#`을 찾아 `48,14756`을 얻었습니다.

```sql
-- DBA
alter system kill session '48,14756' immediate;
```

```text
alter system kill session '48,14756' immediate
*
ERROR at line 1:
ORA-00031: session marked for kill
Help: https://docs.oracle.com/error-help/db/ora-00031/
```

ORA-00031은 실패가 아니라 "**정리 대상으로 표시했다**"는 뜻입니다. `IMMEDIATE`를 붙였는데도 세션이 그 순간 바로 끝나지 못해 표시만 하고 돌아온 것입니다. 세션은 곧 정리되고 트랜잭션은 롤백됩니다.

세션 A의 터미널에는 이렇게 남았습니다. 잠자던 PL/SQL이 ORA-00028로 끊겼고, 이어서 실행하려던 `rollback`은 연결이 없어서 ORA-03114가 났습니다.

```sql
-- 세션 A (이어서)
rollback;
```

```text
BEGIN dbms_session.sleep(25); END;

*
ERROR at line 1:
ORA-00028: session has been terminated
ORA-06512: at "SYS.DBMS_SESSION", line 438
ORA-06512: at line 1
Help: https://docs.oracle.com/error-help/db/ora-00028/


ERROR:
ORA-03114: not connected to ORACLE
Help: https://docs.oracle.com/error-help/db/ora-03114/
```

세션 B는 세션 A의 트랜잭션이 롤백되자마자 멈췄던 UPDATE가 끝났습니다.

```sql
-- 세션 B (이어서)
rollback;
```

```text
1 row updated.


Rollback complete.
```

| 세션 | 받은 메시지 | 뜻 |
|---|---|---|
| DBA | ORA-00031 | 세션을 정리 대상으로 표시함 |
| 세션 A(KILL 당함) | ORA-00028 → ORA-03114 | 세션이 종료됨 → 이후 명령은 연결이 없음 |
| 세션 B(기다리던 쪽) | `1 row updated.` | 잠금이 풀려 대기하던 UPDATE 완료 |

::: tip KILL 말고 다른 방법
`ALTER SYSTEM DISCONNECT SESSION 'sid,serial#' POST_TRANSACTION`은 진행 중인 트랜잭션이 끝난 뒤 끊는 방법으로 알려져 있습니다(이 실습에서는 실행하지 않았습니다). 막는 세션을 풀어야 하는 상황에서는 결국 `IMMEDIATE`가 필요한 경우가 많습니다. KILLED로 오래 남는 세션은 `V$TRANSACTION.USED_UREC`가 줄어드는지 보며 롤백 진행을 확인합니다.
:::

### 5단계. 데드락 재현

확인할 것: 두 세션이 서로의 행을 기다리면 한쪽이 ORA-00060을 받는다. 그리고 무엇이 롤백되는가.

```mermaid
sequenceDiagram
  participant C as 세션 C
  participant D as 세션 D
  C->>C: cust_id 1 잠금
  D->>D: cust_id 2 잠금
  C->>D: cust_id 2 요청 - 대기
  D->>C: cust_id 1 요청 - 대기
  Note over C,D: 서로 기다림 - 데드락
  C->>C: ORA-00060 - 방금 문장만 롤백
  C->>C: rollback 하면 cust_id 1 해제
  D->>D: cust_id 1 갱신 완료
```

세션 C와 D가 1번 · 2번 행을 반대 순서로 잡습니다. 오라클이 순환 대기를 감지하면 한쪽 세션의 **대기 중이던 문장 하나만** 롤백하고 ORA-00060을 돌려줍니다. 트랜잭션 전체가 롤백되는 것이 아니므로, 그 세션이 COMMIT이나 ROLLBACK을 할 때까지 먼저 잡은 행의 잠금은 그대로 남습니다.

시간 순서(초는 대략)는 다음과 같습니다.

| 시각 | 세션 C | 세션 D |
|---|---|---|
| 0초 | `update ... where cust_id=1` 성공, 4초 대기 | |
| 1초 | | `update ... where cust_id=2` 성공, 5초 대기 |
| 4초 | `update ... where cust_id=2` → D를 기다림 | |
| 6초 | | `update ... where cust_id=1` → C를 기다림 → **데드락** |
| 몇 초 뒤 | ORA-00060, 이후 6초 대기 | 계속 기다림(C가 아직 1번 행을 가짐) |
| 그 뒤 | `rollback` | 대기가 풀려 `1 row updated.` → `rollback` |

세션 C에 입력한 것과 출력:

```sql
-- 세션 C
update customers set grade='A' where cust_id=1;
exec dbms_session.sleep(4)
update customers set grade='A' where cust_id=2;
exec dbms_session.sleep(6)
rollback;
```

```text
1 row updated.


PL/SQL procedure successfully completed.

update customers set grade='A' where cust_id=2
                     *
ERROR at line 1:
ORA-00060: deadlock detected while waiting for resource
Help: https://docs.oracle.com/error-help/db/ora-00060/



PL/SQL procedure successfully completed.


Rollback complete.
```

세션 D에 입력한 것과 출력:

```sql
-- 세션 D
update customers set grade='B' where cust_id=2;
exec dbms_session.sleep(5)
update customers set grade='B' where cust_id=1;
rollback;
```

```text
1 row updated.


PL/SQL procedure successfully completed.


1 row updated.


Rollback complete.
```

세션 D의 두 번째 UPDATE(`cust_id=1`)는 데드락 직후 바로 끝나지 않았습니다. 세션 C는 ORA-00060을 받은 뒤에도 1번 행을 쥐고 6초를 더 잤고, C가 `rollback`한 뒤에야 D가 진행됐습니다. **ORA-00060을 받은 세션이 ROLLBACK(또는 COMMIT)을 해야 상대가 풀린다**는 것이 이 실습의 핵심입니다. 애플리케이션이 ORA-00060을 받고도 트랜잭션을 정리하지 않으면 상대 세션은 계속 기다립니다.

### 6단계. 경고 로그 확인

확인할 것: 데드락은 경고 로그(alert log)와 트레이스 파일에 기록된다.

```bash
$ grep -n -A2 'ORA-00060' /opt/oracle/diag/rdbms/free/FREE/trace/alert_FREE.log | tail -4
```

```text
1573:FREEPDB1(3):ORA-00060: Deadlock detected. See Note 60.1 at My Oracle Support for Troubleshooting ORA-60 Errors. More info in file /opt/oracle/diag/rdbms/free/FREE/trace/FREE_ora_5424.trc.
```

맨 앞 `1573:`은 grep이 붙인 줄 번호이고, `FREEPDB1(3)`은 데드락이 난 PDB입니다. 트레이스 파일 이름(`FREE_ora_5424.trc`)은 실행할 때마다 다릅니다. 트레이스 파일에는 데드락 그래프(어느 세션이 어느 자원을 가지고 무엇을 기다렸는지)와 관련 SQL이 남아 원인 분석에 씁니다. 경고 로그 위치는 [경고 로그와 ADR](../part2-instance/04-alert-log-adr)에서 배웠습니다.

### 7단계. 데이터가 그대로인지 확인

확인할 것: 모든 세션이 롤백했으므로 등급 분포가 원래(BASIC 333 · GOLD 333 · SILVER 334)와 같다.

```sql
select grade, count(*) from shop.customers group by grade order by 1;
```

```text
GRADE        COUNT(*)
---------- ----------
BASIC             333
GOLD              333
SILVER            334

3 rows selected.
```

## 자주 하는 오해

- **많이 하는 생각:** "UPDATE하면 테이블 전체가 잠긴다."
  **실제로는:** 테이블에는 RX(3) 모드 TM 잠금만 걸리고, 다른 세션은 다른 행을 자유롭게 바꿀 수 있습니다. 기다리는 것은 **같은 행**을 바꿀 때뿐입니다.
- **많이 하는 생각:** "데드락이 나면 오라클이 한쪽 트랜잭션을 통째로 롤백한다."
  **실제로는:** 감지된 쪽의 **문장 하나만** 롤백됩니다. 실습에서 세션 C는 ORA-00060 뒤에도 1번 행을 쥐고 있었고, C가 ROLLBACK한 뒤에야 D가 진행됐습니다.
- **많이 하는 생각:** "ORA-00031이 나왔으니 KILL이 실패했다."
  **실제로는:** "정리 대상으로 표시함"이라는 뜻입니다. 세션 A는 곧 ORA-00028을 받고 끊겼습니다.
- **많이 하는 생각:** "잠금 대기는 DB가 느려서 생긴다."
  **실제로는:** 대부분 커밋하지 않고 방치된 트랜잭션 때문입니다. 응용 프로그램의 트랜잭션 범위나 사용자의 작업 방식을 고쳐야 재발하지 않습니다.

## 직접 해 보기

### 문제 1. 모드 읽기 ⭐

`V$LOCK`에 `TYPE=TM, LMODE=3`과 `TYPE=TX, LMODE=6`인 행을 가진 세션은 무엇을 하고 있을까요?

::: details 정답 보기
어떤 테이블에 DML(INSERT · UPDATE · DELETE)을 하고 아직 COMMIT · ROLLBACK하지 않은 트랜잭션을 가지고 있습니다.
:::

### 문제 2. 대기 사슬 한 번에 보기 ⭐⭐

잠금을 기다리는 세션과 막는 세션의 사용자 · 프로그램 · SQL_ID를 한 줄씩 보여 주는 쿼리를 씁니다.

::: details 정답 보기
```sql
select w.sid waiter, w.username w_user, w.sql_id w_sql, w.seconds_in_wait sec,
       b.sid blocker, b.serial# b_serial, b.username b_user, b.program b_prog, b.status b_status
from v$session w join v$session b on b.sid = w.blocking_session
where w.blocking_session is not null;
```
여러 단계로 이어진 대기에서는 `FINAL_BLOCKING_SESSION` 열로 맨 앞의 원인 세션을 바로 볼 수 있습니다.
:::

### 문제 3. 직접 잠금 대기 만들고 풀기 ⭐⭐

터미널 두 개를 SHOP으로 열어 1 ~ 3단계를 따라 한 뒤, KILL 대신 세션 A에서 `rollback;`을 입력해 세션 B가 풀리는 것을 확인합니다. 실습 DB에서만 합니다.

::: details 정답 보기
세션 A가 ROLLBACK하는 순간 세션 B의 UPDATE가 `1 row updated.`로 끝납니다. 세션 B도 `rollback;`으로 마무리합니다. 운영에서도 KILL보다 당사자의 COMMIT · ROLLBACK이 먼저입니다.
:::

### 문제 4. DDL과 DML의 충돌 ⭐⭐

세션 A가 CUSTOMERS를 UPDATE하고 커밋하지 않은 상태에서, 세션 B가 `alter table shop.customers add (memo varchar2(10));`을 실행하면 어떻게 될까요? 잠금 모드로 설명합니다.

::: details 정답 보기
DDL은 TM 모드 6(X)이 필요한데 세션 A가 TM 모드 3(RX)을 가지고 있어 충돌합니다. 기본 설정(`DDL_LOCK_TIMEOUT=0`)에서는 기다리지 않고 바로 ORA-00054(resource busy)가 나는 것이 일반적입니다. 이 동작은 이 실습에서 실행하지 않았으므로 직접 확인합니다. 확인 뒤에는 세션 A를 ROLLBACK하고, 열이 추가됐다면 `alter table shop.customers drop column memo;`로 되돌립니다.
:::

### 문제 5. 데드락 예방 ⭐⭐⭐

같은 두 행을 바꾸는 두 프로그램 사이에 데드락이 반복됩니다. 응용 프로그램 쪽에서 할 수 있는 예방책을 두 가지 이상 씁니다.

::: details 정답 보기
- 여러 행을 바꿀 때 **항상 같은 순서**(예: 키 오름차순)로 바꿉니다. 실습의 데드락은 1 → 2, 2 → 1로 순서가 반대였기 때문입니다.
- 트랜잭션을 짧게 유지하고, 사용자 입력을 기다리는 동안 잠금을 쥐고 있지 않습니다.
- 필요하면 `SELECT ... FOR UPDATE NOWAIT` 또는 `WAIT n`으로 먼저 잠그고, 실패하면 재시도합니다.
- ORA-00060을 받으면 반드시 ROLLBACK하고 재시도하도록 예외 처리를 넣습니다.
- 외래 키 열에 인덱스가 없어서 생기는 잠금 확대도 확인합니다.
:::

## 확인 퀴즈

1. UPDATE 한 문장이 거는 TM · TX 잠금의 모드는 각각 무엇인가요?
2. `V$LOCK`에서 BLOCK = 1, REQUEST = 6은 각각 무엇을 뜻하나요?
3. 행 잠금 대기 세션의 대기 이벤트 이름과, 막는 세션을 바로 알려 주는 `V$SESSION`의 열은?
4. 데드락(ORA-00060)이 났을 때 롤백되는 범위는? 상대 세션이 풀리려면 무엇이 필요한가요?
5. 잠금 모드 2 · 3 · 4 · 5 · 6의 약어를 말해 보세요.

::: details 정답 보기
1. TM 모드 3(RX, row exclusive), TX 모드 6(X, exclusive)입니다.
2. BLOCK = 1은 이 잠금 때문에 다른 세션이 기다리고 있다는 뜻, REQUEST = 6은 그 잠금을 모드 6으로 요청하며 기다리는 중이라는 뜻입니다.
3. `enq: TX - row lock contention`, `BLOCKING_SESSION`입니다.
4. ORA-00060을 받은 세션의 대기 중이던 **문장 하나**만 롤백되고 트랜잭션은 남습니다. 그 세션이 ROLLBACK 또는 COMMIT을 해야 잡고 있던 행이 풀립니다.
5. 2 RS(row share), 3 RX(row exclusive), 4 S(share), 5 SRX(share row exclusive), 6 X(exclusive)입니다.
:::

## 정리

- DML은 테이블에 TM 모드 3(RX), 트랜잭션에 TX 모드 6(X)을 겁니다. 같은 행을 바꾸려는 세션은 TX를 REQUEST 6으로 기다립니다.
- 잠금 대기는 `enq: TX - row lock contention` 이벤트와 `V$SESSION.BLOCKING_SESSION`, `V$LOCK`의 BLOCK = 1로 찾습니다.
- `ALTER SYSTEM KILL SESSION 'sid,serial#' IMMEDIATE`는 ORA-00031(정리 표시)을 돌려줄 수 있고, 당한 세션은 ORA-00028 · ORA-03114를 받으며 트랜잭션은 롤백됩니다.
- 데드락은 오라클이 감지해 한쪽 문장만 롤백(ORA-00060)하고, 경고 로그와 트레이스 파일에 기록합니다.
- KILL은 업무 확인 뒤 마지막 수단이고, 근본 대책은 짧은 트랜잭션과 일정한 갱신 순서입니다.

## 다음 단계

쓰는 세션끼리는 기다린다는 것을 봤습니다. 그렇다면 세션 A가 행을 바꾸는 동안 **읽는** 세션은 무엇을 볼까요? [읽기 일관성과 ORA-01555](./05-read-consistency)로 넘어갑니다.
