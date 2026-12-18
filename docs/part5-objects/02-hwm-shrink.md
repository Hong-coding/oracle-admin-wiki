---
title: 'HWM과 세그먼트 공간 회수'
---

# HWM과 세그먼트 공간 회수

<LessonMeta level="중급" :minutes="40" prev="제약 조건 상태와 MOVE 뒤 인덱스 UNUSABLE · REBUILD를 배웠습니다." />

## 이번에 배울 것

- HWM(High Water Mark)이 무엇이고 왜 DELETE로는 내려가지 않는지
- 전체 스캔(full table scan)이 HWM까지 읽는다는 것을 consistent gets 숫자로 확인하기
- `ALTER TABLE ... SHRINK SPACE`로 공간 회수하기와 그 조건(ROW MOVEMENT · ASSM)
- TRUNCATE가 HWM을 바로 내리는 원리와 위험
- DELETE · TRUNCATE · SHRINK · MOVE 비교와 상황별 선택

## 먼저 알아 둘 것

- **세그먼트**는 테이블 · 인덱스처럼 공간을 차지하는 객체이고, **익스텐트**(연속된 블록 묶음) 단위로 늘어납니다. [논리 구조와 물리 구조](../part3-storage/01-logical-physical)에서 배웠습니다.
- **ASSM**(Automatic Segment Space Management, 블록의 빈 정도를 비트맵으로 관리하는 방식)은 테이블스페이스 속성입니다. `DBA_TABLESPACES.SEGMENT_SPACE_MANAGEMENT`가 AUTO이면 ASSM입니다. 실습 테이블스페이스 `OAW_DATA`는 AUTO입니다.
- **consistent gets**는 SQL이 버퍼 캐시에서 읽기 일관성 모드로 읽은 블록 수입니다. SQL이 한 일의 양을 나타내는 가장 쉬운 지표입니다.
- `MOVE`가 인덱스를 UNUSABLE로 만드는 이유는 [앞 레슨](./01-table-constraint-index)에서 봤습니다.

## 비유로 이해하기

물탱크의 **수위 표시선**을 생각해 봅니다. 물(데이터)을 채우면 표시선이 올라갑니다. 그런데 이 물탱크는 물을 빼도(DELETE) 표시선이 내려가지 않습니다. "여기까지 물이 찬 적이 있다"는 기록일 뿐이기 때문입니다.

청소부(full scan)는 물이 얼마나 남았든 **표시선까지 전부** 닦아야 합니다. 물이 바닥에 조금만 남아도 청소 시간은 그대로입니다. 표시선을 내리려면 남은 물을 아래쪽으로 모으고 표시선을 다시 그리거나(SHRINK), 탱크를 통째로 비우거나(TRUNCATE), 새 탱크로 옮겨 담아야(MOVE) 합니다.

## 개념 설명

### HWM은 "사용된 적이 있는 블록"의 경계

```mermaid
flowchart LR
  b1["데이터 있는 블록"] --> b2["비었지만<br/>사용된 적 있는 블록"]
  b2 --> hwm["HWM 경계"]
  hwm --> b3["한 번도 안 쓴 블록"]
  fts["전체 스캔"] -->|"HWM까지 모두 읽음"| hwm
```

**HWM**(High Water Mark, 최고 수위선)은 세그먼트 안에서 "한 번이라도 데이터가 들어갔던 블록"과 "한 번도 쓰이지 않은 블록"의 경계입니다. INSERT로 블록을 쓰면 HWM이 올라가지만, DELETE로 행을 지워도 HWM은 내려가지 않습니다. 지운 자리는 "빈 블록"으로 표시되어 나중 INSERT에 재사용될 뿐입니다.

문제는 **전체 스캔이 HWM 아래 블록을 모두 읽는다**는 점입니다. 행이 거의 없어도, 비어 있는 블록까지 읽어야 그 블록이 비었는지 알 수 있기 때문입니다.

ASSM 테이블스페이스에서는 정확히는 low HWM과 high HWM 두 개가 있고 그 사이에 포맷되지 않은 블록이 섞일 수 있습니다. 수료 과정 수준에서는 "HWM 하나"로 이해해도 충분합니다.

### 공간을 돌려받는 네 가지 방법

| 방법 | HWM | 세그먼트 크기 | 롤백 | 인덱스 | 걸리는 잠금 · 주의 |
|---|---|---|---|---|---|
| `DELETE` | 그대로 | 그대로 | 가능(DML) | 유지 | 행 잠금. UNDO · 리두를 많이 만듦 |
| `TRUNCATE` | 맨 처음으로 | 최초 익스텐트만 남김(기본 DROP STORAGE) | **불가**(DDL, 자동 커밋) | 유지(내용도 비움) | 모든 행이 사라짐 |
| `SHRINK SPACE` | 내려감 | 줄어듦 | 불가(DDL) | 유지(VALID) | ROW MOVEMENT · ASSM 필요. 행 단위로 옮기므로 대부분 온라인 |
| `MOVE` / `MOVE ONLINE` | 새로 만듦 | 다시 씀 | 불가(DDL) | 비온라인은 UNUSABLE | 공간이 두 배 잠시 필요. 다른 테이블스페이스로 옮길 때 |

### SHRINK의 두 단계와 조건

`ALTER TABLE ... SHRINK SPACE`는 내부적으로 두 일을 합니다.

1. **압축(compact):** 뒤쪽 블록의 행을 앞쪽 빈 블록으로 옮깁니다. 행 단위 DML처럼 동작하므로 다른 세션의 DML과 함께 돌 수 있습니다.
2. **HWM 조정 · 공간 반환:** HWM을 내리고 남는 익스텐트를 테이블스페이스에 돌려줍니다. 이 순간 짧게 테이블 잠금이 걸립니다.

`SHRINK SPACE COMPACT`로 1단계만 업무 시간에 해 두고, 2단계(`SHRINK SPACE`)는 한가한 시간에 할 수 있습니다. `CASCADE`를 붙이면 그 테이블의 인덱스도 함께 줄입니다.

조건은 다음과 같습니다.

- 행이 옮겨지면 ROWID가 바뀌므로 **`ENABLE ROW MOVEMENT`** 를 먼저 켜야 합니다. 빠뜨리면 ORA-10636이 나는 것으로 알려져 있습니다(이 실습에서는 오류를 재현하지 않았습니다).
- 세그먼트가 **ASSM(AUTO)** 테이블스페이스에 있어야 합니다.
- 일부 객체(클러스터 테이블, LONG 열이 있는 테이블 등)는 SHRINK할 수 없는 것으로 알려져 있습니다. 공식 문서의 제약 목록을 확인하세요.

::: info 19c에서는
SHRINK SPACE와 ROW MOVEMENT 조건은 10g부터 이어진 기능으로, 19c에서도 같은 문법으로 동작하는 것으로 알려져 있습니다. 이 레슨의 출력은 26ai에서만 실행했습니다.
:::

## 실습

출력은 2026-12-17 실습 컨테이너(26ai Free 23.26.4)에서 실행한 결과이며, SID · SERIAL# · 파티션 이름(SYS_Pnnn) · 블록 수는 실행마다 다를 수 있습니다. 모든 SQL은 SYSDBA로 접속해 `alter session set container=FREEPDB1;`을 먼저 실행한 뒤 돌렸습니다.

실습은 원본 ORDERS를 건드리지 않도록 **복사본 `SHOP.HWM_T`** 를 만들어 진행하고, 마지막에 지웁니다.

### 1단계. 복사본 만들고 크기 보기

확인할 것: 200,000행 복사본이 1,024블록(8MB)을 차지한다.

```sql
create table shop.hwm_t as select * from shop.orders;
select blocks, bytes/1024/1024 mb from dba_segments where owner='SHOP' and segment_name='HWM_T';
```

```text
Table created.


    BLOCKS         MB
---------- ----------
      1024          8

1 row selected.
```

### 2단계. 95% 지우기

확인할 것: 지울 범위. 먼저 SELECT로 몇 행이 지워질지 셉니다(실습 로그에는 없는 단계라 출력은 싣지 않습니다. 예상 값은 190,000입니다).

```sql
select count(*) from shop.hwm_t where order_id > 10000;
```

```sql
delete from shop.hwm_t where order_id>10000;
commit;
```

```text
190000 rows deleted.


Commit complete.
```

### 3단계. 전체 스캔 비용과 크기 다시 보기

확인할 것: 행은 10,000개만 남았지만 읽는 블록 수와 세그먼트 크기는 그대로다.

`set autotrace traceonly statistics`는 결과 행은 숨기고 실행 통계만 보여 주는 SQL*Plus 기능입니다.

```sql
set autotrace traceonly statistics
select count(*) from shop.hwm_t;
set autotrace off
select blocks, bytes/1024/1024 mb from dba_segments where owner='SHOP' and segment_name='HWM_T';
```

```text
1 row selected.


Statistics
----------------------------------------------------------
          1  recursive calls
          0  db block gets
        889  consistent gets
          0  physical reads
          0  redo size
        586  bytes sent via SQL*Net to client
        108  bytes received via SQL*Net from client
          2  SQL*Net roundtrips to/from client
          0  sorts (memory)
          0  sorts (disk)
          1  rows processed


    BLOCKS         MB
---------- ----------
      1024          8

1 row selected.
```

남은 행이 5%뿐인데도 `count(*)` 한 번에 **889블록**을 읽었습니다. HWM 아래 블록을 모두 읽었기 때문입니다. 세그먼트도 여전히 1,024블록입니다.

### 4단계. SHRINK SPACE

확인할 것: 행을 앞으로 모으고 HWM을 내리면 세그먼트가 줄어든다.

```sql
alter table shop.hwm_t enable row movement;
alter table shop.hwm_t shrink space;
select blocks, bytes/1024/1024 mb from dba_segments where owner='SHOP' and segment_name='HWM_T';
```

```text
Table altered.


Table altered.


    BLOCKS         MB
---------- ----------
        48       .375

1 row selected.
```

1,024블록 → **48블록**(약 0.4MB)으로 줄었습니다.

### 5단계. 같은 조회 다시

확인할 것: 같은 `count(*)`의 consistent gets가 크게 준다.

```sql
set autotrace traceonly statistics
select count(*) from shop.hwm_t;
set autotrace off
```

```text
1 row selected.


Statistics
----------------------------------------------------------
          1  recursive calls
          0  db block gets
         45  consistent gets
          8  physical reads
          0  redo size
        586  bytes sent via SQL*Net to client
        108  bytes received via SQL*Net from client
          2  SQL*Net roundtrips to/from client
          0  sorts (memory)
          0  sorts (disk)
          1  rows processed
```

889 → **45** consistent gets. 같은 결과를 약 20분의 1의 일로 얻었습니다. physical reads 8은 SHRINK로 옮겨진 블록 일부를 디스크에서 다시 읽은 것입니다.

| 시점 | 행 수 | BLOCKS | count(*) consistent gets |
|---|---|---|---|
| 복사 직후 | 200,000 | 1,024 | (측정 안 함) |
| DELETE 후 | 10,000 | 1,024 | 889 |
| SHRINK 후 | 10,000 | 48 | 45 |

### 6단계. TRUNCATE

확인할 것: TRUNCATE는 HWM을 맨 처음으로 내리고 최초 익스텐트(8블록)만 남긴다.

::: danger TRUNCATE는 되돌릴 수 없습니다
TRUNCATE는 DDL이라 실행 즉시 자동 커밋되고 ROLLBACK이 안 됩니다. 운영에서는 **범위 확인용 SELECT(`select count(*) from 대상`) → 백업(Data Pump 내보내기나 `create table ... as select`로 복사본) → 실행 → 확인** 순서를 지킵니다. 되돌리는 방법은 백업에서 다시 넣는 것뿐입니다(플래시백 데이터베이스나 시점 복구는 DB 전체를 되돌리므로 마지막 수단입니다). 이 실습은 복사본 테이블에서만 합니다.
:::

```sql
truncate table shop.hwm_t;
select blocks, bytes/1024/1024 mb from dba_segments where owner='SHOP' and segment_name='HWM_T';
```

```text
Table truncated.


    BLOCKS         MB
---------- ----------
         8      .0625

1 row selected.
```

### 7단계. 정리

확인할 것: 실습 테이블을 지운다.

::: danger DROP ... PURGE
`PURGE`를 붙이면 휴지통(Recycle Bin)을 거치지 않고 바로 지워 `FLASHBACK TABLE ... TO BEFORE DROP`으로도 되살릴 수 없습니다. 실습 복사본이라 PURGE했지만, 운영 테이블에서는 붙이지 않는 편이 안전합니다. 지우기 전에 `select owner, segment_name from dba_segments where segment_name='HWM_T';`로 대상이 맞는지 확인합니다.
:::

```sql
drop table shop.hwm_t purge;
```

```text
Table dropped.
```

## 자주 하는 오해

- **많이 하는 생각:** "행을 지우면 테이블이 작아지고 조회도 빨라진다."
  **실제로는:** DELETE는 HWM을 내리지 않습니다. 실습에서 95%를 지운 뒤에도 1,024블록 그대로였고 전체 스캔은 889블록을 읽었습니다.
- **많이 하는 생각:** "테이블이 줄면 데이터 파일도 작아진다."
  **실제로는:** SHRINK · TRUNCATE는 공간을 **테이블스페이스**에 돌려줄 뿐, OS의 데이터 파일 크기는 그대로입니다. 파일을 줄이려면 `ALTER DATABASE DATAFILE ... RESIZE`가 따로 필요하고, 파일 끝쪽에 다른 세그먼트가 있으면 줄어들지 않습니다([공간 사용률 점검과 부족 대응](../part3-storage/03-space-monitoring)).
- **많이 하는 생각:** "TRUNCATE는 DELETE without WHERE와 같다."
  **실제로는:** 결과(빈 테이블)만 같습니다. TRUNCATE는 DDL이라 롤백이 안 되고, UNDO를 거의 만들지 않으며, HWM을 내립니다. DELETE는 롤백할 수 있고 행마다 UNDO · 리두를 남깁니다.
- **많이 하는 생각:** "SHRINK는 인덱스를 망가뜨린다."
  **실제로는:** SHRINK는 행을 DML처럼 옮기면서 인덱스도 함께 고치므로 인덱스는 VALID입니다. UNUSABLE을 만드는 것은 비온라인 MOVE입니다.

## 직접 해 보기

### 문제 1. HWM 설명 ⭐

HWM 아래에 빈 블록이 많은 테이블에서 인덱스 단건 조회(`where order_id = 5`)도 느려질까요?

::: details 정답 보기
대개 아닙니다. 인덱스로 ROWID를 찾아 그 블록 하나만 읽으므로 HWM의 영향을 거의 받지 않습니다. HWM 문제는 **전체 스캔**에서 두드러집니다.
:::

### 문제 2. ASSM 여부 확인 ⭐

SHRINK를 하기 전에 대상 테이블이 있는 테이블스페이스가 ASSM인지 확인하는 SQL을 씁니다.

::: details 정답 보기
```sql
select t.tablespace_name, t.segment_space_management
from dba_tables tb join dba_tablespaces t on t.tablespace_name = tb.tablespace_name
where tb.owner = 'SHOP' and tb.table_name = 'ORDERS';
```
SEGMENT_SPACE_MANAGEMENT가 AUTO이면 ASSM입니다.
:::

### 문제 3. 줄일 후보 찾기 ⭐⭐

통계 정보의 행 수에 비해 블록이 많은 테이블을 찾는 쿼리를 생각해 봅니다(통계가 최신이어야 의미가 있습니다).

::: details 정답 보기
```sql
select owner, table_name, num_rows, blocks, avg_row_len,
       round(num_rows * avg_row_len / 8192) need_blocks
from dba_tables
where owner = 'SHOP' and blocks > 0
order by blocks - num_rows * avg_row_len / 8192 desc;
```
`BLOCKS`가 `need_blocks`(행 수 × 평균 행 길이 ÷ 블록 크기)보다 훨씬 크면 빈 블록이 많은 후보입니다. 블록에는 헤더와 PCTFREE 여유가 있으므로 정확한 값은 아니고 감을 잡는 용도입니다. 정밀하게 보려면 `DBMS_SPACE.SPACE_USAGE`를 씁니다.
:::

### 문제 4. 두 단계 SHRINK ⭐⭐

업무 시간에는 DML을 막지 않고 행만 모아 두고, 밤에 HWM을 내리고 싶습니다. 명령 순서를 씁니다.

::: details 정답 보기
```sql
alter table shop.hwm_t enable row movement;
alter table shop.hwm_t shrink space compact;   -- 낮: 행 압축만
alter table shop.hwm_t shrink space cascade;   -- 밤: HWM 조정 + 인덱스까지
alter table shop.hwm_t disable row movement;   -- 필요 없으면 되돌림
```
:::

### 문제 5. 방법 고르기 ⭐⭐⭐

다음 상황에 DELETE · TRUNCATE · SHRINK · MOVE 중 무엇을 고를지 이유와 함께 답합니다.

1. 매일 다시 채우는 적재용 임시 테이블을 비울 때
2. 3년 지난 주문만 지운 뒤 남은 공간을 돌려받고 싶을 때(테이블은 업무 중 계속 쓰임)
3. 테이블을 새 테이블스페이스로 옮기면서 정리할 때

::: details 정답 보기
1. **TRUNCATE**: 전체를 비우고 HWM도 내리며 UNDO를 거의 만들지 않습니다. 롤백이 필요 없는 테이블이어야 합니다.
2. **DELETE 후 SHRINK SPACE**(가능하면 COMPACT로 나눠서): 업무를 멈추지 않고 HWM을 내립니다. 데이터가 아주 많다면 파티션 단위로 지우는 설계를 검토합니다([파티션 테이블 기초](./03-partition)).
3. **MOVE ONLINE TABLESPACE**: 다른 테이블스페이스로 옮기는 것은 MOVE만 할 수 있습니다.
:::

## 확인 퀴즈

1. HWM이란 무엇이고, DELETE 후에도 전체 스캔이 느린 이유는 무엇인가요?
2. SHRINK SPACE 전에 반드시 켜야 하는 테이블 속성과, 필요한 테이블스페이스 조건은?
3. TRUNCATE와 DELETE의 차이를 롤백 · HWM · UNDO 관점에서 말해 보세요.
4. 실습에서 SHRINK 전후 `count(*)`의 consistent gets는 각각 얼마였나요?
5. SHRINK로 줄인 공간은 어디로 돌아가나요? OS 파일 크기도 줄어드나요?

::: details 정답 보기
1. 세그먼트에서 사용된 적이 있는 블록의 경계입니다. 전체 스캔은 HWM 아래 블록을 모두 읽는데, DELETE는 HWM을 내리지 않으므로 빈 블록까지 읽습니다.
2. `ENABLE ROW MOVEMENT`, 그리고 ASSM(SEGMENT_SPACE_MANAGEMENT = AUTO) 테이블스페이스입니다.
3. TRUNCATE는 롤백 불가(DDL) · HWM을 내림 · UNDO를 거의 안 만듦. DELETE는 롤백 가능 · HWM 그대로 · 행마다 UNDO를 만듦.
4. 889 → 45입니다.
5. 테이블스페이스의 빈 공간으로 돌아갑니다. 데이터 파일 크기는 그대로이고, 줄이려면 RESIZE가 따로 필요합니다.
:::

## 정리

- HWM은 사용된 적이 있는 블록의 경계이고, 전체 스캔은 HWM까지 모두 읽습니다.
- DELETE는 HWM을 내리지 않습니다. 실습에서 95%를 지워도 1,024블록 · 889 consistent gets가 그대로였습니다.
- `ENABLE ROW MOVEMENT` + `SHRINK SPACE`로 48블록 · 45 consistent gets가 됐습니다. ASSM이 필요하고 인덱스는 유지됩니다.
- TRUNCATE는 HWM을 맨 처음으로 내리지만 롤백할 수 없으므로 백업과 범위 확인이 먼저입니다.
- 공간 회수는 테이블스페이스 안의 일이고, OS 파일 크기는 따로 RESIZE해야 줄어듭니다.

## 다음 단계

오래된 데이터를 지우고 공간을 회수하는 일을 매달 반복해야 한다면, 처음부터 데이터를 월 단위로 나눠 두는 편이 낫습니다. [파티션 테이블 기초](./03-partition)로 넘어갑니다.
