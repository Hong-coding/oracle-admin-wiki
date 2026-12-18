---
title: '파티션 테이블 기초'
---

# 파티션 테이블 기초

<LessonMeta level="중급" :minutes="40" prev="HWM이 DELETE로 내려가지 않는 이유와 SHRINK · TRUNCATE로 공간을 회수하는 방법을 배웠습니다." />

## 이번에 배울 것

- 파티션이 무엇이고 어떤 문제를 푸는지
- 범위(RANGE) · 리스트(LIST) · 해시(HASH) 파티션과 interval 파티션
- interval 파티션이 새 달의 파티션을 자동으로 만드는 모습
- 실행 계획의 Pstart · Pstop으로 **파티션 프루닝**(필요한 파티션만 읽기) 확인하기
- 오래된 파티션을 통째로 지우는 관리 방법
- 로컬 인덱스와 글로벌 인덱스의 차이
- 파티셔닝의 라이선스 주의점

## 먼저 알아 둘 것

- 전체 스캔은 세그먼트의 HWM까지 모든 블록을 읽습니다([앞 레슨](./02-hwm-shrink)). 파티션은 "읽을 세그먼트 자체를 줄이는" 방법입니다.
- **실행 계획**은 옵티마이저가 SQL을 어떤 순서 · 방법으로 실행할지 정한 계획입니다. `EXPLAIN PLAN FOR`로 만들고 `DBMS_XPLAN.DISPLAY`로 봅니다. 자세한 해석은 Part 8에서 다룹니다.
- `NUMTOYMINTERVAL(1,'MONTH')`는 "1개월"이라는 기간 값을 만드는 함수입니다.

::: warning 라이선스
파티셔닝(Oracle Partitioning)은 Enterprise Edition에서 **별도 유료 옵션**으로 알려져 있습니다. 이 실습은 Oracle AI Database 26ai **Free** 에디션 컨테이너에서 실행했고, 실행이 됐다는 사실이 운영 환경에서 써도 된다는 뜻은 아닙니다. 운영 DB에서 파티션 테이블을 만들기 전에 **담당 부서와 라이선스 계약을 반드시 확인**합니다. 이 위키는 라이선스 판단을 확정하지 않습니다.
:::

## 비유로 이해하기

1년 치 영수증을 상자 하나에 모두 넣어 두었다고 해 봅니다. "2월 영수증 합계"를 구하려면 상자를 다 뒤져야 합니다. 대신 **달마다 서랍을 하나씩** 두고 영수증을 날짜에 맞는 서랍에 넣으면, 2월 합계는 2월 서랍만 열면 됩니다(프루닝). 1년 지난 영수증은 그 달 서랍을 통째로 비우면 끝입니다(DROP PARTITION). 새 달이 시작되면 서랍이 저절로 하나 더 생기는 책상이 interval 파티션입니다.

## 개념 설명

### 테이블 하나, 세그먼트 여러 개

```mermaid
flowchart TD
  tbl["테이블 SHOP.SALES<br/>논리적으로는 하나"] --> p1["파티션 P_INIT<br/>2026-01-01 미만"]
  tbl --> p2["파티션 1월"]
  tbl --> p3["파티션 2월"]
  tbl --> p4["파티션 3월"]
  q["WHERE sale_dt가 2월"] -->|"프루닝"| p3
```

파티션 테이블은 SQL에서는 테이블 하나로 보이지만, 저장은 **파티션마다 따로 세그먼트**를 가집니다. 어느 행이 어느 파티션에 들어갈지는 **파티션 키**(여기서는 `sale_dt`) 값으로 정해집니다. WHERE 절에 파티션 키 조건이 있으면 옵티마이저는 해당 파티션만 읽습니다. 이것이 **파티션 프루닝**(partition pruning, 가지치기)입니다.

### 파티션 방식

| 방식 | 나누는 기준 | 잘 맞는 데이터 | 예 |
|---|---|---|---|
| RANGE | 값의 범위(`VALUES LESS THAN`) | 날짜 · 일련번호처럼 순서가 있는 값 | 주문일 기준 월별 |
| INTERVAL | RANGE + 범위를 넘는 값이 들어오면 파티션 자동 생성 | 계속 쌓이는 이력 데이터 | 매월 자동으로 새 파티션 |
| LIST | 값 목록(`VALUES ('A','B')`) | 지역 · 상태 코드처럼 값이 정해진 열 | 지점 코드별 |
| HASH | 해시 함수로 고르게 분산 | 범위가 의미 없고 고르게 나누고 싶은 키 | 고객 번호를 8개로 분산 |
| 복합(Composite) | 위 방식 두 개를 겹침 | 큰 이력 테이블 | 월별 RANGE + 고객 HASH |

수료 과정에서는 "날짜 이력은 RANGE/INTERVAL, 코드 값은 LIST, 고른 분산은 HASH"로 기억하면 충분합니다.

### 로컬 인덱스와 글로벌 인덱스

| 구분 | 로컬(LOCAL) 인덱스 | 글로벌(GLOBAL) 인덱스 |
|---|---|---|
| 나뉘는 방식 | 테이블 파티션과 똑같이 나뉨(파티션 하나당 인덱스 파티션 하나) | 테이블과 상관없이 하나 또는 따로 나뉨 |
| 파티션 DROP · TRUNCATE 때 | 해당 인덱스 파티션만 함께 사라짐, 나머지는 영향 없음 | 전체 인덱스가 UNUSABLE이 될 수 있어 `UPDATE GLOBAL INDEXES` 같은 옵션이 필요 |
| 잘 맞는 경우 | 파티션 키 조건이 있는 조회, 파티션 단위 관리 | 파티션 키가 아닌 열로 고유성을 보장하거나 조회할 때 |

로컬 인덱스는 `create index ... on shop.sales(sale_dt) local;`처럼 `LOCAL`을 붙여 만듭니다. 이 레슨의 실습에서는 인덱스를 만들지 않았으므로 출력은 없습니다. 글로벌 인덱스 유지 방식은 버전마다 개선(비동기 정리 등)이 있었던 것으로 알려져 있으니, 운영에서는 해당 버전 문서를 확인합니다.

## 실습

출력은 2026-12-17 실습 컨테이너(26ai Free 23.26.4)에서 실행한 결과이며, SID · SERIAL# · 파티션 이름(SYS_Pnnn) · 블록 수는 실행마다 다를 수 있습니다. 모든 SQL은 SYSDBA로 접속해 `alter session set container=FREEPDB1;`을 먼저 실행한 뒤 돌렸습니다. 실습용 테이블 `SHOP.SALES`를 새로 만들고 마지막에 지웁니다.

### 1단계. interval 파티션 테이블 만들기

확인할 것: 처음에는 파티션 `P_INIT`(2026-01-01 미만) 하나만 정의한다.

```sql
create table shop.sales (sale_id number, sale_dt date, amount number)
partition by range (sale_dt)
interval (numtoyminterval(1,'MONTH'))
(partition p_init values less than (date '2026-01-01'));
```

```text
Table created.
```

### 2단계. 넉 달 치 데이터 넣기

확인할 것: 2025-12-01부터 120일(2026-03-30까지) 동안 하루 100행씩 12,000행을 넣는다.

```sql
insert into shop.sales
select level, date '2025-12-01'+mod(level,120), level from dual connect by level<=12000;
commit;
exec dbms_stats.gather_table_stats('SHOP','SALES')
```

```text
12000 rows created.


Commit complete.


PL/SQL procedure successfully completed.
```

### 3단계. 자동으로 생긴 파티션 확인

확인할 것: 1월 · 2월 · 3월 파티션이 `SYS_Pnnn` 이름으로 자동 생성됐다.

```sql
col partition_name for a12
col high_value for a50
select partition_name, high_value, num_rows
from dba_tab_partitions
where table_owner='SHOP' and table_name='SALES'
order by partition_position;
```

```text
PARTITION_NA HIGH_VALUE                                           NUM_ROWS
------------ -------------------------------------------------- ----------
P_INIT       TO_DATE(' 2026-01-01 00:00:00', 'SYYYY-MM-DD HH24:       3100
             MI:SS', 'NLS_CALENDAR=GREGORIA

SYS_P596     TO_DATE(' 2026-02-01 00:00:00', 'SYYYY-MM-DD HH24:       3100
             MI:SS', 'NLS_CALENDAR=GREGORIA

SYS_P597     TO_DATE(' 2026-03-01 00:00:00', 'SYYYY-MM-DD HH24:       2800
             MI:SS', 'NLS_CALENDAR=GREGORIA

SYS_P598     TO_DATE(' 2026-04-01 00:00:00', 'SYYYY-MM-DD HH24:       3000
             MI:SS', 'NLS_CALENDAR=GREGORIA


4 rows selected.
```

HIGH_VALUE는 LONG 형식이라 SQL*Plus가 열 너비(50자)에서 접어 출력했고 뒷부분이 잘렸습니다. 읽어야 할 것은 앞쪽 날짜입니다.

- `P_INIT`: 2025년 12월(31일 × 100 = 3,100행)
- `SYS_P596`: 2026년 1월(3,100행), `SYS_P597`: 2월(28일 × 100 = 2,800행), `SYS_P598`: 3월(30일 × 100 = 3,000행)

INSERT가 범위를 넘는 날짜를 만나는 순간 DB가 그 달의 파티션을 만들었습니다. 이름의 숫자(596 등)는 실행할 때마다 다릅니다. 운영에서는 `ALTER TABLE ... RENAME PARTITION`으로 `P_202601`처럼 알아보기 쉬운 이름을 붙이기도 합니다.

### 4단계. 파티션 프루닝 확인

확인할 것: 2월 조건 조회는 세 번째 파티션 하나만 읽는다.

```sql
explain plan for
select sum(amount) from shop.sales
where sale_dt >= date '2026-02-01' and sale_dt < date '2026-03-01';
select * from table(dbms_xplan.display(format=>'BASIC +PARTITION'));
```

```text
Explained.


PLAN_TABLE_OUTPUT
----------------------------------------------------------------------------------------------------------------------------------
Plan hash value: 642363238

---------------------------------------------------------
| Id  | Operation               | Name  | Pstart| Pstop |
---------------------------------------------------------
|   0 | SELECT STATEMENT        |       |       |       |
|   1 |  SORT AGGREGATE         |       |       |       |
|   2 |   PARTITION RANGE SINGLE|       |     3 |     3 |
|   3 |    TABLE ACCESS FULL    | SALES |     3 |     3 |
---------------------------------------------------------

10 rows selected.
```

- `PARTITION RANGE SINGLE`: 범위 파티션 중 **하나만** 읽습니다.
- `Pstart = 3`, `Pstop = 3`: 세 번째 파티션(위치 순서, 여기서는 2월 `SYS_P597`)에서 시작해 세 번째에서 끝납니다.
- `TABLE ACCESS FULL`이지만 테이블 전체가 아니라 **그 파티션 전체**를 읽습니다. 12,000행 중 2,800행이 든 세그먼트만 읽는 셈입니다.

WHERE 절에 파티션 키가 없거나 `to_char(sale_dt,'MM') = '02'`처럼 키를 함수로 감싸면 프루닝이 안 되어 `PARTITION RANGE ALL`이 나오는 것으로 알려져 있습니다(이 실습에서는 실행하지 않았습니다).

### 5단계. 오래된 파티션 통째로 지우기

확인할 것: 2025년 12월 데이터(3,100행)가 파티션 DROP 한 번에 사라진다.

::: danger 파티션 DROP은 DELETE가 아닙니다
`DROP PARTITION`은 DDL이라 롤백이 안 되고 그 파티션의 데이터가 즉시 사라집니다. 실행 전 범위 확인(`select count(*) from shop.sales partition (p_init);`), 필요하면 백업(Data Pump로 해당 파티션 내보내기 또는 `create table ... as select * from shop.sales partition (p_init)`), 실행 뒤 행 수 확인 순서를 지킵니다. 글로벌 인덱스가 있으면 `UPDATE GLOBAL INDEXES`를 함께 검토합니다. 되돌리는 방법은 백업에서 다시 넣는 것입니다.
:::

```sql
alter table shop.sales drop partition p_init;
select count(*) from shop.sales;
```

```text
Table altered.


  COUNT(*)
----------
      8900

1 row selected.
```

12,000 − 3,100 = **8,900**행. 같은 일을 DELETE로 하면 3,100행 각각의 UNDO · 리두를 만들고 HWM도 그대로 남지만, DROP PARTITION은 세그먼트 하나를 떼어 내므로 빠르고 공간도 바로 돌아갑니다.

interval 테이블의 맨 첫 RANGE 파티션(P_INIT)을 지우는 것이 26ai에서는 성공했습니다. 옛 버전(11g)에서는 마지막 RANGE 파티션을 지울 수 없었던 것으로 알려져 있으니, 19c에서 같은 작업을 할 때는 공식 문서에서 확인하세요.

### 6단계. 정리

```sql
drop table shop.sales purge;
```

```text
Table dropped.
```

## 자주 하는 오해

- **많이 하는 생각:** "파티션을 나누면 모든 SQL이 빨라진다."
  **실제로는:** WHERE 절에 파티션 키 조건이 있어야 프루닝이 일어납니다. 파티션 키와 상관없는 조건으로 조회하면 모든 파티션을 읽어 오히려 느려질 수도 있습니다.
- **많이 하는 생각:** "Free나 개발 서버에서 됐으니 운영에서도 써도 된다."
  **실제로는:** 파티셔닝은 에디션과 옵션 라이선스에 따라 쓸 수 있는지가 달라지는 기능으로 알려져 있습니다. 운영 적용 전에 담당 부서 확인이 필요합니다.
- **많이 하는 생각:** "interval 파티션은 미리 다음 달 파티션을 만들어 둔다."
  **실제로는:** 그 범위의 행이 처음 들어오는 순간에 만들어집니다. 실습에서도 INSERT 한 번으로 세 파티션이 생겼습니다.
- **많이 하는 생각:** "Pstart · Pstop 숫자는 파티션 이름의 번호다."
  **실제로는:** 파티션의 **위치 순서**(PARTITION_POSITION)입니다. 실습의 3은 `SYS_P597`의 3이 아니라 세 번째 파티션이라는 뜻입니다.

## 직접 해 보기

### 문제 1. 방식 고르기 ⭐

다음 테이블에 어울리는 파티션 방식을 고릅니다. (1) 10년 치 접속 로그, (2) 전국 17개 시도 코드별 매출, (3) 고객 번호로만 조회하는 대용량 고객 테이블

::: details 정답 보기
(1) RANGE 또는 INTERVAL(날짜), (2) LIST(시도 코드), (3) HASH(고객 번호)
:::

### 문제 2. 파티션 목록 보기 ⭐

내 DB에서 파티션 테이블과 파티션 개수를 보는 쿼리를 씁니다.

::: details 정답 보기
```sql
select owner, table_name, partitioning_type, interval, partition_count
from dba_part_tables
where owner not in ('SYS','SYSTEM')
order by owner, table_name;
```
:::

### 문제 3. 프루닝이 깨지는 조건 ⭐⭐

실습 테이블을 다시 만든 뒤, 아래 두 SQL의 실행 계획에서 Pstart · Pstop을 비교합니다(실습 DB에서만, 끝나면 테이블을 지웁니다).

```sql
explain plan for select sum(amount) from shop.sales where to_char(sale_dt,'YYYYMM') = '202602';
select * from table(dbms_xplan.display(format=>'BASIC +PARTITION'));
```

::: details 정답 보기
파티션 키를 함수로 감싸면 옵티마이저가 범위를 알 수 없어 `PARTITION RANGE ALL`(Pstart 1, Pstop은 마지막 또는 `1048575` 같은 큰 값)이 나오는 것이 일반적입니다. 조건을 `sale_dt >= date '2026-02-01' and sale_dt < date '2026-03-01'`처럼 키 그대로 비교하도록 바꾸면 SINGLE이 됩니다. 출력은 직접 확인합니다.
:::

### 문제 4. 보관 주기 설계 ⭐⭐⭐

주문 이력을 "최근 24개월만 보관"하려고 합니다. 매월 1일 배치로 할 일을 순서대로 적습니다.

::: details 정답 보기
1. 지울 파티션 찾기: `DBA_TAB_PARTITIONS`에서 HIGH_VALUE가 24개월 이전인 파티션 확인(HIGH_VALUE는 LONG이라 PL/SQL로 비교하거나 파티션 이름 규칙을 둡니다)
2. 범위 확인: 그 파티션의 행 수 조회
3. 백업: 필요하면 Data Pump로 해당 파티션만 내보내기
4. 실행: `alter table ... drop partition ... update global indexes;`
5. 확인: 파티션 목록 · 인덱스 상태(UNUSABLE 여부) · 행 수
6. 이 배치는 `DBMS_SCHEDULER`로 자동화할 수 있습니다(Part 8).
:::

## 확인 퀴즈

1. 파티션 프루닝이란 무엇이고, 실행 계획의 어느 항목으로 확인하나요?
2. interval 파티션과 일반 RANGE 파티션의 차이는?
3. 실습에서 `PARTITION RANGE SINGLE`, `Pstart = Pstop = 3`은 무엇을 뜻하나요?
4. 오래된 데이터를 지울 때 DELETE 대신 DROP PARTITION을 쓰면 좋은 점 두 가지는?
5. 로컬 인덱스와 글로벌 인덱스 중, 파티션을 DROP해도 나머지 인덱스에 영향이 없는 쪽은?

::: details 정답 보기
1. WHERE 조건에 맞는 파티션만 읽는 것입니다. `DBMS_XPLAN`의 Operation(`PARTITION RANGE SINGLE` · `ITERATOR` · `ALL`)과 Pstart · Pstop으로 확인합니다.
2. RANGE는 정의한 범위를 넘는 값이 들어오면 오류가 나지만(MAXVALUE 파티션이 없을 때), interval은 그 범위의 파티션을 자동으로 만듭니다.
3. 범위 파티션 중 하나만, 위치 순서 세 번째 파티션만 읽는다는 뜻입니다.
4. UNDO · 리두를 거의 만들지 않아 빠르고, 세그먼트를 통째로 떼어 내므로 HWM 문제 없이 공간이 바로 돌아옵니다.
5. 로컬 인덱스입니다.
:::

## 정리

- 파티션 테이블은 SQL에서는 하나지만 파티션마다 세그먼트를 따로 가집니다.
- RANGE · INTERVAL은 날짜 이력, LIST는 코드 값, HASH는 고른 분산에 씁니다.
- interval 파티션은 새 범위의 행이 들어오면 `SYS_Pnnn` 파티션을 자동으로 만듭니다.
- 파티션 키 조건이 있으면 프루닝이 일어나 실행 계획에 `PARTITION RANGE SINGLE`, 같은 Pstart · Pstop이 보입니다.
- 오래된 데이터는 DROP PARTITION으로 빠르게 지우되, 롤백이 안 되므로 범위 확인 · 백업이 먼저입니다.
- 파티셔닝은 라이선스 확인이 필요한 기능입니다.

## 다음 단계

지금까지는 혼자서 객체를 다뤘습니다. 이제 여러 세션이 같은 행을 동시에 바꾸려 할 때 생기는 일을 봅니다. [잠금 대기와 데드락 해결](./04-locks)로 넘어갑니다.
