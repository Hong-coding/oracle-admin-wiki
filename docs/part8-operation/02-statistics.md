---
title: 옵티마이저 통계 정보 관리
---

# 옵티마이저 통계 정보 관리

<LessonMeta level="고급" :minutes="40" prev="세션과 대기 이벤트로 느린 원인을 좁히고, 이미 끝난 쿼리는 V$SQL에서 찾는 방법을 배웠습니다." />

## 이번에 배울 것

- 옵티마이저가 통계 정보로 실행 계획을 고르는 원리
- 테이블 · 열 · 인덱스 통계에 들어 있는 값(`NUM_ROWS`, `NUM_DISTINCT`, `HISTOGRAM` 등)
- 통계가 낡았는지 판단하기: `STALE_STATS`와 `DBA_TAB_MODIFICATIONS`
- `DBMS_STATS.GATHER_TABLE_STATS`로 통계 모으기
- 자동 통계 수집 작업과 유지보수 창
- 통계 잠그기 · 풀기와 ORA-20005
- 통계를 바꾸기 전 대비: 통계 이력과 되돌리기

## 먼저 알아 둘 것

- **옵티마이저**(optimizer)는 SQL 하나를 실행할 여러 방법(인덱스로 읽기, 전체 스캔, 조인 순서 등) 중 비용이 가장 적은 것을 고르는 오라클 내부 기능입니다. 지금 오라클은 비용 기반 옵티마이저(CBO, Cost-Based Optimizer)를 씁니다.
- **실행 계획**(execution plan)은 옵티마이저가 고른 실행 방법입니다. `EXPLAIN PLAN`과 `DBMS_XPLAN`으로 볼 수 있습니다([파티션 테이블 기초](../part5-objects/03-partition)에서 한 번 써 봤습니다).
- 인덱스 통계 `BLEVEL` · `LEAF_BLOCKS` · `CLUSTERING_FACTOR`는 [테이블 · 제약 조건 · 인덱스 관리](../part5-objects/01-table-constraint-index)에서 읽어 봤습니다.

## 비유로 이해하기

내비게이션이 길을 고를 때는 **지도 데이터**를 씁니다. 지도에 "이 길은 2차선, 보통 시속 60km"라고 적혀 있으면 그 정보로 가장 빠른 길을 계산합니다. 그런데 지도가 3년 전 것이라 그 사이에 새 고속도로가 생겼거나, 2차선 길이 공사로 막혔다면 내비게이션은 엉뚱한 길을 안내합니다. 내비게이션의 계산이 틀린 게 아니라 **재료가 낡은** 것입니다.

옵티마이저에게 지도 데이터가 **통계 정보**입니다. "ORDERS는 20만 행, CUST_ID 값은 1,000가지"라는 통계를 보고 계획을 세우는데, 실제로는 30만 행이 되었다면 계산이 어긋납니다. DBA는 지도를 제때 갱신하고, 갱신이 오히려 문제를 일으키면 되돌릴 수 있어야 합니다.

## 개념 설명

### 통계가 실행 계획이 되기까지

```mermaid
flowchart LR
  sql["SQL 문장"] --> opt["옵티마이저"]
  stats["통계 정보<br/>행 수 · 고유값 수 · 블록 수"] --> opt
  opt --> card["예상 행 수 계산"]
  card --> cost["방법별 비용 비교"]
  cost --> plan["실행 계획 선택"]
```

옵티마이저는 통계로 **각 단계에서 몇 행이 나올지(카디널리티)** 를 예측하고, 그 예측으로 방법별 비용을 계산해 가장 싼 계획을 고릅니다. 예를 들어 `where cust_id = 7`이면 "20만 행 ÷ 고유값 1,000개 = 약 200행"으로 예측해 인덱스를 쓸지 판단합니다. 통계가 틀리면 예측 행 수가 틀리고, 예측이 틀리면 계획이 틀립니다.

### 통계의 종류

| 종류 | 대표 값 | 보는 뷰 |
|---|---|---|
| 테이블 통계 | `NUM_ROWS`(행 수), `BLOCKS`(블록 수), `AVG_ROW_LEN`(평균 행 길이), `LAST_ANALYZED`(수집 시각) | `DBA_TAB_STATISTICS`, `DBA_TABLES` |
| 열 통계 | `NUM_DISTINCT`(고유값 수), `NUM_NULLS`(NULL 수), `HISTOGRAM`(값 분포) | `DBA_TAB_COL_STATISTICS` |
| 인덱스 통계 | `BLEVEL`(깊이), `LEAF_BLOCKS`, `DISTINCT_KEYS`, `CLUSTERING_FACTOR` | `DBA_IND_STATISTICS`, `DBA_INDEXES` |
| 시스템 통계 | CPU 속도 · I/O 성능 | `SYS.AUX_STATS$` |

**히스토그램**(histogram)은 값이 고르게 퍼져 있지 않을 때(예: `STATUS`가 'DONE' 90%, 'CANCEL' 10%) 값마다 행 수를 따로 기록한 것입니다. 히스토그램이 없으면 옵티마이저는 모든 값이 같은 비율이라고 가정합니다.

### 통계가 낡았다는 판단: 10% 규칙

오라클은 테이블마다 INSERT · UPDATE · DELETE 건수를 메모리에 모아 두었다가 주기적으로 `DBA_TAB_MODIFICATIONS`에 기록합니다. 마지막 수집 이후 변경 건수가 행 수의 **`STALE_PERCENT`(기본 10%)** 를 넘으면 그 테이블의 통계를 **낡은(stale)** 것으로 보고 `STALE_STATS`를 `YES`로 표시합니다. 자동 통계 수집 작업은 이 표시를 보고 수집 대상을 고릅니다.

```mermaid
flowchart TD
  dml["DML 발생"] --> mem["메모리에 변경 건수 누적"]
  mem -->|"주기적 또는 FLUSH"| mod["DBA_TAB_MODIFICATIONS"]
  mod --> chk{"변경 건수 #gt; 행 수의 10%?"}
  chk -->|"예"| stale["STALE_STATS = YES"]
  chk -->|"아니오"| ok["STALE_STATS = NO"]
  stale --> auto["자동 수집 작업이<br/>유지보수 창에 수집"]
```

변경 건수는 바로 뷰에 반영되지 않습니다. 지금 바로 보고 싶으면 `DBMS_STATS.FLUSH_DATABASE_MONITORING_INFO`로 메모리의 값을 내려씁니다.

## 실습

SYSDBA로 접속해 `alter session set container=FREEPDB1;`을 실행한 상태에서 합니다. 날짜는 세션의 기본 형식(`DD-MON-RR`)으로 나옵니다.

### 1단계. 지금 통계 상태 보기

확인할 것: 두 테이블의 행 수 · 블록 수 · 수집일 · 낡음 여부.

```sql
select table_name, num_rows, blocks, last_analyzed, stale_stats
  from dba_tab_statistics
 where owner = 'SHOP' and table_name in ('ORDERS','CUSTOMERS');
```

```text
TABLE_NAME
--------------------------------------------------------------------------------------------------------------------------------
  NUM_ROWS     BLOCKS LAST_ANALYZED      STALE_S
---------- ---------- ------------------ -------
CUSTOMERS
      1000          5 17-DEC-26          YES

ORDERS
    200000       1000 17-DEC-26          NO


2 rows selected.
```

CUSTOMERS는 이미 `STALE_STATS=YES`입니다. 앞 실습([5-5 읽기 일관성](../part5-objects/05-read-consistency)과 그 복구)에서 1,000행 중 수백 행의 등급을 바꿨기 때문에 10%를 넘었습니다. ORDERS는 아직 `NO`입니다.

### 2단계. 데이터를 50% 늘리고 낡음 확인하기

확인할 것: 대량 INSERT 뒤 변경 건수가 기록되고 `STALE_STATS`가 바뀌는지.

```sql
insert into shop.orders
  select order_id+300000, cust_id, order_dt, amount, status
    from shop.orders where order_id <= 100000;
commit;
exec dbms_stats.flush_database_monitoring_info
select table_name, num_rows, last_analyzed, stale_stats
  from dba_tab_statistics where owner = 'SHOP' and table_name = 'ORDERS';
select inserts, updates, deletes
  from dba_tab_modifications where table_owner = 'SHOP' and table_name = 'ORDERS';
```

```text
100000 rows created.

Commit complete.

PL/SQL procedure successfully completed.

TABLE_NAME
--------------------------------------------------------------------------------------------------------------------------------
  NUM_ROWS LAST_ANALYZED      STALE_S
---------- ------------------ -------
ORDERS
    200000 17-DEC-26          YES


1 row selected.


   INSERTS    UPDATES    DELETES
---------- ---------- ----------
    100001       1000          2

1 row selected.
```

- 실제 행은 30만 개인데 통계의 `NUM_ROWS`는 여전히 **200000**입니다. 옵티마이저는 아직 20만 행이라고 믿습니다.
- 변경 건수(INSERT 100,001건)가 20만의 10%를 넘었으므로 `STALE_STATS`가 `YES`로 바뀌었습니다.
- UPDATE 1,000건 · DELETE 2건은 앞 실습([1-4 SQL 처리 과정](../part1-architecture/04-sql-commit-flow) 등)에서 쌓인 변경이 함께 집계된 것입니다. 이 값은 마지막 통계 수집 이후의 누적입니다.

### 3단계. 통계 다시 모으기

확인할 것: 수집 후 `NUM_ROWS`와 `STALE_STATS`.

```sql
exec dbms_stats.gather_table_stats('SHOP','ORDERS', cascade=>true)
select table_name, num_rows, last_analyzed, stale_stats
  from dba_tab_statistics where owner = 'SHOP' and table_name = 'ORDERS';
```

```text
PL/SQL procedure successfully completed.

TABLE_NAME
--------------------------------------------------------------------------------------------------------------------------------
  NUM_ROWS LAST_ANALYZED      STALE_S
---------- ------------------ -------
ORDERS
    300000 17-DEC-26          NO


1 row selected.
```

`cascade=>true`는 그 테이블의 인덱스 통계도 함께 모으라는 뜻입니다. 이제 통계가 실제(30만 행)와 맞고 `STALE_STATS`는 `NO`로 돌아왔습니다. 수집하면 `DBA_TAB_MODIFICATIONS`의 누적값도 비워집니다.

### 4단계. 열 통계와 히스토그램 보기

확인할 것: 열마다 고유값 수와 히스토그램 여부.

```sql
col column_name for a10
col histogram for a16
select column_name, num_distinct, num_nulls, histogram
  from dba_tab_col_statistics where owner = 'SHOP' and table_name = 'ORDERS';
```

```text
COLUMN_NAM NUM_DISTINCT  NUM_NULLS HISTOGRAM
---------- ------------ ---------- ----------------
STATUS                2          0 NONE
ORDER_DT            700          0 NONE
AMOUNT           100824          0 NONE
CUST_ID            1000          0 NONE
ORDER_ID         300000          0 NONE

5 rows selected.
```

`STATUS`는 값이 2가지('DONE' 90%, 'CANCEL' 10%)로 치우쳐 있는데도 히스토그램이 `NONE`입니다. 기본 수집 방식(`METHOD_OPT => 'FOR ALL COLUMNS SIZE AUTO'`)은 **WHERE 절에 실제로 쓰인 열** 중 분포가 치우친 열에만 히스토그램을 만듭니다. 이 테이블은 `STATUS`로 검색한 적이 없어 만들지 않은 것입니다. 쓰임새가 쌓인 뒤 다시 수집하면 생길 수 있습니다.

### 5단계. 수집 기준값 확인하기

확인할 것: 낡음 기준(%)과 표본 크기 설정.

```sql
select dbms_stats.get_prefs('STALE_PERCENT','SHOP','ORDERS') stale_pct,
       dbms_stats.get_prefs('ESTIMATE_PERCENT') est
  from dual;
```

```text
STALE_PCT
----------------------------------------------------------------------------------------------------------------------------------
EST
----------------------------------------------------------------------------------------------------------------------------------
10
DBMS_STATS.AUTO_SAMPLE_SIZE


1 row selected.
```

- `STALE_PERCENT` 10 → 10% 규칙입니다. 큰 테이블은 `DBMS_STATS.SET_TABLE_PREFS`로 테이블마다 다르게 줄 수 있습니다.
- `ESTIMATE_PERCENT`가 `AUTO_SAMPLE_SIZE` → 표본 비율을 오라클이 정합니다. 정확도와 속도가 모두 좋아 기본값을 그대로 쓰는 것이 권장됩니다.

### 6단계. 자동 통계 수집 작업 확인하기

확인할 것: 자동 수집이 켜져 있는지, 언제 도는지.

```sql
col client_name for a32
select client_name, status from dba_autotask_client;
col window_name for a18
col repeat_interval for a60
select window_name, enabled, repeat_interval
  from dba_scheduler_windows
 where window_name like '%DAY_WINDOW' and rownum <= 2;
```

```text
CLIENT_NAME                      STATUS
-------------------------------- --------
auto optimizer stats collection  ENABLED
auto space advisor               ENABLED
sql tuning advisor               ENABLED

3 rows selected.


WINDOW_NAME        ENABL REPEAT_INTERVAL
------------------ ----- ------------------------------------------------------------
MONDAY_WINDOW      TRUE  freq=daily;byday=MON;byhour=22;byminute=0; bysecond=0
TUESDAY_WINDOW     TRUE  freq=daily;byday=TUE;byhour=22;byminute=0; bysecond=0

2 rows selected.
```

`auto optimizer stats collection`이 `ENABLED`이므로, 평일 밤 22시에 열리는 **유지보수 창**(maintenance window)에서 낡은 통계를 자동으로 모읍니다. 이 시각은 컨테이너의 시간대 기준입니다. 운영 DB에서는 이 창이 야간 배치와 겹치지 않는지 확인합니다.

::: warning 라이선스
목록의 `sql tuning advisor`(자동 SQL 튜닝)는 **Tuning Pack** 라이선스가 필요한 기능입니다. 라이선스가 없는 운영 DB에서는 끄는 것이 일반적이며, 판단은 담당 부서 · 라이선스 계약으로 확인합니다. `auto optimizer stats collection`은 별도 팩이 필요 없는 기본 기능입니다.
:::

### 7단계. 통계 잠그기와 ORA-20005

확인할 것: 잠긴 테이블은 수집이 거부되는지.

```sql
exec dbms_stats.lock_table_stats('SHOP','CUSTOMERS')
exec dbms_stats.gather_table_stats('SHOP','CUSTOMERS')
exec dbms_stats.unlock_table_stats('SHOP','CUSTOMERS')
```

```text
PL/SQL procedure successfully completed.

BEGIN dbms_stats.gather_table_stats('SHOP','CUSTOMERS'); END;

*
ERROR at line 1:
ORA-20005: object statistics are locked (stattype = ALL)
ORA-06512: at "SYS.DBMS_STATS", line 46128
ORA-06512: at "SYS.DBMS_STATS", line 45502
ORA-06512: at "SYS.DBMS_STATS", line 9352
ORA-06512: at "SYS.DBMS_STATS", line 10758
ORA-06512: at "SYS.DBMS_STATS", line 44642
ORA-06512: at "SYS.DBMS_STATS", line 45650
ORA-06512: at "SYS.DBMS_STATS", line 46109
ORA-06512: at line 1



PL/SQL procedure successfully completed.
```

- 잠근 뒤 수집하면 **ORA-20005**로 거부됩니다. `ORA-06512`는 "어느 줄에서 났는지"를 알려 주는 위치 정보일 뿐 별도 오류가 아닙니다.
- 통계를 잠그는 이유: 하루 동안 0행 → 100만 행 → 0행을 오가는 작업 테이블처럼, **어느 시점에 모아도 대표성이 없는 테이블**은 좋은 통계를 한 번 넣고 잠가 둡니다. 자동 수집 작업도 잠긴 테이블은 건너뜁니다.
- 잠긴 상태에서 꼭 모아야 하면 `force=>true`를 붙입니다. 잠긴 테이블 목록은 `DBA_TAB_STATISTICS.STATTYPE_LOCKED`로 찾습니다.

마지막으로 실습에서 넣은 10만 행을 지우고 통계를 다시 모아 원래대로 돌렸습니다.

```sql
delete from shop.orders where order_id > 300000;
commit;
exec dbms_stats.gather_table_stats('SHOP','ORDERS', cascade=>true)
```

### 통계를 바꾸기 전 대비: 이력과 되돌리기

통계를 새로 모으면 실행 계획이 바뀌고, 드물게 더 나빠집니다. 오라클은 통계를 덮어쓸 때 이전 통계를 **통계 이력**으로 보관하므로 되돌릴 수 있습니다. 아래는 예시입니다(이 레슨에서 실행하지 않음).

```sql
-- 통계 이력 보관 기간(일)
select dbms_stats.get_stats_history_retention from dual;

-- 1시간 전 통계로 되돌리기
exec dbms_stats.restore_table_stats('SHOP','ORDERS', systimestamp - interval '1' hour)

-- 중요한 테이블은 수집 전에 통계 테이블로 따로 내보내 두기
exec dbms_stats.create_stat_table('SHOP','STATS_BAK')
exec dbms_stats.export_table_stats('SHOP','ORDERS', stattab=>'STATS_BAK')
```

::: info 19c에서는
`DBMS_STATS`의 프로시저 이름과 동작, 10% 규칙, 유지보수 창 구성은 19c에서도 같습니다. 오래된 자료에 나오는 `ANALYZE TABLE ... COMPUTE STATISTICS`는 옵티마이저 통계 수집용으로는 권장되지 않습니다. 통계는 항상 `DBMS_STATS`로 모읍니다.
:::

## 자주 하는 오해

- **많이 하는 생각:** "통계는 많이, 자주 모을수록 좋다."
  **실제로는:** 통계가 바뀔 때마다 실행 계획이 바뀔 위험이 생기고, 수집 자체도 자원을 씁니다. 기본 자동 수집(낡은 테이블만 야간에)에 맡기고, 대량 적재 직후처럼 필요한 때에만 수동으로 모읍니다.
- **많이 하는 생각:** "데이터를 넣으면 통계도 바로 바뀐다."
  **실제로는:** 2단계처럼 30만 행이 되어도 `NUM_ROWS`는 수집하기 전까지 20만 그대로입니다. 통계는 수집해야 바뀝니다.
- **많이 하는 생각:** "`STALE_STATS`가 NO면 통계가 정확하다."
  **실제로는:** 변경이 10% 미만이라는 뜻일 뿐입니다. 아주 큰 테이블은 9%의 변경도 수백만 행일 수 있습니다. 또 `DBA_TAB_MODIFICATIONS`는 주기적으로만 반영되므로 `FLUSH_DATABASE_MONITORING_INFO` 전에는 늦게 보일 수 있습니다.
- **많이 하는 생각:** "ORA-20005가 나면 DBMS_STATS가 고장 난 것이다."
  **실제로는:** 누군가 의도적으로 통계를 잠근 것입니다. 왜 잠갔는지 확인하지 않고 풀면 그 테이블의 계획이 흔들릴 수 있습니다.

## 직접 해 보기

### 문제 1. 낡은 통계 찾기 ⭐

SHOP 스키마에서 `STALE_STATS`가 `YES`인 테이블과 마지막 수집일을 찾으세요.

::: details 정답 보기
```sql
exec dbms_stats.flush_database_monitoring_info
select table_name, num_rows, last_analyzed, stale_stats
  from dba_tab_statistics
 where owner = 'SHOP' and stale_stats = 'YES';
```
FLUSH를 먼저 해야 최근 변경이 반영됩니다. 통계가 한 번도 없는 테이블은 `STALE_STATS`가 비어 있으므로 `last_analyzed is null`로 따로 찾습니다.
:::

### 문제 2. 스키마 전체 수집 ⭐

SHOP 스키마의 모든 테이블 통계를 한 번에 모으는 명령을 쓰세요.

::: details 정답 보기
```sql
exec dbms_stats.gather_schema_stats('SHOP')
```
낡은 것만 모으려면 `options=>'GATHER STALE'`을 붙입니다. 업무 시간에 큰 스키마를 통째로 모으면 부하와 계획 변경이 한꺼번에 생기므로 야간에 합니다.
:::

### 문제 3. 테이블별 낡음 기준 바꾸기 ⭐⭐

ORDERS는 아주 큰 테이블이라 5%만 바뀌어도 낡은 것으로 보고 싶습니다. 설정하고 확인하는 SQL을 쓰세요.

::: details 정답 보기
```sql
exec dbms_stats.set_table_prefs('SHOP','ORDERS','STALE_PERCENT','5')
select dbms_stats.get_prefs('STALE_PERCENT','SHOP','ORDERS') from dual;
```
되돌리려면 `dbms_stats.delete_table_prefs('SHOP','ORDERS','STALE_PERCENT')`로 테이블 설정을 지워 전체 기본값을 따르게 합니다.
:::

### 문제 4. 히스토그램 만들기 ⭐⭐

ORDERS의 `STATUS` 열에 히스토그램을 직접 만들고 확인하세요.

::: details 정답 보기
```sql
exec dbms_stats.gather_table_stats('SHOP','ORDERS', method_opt=>'FOR COLUMNS STATUS SIZE 254')
select column_name, num_distinct, histogram
  from dba_tab_col_statistics
 where owner = 'SHOP' and table_name = 'ORDERS' and column_name = 'STATUS';
```
고유값이 2개뿐이므로 `FREQUENCY` 히스토그램이 생길 것입니다(값마다 행 수를 정확히 기록하는 형태). 지정하지 않은 열의 기존 통계는 그대로 유지됩니다.
:::

### 문제 5. 잠긴 통계 처리 절차 ⭐⭐⭐

새벽 배치가 `ORA-20005`로 실패했다는 보고를 받았습니다. 확인 → 판단 → 조치 순서를 SQL과 함께 정리하세요.

::: details 정답 보기
1. 어떤 객체가 잠겼는지 확인합니다.
   ```sql
   select owner, table_name, stattype_locked, last_analyzed
     from dba_tab_statistics where stattype_locked is not null;
   ```
2. 누가 · 왜 잠갔는지 확인합니다(변경 이력 · 담당자). 작업 테이블이라 일부러 잠근 경우가 많습니다.
3. 잠금이 의도된 것이면 배치에서 그 테이블을 빼거나, 꼭 필요할 때만 `force=>true`로 모읍니다.
   ```sql
   exec dbms_stats.gather_table_stats('SHOP','CUSTOMERS', force=>true)
   ```
4. 잠금이 실수였다면 `unlock_table_stats`로 풀고 다시 모읍니다.
5. 재발 방지: 잠근 테이블 목록과 이유를 문서로 남기고, 배치는 `GATHER_SCHEMA_STATS`처럼 잠긴 테이블을 건너뛰는 방식으로 바꿉니다.
:::

## 확인 퀴즈

1. 옵티마이저는 통계로 무엇을 예측해서 실행 계획을 고르나요?
2. `STALE_STATS`가 `YES`가 되는 기본 기준은 무엇인가요?
3. `DBA_TAB_MODIFICATIONS`의 값을 지금 바로 반영하려면 무엇을 실행하나요?
4. 통계가 잠긴 테이블에 `GATHER_TABLE_STATS`를 실행하면 어떤 오류가 나나요?
5. 자동 통계 수집 작업은 언제 도나요? 확인하는 뷰는 무엇인가요?

::: details 정답 보기
1. 각 단계에서 나올 행 수(카디널리티)를 예측하고, 그것으로 방법별 비용을 계산합니다.
2. 마지막 수집 이후 변경 건수가 행 수의 10%(`STALE_PERCENT` 기본값)를 넘을 때입니다.
3. `exec dbms_stats.flush_database_monitoring_info`입니다.
4. `ORA-20005: object statistics are locked`입니다.
5. 유지보수 창(이 실습 DB는 평일 22시)에서 돕니다. `DBA_AUTOTASK_CLIENT`와 `DBA_SCHEDULER_WINDOWS`로 확인합니다.
:::

## 정리

- 옵티마이저는 통계로 예상 행 수를 계산해 실행 계획을 고르므로, 통계가 낡으면 계획이 틀어질 수 있습니다.
- 변경 건수가 10%를 넘으면 `STALE_STATS=YES`가 되고, 자동 수집 작업이 유지보수 창에 모읍니다.
- 수동 수집은 `DBMS_STATS.GATHER_TABLE_STATS`(인덱스까지 `cascade=>true`)로 합니다.
- 대표성이 없는 작업 테이블은 통계를 잠그고, 잠긴 테이블은 ORA-20005로 수집이 거부됩니다.
- 통계를 바꾸기 전에는 통계 이력 · 내보내기로 되돌릴 방법을 준비합니다.

## 다음 단계

지금까지는 "지금 이 순간"과 "지금 통계"를 봤습니다. 어제 밤 2시에 무슨 일이 있었는지 알려면 성능 기록이 시간대별로 쌓여 있어야 합니다. [AWR · ASH · ADDM과 Statspack](./03-awr-statspack)으로 넘어갑니다.
