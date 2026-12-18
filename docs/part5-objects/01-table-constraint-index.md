---
title: '테이블 · 제약 조건 · 인덱스 관리'
---

# 테이블 · 제약 조건 · 인덱스 관리

<LessonMeta level="중급" :minutes="45" prev="통합 감사 정책으로 누가 무엇을 했는지 기록하는 방법을 배웠습니다." />

## 이번에 배울 것

- 제약 조건의 상태: ENABLE · DISABLE과 VALIDATE · NOVALIDATE의 네 가지 조합
- 외래 키를 잠시 끈 사이에 들어온 고아 행과 ORA-02298
- ENABLE NOVALIDATE로 우회한 뒤 정리하고 VALIDATE로 되돌리는 순서
- 인덱스 상태(VALID · UNUSABLE)와 통계(BLEVEL · LEAF_BLOCKS · CLUSTERING_FACTOR) 읽기
- `ALTER TABLE ... MOVE`가 인덱스를 UNUSABLE로 만드는 이유와 REBUILD ONLINE
- `MOVE ONLINE`으로 인덱스를 살린 채 테이블 옮기기

## 먼저 알아 둘 것

- **제약 조건**(constraint)은 테이블에 들어갈 수 있는 값을 DB가 대신 검사해 주는 규칙입니다. 기본 키(P), 외래 키(R, Referential), 고유 키(U), CHECK(C), NOT NULL(C로 표시)이 있습니다.
- 실습 스키마 `SHOP`에서 `ORDERS.CUST_ID`는 `CUSTOMERS.CUST_ID`를 가리키는 외래 키 `ORDERS_CUST_FK`를 가지고 있습니다. 즉 ORDERS에는 CUSTOMERS에 없는 고객 번호가 들어갈 수 없습니다.
- **ROWID**는 행이 들어 있는 파일 · 블록 · 블록 안 위치를 담은 주소입니다. 인덱스는 "키 값 → ROWID" 목록입니다. 이 사실이 MOVE 실습의 핵심입니다.
- 세그먼트 · 블록의 개념은 [논리 구조와 물리 구조](../part3-storage/01-logical-physical)에서 배웠습니다.

## 비유로 이해하기

도서관을 생각해 봅니다.

- **제약 조건**은 입구의 검사대입니다. "회원증(부모 키)이 있는 사람만 대출 기록(자식 행)을 남길 수 있다." 검사대를 잠시 치우면(DISABLE) 회원증 없는 사람도 기록을 남길 수 있고, 다시 세울 때 "이미 들어온 사람까지 검사할지(VALIDATE)", "앞으로 들어올 사람만 검사할지(NOVALIDATE)"를 정해야 합니다.
- **인덱스**는 책 제목별 색인 카드입니다. 카드에는 "3층 12번 서가 5번째 칸"처럼 위치(ROWID)가 적혀 있습니다. 서가 전체를 다른 층으로 옮기면(MOVE) 카드의 위치가 모두 틀어지므로, 카드를 다시 만들어야(REBUILD) 합니다.

## 개념 설명

### 제약 조건 상태 네 가지

```mermaid
flowchart LR
  new["새로 들어오는 행"] --> en{"ENABLE?"}
  en -->|"예"| chk1["검사함"]
  en -->|"아니오"| nochk1["검사 안 함"]
  old["이미 있는 행"] --> va{"VALIDATE?"}
  va -->|"예"| chk2["모두 검사함"]
  va -->|"아니오"| nochk2["검사 안 함"]
```

제약 조건은 두 가지 질문에 따로 답합니다. **ENABLE / DISABLE**은 "앞으로 들어오는(INSERT · UPDATE) 행을 검사하는가", **VALIDATE / NOVALIDATE**는 "이미 들어 있는 행이 규칙을 지킨다고 보장하는가"입니다. 둘을 조합하면 네 가지 상태가 나옵니다.

| 상태 | 새 행 검사 | 기존 행 보장 | 언제 쓰나 |
|---|---|---|---|
| ENABLE VALIDATE | 함 | 보장함 | 기본값. 평소 상태 |
| ENABLE NOVALIDATE | 함 | 보장 안 함 | 기존 데이터에 위반 행이 있지만 앞으로는 막고 싶을 때, 큰 테이블에서 검증 시간을 미룰 때 |
| DISABLE VALIDATE | 안 함 | 보장함(대신 테이블 DML 금지) | 특수 용도(데이터 웨어하우스 적재 등). 드묾 |
| DISABLE NOVALIDATE | 안 함 | 보장 안 함 | `DISABLE`만 쓰면 이 상태. 대량 적재 중 일시적으로 끌 때 |

`DBA_CONSTRAINTS`에서는 STATUS(ENABLED · DISABLED)와 VALIDATED(VALIDATED · NOT VALIDATED) 두 열로 보입니다.

- `ENABLE`만 쓰면 기본은 **ENABLE VALIDATE**입니다. 그래서 위반 행이 있으면 실패합니다.
- `DISABLE`만 쓰면 기본은 **DISABLE NOVALIDATE**입니다.
- 기본 키 · 고유 키를 DISABLE하면 그 제약이 만든 인덱스가 함께 지워질 수 있습니다. 다시 ENABLE할 때 인덱스를 새로 만드느라 시간이 걸린다는 점을 기억합니다.

### 인덱스 상태와 통계

인덱스는 보통 **B-tree** 구조입니다. 맨 위 루트 블록 → 브랜치 블록 → 맨 아래 **리프 블록**(키와 ROWID가 정렬되어 있는 곳)으로 내려갑니다.

| 열(`DBA_INDEXES`) | 뜻 | 읽는 법 |
|---|---|---|
| STATUS | VALID · UNUSABLE · N/A(파티션 인덱스) | UNUSABLE이면 옵티마이저가 쓰지 않음 |
| BLEVEL | 루트에서 리프까지 내려가는 단계 수 − 1 | 0 · 1 · 2 정도가 보통. 4 이상이면 확인 |
| LEAF_BLOCKS | 리프 블록 수 | 인덱스 크기의 감 |
| DISTINCT_KEYS | 서로 다른 키 개수 | 행 수와 같으면 고유한 값 |
| CLUSTERING_FACTOR | 인덱스 순서대로 테이블 행을 읽을 때 블록이 바뀌는 횟수 | 테이블 블록 수에 가까우면 좋음, 행 수에 가까우면 나쁨 |

CLUSTERING_FACTOR(클러스터링 팩터)는 "인덱스 순서와 테이블에 저장된 순서가 얼마나 비슷한가"입니다. 값이 작을수록 인덱스로 범위를 읽을 때 같은 블록을 여러 번 재사용하므로 읽는 블록 수가 적습니다.

### MOVE와 인덱스 UNUSABLE

```mermaid
flowchart TD
  t1["테이블 ORDERS<br/>블록 A · B · C"] -->|"ALTER TABLE MOVE"| t2["새 블록 X · Y · Z로 복사"]
  t2 --> rid["모든 행의 ROWID가 바뀜"]
  rid --> ix["인덱스의 ROWID가 틀어짐<br/>STATUS = UNUSABLE"]
  ix -->|"ALTER INDEX REBUILD"| ok["인덱스 VALID"]
```

`ALTER TABLE ... MOVE`는 테이블 행을 새 블록으로 복사합니다. 공간을 정리하거나 다른 테이블스페이스로 옮길 때 씁니다. 행이 옮겨지면 ROWID가 바뀌므로, 옛 ROWID를 들고 있는 인덱스는 쓸 수 없게(UNUSABLE) 됩니다. 인덱스를 다시 만들어야(REBUILD) 합니다.

`MOVE ONLINE`은 옮기는 동안 DML을 허용하고 인덱스도 함께 유지합니다. 힙 테이블의 온라인 MOVE는 **12.2부터로 알려져 있습니다. 공식 문서에서 확인하세요.** 19c와 26ai에서는 쓸 수 있습니다.

::: warning 비온라인 MOVE는 업무 시간에 하지 않습니다
`ALTER TABLE ... MOVE`(ONLINE 없음)는 옮기는 동안 테이블에 배타적 잠금을 걸어 DML을 막고, 끝난 뒤에는 인덱스가 UNUSABLE이 되어 그 인덱스를 쓰던 SQL이 갑자기 느려집니다. 운영에서는 `MOVE ONLINE`을 쓰거나 작업 시간을 잡고, 직후에 인덱스 상태를 반드시 확인합니다.
:::

## 실습

출력은 2026-12-17 실습 컨테이너(26ai Free 23.26.4)에서 실행한 결과이며, SID · SERIAL# · 파티션 이름(SYS_Pnnn) · 블록 수는 실행마다 다를 수 있습니다. 모든 SQL은 SYSDBA로 접속해 아래 문장을 먼저 실행한 뒤 돌렸습니다.

```sql
alter session set container=FREEPDB1;
```

### 1단계. 제약 조건 상태 확인

확인할 것: 외래 키와 기본 키가 ENABLED · VALIDATED인지, 기본 키가 어떤 인덱스를 쓰는지.

```sql
col constraint_name for a18
select constraint_name, constraint_type, status, validated, index_name
from dba_constraints where owner='SHOP' and table_name='ORDERS';
```

```text
CONSTRAINT_NAME    C STATUS   VALIDATED
------------------ - -------- -------------
INDEX_NAME
--------------------------------------------------------------------------------------------------------------------------------
ORDERS_CUST_FK     R ENABLED  VALIDATED


ORDERS_PK          P ENABLED  VALIDATED
ORDERS_PK


2 rows selected.
```

SQL*Plus가 줄을 접어 INDEX_NAME이 다음 줄에 나왔습니다. 외래 키(R)는 인덱스가 없고, 기본 키(P)는 같은 이름의 인덱스 `ORDERS_PK`를 씁니다.

### 2단계. 외래 키를 끄고 고아 행 넣기

확인할 것: DISABLE 상태에서는 부모가 없는 고객 번호(99999)가 들어간다.

넣기 전에 99999번 고객이 없다는 것과, 쓸 주문 번호가 비어 있다는 것을 먼저 확인합니다(범위 확인용 SELECT, 실습 로그에는 없는 단계라 출력은 싣지 않습니다).

```sql
select count(*) from shop.customers where cust_id = 99999;   -- 0이어야 고아 행이 됨
select count(*) from shop.orders where order_id = 900001;    -- 0이어야 넣을 수 있음
```

```sql
alter table shop.orders disable constraint orders_cust_fk;
insert into shop.orders values (900001, 99999, sysdate, 10, 'DONE');
commit;
```

```text
Table altered.


1 row created.


Commit complete.
```

### 3단계. 다시 켜기: ORA-02298

확인할 것: `ENABLE`은 기본이 VALIDATE이므로 기존 행까지 검사해서 실패한다.

```sql
alter table shop.orders enable constraint orders_cust_fk;
```

```text
alter table shop.orders enable constraint orders_cust_fk
                                          *
ERROR at line 1:
ORA-02298: cannot validate (SHOP.ORDERS_CUST_FK) - parent keys not found
Help: https://docs.oracle.com/error-help/db/ora-02298/
```

### 4단계. NOVALIDATE로 우회

확인할 것: 새 행은 검사하되 기존 행은 따지지 않는 상태(ENABLED / NOT VALIDATED).

```sql
alter table shop.orders enable novalidate constraint orders_cust_fk;
select constraint_name, status, validated from dba_constraints where constraint_name='ORDERS_CUST_FK';
```

```text
Table altered.


CONSTRAINT_NAME    STATUS   VALIDATED
------------------ -------- -------------
ORDERS_CUST_FK     ENABLED  NOT VALIDATED

1 row selected.
```

이 상태에서는 새로 넣는 고아 행은 막히지만, 이미 들어간 900001번은 그대로 남아 있습니다.

### 5단계. 고아 행 찾아 정리하고 VALIDATE

확인할 것: 위반 행을 정리하면 VALIDATE가 성공한다.

실무에서는 먼저 고아 행 전체를 찾아 범위를 확인합니다(실습에서는 넣은 행이 하나라 아래 SELECT는 실행하지 않았습니다).

```sql
select o.order_id, o.cust_id
from shop.orders o
where o.cust_id is not null
  and not exists (select 1 from shop.customers c where c.cust_id = o.cust_id);
```

```sql
delete from shop.orders where order_id=900001;
commit;
alter table shop.orders modify constraint orders_cust_fk validate;
select constraint_name, status, validated from dba_constraints where constraint_name='ORDERS_CUST_FK';
```

```text
1 row deleted.


Commit complete.


Table altered.


CONSTRAINT_NAME    STATUS   VALIDATED
------------------ -------- -------------
ORDERS_CUST_FK     ENABLED  VALIDATED

1 row selected.
```

::: tip 되돌리는 방법
고아 행을 지우는 대신 부모 행(CUSTOMERS)을 넣어 맞추는 방법도 있습니다. 어느 쪽이 맞는지는 업무 담당자가 정합니다. 지우기 전에 `create table shop.orders_orphan_bak as select ...`처럼 고아 행을 따로 떠 두면, 잘못 지웠을 때 그 테이블에서 다시 넣을 수 있습니다.
:::

### 6단계. 인덱스 통계 읽기

확인할 것: 같은 테이블의 두 인덱스라도 CLUSTERING_FACTOR가 크게 다를 수 있다.

```sql
col index_name for a16
select index_name, index_type, uniqueness, status, blevel, leaf_blocks, distinct_keys, clustering_factor
from dba_indexes where owner='SHOP';
```

```text
INDEX_NAME       INDEX_TYPE                  UNIQUENES STATUS       BLEVEL LEAF_BLOCKS DISTINCT_KEYS CLUSTERING_FACTOR
---------------- --------------------------- --------- -------- ---------- ----------- ------------- -----------------
CUSTOMERS_PK     NORMAL                      UNIQUE    VALID             1           2          1000                 5
ORDERS_PK        NORMAL                      UNIQUE    VALID             1         374        200000               882
ORDERS_CUST_IX   NORMAL                      NONUNIQUE VALID             1         416          1000            200000
```

- `ORDERS_PK`: 주문 번호 순서로 행을 넣었기 때문에 인덱스 순서와 저장 순서가 거의 같습니다. CLUSTERING_FACTOR 882는 ORDERS 테이블 블록 수(1,024블록 할당, [논리 구조와 물리 구조](../part3-storage/01-logical-physical) 실습의 `DBA_SEGMENTS`에서 확인)에 가깝습니다. **좋은** 값입니다.
- `ORDERS_CUST_IX`: 고객 번호를 `mod(level,1000)+1`로 넣어서 같은 고객의 주문이 테이블 전체에 흩어져 있습니다. CLUSTERING_FACTOR가 행 수(200,000)와 같습니다. 이 인덱스로 고객 한 명의 주문을 읽으면 행마다 다른 블록을 읽게 됩니다.
- BLEVEL 1은 루트 아래에 바로 리프가 있는 2단 구조라는 뜻입니다.

### 7단계. MOVE 후 인덱스 UNUSABLE

확인할 것: 비온라인 MOVE 뒤 ORDERS의 인덱스 두 개가 UNUSABLE이 된다.

```sql
alter table shop.orders move;
select index_name, status from dba_indexes where owner='SHOP';
select amount from shop.orders where order_id=5;
```

```text
Table altered.


INDEX_NAME       STATUS
---------------- --------
CUSTOMERS_PK     VALID
ORDERS_PK        UNUSABLE
ORDERS_CUST_IX   UNUSABLE

3 rows selected.


    AMOUNT
----------
       186

1 row selected.
```

기본 키 인덱스가 UNUSABLE인데도 조회는 됐습니다. `SKIP_UNUSABLE_INDEXES` 파라미터 기본값(TRUE) 때문에 옵티마이저가 인덱스를 건너뛰고 **테이블 전체를 읽은** 것입니다. 결과는 맞지만 느립니다. 운영에서 "갑자기 느려졌다"의 흔한 원인입니다. 고유 인덱스가 UNUSABLE이면 INSERT가 ORA-01502로 실패하는 것으로 알려져 있습니다(이 실습에서는 실행하지 않았습니다).

### 8단계. REBUILD ONLINE

확인할 것: 인덱스를 다시 만들면 VALID로 돌아온다.

```sql
alter index shop.orders_pk rebuild online;
alter index shop.orders_cust_ix rebuild online;
select index_name, status from dba_indexes where owner='SHOP';
```

```text
Index altered.


Index altered.


INDEX_NAME       STATUS
---------------- --------
CUSTOMERS_PK     VALID
ORDERS_PK        VALID
ORDERS_CUST_IX   VALID

3 rows selected.
```

`ONLINE`을 붙이면 다시 만드는 동안에도 테이블 DML이 가능합니다. 운영에서 UNUSABLE 인덱스를 찾는 쿼리는 다음과 같습니다(파티션 인덱스는 `DBA_IND_PARTITIONS`도 봐야 합니다).

```sql
select owner, index_name, status from dba_indexes where status = 'UNUSABLE';
```

### 9단계. MOVE ONLINE

확인할 것: 온라인 MOVE는 인덱스를 VALID로 유지한다.

```sql
alter table shop.orders move online;
select index_name, status from dba_indexes where owner='SHOP';
```

```text
Table altered.


INDEX_NAME       STATUS
---------------- --------
CUSTOMERS_PK     VALID
ORDERS_PK        VALID
ORDERS_CUST_IX   VALID

3 rows selected.
```

## 자주 하는 오해

- **많이 하는 생각:** "`ENABLE`하면 제약 조건이 켜지니 앞으로만 검사한다."
  **실제로는:** `ENABLE`의 기본은 `ENABLE VALIDATE`라서 기존 행까지 모두 검사합니다. 기존 행을 건너뛰려면 `ENABLE NOVALIDATE`라고 명시해야 합니다.
- **많이 하는 생각:** "ENABLED이면 테이블 데이터가 모두 규칙을 지킨다."
  **실제로는:** ENABLED / NOT VALIDATED라면 과거 위반 행이 남아 있을 수 있습니다. VALIDATED까지 확인해야 보장됩니다.
- **많이 하는 생각:** "인덱스가 UNUSABLE이면 SQL이 오류를 낸다."
  **실제로는:** 조회는 대개 인덱스를 건너뛰고 전체 스캔으로 성공하므로 오류 없이 느려지기만 합니다. 그래서 더 늦게 발견됩니다.
- **많이 하는 생각:** "외래 키에는 인덱스가 자동으로 생긴다."
  **실제로는:** 기본 키 · 고유 키만 인덱스를 만듭니다. 실습의 `ORDERS_CUST_FK`도 인덱스가 없고, `ORDERS_CUST_IX`는 따로 만든 것입니다. 외래 키 열에 인덱스가 없으면 부모 행 삭제 · 키 변경 때 자식 테이블 잠금이 커질 수 있습니다.

## 직접 해 보기

### 문제 1. 상태 읽기 ⭐

`DBA_CONSTRAINTS`에서 STATUS = DISABLED, VALIDATED = NOT VALIDATED인 제약 조건은 새 행과 기존 행을 각각 검사하나요?

::: details 정답 보기
둘 다 검사하지 않습니다(DISABLE NOVALIDATE). `ALTER TABLE ... DISABLE CONSTRAINT`만 실행했을 때의 상태입니다.
:::

### 문제 2. 비활성 제약 찾기 ⭐

SHOP 스키마에서 ENABLE VALIDATE가 아닌 제약 조건을 모두 찾는 SQL을 씁니다.

::: details 정답 보기
```sql
select table_name, constraint_name, constraint_type, status, validated
from dba_constraints
where owner = 'SHOP'
  and (status <> 'ENABLED' or validated <> 'VALIDATED');
```
:::

### 문제 3. CHECK 제약으로 4조합 체험 ⭐⭐

`SHOP.ORDERS`에 `amount >= 0` CHECK 제약을 `ENABLE NOVALIDATE`로 추가하고, 음수 금액 INSERT가 막히는지 확인한 뒤 제약을 지웁니다. 실습 DB에서만 합니다.

::: details 정답 보기
```sql
-- 기존 음수 행이 있는지 먼저 확인
select count(*) from shop.orders where amount < 0;
alter table shop.orders add constraint orders_amt_ck check (amount >= 0) enable novalidate;
select constraint_name, status, validated from dba_constraints where constraint_name = 'ORDERS_AMT_CK';
insert into shop.orders values (900002, 1, sysdate, -1, 'DONE');  -- ORA-02290 예상
rollback;
-- 되돌리기
alter table shop.orders drop constraint orders_amt_ck;
```
ENABLE이므로 새 행은 검사되어 ORA-02290(check constraint violated)이 나는 것이 정상입니다. 이 문제의 출력은 직접 확인합니다.
:::

### 문제 4. CLUSTERING_FACTOR 해석 ⭐⭐

어떤 인덱스의 CLUSTERING_FACTOR가 테이블 행 수와 거의 같습니다. 이 인덱스로 넓은 범위를 읽는 SQL은 어떤 특징을 보일까요?

::: details 정답 보기
인덱스 순서와 테이블 저장 순서가 달라 행마다 다른 블록을 읽습니다. 범위가 넓으면 인덱스보다 전체 스캔이 더 싸다고 옵티마이저가 판단하기 쉽습니다. 실습의 `ORDERS_CUST_IX`(200000 = 행 수)가 이런 경우입니다.
:::

### 문제 5. MOVE 작업 순서 짜기 ⭐⭐⭐

ORDERS를 다른 테이블스페이스 `OAW_DATA2`로 옮겨야 합니다. 비온라인 MOVE를 써야 하는 상황이라면 작업 전 · 중 · 후에 무엇을 하나요?

::: details 정답 보기
1. 전: 대상 테이블스페이스 여유 공간, 인덱스 목록 · 상태 확인(`DBA_INDEXES`), 작업 시간 공지
2. 중: `alter table shop.orders move tablespace oaw_data2;`
3. 후: `select index_name, status from dba_indexes where table_owner='SHOP' and table_name='ORDERS';`로 UNUSABLE 확인 → `alter index ... rebuild online;` → 통계 수집(`dbms_stats.gather_table_stats`)
4. 되돌리기: 같은 방법으로 원래 테이블스페이스로 MOVE

가능하면 `move online tablespace oaw_data2`를 써서 인덱스 재생성과 DML 중단을 피합니다.
:::

## 확인 퀴즈

1. 제약 조건 상태 네 가지를 "새 행 검사 / 기존 행 보장"으로 구분해 말해 보세요.
2. `ALTER TABLE ... ENABLE CONSTRAINT`가 ORA-02298로 실패했습니다. 무엇을 뜻하고, 당장 새 위반 행만 막으려면 어떻게 하나요?
3. `ALTER TABLE ... MOVE` 뒤 인덱스가 UNUSABLE이 되는 이유는 무엇인가요?
4. UNUSABLE 인덱스가 있는데 조회가 오류 없이 성공했습니다. 왜 그런가요?
5. CLUSTERING_FACTOR가 테이블 블록 수에 가까운 인덱스와 행 수에 가까운 인덱스 중 범위 조회에 유리한 쪽은?

::: details 정답 보기
1. ENABLE VALIDATE(검사함 / 보장함), ENABLE NOVALIDATE(검사함 / 보장 안 함), DISABLE VALIDATE(검사 안 함 / 보장함, DML 금지), DISABLE NOVALIDATE(검사 안 함 / 보장 안 함).
2. 부모 키가 없는 자식 행(고아 행)이 있어 기존 행 검증에 실패했다는 뜻입니다. `ENABLE NOVALIDATE`로 켜면 새 행만 검사합니다. 이후 고아 행을 정리하고 `MODIFY CONSTRAINT ... VALIDATE`로 되돌립니다.
3. 행이 새 블록으로 복사되어 ROWID가 바뀌는데, 인덱스는 옛 ROWID를 가리키고 있기 때문입니다.
4. `SKIP_UNUSABLE_INDEXES=TRUE`(기본값)라서 옵티마이저가 그 인덱스를 건너뛰고 전체 스캔을 했기 때문입니다.
5. 테이블 블록 수에 가까운 쪽입니다. 인덱스 순서대로 읽을 때 같은 블록을 이어서 읽기 때문입니다.
:::

## 정리

- 제약 조건은 ENABLE / DISABLE(새 행 검사)과 VALIDATE / NOVALIDATE(기존 행 보장)의 조합으로 네 가지 상태를 가집니다.
- `ENABLE`의 기본은 VALIDATE라서 고아 행이 있으면 ORA-02298이 납니다. NOVALIDATE로 켠 뒤 정리하고 VALIDATE로 되돌립니다.
- 인덱스는 키 → ROWID 목록이므로, 행을 옮기는 비온라인 MOVE 뒤에는 UNUSABLE이 되고 REBUILD가 필요합니다.
- UNUSABLE 인덱스는 오류 대신 성능 저하로 나타나므로, MOVE 뒤에는 반드시 인덱스 상태를 확인합니다.
- `MOVE ONLINE`은 DML을 허용하고 인덱스를 VALID로 유지합니다.

## 다음 단계

MOVE는 테이블을 새 블록에 다시 쓰면서 빈 공간도 정리합니다. 그런데 왜 정리가 필요할까요? 행을 대량으로 지워도 테이블이 줄지 않는 [HWM과 세그먼트 공간 회수](./02-hwm-shrink)로 넘어갑니다.
