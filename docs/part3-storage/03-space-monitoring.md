---
title: '공간 사용률 점검과 부족 대응'
---

# 공간 사용률 점검과 부족 대응

<LessonMeta level="중급" :minutes="40" prev="테이블스페이스를 만들고 늘리고 지우는 법, BIGFILE과 SMALLFILE의 차이를 배웠습니다." />

## 이번에 배울 것

- 테이블스페이스 사용률을 보는 두 가지 기준: **할당된 크기 기준**과 **최대 크기 기준**
- `DBA_TABLESPACE_USAGE_METRICS` · `DBA_DATA_FILES` · `DBA_FREE_SPACE`로 사용률 계산하기
- TEMP 사용량은 다른 뷰(`DBA_TEMP_FREE_SPACE`)로 보기, 그리고 단위 함정
- 공간이 모자랄 때 나는 오류 번호(ORA-01653 · ORA-01654 · ORA-01652 · ORA-01688)
- 공간 부족 대응 순서: 확인 → 원인 세그먼트 찾기 → 공간 확보 → 재발 방지
- 서버 경고 임계값과 재개 가능 공간 할당(RESUMABLE) 개념

## 먼저 알아 둘 것

- 테이블스페이스를 늘리는 세 가지 방법(파일 크기 변경 · 자동 확장 · 파일 추가)과 BIGFILE에서는 파일 추가가 안 된다는 점을 [테이블스페이스 생성 · 확장 · 삭제](./02-tablespace)에서 배웠습니다.
- 이 레슨의 SQL은 SYSDBA로 접속해 `alter session set container=FREEPDB1;` 후 실행합니다. 공간은 PDB마다 따로 봐야 합니다.

## 비유로 이해하기

휴대폰 저장 공간을 생각해 봅니다.

- 설정 화면에 "128GB 중 100GB 사용"이라고 나오면 사용률은 78%입니다. 이것이 **할당된 크기 기준** 사용률입니다.
- 그런데 휴대폰에 메모리 카드를 꽂으면 최대 1TB까지 늘릴 수 있다고 해 봅니다. 그러면 "최대 1TB 중 100GB", 즉 10%라고 볼 수도 있습니다. 이것이 **최대 크기 기준** 사용률입니다(자동 확장).
- 두 숫자 중 어느 쪽만 보면 판단이 틀립니다. 지금 칸은 거의 찼지만 늘릴 여지가 있는지, 늘릴 여지까지 다 썼는지를 함께 봐야 합니다.
- 그리고 "메모리 카드를 꽂을 수 있다"는 말은 **카드 슬롯(디스크)에 실제로 여유가 있을 때만** 의미가 있습니다.

## 개념 설명

### 두 가지 사용률

```mermaid
flowchart LR
  used["사용 중<br/>세그먼트가 차지"] --> alloc["할당된 크기<br/>지금 파일 크기"]
  free["빈 공간<br/>DBA_FREE_SPACE"] --> alloc
  alloc --> maxs["최대 크기<br/>MAXSIZE까지 자동 확장"]
  grow["아직 늘지 않은 부분"] --> maxs
```

데이터 파일의 현재 크기(할당된 크기)는 "사용 중"과 "빈 공간"으로 나뉘고, 자동 확장이 켜져 있으면 그 위에 "아직 늘지 않았지만 늘 수 있는 부분"이 더해져 최대 크기가 됩니다.

| 기준 | 계산 | 보는 곳 | 해석 |
|---|---|---|---|
| 할당된 크기 기준 | (할당 − 빈 공간) ÷ 할당 | `DBA_DATA_FILES` + `DBA_FREE_SPACE` | 지금 파일이 얼마나 찼나. 자동 확장이 켜져 있으면 높아도 괜찮을 수 있음 |
| 최대 크기 기준 | 사용 ÷ 최대 크기 | `DBA_TABLESPACE_USAGE_METRICS` | 더 늘 수 있는 한도까지 얼마나 찼나. 운영 경고는 보통 이 기준 |

`DBA_TABLESPACE_USAGE_METRICS`의 `USED_SPACE`와 `TABLESPACE_SIZE`는 **블록 수**입니다. MB로 보려면 블록 크기(8192)를 곱합니다. `TABLESPACE_SIZE`는 자동 확장을 감안한 최대 크기이므로, 디스크 여유가 그만큼 있다는 뜻은 아닙니다.

### 공간이 모자랄 때의 오류

| 오류 | 메시지 요지 | 무엇이 못 늘었나 |
|---|---|---|
| ORA-01653 | unable to extend table ... in tablespace ... | 테이블 세그먼트 |
| ORA-01654 | unable to extend index ... | 인덱스 세그먼트 |
| ORA-01688 | unable to extend table ... partition ... | 테이블 파티션 |
| ORA-01652 | unable to extend temp segment ... | 정렬용 임시 세그먼트(TEMP, 또는 영구 테이블스페이스에서 인덱스를 만드는 중) |
| ORA-30036 | unable to extend segment ... in undo tablespace | UNDO 세그먼트(다음 레슨) |
| ORA-01950 | insufficient quota | 공간이 아니라 **할당량** 문제 |

이 레슨에서는 공간 부족 오류를 직접 재현하지 않았습니다. 오류 메시지는 공식 오류 설명의 요지만 옮겼습니다.

### 대응 순서

```mermaid
flowchart TD
  a["경보 또는 ORA-01653"] --> b["어느 테이블스페이스인가<br/>사용률 · 최대 크기 확인"]
  b --> c["무엇이 커졌나<br/>큰 세그먼트 · 증가 추이"]
  c --> d{"정상 증가인가?"}
  d -->|"예"| e["공간 확보<br/>RESIZE · MAXSIZE 상향 · 파일 추가"]
  d -->|"아니요"| f["원인 제거<br/>잘못된 적재 · 임시 테이블 정리"]
  e --> g["재발 방지<br/>임계값 · 증가 예측 · 디스크 증설 계획"]
  f --> g
```

공간 부족은 "공간을 늘리는 것"으로 끝내지 않습니다. 무엇이 왜 커졌는지 확인한 뒤, 정상적인 증가면 공간을 늘리고, 잘못된 적재나 지우지 않은 작업 테이블 때문이면 원인을 없앱니다. 마지막으로 경고 임계값과 증가 추이를 보고 다음 증설 시점을 정합니다.

공간을 확보하는 방법을 정리합니다.

| 방법 | 즉시성 | 주의 |
|---|---|---|
| 데이터 파일 `RESIZE` · `MAXSIZE` 상향 | 즉시 | 디스크 여유 확인 |
| 파일 추가(SMALLFILE) | 즉시 | 26ai 기본 BIGFILE은 불가 |
| 휴지통 비우기(`PURGE`) | 즉시 | 지운 테이블을 되살릴 수 없게 됨 |
| 세그먼트 축소(`SHRINK`) · 재구성(`MOVE`) | 작업 시간 필요 | Part 5에서 다룸. 업무 시간에는 영향 검토 |
| 불필요한 데이터 삭제 | 업무 확인 필요 | `DELETE`만으로는 테이블스페이스 공간이 돌아오지 않음 |

## 실습

출력은 2026-12-17에 실습 컨테이너(26ai Free 23.26.4)에서 실행한 결과입니다. 일부는 레슨을 쓰면서 2026-12-18에 추가로 실행했으며, 그 사이 다른 실습으로 데이터가 늘어 숫자가 다릅니다. 크기는 실행할 때마다 다릅니다.

### 1단계: 최대 크기 기준 사용률

무엇을 확인하는지: 어느 테이블스페이스가 한도에 가까운지.

```sql
col tablespace_name for a12
select tablespace_name, round(used_space*8192/1024/1024,1) used_mb,
       round(tablespace_size*8192/1024/1024) max_mb, round(used_percent,1) pct
  from dba_tablespace_usage_metrics order by pct desc;
```

```text
TABLESPACE_N    USED_MB     MAX_MB        PCT
------------ ---------- ---------- ----------
OAW_DATA           22.2        500        4.4
SYSAUX            380.6     936668          0
UNDOTBS1           25.1   33554432          0
SYSTEM            290.9     936558          0
USERS                .1      32768          0

5 rows selected.
```

- `OAW_DATA`는 22.2MB를 써서 최대 500MB의 4.4%입니다. 만들 때 `MAXSIZE 500m`을 줬기 때문에 최대가 500MB로 나옵니다.
- `SYSTEM` · `SYSAUX` · `UNDOTBS1`은 BIGFILE이고 최대 크기를 거의 제한하지 않아(수백 GB ~ 32TB) 사용률이 0%로 나옵니다. **이 숫자를 보고 "공간 걱정 없음"이라고 판단하면 안 됩니다.** 실제 한계는 디스크 여유입니다.

### 2단계: 할당된 크기 기준 사용률

무엇을 확인하는지: 지금 파일 안에 빈 공간이 얼마나 남았는지.

```sql
select df.tablespace_name, round(sum(df.bytes)/1024/1024) alloc_mb,
       round(nvl(fs.free,0)/1024/1024) free_mb
  from dba_data_files df
  left join (select tablespace_name, sum(bytes) free from dba_free_space group by tablespace_name) fs
    on fs.tablespace_name=df.tablespace_name
 group by df.tablespace_name, fs.free order by 1;
```

```text
TABLESPACE_N   ALLOC_MB    FREE_MB
------------ ---------- ----------
OAW_DATA             50         28
SYSAUX              410         29
SYSTEM              300          9
UNDOTBS1            100         75
USERS                 1          1

5 rows selected.
```

- `SYSTEM`은 할당된 300MB 중 9MB만 비어 있어 할당 기준으로는 97% 찼습니다. 1단계에서는 0%였습니다. 같은 테이블스페이스라도 기준에 따라 이렇게 다르게 보입니다.
- `SYSTEM`은 자동 확장이 켜져 있어 지금 당장 문제는 아닙니다. 다만 자동 확장이 일어날 때마다 디스크를 쓰므로 디스크 여유를 함께 봅니다.
- 1단계의 `OAW_DATA` 사용량(22.2MB)과 2단계의 할당 − 빈 공간(50 − 28 = 22MB)이 거의 같습니다. 두 계산이 같은 사실을 다른 각도로 보여 줍니다.

### 3단계: 빈 공간이 쪼개져 있는지 보기

빈 공간의 합계뿐 아니라 **가장 큰 연속 조각**도 봅니다(2026-12-18 추가 실행).

```sql
select tablespace_name, round(sum(bytes)/1024/1024,1) free_mb, count(*) pieces,
       round(max(bytes)/1024/1024,1) largest_mb
  from dba_free_space group by tablespace_name order by 1;
```

```text
TABLESPACE_N    FREE_MB     PIECES LARGEST_MB
------------ ---------- ---------- ----------
OAW_DATA           89.8         10         74
SYSAUX             19.5          7         10
SYSTEM              6.9          3        6.5
UNDOTBS1              5          1          5
USERS                .9          1         .9

5 rows selected.
```

`OAW_DATA`의 빈 공간 89.8MB는 10조각으로 나뉘어 있고 가장 큰 조각은 74MB입니다. 익스텐트는 한 조각 안에서 연속으로 잡혀야 하므로, 다음 익스텐트 크기보다 큰 조각이 없으면 합계가 넉넉해도 확장에 실패할 수 있습니다. AUTOALLOCATE에서는 익스텐트 크기가 작게 시작해 이런 일이 드물지만, 아주 큰 `UNIFORM` 익스텐트를 쓰는 테이블스페이스에서는 확인할 가치가 있습니다.

### 4단계: 무엇이 공간을 쓰나

무엇을 확인하는지: 테이블스페이스에서 가장 큰 세그먼트(2026-12-18 추가 실행).

```sql
col owner for a8
col segment_name for a20
select * from (
  select owner, segment_name, segment_type, tablespace_name, round(bytes/1024/1024,1) mb
    from dba_segments where tablespace_name='OAW_DATA' order by bytes desc)
 where rownum<=5;
```

```text
OWNER    SEGMENT_NAME         SEGMENT_TYPE       TABLESPACE_NAME                        MB
-------- -------------------- ------------------ ------------------------------ ----------
SHOP     ORDERS               TABLE              OAW_DATA                               11
SHOP     ORDERS_CUST_IX       INDEX              OAW_DATA                                7
SHOP     ORDERS_PK            INDEX              OAW_DATA                                6
HANBIT   T1                   TABLE              OAW_DATA                               .1
SHOP     CUSTOMERS_PK         INDEX              OAW_DATA                               .1

5 rows selected.
```

`ORDERS` 테이블과 그 인덱스 두 개가 대부분을 차지합니다. 인덱스 합계(13MB)가 테이블(11MB)보다 큽니다. 인덱스도 공간을 꽤 쓴다는 점을 잊지 않습니다. `HANBIT.T1`은 Part 4 실습에서 만든 테이블입니다. 운영에서는 이 결과를 매일 저장해 두면 "어제보다 무엇이 얼마나 늘었는지"를 비교할 수 있습니다.

### 5단계: TEMP 사용량 보기와 단위 함정

TEMP는 `DBA_DATA_FILES`가 아니라 `DBA_TEMP_FILES`, `DBA_TEMP_FREE_SPACE`로 봅니다. 처음 실습에서는 `DBA_TEMP_FREE_SPACE`의 값을 블록 수로 착각하고 8192를 곱했습니다.

```sql
select tablespace_name, round(tablespace_size*8192/1024/1024) total_mb,
       round(free_space*8192/1024/1024) free_mb from dba_temp_free_space;
```

```text
TABLESPACE   TOTAL_MB    FREE_MB
---------- ---------- ----------
TEMP           163840     155648

1 row selected.
```

TEMP가 160GB로 나왔는데, 실습 컨테이너에 이런 TEMP가 있을 리 없습니다. `DBA_TEMP_FREE_SPACE`의 크기 열은 **바이트** 단위이므로 8192를 곱하면 안 됩니다. 고친 질의입니다(2026-12-18 추가 실행).

```sql
select tablespace_name, round(tablespace_size/1024/1024) total_mb,
       round(allocated_space/1024/1024) alloc_mb, round(free_space/1024/1024) free_mb
  from dba_temp_free_space;
```

```text
TABLESPACE_N   TOTAL_MB   ALLOC_MB    FREE_MB
------------ ---------- ---------- ----------
TEMP                 20         10         19

1 row selected.
```

TEMP는 20MB입니다. **뷰마다 단위(블록 · 바이트)가 다르므로**, 숫자가 이상하면 먼저 단위를 의심합니다.

| 뷰 | 크기 열 단위 |
|---|---|
| `DBA_TABLESPACE_USAGE_METRICS` | 블록 |
| `DBA_DATA_FILES.BYTES` · `DBA_FREE_SPACE.BYTES` · `DBA_SEGMENTS.BYTES` | 바이트 |
| `DBA_SEGMENTS.BLOCKS` · `DBA_EXTENTS.BLOCKS` | 블록 |
| `DBA_TEMP_FREE_SPACE` | 바이트 |

### 6단계: 경고 임계값 확인

오라클은 테이블스페이스 사용률이 임계값을 넘으면 서버 경고(alert)를 남깁니다. 테이블스페이스별로 따로 정한 임계값을 봅니다(2026-12-18 추가 실행, 출력의 접힌 줄은 그대로 두었습니다).

```sql
col metrics_name for a30
col warning_value for a8
col critical_value for a8
col object_name for a12
select metrics_name, warning_operator, warning_value, critical_operator, critical_value,
       object_type, object_name
  from dba_thresholds where metrics_name like 'Tablespace%';
```

```text
METRICS_NAME                   WARNING_OPER WARNING_ CRITICAL_OPE CRITICAL
------------------------------ ------------ -------- ------------ --------
OBJECT_TYPE                                                      OBJECT_NAME
---------------------------------------------------------------- ------------
Tablespace Space Usage         DO NOT CHECK <SYSTEM- DO_NOT_CHECK 0
                                            GENERATE
                                            D THRESH
                                            OLD>
TABLESPACE                                                       UNDOTBS1_TEM
                                                                 P
...
TABLESPACE                                                       TEMP

3 rows selected.
```

UNDO와 TEMP는 "검사하지 않음(DO NOT CHECK)"으로 설정돼 있습니다. 두 테이블스페이스는 "가득 찬 것처럼 보여도 정상"인 경우가 많아서입니다(다음 레슨). 나머지 테이블스페이스는 DB 전체 기본값을 따르며, 기본값은 경고 85% · 위험 97%로 알려져 있습니다. 기본 임계값은 `DBMS_SERVER_ALERT` 패키지로 바꿀 수 있습니다. 공식 문서에서 확인한 뒤 씁니다.

::: tip 재개 가능 공간 할당(RESUMABLE)
대량 적재 중 공간이 모자라면 보통 그 문장이 실패하고 롤백됩니다. `RESUMABLE_TIMEOUT`(이 실습 DB는 0, 꺼짐)을 설정하거나 세션에서 `ALTER SESSION ENABLE RESUMABLE`을 하면, 실패 대신 정해진 시간 동안 **멈춰서 기다리고** 그사이 DBA가 공간을 늘리면 이어서 진행합니다. 멈춘 작업은 `DBA_RESUMABLE`에서 봅니다. 이 기능은 이 실습에서 실행하지 않았습니다.
:::

## 자주 하는 오해

- **많이 하는 생각:** "`DBA_TABLESPACE_USAGE_METRICS`가 0%면 공간 걱정이 없다."
  **실제로는:** 최대 크기가 32TB처럼 크면 비율은 0%로 나옵니다. 실제 한계는 디스크입니다. 디스크 여유(OS의 `df` 등)를 함께 봅니다.
- **많이 하는 생각:** "할당 기준 사용률 97%면 바로 늘려야 한다."
  **실제로는:** 자동 확장이 켜져 있고 `MAXSIZE`와 디스크에 여유가 있으면 스스로 늘어납니다. 최대 크기 기준과 디스크 여유를 함께 보고 판단합니다.
- **많이 하는 생각:** "필요 없는 행을 `DELETE`하면 테이블스페이스에 공간이 생긴다."
  **실제로는:** 비워진 블록은 그 세그먼트가 계속 갖고 있어 다른 세그먼트는 쓸 수 없습니다. 테이블스페이스로 돌려주려면 `SHRINK` · `MOVE` · `TRUNCATE`가 필요합니다([HWM과 세그먼트 공간 회수](../part5-objects/02-hwm-shrink)).
- **많이 하는 생각:** "TEMP가 거의 다 할당돼 있으면 TEMP가 부족한 것이다."
  **실제로는:** TEMP는 한 번 할당한 익스텐트를 재사용하려고 들고 있습니다. 할당량보다 `FREE_SPACE`와 ORA-01652 발생 여부를 봅니다.

## 직접 해 보기

### 문제 1. 사용률 상위 테이블스페이스 ⭐

최대 크기 기준 사용률이 80%를 넘는 테이블스페이스만 MB 단위로 보여 주는 SQL을 씁니다.

::: details 정답 보기
```sql
select tablespace_name, round(used_space*8192/1024/1024) used_mb,
       round(tablespace_size*8192/1024/1024) max_mb, round(used_percent,1) pct
  from dba_tablespace_usage_metrics where used_percent > 80 order by pct desc;
```

블록 크기가 8KB가 아닌 테이블스페이스가 섞여 있다면 `DBA_TABLESPACES.BLOCK_SIZE`와 조인해서 곱합니다. 이 실습 DB에서는 결과가 없을 것입니다.
:::

### 문제 2. 데이터 파일별 할당 · 최대 ⭐

`OAW_DATA`의 데이터 파일별 현재 크기 · 최대 크기 · 자동 확장 여부를 봅니다.

::: details 정답 보기
```sql
select file_name, round(bytes/1024/1024) mb, autoextensible, round(maxbytes/1024/1024) max_mb,
       increment_by*8192/1024/1024 next_mb
  from dba_data_files where tablespace_name='OAW_DATA';
```

`INCREMENT_BY`는 블록 수이므로 블록 크기를 곱해야 MB가 됩니다. 이것도 단위 함정입니다.
:::

### 문제 3. 오류 번호로 대응 고르기 ⭐⭐

새벽 배치가 ORA-01654로 실패했습니다. 무엇이 못 늘었고, 무엇부터 확인하나요?

::: details 정답 보기
**인덱스** 세그먼트가 확장하지 못했습니다. 오류 메시지에 나온 인덱스 이름과 테이블스페이스로 (1) 그 테이블스페이스의 최대 크기 기준 사용률과 디스크 여유, (2) 그 인덱스가 갑자기 커졌는지(대량 적재 여부)를 확인합니다. 정상 증가면 데이터 파일 `MAXSIZE`를 늘리고 배치를 다시 돌립니다.
:::

### 문제 4. 증가 추이 저장 ⭐⭐⭐

매일 세그먼트 크기를 저장해 증가량을 비교하려고 합니다. 저장용 테이블과 매일 넣을 `INSERT`, 어제와 비교하는 `SELECT`를 설계합니다. 테이블은 `OAW_DATA`에 둡니다.

::: details 정답 보기
```sql
create table shop.seg_hist (snap_dt date, owner varchar2(128), segment_name varchar2(128),
  segment_type varchar2(30), tablespace_name varchar2(30), mb number) tablespace oaw_data;

insert into shop.seg_hist
select trunc(sysdate), owner, segment_name, segment_type, tablespace_name, round(bytes/1024/1024,1)
  from dba_segments where owner='SHOP';
commit;

select t.segment_name, y.mb yesterday_mb, t.mb today_mb, t.mb - y.mb diff_mb
  from shop.seg_hist t join shop.seg_hist y
    on y.owner=t.owner and y.segment_name=t.segment_name and y.snap_dt=t.snap_dt-1
 where t.snap_dt=trunc(sysdate) order by diff_mb desc;
```

`SHOP` 사용자로 `DBA_SEGMENTS`를 읽으려면 권한이 필요하므로, 실제로는 DBA 계정이나 점검 전용 계정에 만듭니다. 매일 실행은 [DBMS_SCHEDULER로 작업 자동화](../part8-operation/05-scheduler)에서 다룹니다. 실습이 끝나면 `drop table shop.seg_hist purge;`로 지웁니다. 이 SQL은 이 레슨에서 실행하지 않았습니다.
:::

### 문제 5. 출력 해석 ⭐⭐

2단계 출력에서 `UNDOTBS1`은 할당 100MB에 빈 공간 75MB였습니다. 그런데 2026-12-18에 다시 보니 빈 공간이 5MB였습니다(3단계). UNDO 테이블스페이스가 부족해진 것일까요?

::: details 정답 보기
꼭 그렇지는 않습니다. UNDO 공간은 트랜잭션이 끝난 뒤에도 `UNDO_RETENTION` 동안 남겨 두었다가(UNEXPIRED) 이후 재사용(EXPIRED)합니다. `DBA_FREE_SPACE`에는 EXPIRED 공간이 빈 공간으로 잡히지 않으므로, UNDO는 "꽉 차 보이는 것"이 정상일 수 있습니다. 그래서 임계값도 DO NOT CHECK로 돼 있습니다. UNDO는 `DBA_UNDO_EXTENTS`의 상태별 크기와 ORA-30036 · ORA-01555 발생 여부로 판단합니다(다음 레슨).
:::

## 확인 퀴즈

1. `DBA_TABLESPACE_USAGE_METRICS`의 `USED_SPACE` 단위는 무엇인가요?
2. 할당 기준 사용률과 최대 크기 기준 사용률은 각각 무엇을 알려 주나요?
3. ORA-01653과 ORA-01950의 차이는?
4. TEMP 테이블스페이스의 크기와 빈 공간은 어떤 뷰로 보나요?
5. 공간 부족 대응에서 "공간을 늘리기" 전에 확인할 것은 무엇인가요?

::: details 정답 보기
1. 블록 수입니다. MB로 보려면 블록 크기를 곱합니다.
2. 할당 기준은 지금 파일이 얼마나 찼는지, 최대 크기 기준은 자동 확장 한도까지 얼마나 찼는지 알려 줍니다. 경보는 보통 최대 크기 기준으로 겁니다.
3. ORA-01653은 테이블 세그먼트가 공간이 없어 확장하지 못한 것, ORA-01950은 공간과 관계없이 사용자 할당량이 없는 것입니다.
4. `DBA_TEMP_FREE_SPACE`(바이트 단위)와 `DBA_TEMP_FILES`입니다.
5. 어떤 세그먼트가 왜 커졌는지(정상 증가인지, 잘못된 적재인지)와 디스크 여유입니다.
:::

## 정리

- 사용률은 할당 기준과 최대 크기 기준 두 가지로 보고, 디스크 여유를 함께 확인합니다.
- `DBA_TABLESPACE_USAGE_METRICS`는 블록 단위, `DBA_TEMP_FREE_SPACE`는 바이트 단위입니다. 숫자가 이상하면 단위부터 의심합니다.
- 공간 부족 오류는 테이블(01653) · 인덱스(01654) · 임시(01652) · UNDO(30036)로 나뉘고, 01950은 할당량 문제입니다.
- 대응은 확인 → 원인 세그먼트 → 공간 확보 → 재발 방지 순서이고, 큰 세그먼트를 매일 기록해 두면 원인을 빨리 찾습니다.
- UNDO · TEMP는 "꽉 차 보이는 것"이 정상일 수 있어 다른 기준으로 봅니다.

## 다음 단계

꽉 차 보여도 정상인 두 테이블스페이스, [UNDO와 TEMP 테이블스페이스](./04-undo-temp)로 넘어갑니다.
