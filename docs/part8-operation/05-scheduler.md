---
title: DBMS_SCHEDULER로 작업 자동화
---

# DBMS_SCHEDULER로 작업 자동화

<LessonMeta level="고급" :minutes="40" prev="조언 뷰로 SGA · PGA 크기가 알맞은지 판단하고, 메모리 파라미터를 바꾸는 절차를 배웠습니다." />

## 이번에 배울 것

- 스케줄러의 구성 요소: 잡(job) · 프로그램(program) · 일정(schedule) · 창(window)
- 반복 주기를 적는 달력 표현식(`FREQ=DAILY;BYHOUR=2;BYMINUTE=0`)
- `DBMS_SCHEDULER.CREATE_JOB`으로 잡 만들기, `RUN_JOB`으로 즉시 실행하기
- `USER_SCHEDULER_JOBS` · `USER_SCHEDULER_JOB_RUN_DETAILS`로 상태와 실행 이력 보기
- 잡이 돌지 않을 때 점검할 것: `job_queue_processes`, 권한, 상태, 시간대
- 실패한 잡 찾기, 잡 끄기 · 지우기

## 먼저 알아 둘 것

- **잡**(job)은 "무엇을, 언제" 실행할지 묶어 DB 안에 저장한 작업입니다. 실행은 **잡 코디네이터**(CJQ0)와 **잡 슬레이브**(Jnnn) 백그라운드 프로세스가 맡습니다([프로세스 구조](../part1-architecture/03-processes)).
- 잡을 만들려면 `CREATE JOB` 시스템 권한이 필요합니다([시스템 권한과 객체 권한](../part4-security/02-privileges)).
- 이전 방식인 `DBMS_JOB`도 남아 있지만, 새 작업은 `DBMS_SCHEDULER`로 만듭니다.

## 비유로 이해하기

알람 앱을 생각해 봅니다.

- **잡**은 알람 하나입니다. "매일 오전 2시에, 집계 작업 실행".
- **일정**(schedule)은 "평일 오전 2시"처럼 여러 알람이 함께 쓰는 반복 규칙입니다.
- **프로그램**(program)은 "집계 작업" 같은 할 일 자체를 따로 저장한 것입니다.
- **창**(window)은 "방해 금지 시간"처럼, 그 시간대에만 쓸 자원 계획을 켜는 구간입니다. [통계 정보 레슨](./02-statistics)에서 본 `MONDAY_WINDOW`가 이것입니다.

알람과 다른 점은, 스케줄러는 **울렸는지 · 성공했는지 · 실패했다면 왜인지**를 모두 기록한다는 것입니다. OS의 cron으로 SQL 스크립트를 돌리면 이 기록을 직접 만들어야 합니다.

## 개념 설명

### 구성 요소

```mermaid
flowchart LR
  prog["프로그램<br/>무엇을 실행"] --> job["잡<br/>무엇 + 언제"]
  sch["일정<br/>언제 반복"] --> job
  job --> coord["잡 코디네이터 CJQ0"]
  coord --> slave["잡 슬레이브 Jnnn<br/>실제 실행"]
  slave --> log["실행 이력<br/>JOB_RUN_DETAILS"]
  win["창<br/>시간대별 자원 계획"] -.-> job
```

간단한 잡은 프로그램 · 일정을 따로 만들지 않고 `CREATE_JOB` 한 번에 "무엇(job_action)"과 "언제(repeat_interval)"를 모두 적습니다. 잡 코디네이터가 실행 시각이 된 잡을 골라 잡 슬레이브에 넘기고, 결과는 실행 이력 뷰에 남습니다. 여러 잡이 같은 일정을 쓰거나 같은 작업을 다른 주기로 돌릴 때 프로그램 · 일정을 따로 만들어 재사용합니다.

### 잡 종류(JOB_TYPE)

| 값 | 실행하는 것 | 예 |
|---|---|---|
| `PLSQL_BLOCK` | 익명 PL/SQL 블록 | `begin insert ...; commit; end;` |
| `STORED_PROCEDURE` | 저장 프로시저 | `SHOP.DAILY_SUMMARY` |
| `EXECUTABLE` | OS 명령 · 스크립트 | `/home/oracle/backup.sh` (OS 자격 증명 필요) |

`EXECUTABLE` 잡은 DB 서버의 OS 명령을 실행하므로 `CREATE EXTERNAL JOB` 권한과 자격 증명(credential)이 필요하고, 보안 검토 대상입니다.

### 달력 표현식

`REPEAT_INTERVAL`은 `키=값`을 세미콜론으로 이은 문자열입니다.

| 표현식 | 뜻 |
|---|---|
| `FREQ=DAILY;BYHOUR=2;BYMINUTE=0;BYSECOND=0` | 매일 02:00:00 |
| `FREQ=WEEKLY;BYDAY=MON,WED,FRI;BYHOUR=6` | 월 · 수 · 금 06시 |
| `FREQ=MONTHLY;BYMONTHDAY=1;BYHOUR=3` | 매월 1일 03시 |
| `FREQ=MONTHLY;BYMONTHDAY=-1` | 매월 말일 |
| `FREQ=HOURLY;INTERVAL=4` | 4시간마다 |
| `FREQ=MINUTELY;INTERVAL=10` | 10분마다 |

적지 않은 항목(예: `BYSECOND`)은 **시작 시각(`start_date`)의 값을 그대로 물려받습니다.** 아래 실습에서 이 때문에 생긴 결과를 봅니다.

표현식이 어떤 시각을 만들어 내는지는 실행 전에 `DBMS_SCHEDULER.EVALUATE_CALENDAR_STRING`으로 미리 계산해 볼 수 있습니다.

## 실습

잡 생성 권한은 SYSDBA(FREEPDB1)로 주고, 잡은 `SHOP` 사용자로 만듭니다.

### 1단계. 권한 주기

확인할 것: SHOP이 잡을 만들 수 있게 됩니다.

```sql
-- SYSDBA, FREEPDB1
grant create job to shop;
```

```text
Grant succeeded.
```

### 2단계. 결과를 기록할 테이블과 잡 만들기

확인할 것: 매일 02시에 주문 건수를 기록하는 잡을 만듭니다.

```sql
-- SHOP 세션
create table job_log (run_dt date, cnt number);

begin
  dbms_scheduler.create_job(
    job_name        => 'DAILY_ORDER_CNT',
    job_type        => 'PLSQL_BLOCK',
    job_action      => 'begin insert into job_log select sysdate, count(*) from orders; commit; end;',
    start_date      => systimestamp,
    repeat_interval => 'FREQ=DAILY;BYHOUR=2;BYMINUTE=0',
    enabled         => true,
    comments        => 'daily order count');
end;
/
```

```text
Table created.


PL/SQL procedure successfully completed.
```

`enabled => true`로 만들어야 바로 일정에 올라갑니다. 기본값은 `FALSE`라서, 빠뜨리면 잡은 만들어지지만 영원히 돌지 않습니다.

### 3단계. 즉시 한 번 실행하고 상태 보기

확인할 것: 잡이 일정에 올라갔는지, 다음 실행 시각은 언제인지.

```sql
exec dbms_scheduler.run_job('DAILY_ORDER_CNT')

col job_name for a16
col repeat_interval for a32
col next_run_date for a36
select job_name, enabled, state, repeat_interval, next_run_date from user_scheduler_jobs;
```

```text
PL/SQL procedure successfully completed.


JOB_NAME         ENABL STATE                REPEAT_INTERVAL                  NEXT_RUN_DATE
---------------- ----- -------------------- -------------------------------- ------------------------------------
DAILY_ORDER_CNT  TRUE  SCHEDULED            FREQ=DAILY;BYHOUR=2;BYMINUTE=0   18-DEC-26 02.00.39.585084 AM +00:00
```

- `STATE=SCHEDULED`: 다음 실행을 기다리는 정상 상태입니다. 실행 중이면 `RUNNING`, 꺼져 있으면 `DISABLED`, 반복 횟수가 끝났으면 `COMPLETED`, 연속 실패로 멈췄으면 `BROKEN`입니다.
- `NEXT_RUN_DATE`가 **02:00:00이 아니라 02:00:39.585**입니다. `BYSECOND`를 적지 않아서, 잡을 만든 시각(`start_date => systimestamp`)의 초 값을 물려받았습니다. 정각에 돌려야 하면 `BYSECOND=0`을 붙입니다.
- 시간대가 `+00:00`(UTC)입니다. `start_date`로 준 `SYSTIMESTAMP`가 컨테이너의 시간대(UTC)를 따랐기 때문입니다. 한국 시각 02시에 돌리려면 시간대를 명시한 `start_date`(예: `to_timestamp_tz('2026-12-18 02:00 Asia/Seoul', 'YYYY-MM-DD HH24:MI TZR')`)를 줍니다.
- `RUN_JOB`은 기본적으로 **지금 내 세션에서** 잡을 실행합니다(`use_current_session => TRUE`). 일정에 따른 다음 실행 시각은 바뀌지 않습니다.

### 4단계. 실행 이력과 결과 확인

확인할 것: 실행이 성공했는지, 실제로 행이 기록되었는지.

```sql
col status for a10
select job_name, status, error# from user_scheduler_job_run_details;
select * from job_log;
```

```text
JOB_NAME         STATUS         ERROR#
---------------- ---------- ----------
DAILY_ORDER_CNT  SUCCEEDED           0


RUN_DT                    CNT
------------------ ----------
17-DEC-26              200000
```

`STATUS=SUCCEEDED`, `ERROR#=0`이고 `JOB_LOG`에 주문 건수 200,000이 기록되었습니다. 실패하면 `STATUS=FAILED`와 함께 `ERROR#`에 ORA 번호, `ADDITIONAL_INFO`에 오류 메시지가 남습니다.

### 5단계. 없는 테이블을 쓰는 잡도 만들어진다

확인할 것: 잡을 만들 때는 PL/SQL 내용을 검사하지 않는다는 점.

```sql
exec dbms_scheduler.create_job(job_name=>'BAD_JOB', job_type=>'PLSQL_BLOCK', job_action=>'begin insert into no_such_table values (1); end;', enabled=>false)
```

```text
PL/SQL procedure successfully completed.
```

`NO_SUCH_TABLE`은 존재하지 않는데도 잡이 **만들어졌습니다.** `job_action`의 PL/SQL은 잡이 **실행될 때** 컴파일되므로, 잘못된 내용은 첫 실행에서야 `FAILED`로 드러납니다. 잡을 만든 뒤에는 반드시 `RUN_JOB`으로 한 번 실행해 이력을 확인합니다. 저장 프로시저로 만들어 두고 `STORED_PROCEDURE` 잡으로 부르면, 프로시저를 만들 때 컴파일 오류를 미리 볼 수 있습니다.

### 6단계. 정리

확인할 것: 잡과 테이블을 지웁니다.

```sql
exec dbms_scheduler.drop_job('DAILY_ORDER_CNT')
drop table job_log purge;
```

```text
PL/SQL procedure successfully completed.


Table dropped.
```

실습 스크립트는 `BAD_JOB`을 지우지 않았습니다. 실습 DB에 남아 있으므로 직접 해 보기 문제 1에서 확인하고 지웁니다.

### 잡이 돌지 않을 때 점검 순서

```mermaid
flowchart TD
  a["잡이 안 돈다"] --> b{"job_queue_processes #gt; 0?"}
  b -->|"0"| b1["잡 전체 정지 상태<br/>파라미터 확인"]
  b -->|"예"| c{"ENABLED = TRUE?"}
  c -->|"아니오"| c1["DBMS_SCHEDULER.ENABLE"]
  c -->|"예"| d{"STATE = BROKEN?"}
  d -->|"예"| d1["실행 이력의 오류 확인 후 ENABLE"]
  d -->|"아니오"| e["NEXT_RUN_DATE와 시간대 확인"]
```

1. **`job_queue_processes`** 가 0이면 스케줄러 잡이 하나도 돌지 않습니다. 이 실습 이미지는 1로 설정되어 있어 잡이 **한 번에 하나씩만** 실행됩니다(일반 설치의 기본값은 훨씬 큽니다). 여러 잡이 같은 시각에 몰리면 줄을 서게 됩니다.
2. **`ENABLED`**: 만들 때 `enabled => true`를 빠뜨렸는지 봅니다.
3. **`STATE`와 실패 횟수**: `USER_SCHEDULER_JOBS.FAILURE_COUNT`와 실행 이력의 오류를 봅니다.
4. **`NEXT_RUN_DATE`와 시간대**: 3단계처럼 UTC로 계산되어 9시간 어긋난 경우가 많습니다.

매일 점검에 넣을 "최근 하루 실패한 잡" 조회는 다음과 같습니다.

```sql
col owner for a10
col job_name for a24
select owner, job_name, status, error#, to_char(actual_start_date,'MM-DD HH24:MI') started
  from dba_scheduler_job_run_details
 where status <> 'SUCCEEDED'
   and log_date > systimestamp - interval '1' day
 order by log_date;
```

자주 쓰는 관리 명령은 다음과 같습니다(이 레슨에서는 실행하지 않음).

```sql
exec dbms_scheduler.disable('SHOP.DAILY_ORDER_CNT')        -- 끄기
exec dbms_scheduler.enable('SHOP.DAILY_ORDER_CNT')         -- 켜기
exec dbms_scheduler.stop_job('SHOP.DAILY_ORDER_CNT')       -- 실행 중인 것 멈추기
exec dbms_scheduler.set_attribute('SHOP.DAILY_ORDER_CNT', 'repeat_interval', 'FREQ=DAILY;BYHOUR=3;BYMINUTE=0;BYSECOND=0')
```

::: info 19c에서는
`DBMS_SCHEDULER`의 사용법과 뷰는 19c에서도 같습니다. 19c부터 `DBMS_JOB`으로 만든 잡도 내부적으로는 스케줄러 잡으로 바뀌어 관리된다고 알려져 있습니다. 운영 DB의 `job_queue_processes` 기본값은 실습 이미지(1)보다 훨씬 크므로, 실습에서 잡이 줄을 서는 현상은 이미지 설정 때문입니다.
:::

## 자주 하는 오해

- **많이 하는 생각:** "잡을 만들면 바로 일정대로 돈다."
  **실제로는:** `enabled`의 기본값은 `FALSE`입니다. `enabled => true`로 만들거나 `DBMS_SCHEDULER.ENABLE`을 해야 일정에 올라갑니다.
- **많이 하는 생각:** "잡이 만들어졌으면 내용도 문제없다."
  **실제로는:** 5단계처럼 없는 테이블을 쓰는 잡도 만들어집니다. PL/SQL 블록은 실행 때 컴파일되므로 반드시 한 번 실행해 이력을 확인합니다.
- **많이 하는 생각:** "`BYHOUR=2;BYMINUTE=0`이면 정확히 02:00:00에 돈다."
  **실제로는:** 3단계처럼 적지 않은 `BYSECOND`는 시작 시각의 초를 물려받습니다. 시간대도 `start_date`를 따릅니다.
- **많이 하는 생각:** "OS cron으로 돌리나 스케줄러로 돌리나 같다."
  **실제로는:** 스케줄러는 실행 이력 · 실패 원인 · 재시도 · 창별 자원 계획을 DB 안에서 관리하고, DB가 내려가 있으면 실행하지 않습니다. 대신 DB 밖의 작업(파일 정리 등)은 OS 쪽이 더 단순할 수 있습니다.

## 직접 해 보기

### 문제 1. 남은 잡 찾아 지우기 ⭐

실습에서 남은 `BAD_JOB`을 SHOP 스키마에서 찾아 상태를 확인한 뒤 지우세요.

::: details 정답 보기
```sql
-- SYSDBA, FREEPDB1
select owner, job_name, enabled, state from dba_scheduler_jobs where owner = 'SHOP';
exec dbms_scheduler.drop_job('SHOP.BAD_JOB')
```
`ENABLED=FALSE`, `STATE=DISABLED`로 남아 있을 것입니다. 꺼져 있어서 실행된 적은 없습니다.
:::

### 문제 2. 달력 표현식 미리 계산 ⭐

`FREQ=MONTHLY;BYMONTHDAY=-1;BYHOUR=23;BYMINUTE=0;BYSECOND=0`이 만드는 다음 세 번의 실행 시각을 계산해 보세요.

::: details 정답 보기
```sql
set serveroutput on
declare
  l_next timestamp with time zone := systimestamp;
begin
  for i in 1..3 loop
    dbms_scheduler.evaluate_calendar_string(
      calendar_string   => 'FREQ=MONTHLY;BYMONTHDAY=-1;BYHOUR=23;BYMINUTE=0;BYSECOND=0',
      start_date        => systimestamp,
      return_date_after => l_next,
      next_run_date     => l_next);
    dbms_output.put_line(to_char(l_next,'YYYY-MM-DD HH24:MI:SS TZR'));
  end loop;
end;
/
```
매월 말일 23:00:00이 세 번 출력됩니다. 실제 날짜는 실행하는 날에 따라 다릅니다.
:::

### 문제 3. 실패하는 잡 관찰하기 ⭐⭐

`BAD_JOB`을 지우기 전에 한 번 실행해 실패 기록을 남기고, 실행 이력에서 오류 번호와 메시지를 확인하세요.

::: details 정답 보기
```sql
-- SHOP 세션
exec dbms_scheduler.run_job('BAD_JOB', use_current_session => false)
col additional_info for a60
select job_name, status, error#, additional_info
  from user_scheduler_job_run_details where job_name = 'BAD_JOB';
```
`use_current_session => false`로 실행하면 잡 슬레이브가 실행하고 결과가 이력에 남습니다. `STATUS=FAILED`와 함께 테이블이 없다는 오류(ORA-06550 · PL/SQL 컴파일 오류 계열)가 기록될 것입니다. 확인 뒤 `drop_job`으로 지웁니다.
:::

### 문제 4. 저장 프로시저 잡으로 바꾸기 ⭐⭐⭐

`DAILY_ORDER_CNT`를 "프로시저 + 매일 02:00:00(한국 시각) + 실패하면 담당자가 볼 수 있게 이력 보관" 형태로 다시 설계해 SQL로 쓰세요.

::: details 정답 보기
```sql
create table job_log (run_dt date, cnt number);

create or replace procedure log_order_cnt as
begin
  insert into job_log select sysdate, count(*) from orders;
  commit;
end;
/

begin
  dbms_scheduler.create_job(
    job_name        => 'DAILY_ORDER_CNT',
    job_type        => 'STORED_PROCEDURE',
    job_action      => 'LOG_ORDER_CNT',
    start_date      => to_timestamp_tz('2026-12-19 02:00:00 Asia/Seoul','YYYY-MM-DD HH24:MI:SS TZR'),
    repeat_interval => 'FREQ=DAILY;BYHOUR=2;BYMINUTE=0;BYSECOND=0',
    enabled         => true,
    comments        => '매일 주문 건수 기록');
  dbms_scheduler.set_attribute('DAILY_ORDER_CNT', 'logging_level', dbms_scheduler.logging_full);
end;
/
exec dbms_scheduler.run_job('DAILY_ORDER_CNT', use_current_session => false)
```
- 프로시저로 만들면 컴파일 오류를 만들 때 바로 볼 수 있습니다.
- 시간대를 명시한 `start_date`로 한국 시각 기준이 되고, `BYSECOND=0`으로 정각에 돕니다.
- `logging_full`은 실행 이력을 자세히 남깁니다. 보관 기간은 스케줄러 속성 `log_history`(일)로 정합니다.
- 만든 직후 `RUN_JOB`으로 한 번 돌려 이력을 확인합니다.
:::

## 확인 퀴즈

1. `CREATE_JOB`에서 `enabled`를 지정하지 않으면 잡은 어떤 상태가 되나요?
2. `BYSECOND`를 적지 않은 잡의 실행 시각 초 값은 어디서 오나요?
3. 잡의 성공 · 실패 이력을 보는 뷰는 무엇인가요?
4. 잡이 하나도 돌지 않을 때 가장 먼저 확인할 파라미터는 무엇인가요?
5. 없는 테이블을 쓰는 `PLSQL_BLOCK` 잡을 만들면 어떻게 되나요?

::: details 정답 보기
1. 만들어지지만 꺼진(`DISABLED`) 상태라 실행되지 않습니다. `enabled`의 기본값은 `FALSE`입니다.
2. `start_date`(시작 시각)의 초 값을 물려받습니다. 실습에서 02:00:39가 된 이유입니다.
3. `USER_` · `DBA_SCHEDULER_JOB_RUN_DETAILS`입니다(상태는 `..._SCHEDULER_JOBS`).
4. `job_queue_processes`입니다. 0이면 스케줄러 잡이 돌지 않습니다.
5. 잡은 정상적으로 만들어지고, 실행할 때 컴파일 오류로 실패합니다.
:::

## 정리

- `DBMS_SCHEDULER.CREATE_JOB`은 "무엇(job_action)"과 "언제(repeat_interval)"를 묶어 잡을 만들며, `enabled => true`를 꼭 줍니다.
- 달력 표현식에서 적지 않은 항목은 `start_date`의 값을 물려받습니다. 정각 실행은 `BYSECOND=0`, 시간대는 `start_date`로 정합니다.
- `..._SCHEDULER_JOBS`로 상태와 다음 실행 시각을, `..._JOB_RUN_DETAILS`로 성공 · 실패 이력을 봅니다.
- 잡은 만들 때가 아니라 실행할 때 PL/SQL을 컴파일하므로, 만든 뒤 한 번 실행해 확인합니다.
- 잡이 안 돌면 `job_queue_processes` → `ENABLED` → `STATE` → 시간대 순서로 봅니다.

## 다음 단계

DB를 오래 운영하면 보안 취약점과 버그를 고치는 패치, 그리고 지원이 끝나기 전의 업그레이드를 피할 수 없습니다. [패치와 업그레이드](./06-patch-upgrade)로 넘어갑니다.
