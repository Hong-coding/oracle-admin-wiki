---
title: 세션과 대기 이벤트로 원인 좁히기
---

# 세션과 대기 이벤트로 원인 좁히기

<LessonMeta level="고급" :minutes="45" prev="컨트롤 파일과 리두 로그 멤버를 잃었을 때 자동 백업과 다중화로 되살리는 방법을 배웠습니다." />

## 이번에 배울 것

- DB time(DB 시간) = CPU 시간 + 대기 시간이라는 성능 진단의 기본 식
- `V$SESSION`에서 활성 세션 · SQL_ID · 대기 이벤트 · 막고 있는 세션 읽기
- 대기 클래스(wait class)로 원인의 방향 잡기: User I/O · Application · Concurrency · Scheduler
- `V$SYSTEM_EVENT`로 인스턴스 전체의 상위 대기 이벤트 보기
- `V$SQL`로 SQL 하나의 실행 시간과 읽은 블록 수 보기
- `V$ACTIVE_SESSION_HISTORY`(ASH) 집계와 라이선스 주의점
- 짧은 쿼리는 왜 "지금 이 순간" 조회에 잡히지 않는지, 오래 걸리는 쿼리를 잡는 SQL

## 먼저 알아 둘 것

- **세션**(session)은 사용자가 DB에 접속해서 끊을 때까지의 연결 하나입니다. `SID`(세션 번호)와 `SERIAL#`(같은 SID가 재사용될 때 구분하는 번호)의 짝으로 식별합니다.
- **SQL_ID**는 SQL 문장 텍스트로 계산한 13자리 식별자입니다. 같은 문장이면 같은 SQL_ID가 나옵니다.
- 잠금(TX 락)과 `BLOCKING_SESSION`은 [잠금 대기와 데드락 해결](../part5-objects/04-locks)에서 실습했습니다.
- 동적 성능 뷰(`V$` 뷰)는 인스턴스가 시작된 뒤의 메모리 정보를 보여 줍니다. 재시작하면 누적값이 0부터 다시 쌓입니다([데이터 딕셔너리와 동적 성능 뷰](../part0-start/04-dictionary-views)).

## 비유로 이해하기

은행 창구를 생각해 봅니다. 손님 한 명이 은행에 머문 시간은 **창구 직원이 실제로 일한 시간**과 **기다린 시간**의 합입니다.

- 번호표를 뽑고 기다림 → 앞사람이 창구를 잡고 있음(잠금 대기, Application)
- 직원이 금고에서 서류를 꺼내 오길 기다림 → 디스크 읽기(User I/O)
- 직원이 모자라서 다른 손님 처리가 끝나길 기다림 → CPU 부족(Scheduler)

"은행이 느리다"는 불만을 해결하려면 먼저 **어디서 기다렸는지**를 알아야 합니다. 직원을 늘려야 할지, 금고를 가까이 옮겨야 할지, 창구를 오래 잡는 손님을 정리해야 할지가 달라지기 때문입니다. 오라클은 세션이 기다릴 때마다 그 이유를 **대기 이벤트**(wait event)라는 이름으로 기록합니다.

## 개념 설명

### DB time = CPU + 대기

```mermaid
flowchart LR
  dbt["DB time<br/>세션이 DB 안에서 쓴 시간"] --> cpu["CPU 시간<br/>실제로 일한 시간"]
  dbt --> wait["대기 시간<br/>Idle 제외"]
  wait --> io["User I/O<br/>디스크 읽기"]
  wait --> app["Application<br/>잠금 대기"]
  wait --> conc["Concurrency<br/>공유 자원 경합"]
  wait --> sch["Scheduler<br/>CPU 할당 대기"]
```

DB time은 사용자 요청이 DB 안에서 쓴 시간이고, CPU를 쓴 시간과 무언가를 기다린 시간으로 나뉩니다. 대기 시간은 다시 원인 종류별 **대기 클래스**로 나뉩니다. 단, **Idle** 클래스(예: `SQL*Net message from client`, 클라이언트가 다음 명령을 보내길 기다림)는 DB가 일을 안 하고 있다는 뜻이므로 성능 분석에서 뺍니다.

### 자주 만나는 대기 이벤트

| 대기 이벤트 | 대기 클래스 | 뜻 | 먼저 의심할 것 |
|---|---|---|---|
| `db file sequential read` | User I/O | 블록 하나씩 읽기(주로 인덱스를 거친 읽기) | 인덱스로 너무 많은 행을 읽는 SQL |
| `db file scattered read` | User I/O | 여러 블록을 한 번에 읽기(주로 전체 스캔) | 인덱스가 없거나 안 쓰이는 SQL |
| `direct path read` | User I/O | 버퍼 캐시를 거치지 않고 읽기 | 큰 테이블 전체 스캔 · 병렬 쿼리 |
| `log file sync` | Commit | COMMIT 후 LGWR가 리두를 쓰길 기다림 | 너무 잦은 COMMIT, 느린 리두 디스크 |
| `enq: TX - row lock contention` | Application | 다른 세션이 잡은 행 잠금 대기 | COMMIT 안 한 세션([5-4](../part5-objects/04-locks)) |
| `library cache lock` | Concurrency | 공유 풀의 객체 정의 잠금 대기 | 업무 중 DDL · 통계 수집 |
| `resmgr:cpu quantum` | Scheduler | 리소스 관리자가 CPU 할당을 미룸 | CPU 부족 또는 CPU 제한 설정 |

`V$EVENT_NAME`에서 이벤트 이름과 클래스를 확인할 수 있습니다. 이벤트 이름만 보고 "디스크가 느리다"고 단정하면 안 됩니다. `db file sequential read`가 많다는 것은 디스크가 느리다는 뜻일 수도, 쓸데없이 많은 블록을 읽는 SQL이 있다는 뜻일 수도 있습니다.

### 위에서 아래로 좁히기

```mermaid
flowchart TD
  s1["1 인스턴스 전체<br/>V$SYSTEM_EVENT"] --> s2["2 지금 활성 세션<br/>V$SESSION"]
  s2 --> s3["3 그 세션의 SQL<br/>V$SQL"]
  s3 --> s4["4 원인별 조치<br/>잠금 · 통계 · 인덱스 · 자원"]
  s2 --> blk["BLOCKING_SESSION<br/>있으면 5-4 절차"]
```

진단은 넓은 곳에서 좁은 곳으로 갑니다. 먼저 인스턴스 전체에서 어떤 대기가 많은지 보고, 지금 활성 상태인 세션이 무엇을 기다리는지 보고, 그 세션이 실행 중인 SQL을 찾습니다. 막고 있는 세션이 있으면 잠금 문제로, SQL이 많은 블록을 읽으면 통계 · 인덱스 문제로 갈라집니다.

### V$SESSION에서 볼 열

| 열 | 뜻 |
|---|---|
| `STATUS` | `ACTIVE`(지금 DB에서 일하는 중) / `INACTIVE`(접속만 하고 쉬는 중) |
| `SQL_ID` | 지금 실행 중인 SQL |
| `EVENT` · `WAIT_CLASS` | 지금 기다리는(또는 마지막으로 기다린) 이벤트 |
| `STATE` | `WAITING`이면 지금 기다리는 중, `WAITED ...`이면 CPU에서 일하는 중이고 `EVENT`는 마지막 대기 |
| `BLOCKING_SESSION` | 나를 막고 있는 세션의 SID |
| `LAST_CALL_ET` | 현재 상태가 된 뒤 흐른 초. `ACTIVE`이면 "이 호출을 몇 초째 실행 중인지" |

::: tip STATE를 꼭 함께 봅니다
`STATE`가 `WAITED SHORT TIME`이나 `WAITED KNOWN TIME`이면 세션은 지금 기다리는 게 아니라 **CPU에서 일하는 중**입니다. 이때 `EVENT` 열은 마지막으로 기다렸던 이벤트일 뿐입니다. `EVENT`만 보고 "이 이벤트를 기다린다"고 읽는 실수가 많습니다.
:::

## 실습

실습은 SYSDBA로 접속해 `alter session set container=FREEPDB1;`을 실행한 상태에서 합니다. 느린 쿼리는 `SHOP` 사용자로 다른 세션에서 실행합니다.

### 1단계. 느린 쿼리를 다른 세션에서 실행하기

확인할 것: 잡고 싶은 대상 쿼리를 만듭니다.

`ORDERS`를 자기 자신과 조인하는 일부러 무거운 쿼리를 `SHOP` 세션에서 백그라운드로 실행하고, 3초 뒤에 다른 세션(SYSDBA)으로 조회했습니다.

```sql
-- SHOP 세션(백그라운드로 실행)
select /* slow */ count(*)
  from orders a, orders b
 where a.order_id <= 3000 and b.order_id <= 3000 and a.amount > b.amount;
```

```text
  COUNT(*)
----------
   4498500
```

### 2단계. 활성 세션 조회하기

확인할 것: 지금 DB에서 일하는 사용자 세션과 그 대기 이벤트.

```sql
col username for a8
col event for a30
col wait_class for a12
select sid, serial#, username, status, sql_id, event, wait_class, state,
       round(wait_time_micro/1e6,1) w_sec, last_call_et
  from v$session
 where type = 'USER' and username is not null;
```

```text
       SID    SERIAL# USERNAME STATUS   SQL_ID        EVENT                          WAIT_CLASS   STATE                    W_SEC
---------- ---------- -------- -------- ------------- ------------------------------ ------------ ------------------- ----------
LAST_CALL_ET
------------
       227      54642 SYS      ACTIVE   54sdg39n0c51c Allocate CGA memory from OS    Other        WAITED SHORT TIME            0
           0


1 row selected.
```

**SHOP 세션이 보이지 않습니다.** 한 줄 나온 SID 227은 이 조회를 실행한 SYS 세션 **자기 자신**입니다(`STATUS=ACTIVE`, `LAST_CALL_ET=0`, `STATE=WAITED SHORT TIME` = 지금 CPU에서 이 조회를 실행 중). 3단계에서 이유를 확인합니다.

### 3단계. V$SQL로 이미 끝난 쿼리 찾기

확인할 것: 느린 쿼리가 실제로 얼마나 걸렸는지.

```sql
col sql_text for a60
select sql_id, executions, round(elapsed_time/1e6,1) ela_s, buffer_gets,
       substr(sql_text,1,60) sql_text
  from v$sql
 where sql_text like 'select /* slow */%';
```

```text
SQL_ID        EXECUTIONS      ELA_S BUFFER_GETS SQL_TEXT
------------- ---------- ---------- ----------- ------------------------------------------------------------
97k6gd9vwrgh2          1         .5         255 select /* slow */ count(*) from orders a, orders b where a.o

1 row selected.
```

쿼리는 **0.5초 만에 끝났습니다**(`ELA_S` 0.5, 읽은 블록 255개). 조회는 3초 뒤에 했으니, 그 시점에는 SHOP 세션이 이미 일을 마치고 `INACTIVE`가 되었거나 접속을 끊은 뒤였습니다. 이 결과가 알려 주는 것은 두 가지입니다.

- `V$SESSION`은 **지금 이 순간의 사진**입니다. 사진을 찍기 전에 끝난 쿼리는 찍히지 않습니다.
- 이미 끝난 쿼리는 `V$SQL`(공유 풀에 남은 SQL별 누적 통계)에서 찾습니다. `ELAPSED_TIME`은 모든 실행의 합이므로, 실행 1회당 시간은 `ELAPSED_TIME / EXECUTIONS`로 봅니다.

`/* slow */`처럼 주석을 넣어 두면 `V$SQL`에서 문장을 찾기 쉽습니다.

### 4단계. 인스턴스 전체의 상위 대기 이벤트

확인할 것: 인스턴스가 시작된 뒤 Idle을 뺀 대기 중 시간이 많이 든 것.

```sql
select * from (
  select event, wait_class, total_waits, round(time_waited_micro/1e6) sec
    from v$system_event
   where wait_class <> 'Idle'
   order by time_waited_micro desc)
 where rownum <= 8;
```

```text
EVENT                          WAIT_CLASS   TOTAL_WAITS        SEC
------------------------------ ------------ ----------- ----------
enq: TX - row lock contention  Application            3         17
resmgr:cpu quantum             Scheduler            145         15
enq: CR - block range reuse ck Other               1531          9
pt

KSV master wait                Other                 17          4
db file sequential read        User I/O            9389          4
Failed Logon Delay             Other                  4          4
library cache lock             Concurrency           29          4
kupp process wait              Other                  8          3

8 rows selected.
```

(`enq: CR - block range reuse ckpt`는 열 너비 30자를 넘어 두 줄로 꺾여 나왔습니다.)

이 실습 DB는 사용자가 거의 없지만, 앞 레슨에서 한 실습의 흔적이 그대로 보입니다.

| 이벤트 | 이 DB에서 생긴 이유(해석) |
|---|---|
| `enq: TX - row lock contention` 3회 17초 | [5-4 잠금 실습](../part5-objects/04-locks)에서 일부러 행 잠금 대기와 데드락을 만들었습니다. 대기 횟수는 적지만 한 번이 깁니다. |
| `resmgr:cpu quantum` 145회 15초 | 리소스 관리자가 CPU를 나눠 주느라 세션을 잠시 세운 시간입니다. 이 이미지는 `CPU_COUNT=2`이고 Free 에디션은 CPU 사용량이 제한되므로 그 영향일 가능성이 있습니다. 정확한 원인은 이 출력만으로는 확정할 수 없습니다. |
| `enq: CR - block range reuse ckpt` | 테이블 삭제 · TRUNCATE 때 해당 블록 범위를 디스크에 먼저 쓰는 체크포인트를 기다린 것입니다. 실습에서 테이블을 여러 번 만들고 지웠습니다. |
| `Failed Logon Delay` 4회 | 로그인 실패 뒤 일부러 응답을 늦추는 보안 지연입니다. [4-4 프로파일 실습](../part4-security/04-profiles-password)에서 틀린 암호로 로그인했습니다. |
| `kupp process wait` | Data Pump 작업 프로세스 대기입니다. [6-1 expdp 실습](../part6-movement/01-expdp)의 흔적입니다. |

`V$SYSTEM_EVENT`는 **인스턴스 시작 이후의 누적값**이므로, "지금 느린 이유"를 보려면 두 시점의 값을 빼서 차이를 봐야 합니다. 그 차이를 시간대별로 자동으로 쌓아 두는 것이 AWR입니다([AWR · ASH · ADDM과 Statspack](./03-awr-statspack)).

### 5단계. ASH로 최근 5분 집계하기

확인할 것: 최근 5분 동안 활성 세션이 어떤 대기 클래스에 있었는지.

::: warning 라이선스
`V$ACTIVE_SESSION_HISTORY`(ASH)는 **Enterprise Edition + Diagnostics Pack** 라이선스가 있어야 쓸 수 있는 기능입니다. 조회만 해도 사용으로 기록될 수 있습니다. 이 실습 이미지는 `control_management_pack_access='DIAGNOSTIC+TUNING'`으로 설정되어 있어 조회가 되지만, 운영 DB에서는 **담당 부서에 라이선스 보유 여부를 먼저 확인**합니다. 라이선스가 없으면 이 단계는 건너뛰고 1~4단계의 방법만 씁니다.
:::

```sql
select wait_class, count(*)
  from v$active_session_history
 where sample_time > sysdate - 5/1440
 group by wait_class;
```

```text
WAIT_CLASS     COUNT(*)
------------ ----------
                    302
Application           3
Other                15
Concurrency           4
User I/O              2
Scheduler             9

6 rows selected.
```

ASH는 활성 세션을 **1초마다 표본으로 찍어** 메모리에 남깁니다. 한 줄이 "어느 세션이 그 1초에 무엇을 하고 있었는지"입니다. `WAIT_CLASS`가 비어 있는 302건은 대기가 아니라 **CPU에서 일하던 표본**(`SESSION_STATE='ON CPU'`)입니다. 즉 최근 5분 동안 활성 세션은 대부분 CPU를 쓰고 있었고, 대기는 적었습니다.

ASH의 장점은 **이미 지나간 일도 볼 수 있다**는 점입니다. 2단계에서 놓친 0.5초짜리 쿼리도, 표본에 걸렸다면 `SQL_ID`로 찾을 수 있습니다.

### 6단계. 오래 걸리는 쿼리를 잡는 SQL

확인할 것: 정말 오래 도는 쿼리가 있을 때 쓸 조회문. (이 실습 DB에는 오래 도는 쿼리가 없어 출력은 싣지 않습니다.)

```sql
-- 내 세션을 빼고, 5초 넘게 실행 중인 사용자 세션과 SQL 문장
col sql_text for a50
select s.sid, s.serial#, s.username, s.sql_id, s.event, s.state,
       s.last_call_et sec, s.blocking_session blk,
       substr(q.sql_text,1,50) sql_text
  from v$session s
  left join v$sql q
    on q.sql_id = s.sql_id and q.child_number = s.sql_child_number
 where s.type = 'USER'
   and s.status = 'ACTIVE'
   and s.sid <> sys_context('userenv','sid')
   and s.last_call_et > 5
 order by s.last_call_et desc;
```

- `sid <> sys_context('userenv','sid')`로 **조회하는 자기 세션을 뺍니다.** 2단계에서 본 것처럼, 빼지 않으면 내 세션이 결과에 섞입니다.
- `LAST_CALL_ET`가 크고 `STATE='WAITING'`이면 무엇을 기다리는지(`EVENT`), `BLK`가 있으면 누가 막는지 봅니다.
- 전체 스캔 · 정렬처럼 6초 넘게 걸리는 작업은 `V$SESSION_LONGOPS`에 진행률이 남습니다.

```sql
select sid, opname, target, sofar, totalwork,
       round(sofar/nullif(totalwork,0)*100,1) pct, time_remaining
  from v$session_longops
 where sofar < totalwork;
```

::: warning 세션을 끊기 전에
원인 세션을 찾았다고 바로 `ALTER SYSTEM KILL SESSION`을 하지 않습니다. 끊으면 그 세션의 진행 중인 트랜잭션이 **롤백**되고, 롤백도 시간이 걸립니다. 업무 담당자에게 어떤 작업인지 확인하고, [5-4](../part5-objects/04-locks)의 절차(막는 세션 확인 → 담당자 확인 → KILL → 롤백 완료 확인)를 따릅니다.
:::

::: info 19c에서는
`V$SESSION` · `V$SYSTEM_EVENT` · `V$SQL` · `V$ACTIVE_SESSION_HISTORY`의 열과 사용법은 19c에서도 같습니다. `resmgr:cpu quantum` 대기는 리소스 관리자 계획이 켜져 있을 때 나타나는데, 운영 DB에서는 유지보수 창(maintenance window)에 기본 계획이 켜지면서 보이기도 합니다. 계획 설정은 `RESOURCE_MANAGER_PLAN` 파라미터로 확인합니다.
:::

## 자주 하는 오해

- **많이 하는 생각:** "느린 쿼리는 `V$SESSION`을 조회하면 무조건 보인다."
  **실제로는:** `V$SESSION`은 지금 이 순간의 상태만 보여 줍니다. 이 레슨의 실습처럼 조회하기 전에 끝난 쿼리는 보이지 않습니다. 지나간 쿼리는 `V$SQL`(누적 통계), ASH 또는 AWR(라이선스 필요), Statspack에서 찾습니다.
- **많이 하는 생각:** "`EVENT` 열에 적힌 이벤트를 지금 기다리고 있다."
  **실제로는:** `STATE`가 `WAITING`일 때만 그렇습니다. `WAITED SHORT TIME` · `WAITED KNOWN TIME`이면 지금은 CPU에서 일하는 중이고, `EVENT`는 마지막으로 기다린 이벤트입니다.
- **많이 하는 생각:** "대기 이벤트 순위 1위가 곧 지금의 문제다."
  **실제로는:** `V$SYSTEM_EVENT`는 인스턴스 시작 이후 누적값입니다. 이 실습 DB의 1위 `enq: TX - row lock contention`도 어제 실습의 흔적이었습니다. 지금 문제를 보려면 두 시점의 차이(AWR · Statspack 보고서)나 지금 활성 세션을 봐야 합니다.
- **많이 하는 생각:** "Idle 대기가 많으면 DB가 바쁘다."
  **실제로는:** 반대입니다. `SQL*Net message from client` 같은 Idle 대기는 DB가 클라이언트의 다음 요청을 기다리며 쉬고 있다는 뜻입니다. 분석할 때 뺍니다.

## 직접 해 보기

### 문제 1. 내 세션 번호 알기 ⭐

지금 접속한 내 세션의 SID와 SERIAL#를 조회하는 SQL을 쓰세요.

::: details 정답 보기
```sql
select sid, serial#, username, program
  from v$session
 where sid = sys_context('userenv','sid');
```
`SYS_CONTEXT('USERENV','SID')`는 내 세션의 SID를 돌려줍니다. 조회 결과에서 내 세션을 빼거나 찾을 때 씁니다.
:::

### 문제 2. 대기 클래스별 합계 ⭐

`V$SYSTEM_EVENT`에서 Idle을 뺀 대기 시간을 대기 클래스별로 합해 큰 순서로 보세요.

::: details 정답 보기
```sql
select wait_class, sum(total_waits) waits, round(sum(time_waited_micro)/1e6) sec
  from v$system_event
 where wait_class <> 'Idle'
 group by wait_class
 order by sec desc;
```
이 실습 DB라면 Application(잠금 실습)과 Scheduler(CPU 제한), Other가 위쪽에 올 것입니다. 값은 실행 시점마다 다릅니다.
:::

### 문제 3. 잡히는 느린 쿼리 만들기 ⭐⭐

1단계의 쿼리는 0.5초 만에 끝나서 잡히지 않았습니다. `SHOP` 세션에서 **확실히 10초 넘게 도는** 작업을 만들고, 다른 세션에서 6단계 SQL로 잡아 보세요.

::: details 정답 보기
SHOP 세션에서 일부러 오래 기다리는 PL/SQL을 실행합니다.

```sql
-- SHOP 세션
exec dbms_session.sleep(30)
```

SYSDBA 세션에서 6단계 SQL을 실행하면 `EVENT`가 `PL/SQL lock timer`, `STATE`가 `WAITING`, `SEC`가 점점 커지는 SHOP 세션이 보입니다. `PL/SQL lock timer`는 [5-4 잠금 실습](../part5-objects/04-locks)의 출력에도 나왔던 이벤트입니다. 조인 행 수를 늘리는 방법(`order_id <= 30000`)도 있지만, 실습 DB에 CPU 부하를 주므로 sleep이 안전합니다.
:::

### 문제 4. 잠금 대기를 대기 이벤트로 찾기 ⭐⭐

세션 A가 `update shop.customers set grade='GOLD' where cust_id=10;`을 실행하고 COMMIT하지 않은 상태에서, 세션 B가 같은 행을 UPDATE합니다. 세션 B의 `EVENT`, `WAIT_CLASS`, `BLOCKING_SESSION`은 어떻게 나올까요?

::: details 정답 보기
`EVENT`는 `enq: TX - row lock contention`, `WAIT_CLASS`는 `Application`, `BLOCKING_SESSION`에는 세션 A의 SID가 나옵니다. [5-4 실습](../part5-objects/04-locks)의 실제 출력에서도 SID 209가 이 이벤트로 기다리며 `BLOCKING_SESSION` 48을 가리켰습니다. 해결은 세션 A가 COMMIT 또는 ROLLBACK하는 것이고, 연락이 안 되면 담당자 확인 뒤 KILL합니다.
:::

### 문제 5. 지금 문제와 누적값 구분하기 ⭐⭐⭐

`V$SYSTEM_EVENT`는 누적값입니다. 1분 동안 어떤 대기가 늘었는지만 보고 싶다면 어떻게 하면 될까요? AWR 없이 할 수 있는 방법을 SQL로 보여 주세요.

::: details 정답 보기
두 시점의 값을 저장해 빼면 됩니다.

```sql
create table sys_event_snap as
  select sysdate snap_time, event, total_waits, time_waited_micro
    from v$system_event where wait_class <> 'Idle';

-- 1분 뒤
select e.event,
       e.total_waits - s.total_waits waits,
       round((e.time_waited_micro - s.time_waited_micro)/1e6,1) sec
  from v$system_event e join sys_event_snap s on s.event = e.event
 where e.time_waited_micro > s.time_waited_micro
 order by sec desc;

drop table sys_event_snap purge;
```

이 "두 시점 차이"를 시간마다 자동으로 저장하는 것이 AWR 스냅샷이고, 무료로 직접 설치해 쓰는 것이 Statspack입니다. 실습용 테이블은 SYS 스키마가 아닌 실습 계정에 만드는 편이 좋습니다(`V$` 뷰 조회 권한 필요).
:::

## 확인 퀴즈

1. DB time은 무엇과 무엇의 합인가요?
2. `V$SESSION`에서 `STATE`가 `WAITED SHORT TIME`인 세션은 지금 무엇을 하고 있나요?
3. `enq: TX - row lock contention`은 어떤 대기 클래스이고, 무엇을 뜻하나요?
4. 이 레슨의 실습에서 느린 쿼리가 `V$SESSION`에 보이지 않은 이유는 무엇인가요?
5. `V$ACTIVE_SESSION_HISTORY`를 운영 DB에서 쓰기 전에 확인할 것은 무엇인가요?

::: details 정답 보기
1. CPU 시간과 대기 시간(Idle 제외)의 합입니다.
2. 기다리지 않고 CPU에서 일하는 중입니다. `EVENT` 열은 마지막으로 기다렸던 이벤트입니다.
3. Application 클래스이며, 다른 세션이 잡고 있는 행 잠금이 풀리길 기다린다는 뜻입니다.
4. 쿼리가 0.5초 만에 끝나서, 3초 뒤에 조회했을 때는 이미 실행 중이 아니었기 때문입니다. 조회 결과에 나온 세션은 조회한 SYS 세션 자신이었습니다.
5. Diagnostics Pack 라이선스를 보유하고 있는지 담당 부서에 확인합니다(Enterprise Edition 전용 옵션).
:::

## 정리

- 성능 진단의 기본 식은 **DB time = CPU + 대기**이고, 대기는 대기 클래스로 원인의 방향을 잡습니다.
- 진단은 `V$SYSTEM_EVENT`(전체) → `V$SESSION`(지금 활성 세션) → `V$SQL`(SQL) 순서로 좁힙니다.
- `V$SESSION`은 지금 이 순간의 사진이라 짧은 쿼리는 잡히지 않습니다. 끝난 쿼리는 `V$SQL`에서 찾습니다.
- `STATE`를 함께 봐야 `EVENT`를 바르게 읽을 수 있습니다.
- ASH는 지나간 활성 세션도 보여 주지만 Diagnostics Pack 라이선스가 필요합니다.

## 다음 단계

활성 세션의 SQL을 찾았는데 실행 계획이 이상하다면, 옵티마이저가 쓰는 재료인 통계 정보를 의심해야 합니다. [옵티마이저 통계 정보 관리](./02-statistics)로 넘어갑니다.
