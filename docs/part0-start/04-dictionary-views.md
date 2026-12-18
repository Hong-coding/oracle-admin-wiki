---
title: 데이터 딕셔너리와 동적 성능 뷰
---

# 데이터 딕셔너리와 동적 성능 뷰

<LessonMeta level="입문" :minutes="35" prev="SQL*Plus로 SYS와 SYSTEM에 접속하고 SHOW USER · SHOW CON_NAME으로 위치를 확인했습니다." />

## 이번에 배울 것

- 데이터 딕셔너리(Data Dictionary)가 무엇이고 어디에 저장되는지
- `USER_` · `ALL_` · `DBA_` · `CDB_` 접두어의 범위 차이
- 동적 성능 뷰(`V$`)와 그 바탕인 `X$` 고정 테이블
- 딕셔너리 뷰와 `V$` 뷰의 결정적 차이: **DB가 열려 있어야 보이는가**
- `DICTIONARY` 뷰로 필요한 뷰 찾기, `DESC`로 열 구조 보기
- DBA가 가장 자주 보는 뷰 목록

## 먼저 알아 둘 것

- SYS로 접속해 `ALTER SESSION SET CONTAINER=FREEPDB1`로 PDB에 들어가는 법을 [SQL*Plus로 접속하기](./03-sqlplus)에서 배웠습니다.
- **메타데이터**는 "데이터에 대한 데이터"입니다. 예를 들어 `ORDERS` 테이블에 든 주문 정보는 데이터이고, "`ORDERS` 테이블에는 열이 5개 있고 `OAW_DATA` 테이블스페이스에 있다"는 메타데이터입니다.

## 비유로 이해하기

도서관을 생각해 봅니다.

- **데이터 딕셔너리**는 **도서 목록 카드함**입니다. 어떤 책(테이블)이 어느 서가(테이블스페이스)에 있고, 누가 빌릴 수 있는지(권한)가 적혀 있습니다. 카드함은 도서관 건물(데이터 파일) 안에 있으므로, **도서관 문을 열어야(DB OPEN)** 볼 수 있습니다.
- **동적 성능 뷰**는 **안내 데스크의 실시간 현황판**입니다. 지금 열람실에 몇 명이 있는지(세션), 누가 어떤 책을 기다리는지(대기 이벤트)를 보여 줍니다. 현황판은 건물 문을 열기 전에도 직원(SYSDBA)은 볼 수 있습니다. 메모리와 컨트롤 파일에서 읽어 오기 때문입니다.

## 개념 설명

### 데이터 딕셔너리

**데이터 딕셔너리**는 오라클이 DB 안의 모든 객체 · 사용자 · 권한 · 저장 공간 정보를 기록해 둔 내부 테이블 모음입니다. SYS가 소유하고, `SYSTEM` 테이블스페이스에 저장됩니다. 우리가 `CREATE TABLE`을 치면 오라클은 이 내부 테이블에 행을 넣습니다.

내부 테이블(`OBJ$`, `TAB$` 같은 이름)은 사람이 읽기 어렵게 되어 있어서, 오라클은 그 위에 읽기 쉬운 **딕셔너리 뷰**를 만들어 둡니다. 우리는 항상 뷰로 조회합니다.

::: danger 내부 테이블을 직접 고치지 않습니다
SYS로 접속하면 `SYS.OBJ$` 같은 내부 테이블에 `UPDATE`를 할 수 있는 것처럼 보입니다. 이것은 DB를 복구할 수 없게 망가뜨릴 수 있는 일입니다. 딕셔너리는 언제나 `CREATE` · `ALTER` · `DROP` · `GRANT` 같은 DDL로만 바뀌게 둡니다.
:::

### 접두어 네 가지

```mermaid
flowchart TD
  cdb["CDB_ 뷰<br/>모든 컨테이너의 모든 객체"] --> dba["DBA_ 뷰<br/>현재 컨테이너의 모든 객체"]
  dba --> all["ALL_ 뷰<br/>내가 접근할 수 있는 객체"]
  all --> usr["USER_ 뷰<br/>내가 소유한 객체"]
```

같은 정보를 범위만 달리해 네 가지 뷰로 제공합니다. 위로 갈수록 범위가 넓고 필요한 권한도 큽니다.

| 접두어 | 범위 | 누가 볼 수 있나 | `OWNER` 열 | 예 |
|---|---|---|---|---|
| `USER_` | 내가 **소유한** 객체 | 모든 사용자 | 없음(항상 나) | `USER_TABLES` |
| `ALL_` | 내가 **접근할 수 있는** 객체(내 것 + 권한 받은 것) | 모든 사용자 | 있음 | `ALL_TABLES` |
| `DBA_` | 현재 컨테이너의 **모든** 객체 | DBA 롤 또는 `SELECT ANY DICTIONARY` 권한 | 있음 | `DBA_TABLES` |
| `CDB_` | **모든 컨테이너**의 객체 + `CON_ID` 열 | 공통 사용자가 루트에서 조회할 때 전체가 보임 | 있음 | `CDB_TABLES` |

`CDB_` 뷰는 12c 멀티테넌트와 함께 생겼습니다. `CDB$ROOT`에서 조회하면 열려 있는 모든 PDB의 정보가 `CON_ID`와 함께 나오고, PDB 안에서 조회하면 그 PDB의 정보만 나옵니다(아래 실습에서 확인합니다).

### 동적 성능 뷰(`V$`)

**동적 성능 뷰**는 인스턴스가 돌아가는 동안 메모리와 컨트롤 파일에 있는 정보를 보여 주는 뷰입니다. 이름이 `V$`로 시작합니다. 실제로는 `V_$SESSION` 같은 뷰에 `V$SESSION`이라는 공용 동의어(synonym)를 붙인 것이고, 그 아래에는 오라클 내부 구조체를 테이블처럼 보여 주는 **`X$` 고정 테이블**이 있습니다.

- 인스턴스를 재시작하면 대부분의 누적 값(통계, 대기 시간)이 0부터 다시 쌓입니다. 그래서 "동적"입니다.
- 멀티테넌트에서는 `GV$`(RAC 전체 인스턴스용)와 함께, 각 행에 `CON_ID`가 붙습니다.

| 구분 | 데이터 딕셔너리 뷰 | 동적 성능 뷰 |
|---|---|---|
| 이름 | `USER_` · `ALL_` · `DBA_` · `CDB_` | `V$` (`GV$`) |
| 정보 출처 | 데이터 파일(`SYSTEM` 테이블스페이스) | 메모리(SGA), 컨트롤 파일 |
| 내용 | 객체 · 사용자 · 권한 · 저장 공간의 정의 | 세션 · 프로세스 · 대기 · 통계 · 파일 상태 |
| 언제 볼 수 있나 | DB가 **OPEN**일 때만 | 일부는 **NOMOUNT**부터, 컨트롤 파일 정보는 **MOUNT**부터 |
| 재시작하면 | 그대로 | 누적 값 초기화 |
| 이름 규칙 | 대부분 복수형(`DBA_USERS`) | 대부분 단수형(`V$SESSION`) |

마지막 줄은 외우기 쉬운 경향일 뿐 예외(`V$PARAMETER`, `DBA_DATA_FILES`)도 있습니다.

### 어느 단계에서 무엇이 보이나

이 표는 [STARTUP과 SHUTDOWN 단계](../part2-instance/02-startup-shutdown)와 바로 이어지며, 수료 평가에서 자주 나옵니다.

| 인스턴스 상태 | 볼 수 있는 것 | 예 |
|---|---|---|
| NOMOUNT(STARTED) | 메모리 · 파라미터 파일에서 오는 `V$` | `V$INSTANCE`, `V$PARAMETER`, `V$SGA`, `V$PROCESS` |
| MOUNT | 위 + 컨트롤 파일에서 오는 `V$` | `V$DATABASE`, `V$DATAFILE`, `V$LOGFILE`, `V$CONTROLFILE` |
| OPEN | 위 + 데이터 딕셔너리 뷰 | `DBA_USERS`, `DBA_TABLESPACES`, `DBA_DATA_FILES` |

Part 2-2의 실습에서는 NOMOUNT 상태에서 `V$DATAFILE`을 조회하면 `ORA-01507: database not mounted`, `DBA_USERS`를 조회하면 `ORA-01219`가 나는 것을 직접 봅니다.

## 실습

이 레슨의 실습은 SYS로 접속해 `FREEPDB1`로 이동한 상태에서 합니다.

```sql
alter session set container=FREEPDB1;
```

### 1단계. 딕셔너리 뷰가 몇 개나 있나

**무엇을 확인하나:** 뷰의 목록을 담은 `DICTIONARY` 뷰

```sql
select count(*) from dictionary;
```

```text
  COUNT(*)
----------
      5916

1 row selected.
```

딕셔너리 뷰와 동적 성능 뷰를 합쳐 6천 개 가까이 됩니다. 이것을 외울 수는 없으므로, **`DICTIONARY` 뷰(동의어 `DICT`)에서 찾는 법**을 익힙니다. 개수는 버전과 옵션에 따라 다릅니다.

### 2단계. 자주 쓰는 뷰의 설명 보기

**무엇을 확인하나:** `DICTIONARY`의 `COMMENTS` 열로 뷰의 용도 알기

```sql
col table_name for a30
col comments for a70
select table_name, comments from dictionary
 where table_name in ('DBA_USERS','DBA_TABLESPACES','DBA_DATA_FILES','V$SESSION','DBA_SEGMENTS','DBA_OBJECTS');
```

```text
TABLE_NAME                     COMMENTS
------------------------------ ----------------------------------------------------------------------
DBA_DATA_FILES                 Information about database data files
DBA_OBJECTS                    All objects in the database
DBA_SEGMENTS                   Storage allocated for all database segments
DBA_TABLESPACES                Description of all tablespaces
DBA_USERS                      Information about all users of the database
V$SESSION                      Synonym for V_$SESSION

6 rows selected.
```

`V$SESSION`의 설명이 `Synonym for V_$SESSION`인 것에 주목합니다. 앞에서 말한 대로 `V$` 이름은 동의어입니다.

키워드로 찾을 때는 `LIKE`를 씁니다. 예를 들어 테이블스페이스 관련 뷰를 찾으려면 다음과 같이 합니다(출력 생략).

```sql
select table_name from dictionary where table_name like '%TABLESPACE%' order by 1;
```

### 3단계. 접두어별로 개수가 어떻게 다른가

**무엇을 확인하나:** `USER_` · `ALL_` · `DBA_` · `CDB_`의 범위 차이

```sql
select count(*) n_user from user_tables;
select count(*) n_all from all_tables;
select count(*) n_dba from dba_tables;
select count(*) n_cdb from cdb_tables;
```

```text
    N_USER
----------
      2065

1 row selected.


     N_ALL
----------
      2573

1 row selected.


     N_DBA
----------
      2573

1 row selected.


     N_CDB
----------
      2573

1 row selected.
```

결과를 읽어 봅니다.

- `USER_TABLES` 2065: SYS가 **소유한** 테이블 수입니다. 딕셔너리 테이블 대부분이 SYS 소유라 많습니다.
- `ALL_TABLES` = `DBA_TABLES` 2573: SYS는 모든 테이블에 접근할 수 있으므로 "접근 가능한 것"과 "전부"가 같습니다. 일반 사용자로 조회하면 `ALL_`이 훨씬 적게 나옵니다.
- `CDB_TABLES` 2573: **PDB 안에서** 조회했으므로 이 PDB의 테이블만 보여 `DBA_TABLES`와 같습니다. `CDB$ROOT`에서 조회하면 열린 모든 컨테이너의 테이블이 `CON_ID`와 함께 나와 더 많아집니다.

이 숫자는 실습 스키마를 만들기 전 기준이며, 테이블을 만들면 늘어납니다.

### 4단계. `DESC`로 뷰의 열 구조 보기

**무엇을 확인하나:** 어떤 열이 있는지 알아야 조회할 수 있음

```sql
desc v$instance
```

```text
 Name                                                                    Null?    Type
 ----------------------------------------------------------------------- -------- ------------------------------------------------
 INSTANCE_NUMBER                                                                  NUMBER
 INSTANCE_NAME                                                                    VARCHAR2(16)
 HOST_NAME                                                                        VARCHAR2(64)
 VERSION                                                                          VARCHAR2(17)
 VERSION_LEGACY                                                                   VARCHAR2(17)
 VERSION_FULL                                                                     VARCHAR2(17)
 STARTUP_TIME                                                                     DATE
 STATUS                                                                           VARCHAR2(12)
 PARALLEL                                                                         VARCHAR2(3)
 THREAD#                                                                          NUMBER
 ARCHIVER                                                                         VARCHAR2(7)
 LOG_SWITCH_WAIT                                                                  VARCHAR2(15)
 LOGINS                                                                           VARCHAR2(10)
 SHUTDOWN_PENDING                                                                 VARCHAR2(3)
 DATABASE_STATUS                                                                  VARCHAR2(17)
 INSTANCE_ROLE                                                                    VARCHAR2(18)
 ACTIVE_STATE                                                                     VARCHAR2(9)
 BLOCKED                                                                          VARCHAR2(3)
 CON_ID                                                                           NUMBER
 INSTANCE_MODE                                                                    VARCHAR2(11)
 EDITION                                                                          VARCHAR2(7)
 FAMILY                                                                           VARCHAR2(80)
 DATABASE_TYPE                                                                    VARCHAR2(15)
```

`STATUS`(STARTED · MOUNTED · OPEN), `LOGINS`(ALLOWED · RESTRICTED), `ARCHIVER` 같은 열은 Part 2에서 계속 씁니다.

### 5단계. 고정 테이블 개수 보기

**무엇을 확인하나:** `V$` 뷰 아래의 `X$` 고정 테이블

```sql
select count(*) from v$fixed_table;
```

```text
  COUNT(*)
----------
      3410

1 row selected.
```

이 출력은 이 레슨을 쓰면서 `CDB$ROOT`에서 추가로 조회한 결과입니다. `V$FIXED_TABLE`은 `X$` 테이블과 `V$` 뷰 이름의 목록입니다. `X$` 테이블은 구조가 문서화되어 있지 않으므로, 보통은 `V$` 뷰만 씁니다.

### 6단계. DBA가 가장 자주 보는 뷰

**무엇을 확인하나:** 앞으로 계속 쓸 뷰를 한곳에 정리

| 알고 싶은 것 | 뷰 | 배우는 곳 |
|---|---|---|
| 인스턴스 상태 · 시작 시각 | `V$INSTANCE` | Part 2-2 |
| DB 이름 · 열린 모드 · 로그 모드 | `V$DATABASE` | Part 2-2, 3-6 |
| PDB 목록과 상태 | `V$PDBS`, `V$CONTAINERS`, `SHOW PDBS` | Part 1-5 |
| 파라미터 값 | `V$PARAMETER`, `V$SPPARAMETER`, `SHOW PARAMETER` | Part 2-3 |
| 데이터 파일 | `DBA_DATA_FILES`, `V$DATAFILE` | Part 1-1, 3-2 |
| 테이블스페이스 · 여유 공간 | `DBA_TABLESPACES`, `DBA_FREE_SPACE`, `DBA_TABLESPACE_USAGE_METRICS` | Part 3-3 |
| 리두 로그 | `V$LOG`, `V$LOGFILE` | Part 3-5 |
| 사용자 · 권한 | `DBA_USERS`, `DBA_SYS_PRIVS`, `DBA_TAB_PRIVS`, `DBA_ROLE_PRIVS` | Part 4 |
| 세션 · 대기 | `V$SESSION`, `V$SESSION_WAIT`, `V$LOCK` | Part 5-4, 8-1 |
| SGA · PGA | `V$SGA`, `V$SGAINFO`, `V$PGASTAT` | Part 1-2 |
| 경고 로그 위치 | `V$DIAG_INFO` | Part 2-4 |

## 자주 하는 오해

- **많이 하는 생각:** "`DBA_` 뷰는 DBA만 볼 수 있으니 `ALL_` 뷰보다 정보가 많다."
  **실제로는:** 범위가 넓을 뿐, 보여 주는 열은 거의 같습니다. SYS처럼 모든 객체에 접근할 수 있는 사용자에게는 `ALL_`과 `DBA_`의 결과가 같습니다(실습 3단계의 2573).
- **많이 하는 생각:** "`CDB_` 뷰는 어디서 조회하든 모든 PDB를 보여 준다."
  **실제로는:** PDB 안에서 조회하면 그 PDB만 보입니다. 모든 PDB를 보려면 `CDB$ROOT`에서 공통 사용자로 조회해야 하고, 닫힌 PDB는 나오지 않습니다.
- **많이 하는 생각:** "`V$` 뷰는 DB가 열려 있어야 볼 수 있다."
  **실제로는:** `V$INSTANCE` · `V$PARAMETER`는 NOMOUNT에서도, `V$DATAFILE` · `V$DATABASE`는 MOUNT부터 볼 수 있습니다. DB가 열려야 하는 것은 딕셔너리 뷰입니다. 그래서 장애로 DB가 열리지 않을 때 DBA는 `V$` 뷰로 원인을 찾습니다.
- **많이 하는 생각:** "`V$SESSION`은 테이블이다."
  **실제로는:** `V_$SESSION` 뷰의 공용 동의어이고, 그 아래는 메모리 구조체를 보여 주는 `X$` 고정 테이블입니다. 디스크에 저장된 테이블이 아닙니다.

## 직접 해 보기

### 문제 1. 뷰 찾기 ⭐

이름에 `USERS`가 들어가는 딕셔너리 뷰를 모두 찾는 SQL을 씁니다.

::: details 정답 보기
```sql
select table_name from dictionary where table_name like '%USERS%' order by 1;
```

`DBA_USERS`, `ALL_USERS`, `USER_USERS`, `CDB_USERS` 등이 나옵니다.
:::

### 문제 2. 접두어 고르기 ⭐

다음 질문에 답하려면 어느 접두어의 뷰를 써야 하나요?

1. "내가 만든 테이블 목록이 궁금하다."
2. "내가 SELECT 할 수 있는 다른 사람 테이블까지 보고 싶다."
3. "이 PDB의 모든 사용자 테이블 크기를 보고 싶다."
4. "CDB 전체에서 PDB별 사용자 수를 보고 싶다."

::: details 정답 보기
1. `USER_` (`USER_TABLES`)
2. `ALL_` (`ALL_TABLES`)
3. `DBA_` (`DBA_SEGMENTS`)
4. `CDB_` (`CDB_USERS`를 `CDB$ROOT`에서 `CON_ID`로 묶어 조회)
:::

### 문제 3. 열 구조 보고 쿼리 만들기 ⭐⭐

`DESC V$INSTANCE` 결과를 보고, 인스턴스 이름 · 호스트 이름 · 상태 · 로그인 허용 여부 · 아카이버 상태를 한 번에 조회하는 SQL을 씁니다.

::: details 정답 보기
```sql
select instance_name, host_name, status, logins, archiver from v$instance;
```

`LOGINS`가 `RESTRICTED`면 제한 모드(Part 2-2), `ARCHIVER`가 `STOPPED`면 아카이브 로그 모드가 아니라는 뜻입니다.
:::

### 문제 4. CDB_ 뷰를 루트에서 조회하기 ⭐⭐⭐

`CDB$ROOT`로 돌아가 `CDB_TABLES`를 컨테이너별로 세는 SQL을 쓰고, PDB 안에서 센 값(2573)과 비교해 봅니다.

::: details 정답 보기
```sql
alter session set container=CDB$ROOT;
select con_id, count(*) from cdb_tables group by con_id order by 1;
```

이 레슨을 쓰면서 실습 DB에서 실행한 결과입니다(다른 파트 실습을 한 뒤라 테이블이 조금 늘어 있습니다).

```text
    CON_ID   COUNT(*)
---------- ----------
         1       2574
         3       2577

2 rows selected.
```

`CON_ID` 1(`CDB$ROOT`)과 3(`FREEPDB1`)의 줄이 나옵니다. `PDB$SEED`(2)는 이 결과에 나오지 않았습니다. `CON_ID` 3의 개수가 2573보다 늘어난 것은 실습 스키마(`SHOP`)의 테이블 등이 생겼기 때문입니다. 개수는 실습 진행 정도에 따라 다릅니다.
:::

### 문제 5. 상태별로 보이는 뷰 ⭐⭐⭐

인스턴스가 MOUNT 상태일 때 다음 중 조회할 수 있는 것을 모두 고릅니다: `V$INSTANCE`, `V$DATAFILE`, `DBA_DATA_FILES`, `V$PARAMETER`, `DBA_USERS`, `V$LOGFILE`

::: details 정답 보기
`V$INSTANCE`, `V$DATAFILE`, `V$PARAMETER`, `V$LOGFILE`입니다. `DBA_DATA_FILES`와 `DBA_USERS`는 데이터 딕셔너리 뷰이므로 DB가 OPEN이어야 합니다. 실제 오류 메시지(`ORA-01219`)는 [STARTUP과 SHUTDOWN 단계](../part2-instance/02-startup-shutdown)에서 봅니다.
:::

## 확인 퀴즈

1. 데이터 딕셔너리는 누가 소유하고 어느 테이블스페이스에 저장되나요?
2. `USER_`, `ALL_`, `DBA_`, `CDB_` 뷰의 범위를 좁은 것부터 순서대로 쓰세요.
3. 동적 성능 뷰의 정보는 어디에서 오며, 인스턴스를 재시작하면 누적 값은 어떻게 되나요?
4. 인스턴스가 NOMOUNT 상태일 때 `DBA_USERS`를 조회할 수 없는 이유는 무엇인가요?
5. 뷰 이름이 생각나지 않을 때 쓰는 뷰는 무엇인가요?

::: details 정답 보기
1. SYS가 소유하고 `SYSTEM` 테이블스페이스에 저장됩니다.
2. `USER_`(내 소유) → `ALL_`(내가 접근 가능) → `DBA_`(현재 컨테이너 전체) → `CDB_`(모든 컨테이너)
3. 메모리(SGA)와 컨트롤 파일에서 옵니다. 재시작하면 누적 통계 값은 처음부터 다시 쌓입니다.
4. `DBA_USERS`는 데이터 파일에 저장된 딕셔너리를 읽는 뷰인데, NOMOUNT에서는 컨트롤 파일도 데이터 파일도 열지 않았기 때문입니다.
5. `DICTIONARY`(동의어 `DICT`)입니다. `COMMENTS` 열에 용도가 적혀 있습니다.
:::

## 정리

- 데이터 딕셔너리는 SYS 소유 · `SYSTEM` 테이블스페이스에 있는 메타데이터이고, 우리는 뷰로만 조회합니다.
- 접두어 범위: `USER_` ⊂ `ALL_` ⊂ `DBA_` ⊂ `CDB_`. `CDB_`는 루트에서 조회할 때만 모든 PDB가 보입니다.
- `V$` 뷰는 메모리 · 컨트롤 파일 정보를 보여 주며, 그 아래에는 `X$` 고정 테이블이 있습니다.
- NOMOUNT에서는 메모리 기반 `V$`만, MOUNT부터 컨트롤 파일 기반 `V$`까지, OPEN이 되어야 딕셔너리 뷰가 보입니다.
- 모르는 뷰는 `DICTIONARY`에서 찾고, 열은 `DESC`로 봅니다.

## 다음 단계

Part 0을 마쳤습니다. 이제 이 뷰들로 오라클의 내부 구조를 들여다봅니다. [Part 1. 오라클 아키텍처](../part1-architecture/)의 첫 레슨 [인스턴스와 데이터베이스](../part1-architecture/01-instance-database)로 넘어갑니다.
