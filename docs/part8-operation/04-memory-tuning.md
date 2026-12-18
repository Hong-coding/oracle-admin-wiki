---
title: 메모리 크기 점검과 조정
---

# 메모리 크기 점검과 조정

<LessonMeta level="고급" :minutes="40" prev="AWR · ASH · ADDM과 Statspack의 차이, 그리고 Diagnostics Pack 라이선스 주의점을 배웠습니다." />

## 이번에 배울 것

- 메모리 관리 방식 세 가지: 수동 · ASMM(SGA_TARGET) · AMM(MEMORY_TARGET)
- `V$MEMORY_DYNAMIC_COMPONENTS`로 SGA 구성 요소가 자동으로 늘고 줄어든 흔적 보기
- 조언 뷰(advice view) 읽기: `V$DB_CACHE_ADVICE`, `V$SGA_TARGET_ADVICE`, `V$PGA_TARGET_ADVICE`
- 적중률(hit ratio)과 하드 파싱 비율을 계산하고, 비율만으로 판단하면 안 되는 이유
- 메모리 파라미터를 바꾸는 절차와 되돌리는 방법

## 먼저 알아 둘 것

- **SGA**(System Global Area)는 모든 세션이 함께 쓰는 공유 메모리(버퍼 캐시 · 공유 풀 · 리두 버퍼 등), **PGA**(Program Global Area)는 서버 프로세스마다 따로 쓰는 메모리(정렬 · 해시 조인 작업 공간 등)입니다. [메모리 구조: SGA와 PGA](../part1-architecture/02-sga-pga)에서 배웠습니다.
- 파라미터를 `SCOPE=MEMORY` · `SPFILE` · `BOTH`로 바꾸는 방법은 [초기화 파라미터: SPFILE과 PFILE](../part2-instance/03-parameters)에서 배웠습니다.
- **하드 파싱**(hard parse)은 공유 풀에 없는 SQL을 처음부터 분석해 실행 계획을 만드는 일, **소프트 파싱**은 이미 있는 계획을 재사용하는 일입니다([SELECT · UPDATE · COMMIT이 처리되는 과정](../part1-architecture/04-sql-commit-flow)).

## 비유로 이해하기

식당 주방을 생각해 봅니다.

- **버퍼 캐시**는 냉장고입니다. 자주 쓰는 재료가 냉장고에 있으면 창고(디스크)까지 가지 않아도 됩니다.
- **공유 풀**은 레시피 꽂이입니다. 같은 요리를 또 주문받으면 레시피를 새로 쓰지 않고 꺼내 봅니다(소프트 파싱).
- **PGA**는 요리사마다 쓰는 개인 도마입니다. 도마가 작으면 재료를 바닥(TEMP 테이블스페이스)에 내려놓고 일해야 합니다.

주방 전체 면적(SGA_TARGET)이 정해져 있을 때, 오라클은 냉장고와 레시피 꽂이 크기를 상황에 따라 자동으로 조절합니다. **조언 뷰**는 "냉장고를 두 배로 키우면 창고에 가는 횟수가 얼마나 줄지"를 오라클이 미리 계산해 둔 표입니다.

## 개념 설명

### 메모리 관리 방식

```mermaid
flowchart TD
  amm["AMM<br/>MEMORY_TARGET 하나로 SGA+PGA 전체"] --> sga["SGA"]
  amm --> pga["PGA"]
  asmm["ASMM<br/>SGA_TARGET + PGA_AGGREGATE_TARGET"] --> sga
  asmm --> pga
  sga --> bc["버퍼 캐시"]
  sga --> sp["공유 풀"]
  sga --> etc["large · java · streams pool"]
```

| 방식 | 정하는 파라미터 | 오라클이 자동으로 하는 일 | 쓰임 |
|---|---|---|---|
| 수동 | `DB_CACHE_SIZE`, `SHARED_POOL_SIZE` 등 하나하나 | 없음 | 특별한 이유가 있을 때만 |
| ASMM(Automatic Shared Memory Management) | `SGA_TARGET`, `PGA_AGGREGATE_TARGET` | SGA 안에서 버퍼 캐시 · 공유 풀 등의 비율 조절 | 운영 DB에서 가장 흔함 |
| AMM(Automatic Memory Management) | `MEMORY_TARGET` | SGA와 PGA 사이의 비율까지 조절 | 작은 DB. Linux에서 HugePages와 함께 쓸 수 없음 |

이 실습 이미지는 **ASMM**입니다. `sga_target=1536m`, `pga_aggregate_target=512m`으로 설정되어 있습니다([2-3 실습](../part2-instance/03-parameters)에서 만든 PFILE 백업에서 확인).

::: info Free 에디션의 메모리 제한
Oracle Database Free는 사용할 수 있는 메모리가 약 2GB로 제한된다고 알려져 있습니다. 이 이미지의 SGA 1,536MB + PGA 512MB = 2,048MB도 이 범위에 맞춘 값으로 보입니다. 정확한 제한은 Free 공식 문서에서 확인합니다. 운영 DB의 메모리 크기는 서버 메모리와 업무량에 따라 훨씬 큽니다.
:::

### 조언 뷰의 생김새

조언 뷰는 **지금 크기를 1(`SIZE_FACTOR` 또는 `..._FACTOR`)로 두고, 0.5배 · 2배 등으로 바꿨을 때의 예상값**을 행마다 보여 줍니다.

| 뷰 | 바꿔 보는 것 | 예상값 열 | 좋은 신호 |
|---|---|---|---|
| `V$DB_CACHE_ADVICE` | 버퍼 캐시 크기 | `ESTD_PHYSICAL_READS` | 크기를 늘려도 물리 읽기가 거의 안 줄면 지금 크기로 충분 |
| `V$SGA_TARGET_ADVICE` | SGA_TARGET | `ESTD_DB_TIME` | 늘려도 DB time이 그대로면 충분 |
| `V$PGA_TARGET_ADVICE` | PGA_AGGREGATE_TARGET | `ESTD_PGA_CACHE_HIT_PERCENTAGE`, `ESTD_OVERALLOC_COUNT` | 지금 크기에서 `ESTD_OVERALLOC_COUNT`가 0 |
| `V$SHARED_POOL_ADVICE` | 공유 풀 크기 | `ESTD_LC_TIME_SAVED` | 늘려도 절약 시간이 거의 안 늘면 충분 |

조언 뷰는 `statistics_level`이 `TYPICAL` 이상일 때 채워지고, 인스턴스가 시작된 뒤 쌓인 작업량을 근거로 계산합니다. 재시작 직후나 작업이 거의 없는 실습 DB에서는 예측의 근거가 빈약합니다.

## 실습

SYSDBA로 CDB 루트에서 실행합니다. 모두 조회이며 파라미터는 바꾸지 않습니다.

### 1단계. SGA 구성 요소가 자동으로 움직인 흔적

확인할 것: 지금 크기, 최소 크기, 크기가 바뀐 횟수와 마지막 변경 종류.

```sql
col component for a24
select component, round(current_size/1024/1024) cur_mb, round(min_size/1024/1024) min_mb,
       oper_count, last_oper_type
  from v$memory_dynamic_components
 where current_size > 0;
```

```text
COMPONENT                    CUR_MB     MIN_MB OPER_COUNT LAST_OPER_TYP
------------------------ ---------- ---------- ---------- -------------
shared pool                     448        400          3 GROW
large pool                       16         16          0 STATIC
streams pool                     32          0          2 GROW
SGA Target                     1536       1536          0 STATIC
DEFAULT buffer cache            928        928          5 SHRINK
Shared IO Pool                   80         80          0 STATIC
PGA Target                      512        512          0 STATIC

7 rows selected.
```

- `SGA Target` 1,536MB는 고정(`STATIC`)이고, 그 안에서 **공유 풀은 400 → 448MB로 3번 늘었고(GROW), 버퍼 캐시는 5번 줄었습니다(SHRINK)**. 실습에서 서로 다른 SQL을 아주 많이 실행해 공유 풀이 더 필요했고, ASMM이 버퍼 캐시에서 떼어 준 것입니다.
- `streams pool`이 0 → 32MB로 늘어난 것은 Data Pump 실습([6-1 expdp](../part6-movement/01-expdp))처럼 스트림 풀을 쓰는 기능이 돌았기 때문으로 보입니다.
- 변경 이력은 `V$MEMORY_RESIZE_OPS`에서 시각과 함께 볼 수 있습니다. 공유 풀이 하루에도 여러 번 늘고 줄면 하드 파싱이 많은지 의심합니다.

### 2단계. 버퍼 캐시 조언

확인할 것: 버퍼 캐시를 줄이거나 늘렸을 때 예상 물리 읽기.

```sql
select size_for_estimate mb, size_factor, estd_physical_reads
  from v$db_cache_advice
 where name = 'DEFAULT' and size_factor in (0.5,0.75,1,1.25,1.5,2);
```

```text
        MB SIZE_FACTOR ESTD_PHYSICAL_READS
---------- ----------- -------------------
       928           1               38323

1 row selected.
```

0.5배 · 2배 같은 행을 기대했는데 **지금 크기(1배) 한 줄만** 나왔습니다. 조언 뷰의 `SIZE_FACTOR`는 0.1 단위의 깔끔한 값이 아니라, 크기를 일정 단위(granule)로 나눠 계산한 값(예: 0.0968, 0.4839)이라서 `in (0.5, ...)` 조건에 정확히 맞는 행이 1배밖에 없었던 것입니다. 조언 뷰는 조건 없이 전체를 보거나 범위로 고릅니다.

```sql
select size_for_estimate mb, size_factor, estd_physical_reads
  from v$db_cache_advice
 where name = 'DEFAULT' and size_factor between 0.4 and 2.1
 order by size_factor;
```

(이 범위 조회는 실습 때 실행하지 않아 출력을 싣지 않습니다. 직접 해 보기 문제 1에서 해 봅니다.)

### 3단계. PGA 조언

확인할 것: PGA 목표값을 절반 · 두 배로 바꿨을 때 예상 적중률과 초과 할당 횟수.

```sql
select pga_target_for_estimate/1024/1024 mb, pga_target_factor,
       estd_pga_cache_hit_percentage hit, estd_overalloc_count
  from v$pga_target_advice
 where pga_target_factor in (0.5,1,2);
```

```text
        MB PGA_TARGET_FACTOR        HIT ESTD_OVERALLOC_COUNT
---------- ----------------- ---------- --------------------
       256                .5         82                   21
       512                 1        100                    6
      1024                 2        100                    0

3 rows selected.
```

- **지금(512MB)**: 예상 적중률 100%이지만 `ESTD_OVERALLOC_COUNT`가 **6**입니다. 초과 할당(over-allocation)은 PGA 목표값이 너무 작아서 오라클이 목표를 넘겨 메모리를 줄 수밖에 없었던 횟수입니다. 오라클 문서는 이 값이 0이 되는 크기 이상을 권장합니다.
- **절반(256MB)**: 적중률 82%, 초과 할당 21회 → 줄이면 정렬 · 해시 작업이 TEMP로 넘쳐 느려질 것으로 예측됩니다.
- **두 배(1,024MB)**: 초과 할당 0회.

수치만 보면 PGA를 늘리라는 신호지만, 이 실습 DB는 Free의 메모리 제한 안에서 SGA와 PGA를 나눠 쓰므로 PGA를 늘리려면 SGA를 줄여야 합니다. 조언 뷰는 **한 구성 요소만 본 예측**이라는 점을 기억합니다.

### 4단계. SGA 조언

확인할 것: SGA_TARGET을 바꿨을 때 예상 DB time.

```sql
select sga_size, sga_size_factor, estd_db_time
  from v$sga_target_advice
 where sga_size_factor in (0.5,0.75,1,1.5);
```

```text
  SGA_SIZE SGA_SIZE_FACTOR ESTD_DB_TIME
---------- --------------- ------------
       768              .5          280
      1152             .75          158
      1536               1          156
      2304             1.5          156

4 rows selected.
```

- 1,536MB(지금)에서 2,304MB로 늘려도 예상 DB time은 **156 그대로** → SGA를 늘려도 이득이 없습니다.
- 1,152MB로 줄이면 158로 거의 같고, 768MB로 반을 줄이면 **280으로 크게 늘어납니다**.

즉 이 DB의 SGA는 "더 늘릴 필요는 없고, 약간 줄여도 버틴다"는 예측입니다. 3단계와 합치면, 메모리를 재배치한다면 SGA를 조금 줄이고 PGA를 늘리는 쪽이 후보가 됩니다(실습 DB에서는 바꾸지 않습니다).

### 5단계. 적중률과 하드 파싱 비율

확인할 것: 버퍼 캐시 적중률과 하드 파싱 비율을 계산해 보고, 그 의미의 한계를 이해합니다.

```sql
select name, value from v$sysstat
 where name in ('session logical reads','physical reads','parse count (total)',
                'parse count (hard)','execute count');
select namespace, gets, gethitratio from v$librarycache where namespace in ('SQL AREA');
```

```text
NAME                                                                  VALUE
---------------------------------------------------------------- ----------
session logical reads                                              56233042
physical reads                                                        55540
parse count (total)                                                  306855
parse count (hard)                                                    55184
execute count                                                        820792

5 rows selected.


NAMESPACE                                                              GETS GETHITRATIO
---------------------------------------------------------------- ---------- -----------
SQL AREA                                                             121845  .557396693

1 row selected.
```

계산해 봅니다.

| 지표 | 계산 | 값 |
|---|---|---|
| 버퍼 캐시 적중률 | 1 − 물리 읽기 ÷ 논리 읽기 = 1 − 55,540 ÷ 56,233,042 | 약 **99.9%** |
| 하드 파싱 비율 | 하드 파싱 ÷ 전체 파싱 = 55,184 ÷ 306,855 | 약 **18%** |
| 라이브러리 캐시(SQL AREA) 적중률 | `GETHITRATIO` | 약 **56%** |

버퍼 캐시 적중률은 아주 높고, 하드 파싱 비율과 라이브러리 캐시 적중률은 나빠 보입니다. 하지만 이 실습 DB는 **매번 다른 문장(리터럴 값이 박힌 DDL · DML · 딕셔너리 조회)을 한두 번씩 실행**하고 인스턴스를 여러 번 재시작했으므로, 같은 SQL을 반복 실행하는 업무 DB와 비교할 수 없습니다.

::: tip 비율은 증상이지 목표가 아닙니다
"적중률 99%"는 좋은 성능을 보장하지 않습니다. 쓸데없이 많은 블록을 읽는 SQL은 적중률을 오히려 높입니다(모두 메모리에서 읽으니까). 성능 판단은 [01 레슨](./01-sessions-waits)의 DB time · 대기 이벤트와 시간을 많이 쓴 SQL로 합니다. 비율은 평소 값과 비교해 갑자기 변했을 때 원인을 찾는 실마리로만 씁니다. 하드 파싱이 업무 DB에서 높다면 애플리케이션이 바인드 변수를 쓰는지 확인합니다.
:::

### 메모리 파라미터를 바꾸는 절차(예시)

아래는 **예시(실행하지 않음)** 입니다. 실습 DB는 Free의 메모리 제한이 있으므로 따라 하지 않습니다.

1. **현재 값 기록 · 백업**: `show parameter sga` · `show parameter pga`, `create pfile='/tmp/init_before.ora' from spfile;`
2. **조언 뷰 근거 확인**: 3 · 4단계처럼 바꾸려는 크기에서 이득이 있는지 확인합니다. 서버의 남은 메모리(OS · 다른 프로세스 포함)도 확인합니다.
3. **변경**
   ```sql
   -- SGA_TARGET은 SGA_MAX_SIZE 이하에서만 동적으로 바꿀 수 있습니다
   alter system set sga_target = 1280M scope=both;
   alter system set pga_aggregate_target = 768M scope=both;
   ```
4. **확인**: `V$MEMORY_DYNAMIC_COMPONENTS`, 경고 로그, 며칠간 AWR · Statspack 비교.
5. **되돌리기**: 같은 명령으로 원래 값을 넣거나, 기동이 안 되면 1번의 PFILE로 `startup pfile=...` 후 `create spfile from pfile;`([2-3 레슨](../part2-instance/03-parameters)).

::: warning 함께 확인할 것
- `SGA_MAX_SIZE`보다 큰 `SGA_TARGET`은 재시작해야 반영됩니다(`SGA_MAX_SIZE` 자체가 정적 파라미터).
- `PGA_AGGREGATE_LIMIT`는 PGA 사용량의 강제 상한입니다. 넘으면 세션이 오류로 끊길 수 있으므로 PGA 목표를 늘릴 때 함께 봅니다.
- 메모리를 서버 물리 메모리에 너무 가깝게 잡으면 OS가 스왑을 써서 DB 전체가 느려집니다.
:::

::: info 19c에서는
조언 뷰와 `V$MEMORY_DYNAMIC_COMPONENTS`의 구성은 19c에서도 같습니다. Linux 운영 서버에서는 HugePages(큰 메모리 페이지)를 쓰기 위해 AMM 대신 ASMM을 쓰는 경우가 대부분입니다. 19c에는 Free 같은 2GB 제한이 없으므로 SGA · PGA 크기가 수십 GB인 경우도 흔합니다.
:::

## 자주 하는 오해

- **많이 하는 생각:** "버퍼 캐시 적중률이 99%면 성능 문제는 없다."
  **실제로는:** 비효율적인 SQL이 같은 블록을 수백만 번 읽어도 적중률은 99%가 넘습니다. 성능은 DB time과 SQL별 시간으로 판단합니다.
- **많이 하는 생각:** "메모리는 많이 줄수록 빨라진다."
  **실제로는:** 4단계처럼 SGA를 1.5배로 늘려도 예상 DB time이 그대로인 경우가 많습니다. 조언 뷰에서 이득이 확인될 때만 늘리고, OS 몫을 남겨 둡니다.
- **많이 하는 생각:** "ASMM을 쓰면 공유 풀 크기는 신경 쓸 필요가 없다."
  **실제로는:** 1단계처럼 자동으로 늘고 줄지만, 하드 파싱이 지나치면 공유 풀이 계속 커지며 버퍼 캐시를 빼앗습니다. 크기 변동이 잦으면 원인(바인드 변수 미사용 등)을 찾아야 합니다.
- **많이 하는 생각:** "조언 뷰의 `SIZE_FACTOR`는 0.5, 1.5처럼 딱 떨어진다."
  **실제로는:** 2단계 실습처럼 granule 단위로 계산된 값이라 딱 떨어지지 않는 경우가 있습니다. `BETWEEN`이나 전체 조회로 봅니다.

## 직접 해 보기

### 문제 1. 버퍼 캐시 조언 전체 보기 ⭐

2단계에서 한 줄만 나온 버퍼 캐시 조언을 범위 조건으로 다시 조회하고, 지금 크기보다 커질 때 예상 물리 읽기가 어떻게 변하는지 보세요.

::: details 정답 보기
```sql
select size_for_estimate mb, round(size_factor,2) factor, estd_physical_reads
  from v$db_cache_advice
 where name = 'DEFAULT' and size_factor between 0.4 and 2.1
 order by size_factor;
```
커질수록 `ESTD_PHYSICAL_READS`가 줄어들다가 어느 지점부터 거의 변하지 않으면, 그 지점이 "더 키워도 이득이 적은" 크기입니다. 값은 인스턴스가 시작된 뒤의 작업량에 따라 다릅니다.
:::

### 문제 2. 공유 풀 조언 ⭐

`V$SHARED_POOL_ADVICE`에서 공유 풀 크기별 예상 절약 시간(`ESTD_LC_TIME_SAVED`)을 보세요.

::: details 정답 보기
```sql
select shared_pool_size_for_estimate mb, shared_pool_size_factor factor, estd_lc_time_saved
  from v$shared_pool_advice
 order by factor;
```
크기를 늘려도 `ESTD_LC_TIME_SAVED`가 거의 늘지 않으면 지금 크기로 충분하다는 뜻입니다.
:::

### 문제 3. 크기 변경 이력 ⭐⭐

SGA 구성 요소의 크기가 언제 어떻게 바뀌었는지 시각 순으로 보세요.

::: details 정답 보기
```sql
col component for a22
select to_char(start_time,'MM-DD HH24:MI:SS') t, component, oper_type,
       round(initial_size/1024/1024) from_mb, round(final_size/1024/1024) to_mb, status
  from v$memory_resize_ops
 order by start_time;
```
1단계의 `OPER_COUNT`(공유 풀 3회 GROW, 버퍼 캐시 5회 SHRINK)에 해당하는 행이 보일 것입니다.
:::

### 문제 4. 메모리 재배치 판단 ⭐⭐⭐

3 · 4단계 출력만으로 "SGA를 1,152MB로 줄이고 PGA를 896MB로 늘리자"는 제안이 나왔습니다. 이 제안의 근거와 위험, 실행 전에 더 확인할 것을 정리하세요.

::: details 정답 보기
- **근거**: SGA 0.75배(1,152MB)의 예상 DB time 158은 지금(156)과 거의 같고, PGA는 지금 크기에서 초과 할당이 6회라 늘리면 0이 될 것으로 예측됩니다.
- **위험**: 조언 뷰는 인스턴스 시작 이후의 작업량만 근거로 하며, 실습 DB처럼 작업이 불규칙하면 예측이 빗나갈 수 있습니다. 버퍼 캐시가 줄면 특정 시간대(배치 등)의 물리 읽기가 늘 수 있습니다.
- **더 확인할 것**: 업무량이 대표적인 기간(며칠~몇 주)의 조언 뷰 · AWR/Statspack 추이, TEMP 사용량(`V$TEMPSEG_USAGE`)과 `direct path write temp` 대기, `PGA_AGGREGATE_LIMIT`, 서버 메모리 여유. 변경은 PFILE 백업 후 하고, 변경 전후 보고서를 비교합니다.
:::

## 확인 퀴즈

1. ASMM과 AMM은 각각 어떤 파라미터로 메모리를 관리하나요?
2. 이 실습 DB에서 공유 풀과 버퍼 캐시는 각각 어떻게 움직였나요?
3. `V$PGA_TARGET_ADVICE`에서 지금 크기의 `ESTD_OVERALLOC_COUNT`가 0보다 크면 무엇을 뜻하나요?
4. 버퍼 캐시 적중률이 99%라도 성능이 나쁠 수 있는 이유는 무엇인가요?
5. `SGA_TARGET`을 `SGA_MAX_SIZE`보다 크게 바꾸려면 무엇이 필요한가요?

::: details 정답 보기
1. ASMM은 `SGA_TARGET`과 `PGA_AGGREGATE_TARGET`, AMM은 `MEMORY_TARGET` 하나로 관리합니다.
2. 공유 풀은 3번 늘어 448MB(GROW), 버퍼 캐시는 5번 줄어 928MB(SHRINK)가 되었습니다.
3. PGA 목표값이 작아서 오라클이 목표를 넘겨 메모리를 줄 수밖에 없었다는 뜻이며, 목표값을 늘리라는 신호입니다.
4. 비효율적인 SQL이 같은 블록을 메모리에서 반복해서 읽어도 적중률은 높게 나오기 때문입니다. 성능은 DB time과 SQL별 시간으로 판단합니다.
5. `SGA_MAX_SIZE`는 정적 파라미터이므로 SPFILE에서 함께 늘리고 인스턴스를 재시작해야 합니다.
:::

## 정리

- 운영 DB는 대개 ASMM(`SGA_TARGET` + `PGA_AGGREGATE_TARGET`)을 쓰고, SGA 안의 비율은 오라클이 자동 조절합니다.
- `V$MEMORY_DYNAMIC_COMPONENTS`로 자동 조절 흔적을, 조언 뷰로 크기를 바꿨을 때의 예상 효과를 봅니다.
- 이 실습 DB는 SGA를 늘려도 이득이 없고(DB time 156 그대로), PGA는 초과 할당이 6회 있었습니다.
- 적중률 · 하드 파싱 비율은 평소와 비교하는 실마리일 뿐, 성능 판단은 DB time과 SQL로 합니다.
- 메모리 변경은 PFILE 백업 → 근거 확인 → 변경 → 비교 → 되돌리기 준비 순서로 합니다.

## 다음 단계

매일 같은 시각에 통계 수집, Statspack 스냅샷, 집계 작업을 돌려야 한다면 사람이 직접 실행하는 대신 DB에 맡길 수 있습니다. [DBMS_SCHEDULER로 작업 자동화](./05-scheduler)로 넘어갑니다.
