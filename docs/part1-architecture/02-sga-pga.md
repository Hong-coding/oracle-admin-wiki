---
title: '메모리 구조: SGA와 PGA'
---

# 메모리 구조: SGA와 PGA

<LessonMeta level="초급" :minutes="40" prev="인스턴스는 메모리(SGA)와 백그라운드 프로세스, 데이터베이스는 세 종류의 파일이라는 것을 배웠습니다." />

## 이번에 배울 것

- SGA와 PGA의 차이: 함께 쓰는 메모리와 혼자 쓰는 메모리
- SGA 구성 요소: 데이터베이스 버퍼 캐시 · 공유 풀(라이브러리 캐시 · 딕셔너리 캐시) · 리두 로그 버퍼 · 라지 풀 · 자바 풀 · 스트림 풀 · 고정 SGA
- PGA에 들어 있는 것: 정렬 · 해시 작업 영역, 세션 정보, 커서 상태
- 메모리 관리 방식: 수동 · ASMM(`SGA_TARGET`) · AMM(`MEMORY_TARGET`)
- 그래뉼(granule)과 크기를 자동으로 바꿀 수 있는 구성 요소
- `SHOW SGA`, `V$SGAINFO`, `V$SGA_DYNAMIC_COMPONENTS`, `V$PGASTAT`으로 실습 DB의 메모리 읽기

## 먼저 알아 둘 것

- 인스턴스 = SGA + 백그라운드 프로세스([인스턴스와 데이터베이스](./01-instance-database)).
- **블록**(block)은 오라클이 데이터 파일을 읽고 쓰는 최소 단위입니다. 실습 DB는 한 블록이 8KB(`DB_BLOCK_SIZE=8192`)입니다.
- **파싱**(parsing)은 SQL 문을 문법 검사하고, 테이블 · 권한을 확인하고, 실행 계획(어떤 순서와 방법으로 데이터를 읽을지)을 만드는 과정입니다. 자세한 흐름은 [SELECT · UPDATE · COMMIT이 처리되는 과정](./04-sql-commit-flow)에서 봅니다.

## 비유로 이해하기

**식당 주방**을 생각해 봅니다.

- **SGA**는 요리사 모두가 함께 쓰는 **공용 주방**입니다.
  - **버퍼 캐시**는 **냉장고**입니다. 창고(디스크)에서 가져온 재료(데이터 블록)를 넣어 두고, 다음 주문에서 바로 꺼내 씁니다. 창고까지 가는 것보다 훨씬 빠릅니다.
  - **공유 풀**은 **레시피 책꽂이**입니다. 한 번 만든 레시피(실행 계획)를 꽂아 두면, 같은 주문(같은 SQL)이 왔을 때 다시 연구하지 않고 바로 씁니다.
  - **리두 로그 버퍼**는 **주문 기록 메모판**입니다. 무엇을 바꿨는지 짧게 적어 두면, 기록 담당(LGWR)이 수시로 장부(리두 로그 파일)에 옮겨 적습니다.
- **PGA**는 요리사마다 가진 **개인 도마**입니다. 재료를 썰고 정렬하는 일(정렬 · 해시)은 각자 도마에서 하고, 다른 요리사와 나누지 않습니다.

## 개념 설명

### SGA와 PGA

```mermaid
flowchart TD
  subgraph sga["SGA (모든 프로세스가 공유)"]
    bc["데이터베이스 버퍼 캐시"]
    sp["공유 풀<br/>라이브러리 캐시 · 딕셔너리 캐시"]
    rb["리두 로그 버퍼"]
    lp["라지 풀 · 자바 풀 · 스트림 풀"]
  end
  s1["서버 프로세스 1<br/>PGA"] --> sga
  s2["서버 프로세스 2<br/>PGA"] --> sga
  b1["백그라운드 프로세스<br/>PGA"] --> sga
```

SGA 하나를 모든 서버 프로세스와 백그라운드 프로세스가 함께 씁니다. PGA는 프로세스마다 하나씩 따로 있습니다.

| 항목 | SGA(System Global Area) | PGA(Program Global Area) |
|---|---|---|
| 누가 쓰나 | 인스턴스의 **모든 프로세스가 공유** | **프로세스 하나가 독점** |
| 언제 생기나 | 인스턴스 시작(NOMOUNT) 때 한 번 | 프로세스가 생길 때마다 |
| 담는 것 | 데이터 블록, 실행 계획, 딕셔너리 정보, 리두 | 정렬 · 해시 작업 공간, 세션 변수, 커서 상태 |
| 크기 파라미터 | `SGA_TARGET`, `SGA_MAX_SIZE` | `PGA_AGGREGATE_TARGET`(목표), `PGA_AGGREGATE_LIMIT`(상한) |
| 확인하는 뷰 | `V$SGA`, `V$SGAINFO`, `V$SGASTAT` | `V$PGASTAT`, `V$PROCESS` |

### SGA 구성 요소

수료 평가에서 가장 자주 나오는 표입니다.

| 구성 요소 | 담는 것 | 왜 필요한가 | 자동 크기 조정 |
|---|---|---|---|
| **데이터베이스 버퍼 캐시** | 데이터 파일에서 읽은 **데이터 블록**의 사본 | 같은 블록을 다시 읽을 때 디스크 I/O를 피함. 변경도 여기서 먼저 일어남 | O |
| **공유 풀** | **라이브러리 캐시**(SQL 문 · 실행 계획 · PL/SQL), **데이터 딕셔너리 캐시**(테이블 · 열 · 권한 정보), 결과 캐시 | 같은 SQL을 다시 파싱하지 않음(소프트 파싱) | O |
| **리두 로그 버퍼** | 변경 내역(리두 항목) | LGWR이 모아서 리두 로그 파일에 씀 | X(`LOG_BUFFER`, 시작 시 고정) |
| **라지 풀** | 공유 서버의 세션 메모리, RMAN 백업 버퍼, 병렬 쿼리 메시지 | 큰 메모리 요청을 공유 풀과 분리해 조각화를 막음 | O |
| **자바 풀** | DB 안에서 실행하는 자바 코드의 메모리 | 자바 저장 프로시저를 쓸 때 | O |
| **스트림 풀** | Data Pump · GoldenGate 등의 큐 메모리 | 데이터 이동 작업 | O |
| **고정 SGA** | 인스턴스 상태 등 내부 관리 정보 | 오라클 내부용. 작고 크기가 정해져 있음 | X |
| 공유 I/O 풀 | SecureFiles LOB의 대용량 I/O | 26ai · 19c 모두 있음 | O |
| In-Memory 영역 | 열 형식 인메모리 데이터 | `INMEMORY_SIZE`를 설정할 때만 | - |

::: warning 라이선스
In-Memory 열 저장소(Database In-Memory)는 Enterprise Edition의 별도 옵션으로 알려져 있습니다(일부 버전은 작은 크기를 기본 제공). 운영에서 쓰기 전에 담당 부서 · 라이선스 계약을 확인합니다.
:::

**버퍼 캐시**와 **공유 풀** 두 가지가 SGA의 대부분을 차지하고, 성능 문제의 상당수가 이 둘과 관련됩니다.

- 버퍼 캐시가 작으면 같은 블록을 디스크에서 계속 다시 읽습니다(물리적 읽기 증가).
- 공유 풀이 작거나, SQL에 값을 직접 박아 넣어(`where id = 1`, `where id = 2` ...) 매번 다른 SQL이 되면 실행 계획을 재사용하지 못하고 하드 파싱이 늘어납니다. 바인드 변수(`where id = :id`)를 쓰는 이유입니다.

### PGA

PGA에는 프로세스 하나만 쓰는 정보가 들어갑니다.

| PGA 영역 | 담는 것 |
|---|---|
| SQL 작업 영역 | 정렬(`ORDER BY`, `GROUP BY`), 해시 조인, 비트맵 병합의 중간 결과 |
| 세션 메모리 | 로그인 정보, 세션 변수(전용 서버일 때) |
| 비공개 SQL 영역 | 바인드 변수 값, 커서의 실행 상태 |

정렬할 데이터가 PGA 작업 영역보다 크면 넘치는 부분을 **TEMP 테이블스페이스**(디스크)에 썼다가 다시 읽습니다. 그래서 큰 정렬이 많은 배치는 PGA 크기와 TEMP 공간이 함께 중요합니다(Part 3-4).

### 메모리 관리 방식

| 방식 | 설정 | 오라클이 자동으로 하는 일 | 실습 DB |
|---|---|---|---|
| 수동 | `DB_CACHE_SIZE`, `SHARED_POOL_SIZE` 등을 하나하나 | 없음 | - |
| **ASMM**(자동 공유 메모리 관리) | `SGA_TARGET` + `PGA_AGGREGATE_TARGET` | SGA 안에서 구성 요소끼리 크기를 옮김 | **이 방식** |
| AMM(자동 메모리 관리) | `MEMORY_TARGET` | SGA와 PGA 사이에서도 옮김 | 쓰지 않음(`memory_target`=0) |

ASMM에서는 `SGA_TARGET` 안에서 버퍼 캐시 · 공유 풀 · 라지 풀 · 자바 풀 · 스트림 풀의 크기를 백그라운드 프로세스 **MMAN**(Memory Manager)이 부하에 따라 옮깁니다. 이 레슨을 쓰면서 확인해 보니 `SHARED_POOL_SIZE`와 `DB_CACHE_SIZE`가 둘 다 `0`이었습니다. 0은 "최솟값을 정하지 않고 자동에 맡긴다"는 뜻입니다.

::: info 19c에서는
19c도 ASMM · AMM을 모두 지원합니다. 다만 AMM(`MEMORY_TARGET`)은 리눅스의 HugePages와 함께 쓸 수 없어서, 메모리가 큰 리눅스 운영 서버에서는 보통 ASMM + HugePages를 씁니다. 이 권장 사항은 26ai에서도 같은 것으로 알려져 있습니다.
:::

### 그래뉼

SGA 구성 요소의 크기는 **그래뉼**(granule) 단위로 늘고 줍니다. 그래뉼 크기는 SGA 전체 크기에 따라 정해지며, 실습 DB는 16MB입니다(아래 실습 2단계). 그래서 공유 풀이 384MB, 라지 풀이 16MB처럼 16MB의 배수로 잡혀 있습니다.

## 실습

### 1단계. SGA 전체 크기 보기

**무엇을 확인하나:** `SHOW SGA`의 다섯 줄 읽기

```sql
show sga
```

```text
Total System Global Area 1603452272 bytes
Fixed Size                  5086576 bytes
Variable Size             436207616 bytes
Database Buffers         1157627904 bytes
Redo Buffers                4530176 bytes
```

| 줄 | 뜻 | 약 |
|---|---|---|
| Total System Global Area | SGA 전체 | 1529MB |
| Fixed Size | 고정 SGA | 5MB |
| Variable Size | 공유 풀 · 라지 풀 · 자바 풀 · 스트림 풀 등 크기가 변하는 영역 | 416MB |
| Database Buffers | 버퍼 캐시 | 1104MB |
| Redo Buffers | 리두 로그 버퍼 | 4MB |

같은 다섯 줄이 `STARTUP` 할 때도 찍힙니다(Part 0-2의 `docker logs`, Part 2-2). Variable Size와 Database Buffers는 ASMM이 크기를 옮기면 바뀝니다. 실제로 Part 2-2에서 다시 시작했을 때는 Variable Size 452984832, Database Buffers 1140850688로 조금 달랐습니다.

### 2단계. 구성 요소별 크기

**무엇을 확인하나:** `V$SGAINFO`로 구성 요소 크기와 자동 조정 여부

```sql
col name for a36
select name, round(bytes/1024/1024) mb, resizeable from v$sgainfo;
```

```text
NAME                                         MB RES
------------------------------------ ---------- ---
Fixed SGA Size                                5 No
Redo Buffers                                  4 No
Buffer Cache Size                          1104 Yes
In-Memory Area Size                           0 No
Vector Memory Area Size                       0 No
Shared Pool Size                            384 Yes
Large Pool Size                              16 Yes
Java Pool Size                                0 Yes
Streams Pool Size                             0 Yes
Shared IO Pool Size                          80 Yes
Data Transfer Cache Size                      0 Yes
Granule Size                                 16 No
Maximum SGA Size                           1529 No
Startup overhead in Shared Pool             224 No
Free SGA Memory Available                    16

15 rows selected.
```

- `RESIZEABLE`이 `Yes`인 것이 ASMM이 크기를 옮길 수 있는 구성 요소입니다. 고정 SGA와 리두 버퍼는 `No`입니다.
- 버퍼 캐시(1104MB)와 공유 풀(384MB)이 대부분을 차지합니다.
- 자바 풀 · 스트림 풀이 0인 것은 아직 쓰는 일이 없어서입니다. 이 레슨을 쓰면서 다시 조회했을 때는 Data Pump 실습(Part 6) 뒤라 `V$SGASTAT`에 스트림 풀 32MB가 보였습니다. 필요할 때 ASMM이 다른 구성 요소에서 메모리를 가져옵니다.
- `Vector Memory Area Size`는 26ai의 AI 벡터 검색용 영역입니다.

::: info 19c에서는
19c의 `V$SGAINFO`에는 `Vector Memory Area Size` 줄이 없습니다. 벡터 검색(AI Vector Search)은 23ai부터 들어온 기능입니다.
:::

### 3단계. 지금 잡혀 있는 동적 구성 요소

**무엇을 확인하나:** 크기가 0보다 큰 구성 요소만 보기

```sql
select component, current_size/1024/1024 mb from v$sga_dynamic_components where current_size>0;
```

```text
COMPONENT                                                                MB
---------------------------------------------------------------- ----------
shared pool                                                             384
large pool                                                               16
DEFAULT buffer cache                                                   1024
Shared IO Pool                                                           80

4 rows selected.
```

`DEFAULT buffer cache`가 1024MB로 `V$SGAINFO`의 1104MB와 다릅니다. `V$SGAINFO`의 Buffer Cache Size는 공유 I/O 풀 80MB를 포함한 값으로 보입니다(1024 + 80 = 1104). 뷰마다 계산 기준이 조금씩 다르므로, 비교할 때는 같은 뷰끼리 비교합니다.

### 4단계. 메모리 파라미터

**무엇을 확인하나:** 어떤 관리 방식으로 메모리를 잡았는지

```sql
show parameter sga_target
show parameter pga_aggregate
show parameter memory_target
```

```text
NAME                                 TYPE        VALUE
------------------------------------ ----------- ------------------------------
sga_target                           big integer 1536M

NAME                                 TYPE        VALUE
------------------------------------ ----------- ------------------------------
pga_aggregate_limit                  big integer 2G
pga_aggregate_target                 big integer 512M

NAME                                 TYPE        VALUE
------------------------------------ ----------- ------------------------------
memory_target                        big integer 0
```

- `SGA_TARGET` 1536M가 설정되어 있고 `MEMORY_TARGET`이 0이므로 **ASMM**입니다.
- `SGA_TARGET` 1536M + `PGA_AGGREGATE_TARGET` 512M = **2GB**. 26ai Free의 메모리 한도(SGA + PGA 2GB)에 딱 맞춰 둔 값입니다.
- `PGA_AGGREGATE_TARGET`은 **목표**일 뿐 넘을 수 있습니다. 넘지 못하게 막는 **상한**은 `PGA_AGGREGATE_LIMIT`(2G)입니다. 상한에 닿으면 PGA를 가장 많이 쓰는 세션의 호출이 중단됩니다.

### 5단계. PGA 사용량

**무엇을 확인하나:** PGA 목표와 실제 사용량

```sql
select name, round(value/1024/1024,1) mb from v$pgastat
 where unit='bytes'
   and name in ('aggregate PGA target parameter','total PGA allocated','total PGA inuse','maximum PGA allocated');
```

```text
NAME                                         MB
------------------------------------ ----------
aggregate PGA target parameter              512
total PGA inuse                           288.8
total PGA allocated                       403.1
maximum PGA allocated                     468.4
aggregate PGA target parameter                0
total PGA inuse                              .1
total PGA allocated                          .1
maximum PGA allocated                      16.1

8 rows selected.
```

- 같은 이름이 두 번씩 나옵니다. 이 레슨을 쓰면서 `CON_ID`를 함께 조회해 보니 앞의 네 줄은 `CON_ID` 0(인스턴스 전체), 뒤의 네 줄은 `CON_ID` 3(`FREEPDB1`)이었습니다. 인스턴스 전체를 볼 때는 앞의 네 줄을 읽습니다.
- `total PGA allocated` 403MB는 지금 프로세스들에 할당된 PGA 합계, `maximum PGA allocated` 468MB는 인스턴스 시작 후 최댓값입니다. 목표 512MB 안에 있습니다.
- 값은 실행할 때마다 다릅니다.

### 6단계. 공유 풀 안에 무엇이 있나

**무엇을 확인하나:** `V$SGASTAT`으로 풀 안의 세부 영역 보기

이 레슨을 쓰면서 추가로 조회한 결과입니다. 크기가 큰 여섯 줄만 봅니다.

```sql
select pool, name, round(bytes/1024/1024) mb
  from (select pool, name, bytes from v$sgastat where pool is not null order by bytes desc)
 where rownum<=6;
```

```text
POOL           NAME                                         MB
-------------- ------------------------------------ ----------
shared pool    free memory                                  53
streams pool   free memory                                  32
shared pool    SQLA                                         32
shared pool    KGLH0                                        25
shared pool    SQLA                                         22
large pool     free memory                                  16

6 rows selected.
```

`SQLA`는 SQL 영역(실행 계획 등), `KGLH0`은 라이브러리 캐시 객체의 메모리로 알려져 있습니다. 이런 내부 이름은 버전마다 바뀌고 문서화되지 않은 것이 많으므로 외울 필요는 없습니다. `free memory`가 계속 0에 가깝고 `ORA-04031`(공유 메모리 할당 실패)이 나면 공유 풀이 부족한 것입니다(Part 8-4).

## 자주 하는 오해

- **많이 하는 생각:** "PGA도 SGA처럼 모든 프로세스가 함께 쓴다."
  **실제로는:** PGA는 프로세스마다 따로 있는 비공개 메모리입니다. 이름의 "Global"에 속지 않습니다. 함께 쓰는 것은 SGA뿐입니다.
- **많이 하는 생각:** "COMMIT 하면 리두 로그 버퍼 내용이 버퍼 캐시로 간다."
  **실제로는:** 리두 로그 버퍼의 내용은 LGWR이 **리두 로그 파일**로 씁니다. 버퍼 캐시의 바뀐 블록은 DBWn이 **데이터 파일**로 씁니다. 두 흐름은 따로입니다(Part 1-3, 1-4).
- **많이 하는 생각:** "`PGA_AGGREGATE_TARGET`을 넘으면 오류가 난다."
  **실제로는:** 목표값이라 넘을 수 있습니다. 강제 상한은 `PGA_AGGREGATE_LIMIT`입니다.
- **많이 하는 생각:** "버퍼 캐시는 클수록 무조건 좋다."
  **실제로는:** 어느 정도를 넘으면 효과가 줄고, 다른 구성 요소(공유 풀)나 PGA에 쓸 메모리를 빼앗습니다. 운영에서는 `V$DB_CACHE_ADVICE` 같은 조언 뷰로 적정 크기를 판단합니다(Part 8-4).

## 직접 해 보기

### 문제 1. 영역 고르기 ⭐

다음 정보는 SGA의 어느 영역(또는 PGA)에 있나요?

1. `SELECT * FROM shop.orders WHERE cust_id = :b1`의 실행 계획
2. `ORDERS` 테이블의 블록 하나
3. `UPDATE`로 바뀐 값의 변경 기록
4. 내 세션의 `ORDER BY` 중간 결과
5. `SHOP.ORDERS` 테이블에 어떤 열이 있는지에 대한 정보

::: details 정답 보기
1. 공유 풀 — 라이브러리 캐시
2. 데이터베이스 버퍼 캐시
3. 리두 로그 버퍼
4. PGA — SQL 작업 영역(넘치면 TEMP)
5. 공유 풀 — 데이터 딕셔너리 캐시
:::

### 문제 2. 메모리 관리 방식 판별 ⭐

어떤 DB에서 `memory_target`=4G, `sga_target`=0이라면 어떤 메모리 관리 방식인가요?

::: details 정답 보기
AMM(자동 메모리 관리)입니다. `MEMORY_TARGET` 4G 안에서 오라클이 SGA와 PGA의 몫을 자동으로 나눕니다.
:::

### 문제 3. SGA 합계 맞춰 보기 ⭐⭐

1단계 `SHOW SGA`의 Fixed Size + Variable Size + Database Buffers + Redo Buffers가 Total과 같은지 계산해 봅니다.

::: details 정답 보기
5,086,576 + 436,207,616 + 1,157,627,904 + 4,530,176 = 1,603,452,272 bytes로, Total System Global Area와 정확히 같습니다.
:::

### 문제 4. 그래뉼 ⭐⭐

2단계 출력에서 그래뉼 크기는 몇 MB인가요? 공유 풀 384MB는 그래뉼 몇 개인가요?

::: details 정답 보기
그래뉼은 16MB이고, 384 ÷ 16 = 24개입니다. SGA 구성 요소는 그래뉼 단위로 늘고 줄기 때문에 크기가 16MB의 배수입니다.
:::

### 문제 5. 내 세션의 PGA ⭐⭐⭐

`V$PROCESS`에는 프로세스별 `PGA_USED_MEM`, `PGA_ALLOC_MEM` 열이 있습니다. 백그라운드 프로세스 중 PGA를 가장 많이 할당한 다섯 개를 찾는 SQL을 씁니다.

::: details 정답 보기
```sql
select pname, round(pga_alloc_mem/1024/1024,1) alloc_mb
  from v$process
 where pname is not null
 order by pga_alloc_mem desc
 fetch first 5 rows only;
```

`PNAME`이 있는 행이 백그라운드 프로세스입니다. `FETCH FIRST`는 12c부터 쓸 수 있습니다. 결과는 직접 실행해 확인합니다(이 위키에는 출력을 싣지 않았습니다).
:::

## 확인 퀴즈

1. SGA와 PGA의 가장 큰 차이는 무엇인가요?
2. 한 번 만든 SQL 실행 계획을 재사용할 수 있게 저장하는 SGA 영역은 어디인가요?
3. 크기를 시작 후 자동으로 바꿀 수 **없는** SGA 구성 요소 두 가지는 무엇인가요?
4. ASMM과 AMM은 각각 어떤 파라미터로 설정하나요?
5. RMAN 백업 버퍼와 공유 서버의 세션 메모리는 주로 어느 풀에서 잡나요?

::: details 정답 보기
1. SGA는 인스턴스의 모든 프로세스가 공유하고, PGA는 프로세스 하나가 독점합니다.
2. 공유 풀의 라이브러리 캐시입니다.
3. 리두 로그 버퍼(`LOG_BUFFER`)와 고정 SGA입니다.
4. ASMM은 `SGA_TARGET`(+ `PGA_AGGREGATE_TARGET`), AMM은 `MEMORY_TARGET`입니다.
5. 라지 풀입니다.
:::

## 정리

- SGA는 모든 프로세스가 공유하는 메모리, PGA는 프로세스마다 따로 있는 메모리입니다.
- SGA의 핵심은 버퍼 캐시(데이터 블록), 공유 풀(실행 계획 · 딕셔너리 정보), 리두 로그 버퍼(변경 기록)이고, 라지 · 자바 · 스트림 풀이 특수 용도를 맡습니다.
- PGA에는 정렬 · 해시 작업 영역과 세션 정보가 있고, 작업 영역이 부족하면 TEMP를 씁니다.
- 실습 DB는 ASMM(`SGA_TARGET` 1536M + `PGA_AGGREGATE_TARGET` 512M = Free 한도 2GB)이며, 구성 요소 크기는 16MB 그래뉼 단위로 움직입니다.
- 확인은 `SHOW SGA`, `V$SGAINFO`, `V$SGA_DYNAMIC_COMPONENTS`, `V$PGASTAT`으로 합니다.

## 다음 단계

메모리를 실제로 읽고 쓰는 일꾼들을 만나 봅니다. [프로세스 구조: 서버 프로세스와 백그라운드 프로세스](./03-processes)로 넘어갑니다.
