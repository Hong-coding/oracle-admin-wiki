---
title: '논리 구조와 물리 구조: 블록에서 테이블스페이스까지'
---

# 논리 구조와 물리 구조: 블록에서 테이블스페이스까지

<LessonMeta level="중급" :minutes="35" prev="리스너와 tnsnames.ora로 PDB에 접속하는 법을 배웠습니다." />

## 이번에 배울 것

- 오라클의 저장 단위 다섯 가지: **블록 · 익스텐트 · 세그먼트 · 테이블스페이스 · 데이터 파일**
- 논리 구조(오라클이 보는 것)와 물리 구조(OS가 보는 것)가 만나는 지점
- `DBA_SEGMENTS` · `DBA_EXTENTS` · `DBA_TABLESPACES`로 실제 구조 확인하기
- 익스텐트가 커지는 규칙(AUTOALLOCATE)과 UNIFORM
- LMT(로컬 관리 테이블스페이스)와 ASSM(자동 세그먼트 공간 관리)
- 실습용 테이블스페이스 `OAW_DATA`와 스키마 `SHOP` 만들기

## 먼저 알아 둘 것

- **데이터베이스**는 디스크에 있는 파일의 모음(데이터 파일 · 컨트롤 파일 · 리두 로그 파일)이고, **인스턴스**는 그 파일을 읽고 쓰는 메모리와 프로세스입니다. [인스턴스와 데이터베이스](../part1-architecture/01-instance-database)에서 다뤘습니다.
- 26ai Free 컨테이너는 CDB(`FREE`) 안에 PDB(`FREEPDB1`)가 하나 있습니다. 업무 데이터는 PDB에 둡니다. [멀티테넌트: CDB와 PDB](../part1-architecture/05-multitenant)를 참고합니다.
- 이 레슨의 SQL은 SYSDBA로 접속한 뒤 `alter session set container=FREEPDB1;`로 PDB에 들어가서 실행합니다.

## 비유로 이해하기

물류 창고를 생각해 봅니다.

- **블록**은 선반의 **칸 하나**입니다. 물건(행)은 반드시 칸에 들어갑니다. 칸 크기는 창고를 지을 때 정하고 바꿀 수 없습니다(오라클의 `DB_BLOCK_SIZE`).
- **익스텐트**는 **연속된 칸 묶음**입니다. 회사(세그먼트)가 공간을 더 달라고 하면 창고는 칸을 하나씩이 아니라 묶음으로 내줍니다.
- **세그먼트**는 **한 회사가 빌린 칸 묶음 전체**입니다. 테이블 하나, 인덱스 하나가 각각 세그먼트입니다.
- **테이블스페이스**는 **창고 건물의 한 구역**입니다. "업무 데이터 구역", "임시 작업 구역"처럼 나눠 관리합니다.
- **데이터 파일**은 **실제 땅과 건물**입니다. 구역(테이블스페이스)은 서류상의 구분이고, 물건이 놓이는 진짜 공간은 OS 파일입니다.

창고 관리인(DBA)은 "이 구역에 칸이 얼마나 남았나", "이 회사가 칸을 몇 묶음 썼나"를 늘 확인합니다.

## 개념 설명

### 다섯 단위의 관계

```mermaid
flowchart TD
  db["데이터베이스(PDB)"] --> ts["테이블스페이스<br/>OAW_DATA"]
  ts --> df["데이터 파일<br/>oaw_data01.dbf (OS 파일)"]
  ts --> seg["세그먼트<br/>ORDERS 테이블"]
  seg --> ext["익스텐트<br/>연속된 블록 묶음"]
  ext --> blk["블록<br/>8KB, 입출력 최소 단위"]
  df --> osb["OS 블록"]
  blk -->|"여러 OS 블록으로 구성"| osb
```

왼쪽 줄기(테이블스페이스 → 세그먼트 → 익스텐트 → 블록)는 오라클이 관리하는 **논리 구조**이고, 오른쪽 줄기(데이터 파일 → OS 블록)는 OS가 보는 **물리 구조**입니다. 두 구조는 **테이블스페이스 = 데이터 파일 하나 이상**, **오라클 블록 = OS 블록 여러 개**라는 두 지점에서 만납니다.

| 단위 | 구분 | 한 줄 설명 | 확인하는 뷰 |
|---|---|---|---|
| 데이터 블록 | 논리 | 입출력의 최소 단위. 크기는 `DB_BLOCK_SIZE`(보통 8KB) | `DBA_TABLESPACES.BLOCK_SIZE` |
| 익스텐트 | 논리 | **연속된** 블록 묶음. 공간을 할당하는 단위 | `DBA_EXTENTS` |
| 세그먼트 | 논리 | 저장 공간을 갖는 객체(테이블 · 인덱스 · 파티션 · UNDO 등) 하나 | `DBA_SEGMENTS` |
| 테이블스페이스 | 논리 | 세그먼트를 담는 그릇. 데이터 파일 하나 이상으로 구성 | `DBA_TABLESPACES` |
| 데이터 파일 | 물리 | 디스크의 OS 파일. 한 테이블스페이스에만 속함 | `DBA_DATA_FILES`, `V$DATAFILE` |

수료 평가에 자주 나오는 규칙을 정리합니다.

- 하나의 데이터 파일은 **하나의 테이블스페이스에만** 속합니다.
- 하나의 세그먼트는 **하나의 테이블스페이스 안에** 있습니다(파티션 테이블은 파티션마다 다른 테이블스페이스에 둘 수 있습니다).
- 하나의 익스텐트는 **하나의 데이터 파일 안에서 연속**입니다. 세그먼트는 여러 데이터 파일에 걸쳐 익스텐트를 가질 수 있습니다.
- 블록 크기는 데이터베이스를 만들 때 정하며 나중에 바꿀 수 없습니다. 이 실습 DB는 8192바이트입니다(Part 2에서 `db_block_size`를 spfile로 바꾸려다 ORA-32016으로 거부된 것을 확인했습니다).

### 블록 안은 어떻게 생겼나

```mermaid
flowchart TD
  h["블록 헤더<br/>블록 주소 · 트랜잭션 슬롯(ITL)"] --> td["테이블 디렉터리 · 행 디렉터리"]
  td --> fs["빈 공간<br/>위아래에서 함께 줄어듦"]
  fs --> rd["행 데이터<br/>아래에서 위로 쌓임"]
```

블록 맨 위에는 블록 주소와 이 블록을 변경 중인 트랜잭션 정보(ITL, Interested Transaction List)가 들어 있는 헤더가 있고, 행 데이터는 블록 아래쪽부터 채워집니다. 가운데 빈 공간은 `UPDATE`로 행이 길어질 때를 대비해 남겨 둡니다(`PCTFREE`, 기본 10%). 빈 공간이 모자라 행이 다른 블록으로 옮겨 가는 것을 **행 이전(row migration)** 이라고 합니다.

### 익스텐트는 점점 커진다: AUTOALLOCATE와 UNIFORM

테이블스페이스를 만들 때 익스텐트 크기를 정하는 방법은 두 가지입니다.

| 방식 | `DBA_TABLESPACES.ALLOCATION_TYPE` | 익스텐트 크기 | 쓰임 |
|---|---|---|---|
| AUTOALLOCATE(기본) | `SYSTEM` | 세그먼트가 커질수록 64KB → 1MB → 8MB → 64MB로 자동 증가 | 일반 업무 테이블스페이스 |
| UNIFORM | `UNIFORM` | 모든 익스텐트가 같은 크기(예: `UNIFORM SIZE 1M`) | TEMP 테이블스페이스, 크기가 예측되는 객체 |

AUTOALLOCATE의 단계별 크기(64KB · 1MB · 8MB · 64MB)는 널리 알려진 내부 규칙이며, 버전에 따라 세부가 다를 수 있습니다. 실습에서 64KB(8블록) → 1MB(128블록)로 바뀌는 지점은 직접 확인합니다.

### LMT와 ASSM

| 용어 | 풀이 | 관리하는 것 | 확인 열 |
|---|---|---|---|
| LMT(Locally Managed Tablespace) | 로컬 관리 테이블스페이스 | **익스텐트**가 비었는지 · 쓰였는지를 데이터 파일 머리의 비트맵으로 관리 | `EXTENT_MANAGEMENT = LOCAL` |
| DMT(Dictionary Managed) | 딕셔너리 관리(예전 방식) | 익스텐트 사용 여부를 데이터 딕셔너리 테이블로 관리. 경합이 심해 지금은 쓰지 않음 | `EXTENT_MANAGEMENT = DICTIONARY` |
| ASSM(Automatic Segment Space Management) | 자동 세그먼트 공간 관리 | 세그먼트 **안의 블록**마다 얼마나 찼는지를 비트맵으로 관리 | `SEGMENT_SPACE_MANAGEMENT = AUTO` |
| MSSM(Manual) | 수동 관리(예전 방식) | 빈 블록 목록(FREELIST)과 `PCTUSED`로 관리 | `SEGMENT_SPACE_MANAGEMENT = MANUAL` |

헷갈리지 않게 한 줄로 외워 둡니다. **LMT는 테이블스페이스 수준에서 익스텐트를, ASSM은 세그먼트 수준에서 블록을** 비트맵으로 관리합니다. 새로 만드는 영구 테이블스페이스는 기본으로 LMT + ASSM이며, Part 5의 `SHRINK SPACE`는 ASSM 테이블스페이스에서만 됩니다.

## 실습

출력은 2026-12-17에 실습 컨테이너(Oracle AI Database 26ai Free 23.26.4)에서 실행한 결과입니다. 블록 번호 · 파일 번호 · 크기는 실행할 때마다, 그리고 DB를 얼마나 썼는지에 따라 달라집니다.

### 1단계: 실습용 테이블스페이스와 스키마 만들기

이후 모든 파트에서 쓰는 `OAW_DATA` 테이블스페이스와 `SHOP` 스키마를 만듭니다. 무엇을 확인하는지: 오류 없이 만들어지는지.

```sql
alter session set container=FREEPDB1;
create tablespace oaw_data datafile '/opt/oracle/oradata/FREE/FREEPDB1/oaw_data01.dbf'
  size 50m autoextend on next 10m maxsize 500m;
create user shop identified by Oaw_Lab_2026 default tablespace oaw_data quota unlimited on oaw_data;
grant create session, create table, create view, create sequence, create procedure to shop;
create table shop.customers (cust_id number constraint customers_pk primary key,
  cust_name varchar2(50) not null, grade varchar2(10), reg_dt date default sysdate);
create table shop.orders (order_id number constraint orders_pk primary key,
  cust_id number constraint orders_cust_fk references shop.customers,
  order_dt date, amount number(12), status varchar2(10));
insert into shop.customers select level, 'CUST_'||level,
  decode(mod(level,3),0,'GOLD',1,'SILVER','BASIC'), date '2026-01-01'+mod(level,300)
  from dual connect by level<=1000;
insert into shop.orders select level, mod(level,1000)+1, date '2025-01-01'+mod(level,700),
  mod(level*37,100000), decode(mod(level,10),0,'CANCEL','DONE')
  from dual connect by level<=200000;
commit;
create index shop.orders_cust_ix on shop.orders(cust_id);
exec dbms_stats.gather_schema_stats('SHOP')
```

```text
Tablespace created.

User created.

Grant succeeded.

Table created.

Table created.

1000 rows created.

200000 rows created.

Commit complete.

Index created.
```

마지막 `PL/SQL procedure successfully completed.` 줄은 줄였습니다. 암호 `Oaw_Lab_2026`은 실습용 예시입니다. 다시 처음부터 만들고 싶다면 `drop user shop cascade;` 후 `drop tablespace oaw_data including contents and datafiles;`로 지울 수 있지만, 이후 파트의 실습이 모두 이 스키마를 쓰므로 지우지 않습니다.

### 2단계: 세그먼트 확인하기

`SHOP` 스키마에 세그먼트가 몇 개 생겼는지 봅니다. 무엇을 확인하는지: 테이블과 인덱스가 각각 세그먼트인지, 익스텐트 · 블록 수.

```sql
col segment_name for a20
select segment_name, segment_type, tablespace_name, extents, blocks, bytes/1024/1024 mb
  from dba_segments where owner='SHOP' order by bytes desc;
```

```text
SEGMENT_NAME         SEGMENT_TYPE       TABLESPACE_NAME                   EXTENTS     BLOCKS         MB
-------------------- ------------------ ------------------------------ ---------- ---------- ----------
ORDERS               TABLE              OAW_DATA                               23       1024          8
ORDERS_PK            INDEX              OAW_DATA                               19        512          4
ORDERS_CUST_IX       INDEX              OAW_DATA                               19        512          4
CUSTOMERS            TABLE              OAW_DATA                                1          8      .0625
CUSTOMERS_PK         INDEX              OAW_DATA                                1          8      .0625

5 rows selected.
```

- 테이블 2개, 인덱스 3개(기본 키 2개는 오라클이 자동으로 만든 고유 인덱스)로 세그먼트가 5개입니다.
- `CUSTOMERS`는 익스텐트 1개, 8블록(64KB)입니다. 8블록 × 8KB = 64KB가 AUTOALLOCATE의 첫 익스텐트 크기입니다.
- `ORDERS`는 1024블록(8MB)을 23개 익스텐트로 나눠 가졌습니다.

### 3단계: 익스텐트 확인하기

`CUSTOMERS` 세그먼트의 익스텐트가 어느 파일의 어느 블록에 있는지 봅니다.

```sql
select extent_id, file_id, block_id, blocks from dba_extents
 where owner='SHOP' and segment_name='CUSTOMERS' order by 1;
```

```text
 EXTENT_ID    FILE_ID   BLOCK_ID     BLOCKS
---------- ---------- ---------- ----------
         0         23        776          8

1 row selected.
```

익스텐트 0번이 파일 23번(`oaw_data01.dbf`)의 776번 블록부터 8개 블록을 차지합니다. 같은 질의를 `ORDERS`로 바꾸면 익스텐트 크기가 바뀌는 지점이 보입니다. 아래는 이 레슨을 쓰면서 2026-12-18에 추가로 실행한 결과입니다. 그사이 Part 5 실습에서 `ORDERS`를 재구성(`MOVE`)했기 때문에 위의 23개보다 익스텐트가 많습니다. 중간 줄은 줄였습니다.

```sql
select extent_id, block_id, blocks from dba_extents
 where owner='SHOP' and segment_name='ORDERS' order by extent_id;
```

```text
 EXTENT_ID   BLOCK_ID     BLOCKS
---------- ---------- ----------
         0       1328          8
         1       1336          8
...
        14       1912          8
        15       1928          8
        16       2048        128
        17       2304        128
...
        25       3072        128

26 rows selected.
```

익스텐트 0 ~ 15번(16개)은 8블록(64KB)이고, 16번부터는 128블록(1MB)입니다. 세그먼트가 1MB(64KB × 16)를 넘자 익스텐트 크기가 커졌습니다. 또 `BLOCK_ID`가 연속되지 않는다는 점도 봅니다. **익스텐트 안은 연속이지만, 익스텐트끼리는 떨어져 있어도 됩니다.**

### 4단계: 블록 하나에 행이 몇 개 들었나

행의 주소인 ROWID를 풀어 보면 행이 어느 블록에 있는지 알 수 있습니다(2026-12-18 추가 실행).

```sql
select dbms_rowid.rowid_relative_fno(rowid) file_no, dbms_rowid.rowid_block_number(rowid) block_no,
       count(*) rows_in_block
  from shop.customers
 group by dbms_rowid.rowid_relative_fno(rowid), dbms_rowid.rowid_block_number(rowid) order by 2;
```

```text
   FILE_NO   BLOCK_NO ROWS_IN_BLOCK
---------- ---------- -------------
         0        779           233
         0        780            87
         0        781           227
         0        782           227
         0        783           227

5 rows selected.
```

- 1,000행이 779 ~ 783번 블록 5개에 들어 있습니다. 한 블록에 약 230행(평균 행 길이 27바이트)입니다.
- 익스텐트는 776번부터 8블록인데 데이터는 779번부터입니다. 앞쪽 블록은 세그먼트 헤더와 ASSM 비트맵 블록으로 쓰인다고 알려져 있습니다.
- `FILE_NO`가 0으로 나온 것은 `OAW_DATA`가 BIGFILE 테이블스페이스이기 때문입니다. BIGFILE은 파일이 하나뿐이라 ROWID의 파일 번호 자리까지 블록 번호로 쓰는 것으로 알려져 있습니다(BIGFILE은 다음 레슨에서 다룹니다).
- 780번 블록만 87행인 것은 행을 넣는 순서와 공간 관리 방식 때문이며, 실행할 때마다 다를 수 있습니다.

### 5단계: 테이블스페이스 속성 확인하기

블록 크기 · LMT · ASSM · BIGFILE 여부를 한 번에 봅니다.

```sql
col tablespace_name for a12
select tablespace_name, block_size, extent_management, allocation_type,
       segment_space_management, bigfile from dba_tablespaces;
```

```text
TABLESPACE_N BLOCK_SIZE EXTENT_MAN ALLOCATIO SEGMEN BIG
------------ ---------- ---------- --------- ------ ---
SYSTEM             8192 LOCAL      SYSTEM    MANUAL YES
SYSAUX             8192 LOCAL      SYSTEM    AUTO   YES
UNDOTBS1           8192 LOCAL      SYSTEM    MANUAL YES
TEMP               8192 LOCAL      UNIFORM   MANUAL NO
USERS              8192 LOCAL      SYSTEM    AUTO   NO
OAW_DATA           8192 LOCAL      SYSTEM    AUTO   YES

6 rows selected.
```

| 관찰 | 뜻 |
|---|---|
| 모두 `LOCAL` | 모든 테이블스페이스가 LMT입니다. |
| `TEMP`만 `UNIFORM` | 임시 테이블스페이스는 같은 크기 익스텐트를 씁니다. |
| `OAW_DATA` · `USERS` · `SYSAUX`는 `AUTO` | ASSM입니다. 업무 데이터는 ASSM 테이블스페이스에 둡니다. |
| `SYSTEM` · `UNDOTBS1` · `TEMP`는 `MANUAL` | 특수 용도 테이블스페이스라 ASSM 대상이 아닙니다. |
| `OAW_DATA`가 `BIG = YES` | 크기만 지정해 만들었는데 BIGFILE이 됐습니다. 26ai의 기본값 때문입니다. |

### 6단계: 데이터 파일 확인하기

논리 구조의 바닥인 OS 파일을 봅니다(2026-12-18 추가 실행).

```sql
col file_name for a52
select file_id, file_name, tablespace_name, round(bytes/1024/1024) mb, autoextensible,
       round(maxbytes/1024/1024) max_mb from dba_data_files order by file_id;
```

```text
   FILE_ID FILE_NAME                                            TABLESPACE_N         MB AUT     MAX_MB
---------- ---------------------------------------------------- ------------ ---------- --- ----------
        16 /opt/oracle/oradata/FREE/FREEPDB1/system01.dbf       SYSTEM              300 YES   33554432
        17 /opt/oracle/oradata/FREE/FREEPDB1/sysaux01.dbf       SYSAUX              430 YES   33554432
        18 /opt/oracle/oradata/FREE/FREEPDB1/undotbs01.dbf      UNDOTBS1            100 YES   33554432
        19 /opt/oracle/oradata/FREE/FREEPDB1/users01.dbf        USERS                 1 YES      32768
        23 /opt/oracle/oradata/FREE/FREEPDB1/oaw_data01.dbf     OAW_DATA            120 YES        500

5 rows selected.
```

- `OAW_DATA`는 50MB로 만들었는데 120MB가 됐습니다. 자동 확장(`AUTOEXTEND ON NEXT 10m`)으로 늘어난 것이며, 최대 500MB까지 늘어납니다.
- BIGFILE 파일의 `MAX_MB` 33554432(32TB)는 8KB 블록에서 BIGFILE 파일 하나가 가질 수 있는 최대 크기입니다. SMALLFILE인 `USERS`는 32768MB(32GB)가 최대입니다.
- `TEMP`는 여기 나오지 않습니다. 임시 파일은 `DBA_TEMP_FILES`에서 봅니다.

## 자주 하는 오해

- **많이 하는 생각:** "테이블 하나 = 데이터 파일 하나다."
  **실제로는:** 테이블(세그먼트)은 테이블스페이스에 속하고, 테이블스페이스가 데이터 파일을 갖습니다. 한 데이터 파일 안에 여러 테이블이 섞여 있고, 한 테이블이 여러 파일에 걸칠 수도 있습니다.
- **많이 하는 생각:** "익스텐트는 블록을 하나씩 늘려 간다."
  **실제로는:** 공간은 익스텐트 단위로 할당됩니다. AUTOALLOCATE는 처음 64KB(8블록)씩, 세그먼트가 커지면 1MB씩 더 큰 묶음으로 줍니다.
- **많이 하는 생각:** "행을 지우면 세그먼트 크기도 줄어든다."
  **실제로는:** `DELETE`는 블록 안의 공간만 비우고 세그먼트가 가진 익스텐트는 그대로 둡니다. 공간을 돌려받으려면 `SHRINK`, `MOVE`, `TRUNCATE`가 필요합니다([HWM과 세그먼트 공간 회수](../part5-objects/02-hwm-shrink)).
- **많이 하는 생각:** "LMT와 ASSM은 같은 말이다."
  **실제로는:** LMT는 테이블스페이스의 익스텐트를, ASSM은 세그먼트 안의 블록을 관리합니다. LMT이면서 ASSM이 아닌 테이블스페이스(`SYSTEM`)도 있습니다.

## 직접 해 보기

### 문제 1. 관계 맞히기 ⭐

빈칸을 채웁니다. "데이터 파일은 ( ① ) 테이블스페이스에 속한다. 익스텐트는 ( ② ) 블록의 묶음이다. 테이블 하나, 인덱스 하나는 각각 ( ③ )이다."

::: details 정답 보기
① 하나의 ② 연속된 ③ 세그먼트
:::

### 문제 2. 인덱스 세그먼트 크기 ⭐

`SHOP` 스키마의 인덱스 세그먼트만 골라 이름 · 블록 수 · MB를 조회합니다.

::: details 정답 보기
```sql
select segment_name, blocks, round(bytes/1024/1024,2) mb
  from dba_segments where owner='SHOP' and segment_type='INDEX' order by bytes desc;
```

2단계 기준으로 `ORDERS_PK`, `ORDERS_CUST_IX`가 각각 512블록(4MB), `CUSTOMERS_PK`가 8블록입니다. 실행 시점에 따라 값은 다릅니다.
:::

### 문제 3. 익스텐트 크기별 개수 ⭐⭐

`ORDERS` 테이블의 익스텐트를 크기(블록 수)별로 몇 개씩 가졌는지 집계합니다.

::: details 정답 보기
```sql
select blocks, count(*) cnt, sum(blocks) total_blocks
  from dba_extents where owner='SHOP' and segment_name='ORDERS'
 group by blocks order by blocks;
```

3단계 출력 기준이라면 8블록 16개, 128블록 10개입니다. 64KB 익스텐트 16개(합계 1MB)를 다 쓴 뒤 1MB 익스텐트로 넘어가는 AUTOALLOCATE 규칙이 보입니다.
:::

### 문제 4. 어느 테이블스페이스가 ASSM인가 ⭐⭐

ASSM이면서 BIGFILE이 아닌 테이블스페이스를 찾습니다.

::: details 정답 보기
```sql
select tablespace_name from dba_tablespaces
 where segment_space_management='AUTO' and bigfile='NO';
```

5단계 출력 기준으로 `USERS` 하나입니다.
:::

### 문제 5. 세그먼트가 없는 테이블 ⭐⭐⭐

`create table shop.empty_t (id number);`로 테이블을 만든 직후 `DBA_SEGMENTS`에 `EMPTY_T`가 보일까요? 이유와 확인 방법을 적습니다. 확인한 뒤에는 `drop table shop.empty_t purge;`로 지웁니다.

::: details 정답 보기
보이지 않습니다. 오라클은 기본으로 **지연 세그먼트 생성**(deferred segment creation, `DEFERRED_SEGMENT_CREATION=TRUE`)을 써서, 첫 행이 들어갈 때 세그먼트를 만듭니다. `DBA_TABLES.SEGMENT_CREATED`가 `NO`로 나옵니다.

```sql
select table_name, segment_created from dba_tables where owner='SHOP' and table_name='EMPTY_T';
select count(*) from dba_segments where owner='SHOP' and segment_name='EMPTY_T';
```

이 SQL은 이 레슨에서 실행하지 않았으므로 출력을 싣지 않습니다. 세그먼트가 없어도 테이블은 테이블스페이스에 "속해" 있습니다. 다음 레슨에서 세그먼트 없는 테이블 때문에 테이블스페이스 `DROP`이 ORA-01549로 거부되는 것을 봅니다.
:::

## 확인 퀴즈

1. 블록 · 익스텐트 · 세그먼트 · 테이블스페이스를 작은 것부터 순서대로 쓰고, 이 중 물리 구조와 직접 연결되는 것은 무엇인가요?
2. 한 세그먼트의 익스텐트들이 서로 다른 데이터 파일에 있을 수 있나요? 한 익스텐트가 두 데이터 파일에 걸칠 수 있나요?
3. LMT와 ASSM은 각각 무엇을 비트맵으로 관리하나요?
4. AUTOALLOCATE 테이블스페이스에서 작은 테이블의 첫 익스텐트는 8KB 블록 기준 몇 블록인가요?
5. `DB_BLOCK_SIZE`를 운영 중에 16KB로 바꿀 수 있나요?

::: details 정답 보기
1. 블록 → 익스텐트 → 세그먼트 → 테이블스페이스. 테이블스페이스가 데이터 파일(물리)과 연결되고, 블록은 OS 블록 여러 개로 구성됩니다.
2. 앞 질문은 **예**(세그먼트는 같은 테이블스페이스의 여러 파일에 익스텐트를 가질 수 있습니다), 뒤 질문은 **아니요**(익스텐트는 한 파일 안의 연속 블록입니다).
3. LMT는 테이블스페이스의 **익스텐트** 사용 여부를, ASSM은 세그먼트 안 **블록**의 여유 공간 상태를 관리합니다.
4. 8블록(64KB)입니다.
5. 바꿀 수 없습니다. 블록 크기는 DB를 만들 때 정해지며 spfile로 바꾸려 하면 ORA-32016이 납니다. 다른 블록 크기가 꼭 필요하면 `DB_nK_CACHE_SIZE`를 설정하고 그 크기의 테이블스페이스를 따로 만드는 방법이 있습니다.
:::

## 정리

- 저장 구조는 블록 → 익스텐트 → 세그먼트 → 테이블스페이스(논리)와 데이터 파일(물리)로 이루어집니다.
- 데이터 파일은 한 테이블스페이스에만, 익스텐트는 한 파일 안에서 연속, 세그먼트는 한 테이블스페이스 안에 있습니다.
- AUTOALLOCATE는 64KB 익스텐트 16개 뒤 1MB 익스텐트로 넘어가는 것을 `DBA_EXTENTS`로 확인했습니다.
- LMT는 익스텐트를, ASSM은 블록을 비트맵으로 관리합니다. 업무 테이블스페이스는 LMT + ASSM입니다.
- 26ai에서 크기만 지정해 만든 `OAW_DATA`는 BIGFILE이 됐습니다.

## 다음 단계

세그먼트를 담을 그릇을 직접 만들어 봅니다. [테이블스페이스 생성 · 확장 · 삭제](./02-tablespace)로 넘어갑니다.
