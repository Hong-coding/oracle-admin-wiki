---
title: 'AWR · ASH · ADDM과 Statspack'
---

# AWR · ASH · ADDM과 Statspack

<LessonMeta level="고급" :minutes="40" prev="통계 정보가 낡았는지 판단하고, DBMS_STATS로 모으고 잠그고 되돌리는 방법을 배웠습니다." />

## 이번에 배울 것

- AWR(Automatic Workload Repository): 스냅샷 · 보관 기간 · 저장 위치
- ASH(Active Session History)와 ADDM(Automatic Database Diagnostic Monitor)의 역할
- **라이선스**: AWR · ASH · ADDM은 Enterprise Edition + Diagnostics Pack 기능이라는 점과 `control_management_pack_access`의 의미
- AWR 스냅샷 확인 · 수동 생성, 보고서 스크립트(`awrrpt.sql` 등) 위치
- 라이선스가 없을 때 쓰는 무료 대안 Statspack의 설치 · 사용 흐름
- AWR · Statspack 보고서에서 먼저 볼 곳

## 먼저 알아 둘 것

- 대기 이벤트와 `V$SYSTEM_EVENT`가 **인스턴스 시작 이후의 누적값**이라는 점을 [세션과 대기 이벤트로 원인 좁히기](./01-sessions-waits)에서 배웠습니다. 이 레슨의 도구들은 모두 "두 시점의 누적값 차이"를 보여 주는 장치입니다.
- **SYSAUX** 테이블스페이스는 SYSTEM을 돕는 보조 테이블스페이스로, AWR 데이터가 여기에 저장됩니다([논리 구조와 물리 구조](../part3-storage/01-logical-physical)).
- **MMON**(Manageability Monitor)은 AWR 스냅샷을 찍는 백그라운드 프로세스입니다([프로세스 구조](../part1-architecture/03-processes)).

## 비유로 이해하기

자동차의 **블랙박스와 주행 기록계**를 생각해 봅니다.

- **ASH**는 블랙박스 영상입니다. 1초마다 "지금 누가 무엇을 하고 있는지"를 찍어 둡니다. 저장 공간이 한정되어 오래된 영상은 지워지고 일부만 보관됩니다.
- **AWR**은 주행 기록계입니다. 1시간마다 "지금까지 달린 거리 · 쓴 연료"를 기록해 두므로, 두 기록을 빼면 "오후 2시~3시에 몇 km를 달리고 연료를 얼마 썼는지"를 알 수 있습니다.
- **ADDM**은 정비사입니다. 주행 기록을 보고 "이 구간은 브레이크를 너무 자주 밟았다"고 진단서를 써 줍니다.
- **Statspack**은 기록계를 직접 달아 쓰는 것입니다. 기능은 단순하지만 별도 요금(라이선스)이 들지 않습니다.

## 개념 설명

### 네 가지 도구의 관계

```mermaid
flowchart TD
  mem["메모리의 누적 통계<br/>V$SYSSTAT · V$SYSTEM_EVENT · V$SQL"] -->|"1시간마다 MMON"| awr["AWR 스냅샷<br/>SYSAUX의 DBA_HIST_*"]
  sess["활성 세션"] -->|"1초마다 표본"| ash["ASH<br/>V$ACTIVE_SESSION_HISTORY"]
  ash -->|"일부만 보관"| awr
  awr --> addm["ADDM 진단 결과"]
  awr --> rpt["AWR 보고서<br/>awrrpt.sql"]
  mem -->|"사용자가 직접 스냅샷"| sp["Statspack<br/>PERFSTAT 스키마"]
  sp --> sprpt["Statspack 보고서<br/>spreport.sql"]
```

AWR은 메모리의 누적 통계를 정해진 주기마다 SYSAUX에 저장하고, ASH는 활성 세션 표본을 메모리에 쌓다가 일부를 AWR로 옮깁니다. ADDM은 스냅샷이 찍힐 때마다 AWR 데이터를 분석합니다. Statspack은 이 구조를 사용자가 직접 설치한 PL/SQL 패키지와 테이블로 흉내 내는 별도 도구입니다.

| 구분 | AWR | ASH | ADDM | Statspack |
|---|---|---|---|---|
| 무엇 | 주기적 누적 통계 스냅샷 | 1초 간격 활성 세션 표본 | AWR 기반 자동 진단 | 수동 설치형 스냅샷 |
| 저장 | SYSAUX의 `DBA_HIST_*` | 메모리(`V$ACTIVE_SESSION_HISTORY`) + 일부 `DBA_HIST_ACTIVE_SESS_HISTORY` | `DBA_ADVISOR_*` | `PERFSTAT` 스키마의 `STATS$*` |
| 보고서 | `awrrpt.sql` | `ashrpt.sql` | `addmrpt.sql` | `spreport.sql` |
| 라이선스 | EE + Diagnostics Pack | EE + Diagnostics Pack | EE + Diagnostics Pack | 별도 팩 불필요 |

### 라이선스와 control_management_pack_access

::: warning 라이선스
AWR · ASH · ADDM은 **Enterprise Edition에 Diagnostics Pack을 추가로 구매해야** 쓸 수 있는 기능입니다. SQL Tuning Advisor · SQL Access Advisor 등은 **Tuning Pack**(Diagnostics Pack이 전제)이 필요합니다. Standard Edition 2(SE2)에서는 이 팩들을 살 수 없으므로 **Statspack**을 씁니다.

- `DBA_HIST_*` 뷰 조회, `V$ACTIVE_SESSION_HISTORY` 조회, `awrrpt.sql` · `ashrpt.sql` · `addmrpt.sql` 실행이 모두 "사용"에 해당할 수 있습니다.
- 오라클은 기능 사용 기록을 `DBA_FEATURE_USAGE_STATISTICS`에 남기며, 라이선스 감사 때 이 기록이 쓰일 수 있습니다.
- 이 위키는 라이선스 판단을 확정하지 않습니다. 운영 DB에서 쓰기 전에 **담당 부서 · 라이선스 계약을 확인**합니다. 실습용 Free 에디션의 사용 조건도 Free 라이선스 문서에서 확인합니다.
:::

`control_management_pack_access` 파라미터는 **어느 팩의 기능을 쓸 수 있게 열어 둘지** 정하는 스위치입니다.

| 값 | 뜻 |
|---|---|
| `NONE` | Diagnostics · Tuning Pack 기능을 막습니다. AWR 자동 스냅샷 등이 동작하지 않습니다. |
| `DIAGNOSTIC` | Diagnostics Pack 기능만 엽니다. |
| `DIAGNOSTIC+TUNING` | 두 팩의 기능을 모두 엽니다. |

이 파라미터는 **라이선스를 주는 장치가 아니라 사용을 막는 장치**입니다. `DIAGNOSTIC+TUNING`으로 되어 있다고 해서 라이선스가 있다는 뜻이 아닙니다. 라이선스가 없는 DB라면 `NONE`으로 두어 실수로 쓰는 일을 막는 것이 일반적인 운영 방식입니다(변경 전 담당 부서 확인).

## 실습

SYSDBA로 CDB 루트에 접속해서 합니다. 상태를 바꾸는 것은 수동 스냅샷 생성 하나뿐입니다.

### 1단계. 팩 접근 설정과 통계 수준 확인

확인할 것: 이 DB가 팩 기능을 열어 두었는지, AWR이 동작할 통계 수준인지.

```sql
show parameter control_management_pack_access
show parameter statistics_level
```

```text
NAME                                 TYPE        VALUE
------------------------------------ ----------- ------------------------------
control_management_pack_access       string      DIAGNOSTIC+TUNING

NAME                                 TYPE        VALUE
------------------------------------ ----------- ------------------------------
client_statistics_level              string      TYPICAL
statistics_level                     string      TYPICAL
```

- 실습 이미지는 `DIAGNOSTIC+TUNING`으로 설정되어 있습니다. 이미지 제작자가 정한 값이며, 운영 DB의 기본값과 다를 수 있습니다.
- `statistics_level`이 `TYPICAL`(기본)이어야 AWR이 스냅샷을 찍습니다. `BASIC`이면 AWR · 조언 뷰 등 많은 자동 기능이 꺼집니다.

### 2단계. 스냅샷 목록과 주기 · 보관 기간

확인할 것: 스냅샷이 언제 찍혔고, 몇 분마다 · 며칠 동안 보관하는지.

```sql
select snap_id, to_char(begin_interval_time,'MM-DD HH24:MI') b,
       to_char(end_interval_time,'MM-DD HH24:MI') e
  from dba_hist_snapshot order by 1 fetch first 5 rows only;
select extract(hour from snap_interval)*60 + extract(minute from snap_interval) interval_min,
       extract(day from retention) retention_day
  from dba_hist_wr_control where dbid = (select dbid from v$database);
```

```text
   SNAP_ID B           E
---------- ----------- -----------
         1 12-17 08:06 12-17 08:17
         2 12-17 08:17 12-17 09:00
         3 12-17 09:00 12-17 10:00
         4 12-17 10:00 12-17 11:00
         5 12-17 11:00 12-17 12:00

5 rows selected.


INTERVAL_MIN RETENTION_DAY
------------ -------------
          60             8

1 row selected.
```

- 스냅샷은 **정시마다**(60분 간격) 찍혔습니다. 1번은 인스턴스가 재시작된 시각(08:06)부터입니다. 인스턴스를 재시작하면 누적값이 0으로 돌아가므로, 재시작을 사이에 둔 두 스냅샷으로는 보고서를 만들 수 없습니다.
- 보관 기간은 **8일**입니다. 8일이 지난 스냅샷은 자동으로 지워지므로, "지난달 같은 날과 비교" 같은 분석이 필요하면 보관 기간을 늘리거나 기준 구간(baseline)을 만들어 둡니다.

### 3단계. 수동 스냅샷 찍기

확인할 것: 작업 전후 비교용 스냅샷을 직접 만들 수 있는지.

```sql
exec dbms_workload_repository.create_snapshot
select max(snap_id) from dba_hist_snapshot;
```

```text
PL/SQL procedure successfully completed.


MAX(SNAP_ID)
------------
          17

1 row selected.
```

배포 · 배치 작업 직전과 직후에 수동 스냅샷을 찍어 두면, 그 작업 구간만의 보고서를 만들 수 있습니다. SNAP_ID는 환경마다 다릅니다.

### 4단계. 기능 사용 기록 확인하기

확인할 것: 라이선스 관점의 기능 사용 기록이 남는 곳.

```sql
col name for a40
select name, detected_usages, currently_used
  from dba_feature_usage_statistics
 where name in ('AWR Report','Automatic Workload Repository','ADDM','Active Session History');
```

```text
no rows selected
```

이 컨테이너에서는 결과가 없었습니다. 따로 `select count(*) from dba_feature_usage_statistics;`로 확인해 보니 **뷰 전체가 0행**이었습니다. 기능 사용 기록은 MMON이 주기적으로(일반적으로 주 1회로 알려져 있습니다) 표본을 모아 채우므로, 만든 지 얼마 안 된 실습 컨테이너에서는 아직 비어 있었던 것으로 보입니다. 이름 목록도 버전에 따라 다를 수 있습니다. 운영 DB에서는 이 뷰에 기록이 쌓여 있으니, 라이선스 점검 때 함께 확인합니다.

### 5단계. 보고서 스크립트 위치 확인

확인할 것: AWR · ASH · ADDM · Statspack 스크립트가 Oracle Home에 있는지.

```bash
$ ls $ORACLE_HOME/rdbms/admin/ | grep -E '^(awrrpt|ashrpt|addmrpt|spcreate|spreport)\.sql'
```

```text
addmrpt.sql
ashrpt.sql
awrrpt.sql
spcreate.sql
spreport.sql
```

다섯 스크립트가 모두 있습니다. SQL*Plus에서 `?`는 `$ORACLE_HOME`을 뜻하므로 `@?/rdbms/admin/awrrpt.sql`처럼 실행합니다.

### 6단계. AWR 보고서 만들기(예시)

아래는 `awrrpt.sql`을 실행할 때 묻는 항목입니다. **예시(실행하지 않음)** 이며, 라이선스가 확인된 DB에서만 실행합니다.

```text
SQL> @?/rdbms/admin/awrrpt.sql
Enter value for report_type: html        ← html 또는 text
Enter value for num_days: 1              ← 최근 며칠의 스냅샷 목록을 보여 줄지
Enter value for begin_snap: 16           ← 시작 스냅샷
Enter value for end_snap: 17             ← 끝 스냅샷
Enter value for report_name: awr_16_17.html
```

멀티테넌트에서 PDB 단위 보고서가 필요하면 PDB에 접속해 실행하거나 `awrrpt.sql` 계열의 PDB용 옵션을 씁니다. 버전마다 묻는 항목이 조금씩 다르므로 화면 안내를 따릅니다.

스냅샷 주기 · 보관 기간을 바꾸는 명령도 예시로 적어 둡니다(실행하지 않음). 단위는 분입니다.

```sql
-- 30분 간격, 14일 보관
exec dbms_workload_repository.modify_snapshot_settings(interval => 30, retention => 14*24*60)
```

::: warning 보관 기간을 늘리기 전에
스냅샷을 자주, 오래 남길수록 SYSAUX가 커집니다. 바꾸기 전에 `V$SYSAUX_OCCUPANTS`에서 AWR(`SM/AWR`)이 차지하는 공간을 확인하고, SYSAUX 여유 공간을 함께 늘립니다.
:::

### 7단계. Statspack 쓰는 흐름(예시)

라이선스가 없을 때의 대안입니다. 아래는 일반적인 흐름이며 **예시(실행하지 않음)** 입니다.

```text
SQL> @?/rdbms/admin/spcreate.sql      ← PERFSTAT 사용자와 테이블 생성(암호 · 기본/임시 테이블스페이스를 물음)
SQL> connect perfstat/암호
SQL> exec statspack.snap               ← 스냅샷 1
   ... 측정할 작업 ...
SQL> exec statspack.snap               ← 스냅샷 2
SQL> @?/rdbms/admin/spreport.sql      ← 두 스냅샷 ID를 골라 텍스트 보고서 생성
```

- 정기 스냅샷은 `spauto.sql`로 1시간마다 도는 잡을 만들거나, [DBMS_SCHEDULER](./05-scheduler)로 `statspack.snap`을 부르는 잡을 직접 만듭니다.
- 오래된 스냅샷은 `sppurge.sql`로 지웁니다. 지우지 않으면 PERFSTAT 테이블스페이스가 계속 커집니다.
- 멀티테넌트 환경에서 Statspack을 어디에(CDB 루트 · PDB) 설치하고 어떻게 지원하는지는 버전마다 다르므로, `$ORACLE_HOME/rdbms/admin/spdoc.txt`와 공식 문서에서 확인합니다.

### 보고서에서 먼저 볼 곳

AWR과 Statspack 보고서는 수십 쪽이지만, 처음에는 아래 순서로 봅니다.

| 순서 | 절 | 보는 것 |
|---|---|---|
| 1 | 머리말(스냅샷 구간 · Elapsed · DB Time) | DB Time ÷ Elapsed = 평균 활성 세션 수. CPU 수보다 크게 높으면 바빴던 구간 |
| 2 | Load Profile | 초당 논리 읽기 · 물리 읽기 · 하드 파싱 · 트랜잭션 수. 평소 보고서와 비교 |
| 3 | Top Foreground Events(Top 5/10 Timed Events) | 시간이 가장 많이 든 대기 이벤트와 DB CPU 비율 |
| 4 | SQL ordered by Elapsed Time / CPU / Gets | 시간을 가장 많이 쓴 SQL_ID |
| 5 | Instance Efficiency, Advisory | 참고용. 비율만으로 판단하지 않음 |

핵심은 **평소 보고서와 비교**하는 것입니다. 보고서 하나만 보면 숫자가 많은지 적은지 판단하기 어렵습니다.

::: info 19c에서는
AWR 기본값(60분 간격 · 8일 보관), 스크립트 이름, `control_management_pack_access`의 값과 의미는 19c에서도 같습니다. EE를 설치하면 이 파라미터의 기본값은 `DIAGNOSTIC+TUNING`으로 알려져 있어, 라이선스가 없는데도 기능이 열려 있는 경우가 많습니다. 설치 직후 점검 항목에 넣어 둡니다.
:::

## 자주 하는 오해

- **많이 하는 생각:** "AWR은 오라클에 기본으로 들어 있으니 공짜다."
  **실제로는:** 설치는 기본으로 되어 있지만 쓰려면 EE + Diagnostics Pack 라이선스가 필요합니다. 보고서 실행과 `DBA_HIST_*` 조회도 사용으로 기록될 수 있습니다.
- **많이 하는 생각:** "`control_management_pack_access`가 `DIAGNOSTIC+TUNING`이면 라이선스가 있는 것이다."
  **실제로는:** 이 파라미터는 기능을 열고 닫는 스위치일 뿐 라이선스 증명이 아닙니다. 라이선스가 없으면 `NONE`으로 두는 것이 안전합니다.
- **많이 하는 생각:** "Statspack은 오래된 도구라 이제 못 쓴다."
  **실제로는:** 지금 버전의 Oracle Home에도 `spcreate.sql` · `spreport.sql`이 들어 있습니다(5단계 출력). SE2 환경에서는 지금도 주요 성능 기록 도구입니다.
- **많이 하는 생각:** "AWR 스냅샷은 언제 찍든 두 개만 고르면 보고서가 나온다."
  **실제로는:** 두 스냅샷 사이에 인스턴스 재시작이 있으면 누적값이 끊겨 의미 있는 보고서를 만들 수 없습니다.

## 직접 해 보기

### 문제 1. 스냅샷 개수와 기간 ⭐

지금 AWR에 남아 있는 스냅샷이 몇 개이고, 가장 오래된 것과 가장 최근 것의 시각이 언제인지 조회하세요.

::: details 정답 보기
```sql
select count(*), min(begin_interval_time), max(end_interval_time)
  from dba_hist_snapshot
 where dbid = (select dbid from v$database);
```
이 조회도 `DBA_HIST_*` 뷰 사용이므로 라이선스가 있는 DB에서만 합니다.
:::

### 문제 2. SYSAUX에서 AWR이 차지하는 공간 ⭐

SYSAUX를 차지하는 구성 요소를 크기 순으로 보고, AWR이 얼마를 쓰는지 찾으세요.

::: details 정답 보기
```sql
col occupant_name for a24
select occupant_name, round(space_usage_kbytes/1024) mb
  from v$sysaux_occupants
 order by space_usage_kbytes desc
 fetch first 5 rows only;
```
`SM/AWR`이 AWR 데이터입니다. SYSAUX가 갑자기 커졌다면 AWR 보관 기간이 늘었는지, 스냅샷 삭제가 밀렸는지 의심합니다.
:::

### 문제 3. 라이선스 없는 DB의 점검 계획 ⭐⭐

SE2 DB를 맡았습니다. 성능 기록을 남기려면 어떤 순서로 무엇을 하면 될까요?

::: details 정답 보기
1. `control_management_pack_access`가 `NONE`인지 확인합니다(SE2에서는 팩 기능을 쓸 수 없음).
2. Statspack용 테이블스페이스(예: `PERFSTAT_TS`)를 만들고 `spcreate.sql`로 설치합니다.
3. `spauto.sql` 또는 스케줄러 잡으로 1시간마다 `statspack.snap`을 실행합니다.
4. `sppurge.sql`(또는 잡)로 일정 기간이 지난 스냅샷을 지웁니다.
5. 문제가 생기면 그 구간의 스냅샷 두 개로 `spreport.sql` 보고서를 만들어 Top 대기 이벤트와 SQL을 봅니다.
:::

### 문제 4. 보고서 숫자 해석 ⭐⭐⭐

어떤 1시간 구간의 AWR 머리말에 Elapsed 60분, DB Time 480분이 나왔고, 서버 CPU는 4개입니다. 이 구간을 어떻게 해석하나요?

::: details 정답 보기
평균 활성 세션 수 = 480 ÷ 60 = **8**입니다. CPU 4개보다 두 배 많은 세션이 평균적으로 동시에 DB 안에서 일하거나 기다렸다는 뜻이므로 바쁜 구간입니다. 다음으로 Top Events를 봐서 그 시간이 CPU였는지(그렇다면 CPU 부족 또는 CPU를 많이 쓰는 SQL), 특정 대기였는지(잠금 · I/O 등)를 나눕니다. 같은 시간대의 평소 보고서와 비교하면 무엇이 달라졌는지 더 분명해집니다.
:::

## 확인 퀴즈

1. AWR 스냅샷의 기본 주기와 기본 보관 기간은 얼마인가요?
2. AWR · ASH · ADDM을 쓰려면 어떤 라이선스가 필요한가요?
3. `control_management_pack_access`를 `NONE`으로 두면 어떻게 되나요? 이 값이 라이선스를 증명하나요?
4. Diagnostics Pack이 없는 DB에서 성능 기록을 남기는 도구는 무엇이고, 보고서 스크립트 이름은 무엇인가요?
5. ASH는 활성 세션을 얼마 간격으로 표본 수집하나요?

::: details 정답 보기
1. 60분 간격, 8일 보관입니다(실습 출력 `INTERVAL_MIN 60`, `RETENTION_DAY 8`).
2. Enterprise Edition + Diagnostics Pack입니다.
3. Diagnostics · Tuning Pack 기능의 사용을 막습니다. 이 파라미터는 스위치일 뿐 라이선스 증명이 아닙니다.
4. Statspack이고, 보고서는 `spreport.sql`입니다(설치는 `spcreate.sql`).
5. 1초입니다.
:::

## 정리

- AWR은 MMON이 60분마다 누적 통계를 SYSAUX에 저장하는 저장소이고, 기본 보관 기간은 8일입니다.
- ASH는 1초마다 활성 세션 표본을 찍고, ADDM은 AWR 데이터로 진단 결과를 만듭니다.
- 세 기능 모두 **EE + Diagnostics Pack** 라이선스가 필요하며, 운영 DB에서는 담당 부서 확인이 먼저입니다.
- `control_management_pack_access`는 라이선스 증명이 아니라 기능 스위치입니다.
- 라이선스가 없으면 Statspack(`spcreate.sql` · `statspack.snap` · `spreport.sql`)을 씁니다.

## 다음 단계

보고서에서 물리 읽기가 많거나 하드 파싱이 많다면 메모리 크기를 의심해 볼 차례입니다. [메모리 크기 점검과 조정](./04-memory-tuning)으로 넘어갑니다.
