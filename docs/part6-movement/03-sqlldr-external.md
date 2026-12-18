---
title: SQL*Loader와 외부 테이블
---

# SQL\*Loader와 외부 테이블

<LessonMeta level="중급" :minutes="45" prev="impdp로 덤프를 다른 스키마에 들여오고, TABLE_EXISTS_ACTION과 SQLFILE을 써 봤습니다." />

## 이번에 배울 것

- 텍스트 파일(CSV)을 DB에 넣는 두 가지 방법: **SQL\*Loader**와 **외부 테이블**
- SQL\*Loader의 파일 다섯 가지: 데이터 · 제어 · 로그 · bad · discard
- 제어 파일(`.ctl`) 쓰기: `INFILE`, `APPEND`, `FIELDS TERMINATED BY`, `TRAILING NULLCOLS`, 날짜 형식
- 로그 파일에서 적재 · 거부 행 수 읽기, `.bad` 파일로 잘못된 행 찾기
- 기존 경로(conventional)와 직접 경로(direct path)
- 외부 테이블을 만들어 파일을 SQL로 바로 조회하기
- 두 방법을 언제 고르는지

## 먼저 알아 둘 것

- 디렉터리 객체 `DP_DIR`(`/opt/oracle/oradata/dpump`)을 01 레슨에서 만들었습니다. 외부 테이블은 이 디렉터리 객체를 다시 씁니다.
- `SHOP.CUSTOMERS`의 구조: `CUST_ID NUMBER`(기본 키), `CUST_NAME VARCHAR2(50) NOT NULL`, `GRADE VARCHAR2(10)`, `REG_DT DATE`.
- **CSV**(Comma-Separated Values)는 값을 쉼표로 나눈 텍스트 파일입니다.

## 비유로 이해하기

택배로 온 상자 안의 물건을 창고 선반에 정리하는 일입니다.

- **SQL\*Loader**는 **짐 정리 직원**입니다. 상자(CSV)를 열어 물건(행)을 하나씩 선반(테이블)에 올립니다. 규격에 안 맞는 물건은 "반품함"(`.bad` 파일)에 따로 모아 두고, 몇 개 올렸는지 작업 일지(로그 파일)에 적습니다. 정리가 끝나면 물건은 선반에 있습니다.
- **외부 테이블**은 상자를 열지 않고 **상자에 투명 창을 달아** 두는 것입니다. 선반에 올리지 않아도 창으로 안을 들여다보며(SELECT) 고를 수 있습니다. 대신 상자를 볼 때마다 다시 들여다봐야 하고(매번 파일을 읽음), 상자 안 물건을 고칠 수는 없습니다(DML 불가).

## 개념 설명

### SQL\*Loader가 다루는 파일

```mermaid
flowchart LR
  ctl["제어 파일 .ctl<br/>어떻게 읽을지"] --> ldr["sqlldr"]
  dat["데이터 파일 .csv"] --> ldr
  ldr -->|"성공한 행"| tbl["테이블"]
  ldr -->|"오류 난 행"| bad["bad 파일"]
  ldr -->|"WHEN 조건 탈락"| dsc["discard 파일"]
  ldr -->|"결과 요약"| log["로그 파일"]
```

`sqlldr`는 **제어 파일**에 적힌 규칙대로 **데이터 파일**을 읽어 테이블에 넣습니다. 형식이 틀리거나 제약 조건을 어긴 행은 **bad 파일**로, `WHEN` 조건에 맞지 않아 일부러 버린 행은 **discard 파일**로 가고, 결과 요약은 **로그 파일**에 남습니다.

| 파일 | 내용 | 확인할 것 |
|---|---|---|
| 데이터 파일 | 넣을 원본(CSV 등) | 구분자 · 인코딩 · 날짜 형식 |
| 제어 파일 | 대상 테이블 · 컬럼 순서 · 형식 | 적재 방식(`INSERT` · `APPEND` · `REPLACE` · `TRUNCATE`) |
| 로그 파일 | 적재 · 거부 행 수, 오류 메시지 | `Rows successfully loaded`, `Rows not loaded` |
| bad 파일 | 오류로 들어가지 못한 행 원본 | 고쳐서 다시 적재 |
| discard 파일 | `WHEN` 조건 탈락 행 | 의도대로 걸러졌는지 |

### 제어 파일의 적재 방식

| 방식 | 테이블이 비어 있지 않으면 | 쓰는 때 |
|---|---|---|
| `INSERT` (기본) | 오류로 중단 | 빈 테이블에 처음 넣을 때 |
| `APPEND` | 기존 행 뒤에 추가 | 매일 들어오는 신규분 |
| `REPLACE` | 기존 행을 `DELETE` 후 넣음 | 전체 교체(느림, 언두 많이 씀) |
| `TRUNCATE` | 기존 행을 `TRUNCATE` 후 넣음 | 전체 교체(빠름, 되돌릴 수 없음) |

::: warning REPLACE · TRUNCATE 방식
두 방식은 테이블의 기존 행을 모두 지웁니다. 실행 전에 `SELECT COUNT(*)`로 대상을 확인하고, 필요하면 `CREATE TABLE 백업 AS SELECT * FROM 대상`으로 복사해 둡니다. 되돌릴 때는 백업 테이블에서 `INSERT ... SELECT`로 다시 넣습니다.
:::

### 기존 경로와 직접 경로

| 구분 | 기존 경로(conventional, 기본) | 직접 경로(`DIRECT=TRUE`) |
|---|---|---|
| 방식 | 일반 `INSERT`처럼 SQL 엔진을 거침 | 블록을 만들어 HWM 위에 바로 씀 |
| 속도 | 보통 | 매우 빠름 |
| 트리거 · 제약 | 모두 동작 | 트리거 미동작, 일부 제약은 적재 후 검사 |
| 적재 중 다른 세션 | DML 가능 | 테이블 잠김 |
| 리두 | 많음 | `NOLOGGING`과 함께 쓰면 적음(그 뒤 백업 필요) |

직접 경로는 대량 초기 적재에 좋지만, 리두를 줄이면 그 데이터는 **아카이브 로그로 복구되지 않으므로** 적재 뒤에 백업을 받아야 합니다(Part 7).

### 외부 테이블

외부 테이블(external table)은 데이터는 OS 파일에 두고, **정의만 DB에 있는** 읽기 전용 테이블입니다. `ORGANIZATION EXTERNAL` 절로 만들고, 접근 드라이버는 텍스트 파일용 `ORACLE_LOADER`(SQL\*Loader와 비슷한 문법)와 Data Pump 형식용 `ORACLE_DATAPUMP`가 있습니다.

| 비교 | SQL\*Loader | 외부 테이블 |
|---|---|---|
| 실행 | OS 명령(`sqlldr`) | SQL(`SELECT`) |
| 데이터 위치 | 적재 후 테이블에 있음 | 계속 파일에 있음(조회할 때마다 읽음) |
| 변환 · 걸러 내기 | 제어 파일의 SQL 함수 정도 | `WHERE` · 조인 · 함수 등 SQL 전부 |
| DML | 적재된 뒤에는 자유 | 불가(읽기 전용) |
| 적재 | 자체가 적재 | `INSERT INTO 대상 SELECT ... FROM 외부테이블` |
| 파일 위치 | 클라이언트에서도 읽음 | **DB 서버**의 디렉터리 객체 |

외부 테이블은 "파일을 SQL로 걸러서 필요한 것만 `INSERT ... SELECT`"하는 패턴에 강합니다.

::: info 19c에서는
SQL\*Loader 제어 파일 문법과 `ORGANIZATION EXTERNAL` 문법은 19c와 같습니다. 12c부터는 제어 파일 없이 `sqlldr 사용자 TABLE=테이블이름`처럼 실행하는 **익스프레스 모드**도 있습니다(CSV 컬럼 순서가 테이블과 같을 때).
:::

## 실습

출력은 2026-12-17에 `oaw-db` 컨테이너에서 실제로 실행한 결과입니다.

### 1. 데이터 파일 만들기

**확인할 것:** 일부러 문제가 있는 행을 섞은 CSV를 준비합니다.

```bash
$ cd /opt/oracle/oradata/dpump
$ printf '%s\n' '9001,KIM_A,GOLD,2026-12-01' '9002,LEE_B,SILVER,2026-12-02' '9003,PARK_C,BASIC,2026/12/03' '9004,,GOLD,2026-12-04' '9005,CHOI_E,BASIC,2026-12-05' > cust_new.csv
```

5행 가운데 두 행에 함정이 있습니다.

- 3행(`9003`): 날짜 구분자가 `/`입니다. 제어 파일은 `YYYY-MM-DD`를 기대합니다.
- 4행(`9004`): 이름이 비어 있습니다. `CUST_NAME`은 `NOT NULL`입니다.

### 2. 제어 파일 쓰기

**확인할 것:** 제어 파일의 각 줄이 무엇을 뜻하는지.

```text
LOAD DATA
INFILE 'cust_new.csv'
APPEND INTO TABLE shop.customers
FIELDS TERMINATED BY ',' TRAILING NULLCOLS
(cust_id, cust_name, grade, reg_dt DATE "YYYY-MM-DD")
```

| 줄 | 뜻 |
|---|---|
| `INFILE 'cust_new.csv'` | 읽을 데이터 파일 |
| `APPEND INTO TABLE shop.customers` | 기존 행을 두고 뒤에 추가 |
| `FIELDS TERMINATED BY ','` | 쉼표로 필드 구분 |
| `TRAILING NULLCOLS` | 줄 끝의 필드가 모자라면 NULL로 채움 |
| `reg_dt DATE "YYYY-MM-DD"` | 이 필드를 이 형식의 날짜로 변환 |

### 3. sqlldr 실행

**확인할 것:** 화면 요약에서 몇 행이 들어갔는지.

```bash
$ sqlldr system/Oaw_Lab_2026@//localhost:1521/FREEPDB1 control=cust_new.ctl log=cust_new.log bad=cust_new.bad
```

```text
SQL*Loader: Release 23.26.4.0.0 - Production on Thu Dec 17 23:34:16 2026
Version 23.26.4.0.0

Copyright (c) 1982, 2026, Oracle and/or its affiliates.  All rights reserved.

Path used:      Conventional
Commit point reached - logical record count 5

Table SHOP.CUSTOMERS:
  4 Rows successfully loaded.

Check the log file:
  cust_new.log
for more information about the load.
```

- `Path used: Conventional`: 기존 경로로 적재했습니다.
- 화면에는 **성공한 4행만** 나옵니다. 5행 가운데 1행이 빠졌다는 사실은 로그 파일을 봐야 압니다.

### 4. 로그 파일과 bad 파일 읽기

**확인할 것:** 어느 행이 왜 거부됐는지.

```bash
$ sed -n '/Table SHOP.CUSTOMERS/,$p' cust_new.log | head -40
```

```text
Table SHOP.CUSTOMERS, loaded from every logical record.
Insert option in effect for this table: APPEND
TRAILING NULLCOLS option in effect

   Column Name                  Position   Len  Term Encl Datatype
------------------------------ ---------- ----- ---- ---- ---------------------
CUST_ID                             FIRST     *   ,       CHARACTER
CUST_NAME                            NEXT     *   ,       CHARACTER
GRADE                                NEXT     *   ,       CHARACTER
REG_DT                               NEXT     *   ,       DATE YYYY-MM-DD

Record 4: Rejected - Error on table SHOP.CUSTOMERS, column CUST_NAME.
ORA-01400: cannot insert NULL into ("SHOP"."CUSTOMERS"."CUST_NAME")
Help: https://docs.oracle.com/error-help/db/ora-01400/


Table SHOP.CUSTOMERS:
  4 Rows successfully loaded.
  1 Row not loaded due to data errors.
  0 Rows not loaded because all WHEN clauses were failed.
  0 Rows not loaded because all fields were null.


Space allocated for bind array:                 258000 bytes(250 rows)
Read   buffer bytes: 1048576

Total logical records skipped:          0
Total logical records read:             5
Total logical records rejected:         1
Total logical records discarded:        0

Run began on Thu Dec 17 23:34:16 2026
Run ended on Thu Dec 17 23:34:20 2026

Elapsed time was:     00:00:04.40
CPU time was:         00:00:00.29
```

```bash
$ cat cust_new.bad
```

```text
9004,,GOLD,2026-12-04
```

- `Record 4: Rejected ... ORA-01400`: 4번째 행이 `NOT NULL` 위반으로 거부됐습니다.
- `4 Rows successfully loaded`, `1 Row not loaded due to data errors`: 읽은 5행 = 성공 4 + 거부 1입니다. **읽은 수 = 성공 + 거부 + discard**가 맞는지 확인하는 것이 적재 검증의 기본입니다.
- bad 파일에는 거부된 **원본 줄 그대로**가 들어 있어, 고친 뒤 같은 제어 파일로 다시 적재할 수 있습니다.

그런데 날짜가 `2026/12/03`이었던 3행은 거부되지 않았습니다. 다음 단계에서 확인합니다.

### 5. 적재된 행 확인

**확인할 것:** 형식이 다른 날짜가 어떻게 들어갔는지.

```sql
ALTER SESSION SET CONTAINER = FREEPDB1;
SELECT cust_id, cust_name, grade, reg_dt FROM shop.customers WHERE cust_id > 9000;
```

```text
   CUST_ID CUST_NAME                                          GRADE      REG_DT
---------- -------------------------------------------------- ---------- ------------------
      9001 KIM_A                                              GOLD       01-DEC-26
      9002 LEE_B                                              SILVER     02-DEC-26
      9003 PARK_C                                             BASIC      03-DEC-26
      9005 CHOI_E                                             BASIC      05-DEC-26

4 rows selected.
```

`9003`의 날짜가 `03-DEC-26`으로 제대로 들어갔습니다. 오라클은 문자를 날짜로 바꿀 때 **구분 기호(`-`, `/`, `.` 등)를 서로 바꿔 써도 받아들이는** 너그러운 규칙이 있기 때문입니다. 형식을 정확히 지키지 않은 값을 거부하고 싶다면 형식 앞에 `FX`(Format eXact)를 붙입니다(`DATE "FXYYYY-MM-DD"`). 이번 실습에서는 `FX`를 실행해 보지 않았습니다.

### 6. 외부 테이블로 같은 파일 조회하기

**확인할 것:** 적재하지 않고 파일 내용을 SQL로 보는지, 거부됐던 행은 어떻게 보이는지.

```sql
CREATE TABLE shop.cust_ext (
  cust_id   NUMBER,
  cust_name VARCHAR2(50),
  grade     VARCHAR2(10),
  reg_dt    VARCHAR2(10)
)
ORGANIZATION EXTERNAL (
  TYPE ORACLE_LOADER
  DEFAULT DIRECTORY dp_dir
  ACCESS PARAMETERS (
    RECORDS DELIMITED BY NEWLINE
    FIELDS TERMINATED BY ','
    MISSING FIELD VALUES ARE NULL
  )
  LOCATION ('cust_new.csv')
)
REJECT LIMIT UNLIMITED;

GRANT READ, WRITE ON DIRECTORY dp_dir TO shop;

SELECT * FROM shop.cust_ext;
```

```text
Table created.

Grant succeeded.

   CUST_ID CUST_NAME                                          GRADE      REG_DT
---------- -------------------------------------------------- ---------- ----------
      9001 KIM_A                                              GOLD       2026-12-01
      9002 LEE_B                                              SILVER     2026-12-02
      9003 PARK_C                                             BASIC      2026/12/03
      9004                                                    GOLD       2026-12-04
      9005 CHOI_E                                             BASIC      2026-12-05

5 rows selected.
```

- 외부 테이블에는 `NOT NULL` 제약이 없으므로 이름이 빈 `9004`도 보입니다. 외부 테이블로 **먼저 들여다보고 걸러서** 넣으면 거부 행을 미리 찾을 수 있습니다.
- `REG_DT`를 `VARCHAR2`로 정의해서 파일의 글자가 그대로 보입니다.
- `GRANT READ, WRITE ON DIRECTORY`는 `SHOP` 사용자가 이 외부 테이블을 조회할 때 필요합니다. 실습의 `SELECT`는 SYSDBA로 실행했습니다. `WRITE`는 외부 테이블이 조회할 때 같은 디렉터리에 로그 · bad 파일을 쓰기 때문에 필요합니다.
- `REJECT LIMIT UNLIMITED`는 형식 오류 행이 있어도 조회를 멈추지 않는다는 뜻입니다. 기본값은 0이라 오류 행이 하나라도 있으면 조회가 실패합니다.

외부 테이블로 걸러서 넣는다면 이런 문장이 됩니다(예시, 실행하지 않음).

```sql
INSERT INTO shop.customers (cust_id, cust_name, grade, reg_dt)
SELECT cust_id, cust_name, grade, TO_DATE(REPLACE(reg_dt, '/', '-'), 'YYYY-MM-DD')
FROM   shop.cust_ext
WHERE  cust_name IS NOT NULL;
```

### 7. 정리

**확인할 것:** 실습으로 만든 객체와 행을 지웁니다.

지우기 전 범위 확인: 앞의 5단계 조회에서 `cust_id > 9000`인 행이 실습으로 넣은 4행뿐임을 확인했습니다.

```sql
DROP TABLE shop.cust_ext;
DELETE FROM shop.customers WHERE cust_id > 9000;
COMMIT;
```

```text
Table dropped.

4 rows deleted.

Commit complete.
```

외부 테이블을 `DROP`해도 OS 파일(`cust_new.csv`)은 지워지지 않습니다. 정의만 사라집니다.

## 자주 하는 오해

- **많이 하는 생각:** "sqlldr 화면에 오류가 안 나왔으니 모두 들어갔다."
  **실제로는:** 화면에는 성공 행 수만 나옵니다. 로그의 `Rows not loaded`와 bad 파일을 꼭 확인합니다. 이번 실습도 5행 중 1행이 조용히 빠졌습니다.
- **많이 하는 생각:** "제어 파일에 날짜 형식을 적으면 그 형식만 받아들인다."
  **실제로는:** 구분 기호가 달라도 받아들입니다(`2026/12/03`이 적재됨). 정확히 맞춰야 하면 `FX`를 붙입니다.
- **많이 하는 생각:** "외부 테이블은 파일을 DB로 복사해 둔다."
  **실제로는:** 정의만 DB에 있고 조회할 때마다 파일을 읽습니다. 파일을 바꾸면 다음 조회 결과도 바뀌고, 파일을 지우면 조회가 실패합니다.
- **많이 하는 생각:** "직접 경로가 빠르니 항상 직접 경로를 쓴다."
  **실제로는:** 적재 중 테이블이 잠기고, 트리거가 동작하지 않으며, `NOLOGGING`과 함께 쓰면 백업 전까지 복구할 수 없습니다. 대량 초기 적재처럼 조건이 맞을 때 씁니다.

## 직접 해 보기

### 문제 1. 로그 읽기 ⭐

로그에 `Total logical records read: 1000`, `rejected: 12`, `discarded: 30`이 있습니다. 테이블에 들어간 행은 몇 개인가요?

::: details 정답 보기
1000 − 12 − 30 = **958행**입니다. 로그의 `Rows successfully loaded`와 맞는지 대조합니다.
:::

### 문제 2. 거부 행 다시 넣기 ⭐

bad 파일의 `9004,,GOLD,2026-12-04`를 이름을 채워 다시 넣으려면 어떻게 하나요?

::: details 정답 보기
bad 파일을 고쳐(`9004,JUNG_D,GOLD,2026-12-04`) 새 파일로 저장한 뒤, 같은 제어 파일에 `data=고친파일.csv`를 주어 다시 실행합니다.

```bash
$ sqlldr system@//localhost:1521/FREEPDB1 control=cust_new.ctl data=cust_fix.csv log=cust_fix.log bad=cust_fix.bad
```
`APPEND` 방식이라 이미 들어간 행은 건드리지 않습니다.
:::

### 문제 3. 헤더 줄 건너뛰기 ⭐⭐

CSV 첫 줄이 `CUST_ID,CUST_NAME,GRADE,REG_DT` 같은 머리글입니다. SQL\*Loader와 외부 테이블에서 각각 어떻게 건너뛰나요?

::: details 정답 보기
- SQL\*Loader: 명령줄에 `skip=1`을 주거나 제어 파일 맨 앞에 `OPTIONS (SKIP=1)`을 씁니다.
- 외부 테이블: `ACCESS PARAMETERS` 안에 `SKIP 1`을 씁니다(`RECORDS DELIMITED BY NEWLINE SKIP 1`).
:::

### 문제 4. 조건으로 걸러 내기 ⭐⭐

`GRADE`가 `GOLD`인 행만 넣고 나머지는 discard 파일로 보내려면 제어 파일을 어떻게 바꾸나요?

::: details 정답 보기
```text
LOAD DATA
INFILE 'cust_new.csv'
DISCARDFILE 'cust_new.dsc'
APPEND INTO TABLE shop.customers
WHEN grade = 'GOLD'
FIELDS TERMINATED BY ',' TRAILING NULLCOLS
(cust_id, cust_name, grade, reg_dt DATE "YYYY-MM-DD")
```
`WHEN` 조건에 맞지 않는 행은 bad가 아니라 discard 파일로 갑니다.
:::

### 문제 5. 방법 고르기 ⭐⭐⭐

매일 밤 50만 행짜리 CSV가 옵니다. 이 가운데 `CUSTOMERS`에 있는 고객의 행만 골라, 금액을 원화로 환산해 `ORDERS`에 넣어야 합니다. SQL\*Loader와 외부 테이블 가운데 무엇이 적합하고, 이유는 무엇인가요?

::: details 정답 보기
외부 테이블이 적합합니다. `INSERT INTO shop.orders SELECT ... FROM ext JOIN shop.customers ...`처럼 **조인 · 변환 · 걸러 내기를 SQL 한 문장**으로 할 수 있기 때문입니다. SQL\*Loader로 하려면 임시 테이블에 먼저 넣은 뒤 다시 SQL로 옮겨야 합니다. 대량이라면 `INSERT /*+ APPEND */`로 직접 경로 삽입도 고려합니다.
:::

## 확인 퀴즈

1. SQL\*Loader에서 제약 조건 위반으로 들어가지 못한 행은 어느 파일로 가나요? `WHEN` 조건에 맞지 않는 행은요?
2. 제어 파일의 `TRAILING NULLCOLS`는 무엇을 하나요?
3. 이번 실습에서 5행 중 몇 행이 적재됐고, 거부된 행의 오류 번호는 무엇이었나요?
4. 외부 테이블에 `INSERT`나 `UPDATE`를 할 수 있나요? 데이터는 어디에 있나요?
5. 직접 경로 적재의 장점과 주의점을 하나씩 말해 보세요.

::: details 정답 보기
1. 오류 행은 **bad 파일**, `WHEN` 조건 탈락 행은 **discard 파일**로 갑니다.
2. 줄 끝 쪽 필드가 모자랄 때 남은 컬럼을 NULL로 채웁니다.
3. **4행** 적재, 1행 거부. 오류는 **ORA-01400**(NOT NULL 컬럼에 NULL)이었습니다.
4. 할 수 없습니다(읽기 전용). 데이터는 DB 서버의 OS 파일에 있고, DB에는 정의만 있습니다.
5. 장점: 블록을 직접 써서 매우 빠름. 주의점: 적재 중 테이블 잠김, 트리거 미동작, `NOLOGGING`과 쓰면 백업 전까지 복구 불가 등.
:::

## 정리

- SQL\*Loader는 제어 파일 규칙대로 파일을 테이블에 **적재**하고, 외부 테이블은 파일을 **그대로 둔 채 SQL로 조회**합니다.
- 오류 행은 bad 파일, `WHEN` 탈락 행은 discard 파일, 요약은 로그 파일에 남습니다.
- 화면 요약만 믿지 말고 로그의 "읽은 수 = 성공 + 거부 + discard"를 확인합니다.
- 날짜 변환은 구분 기호에 너그럽습니다. 정확히 맞추려면 `FX`를 씁니다.
- 외부 테이블은 조인 · 변환이 필요한 적재에 강하고, 결과는 `INSERT ... SELECT`로 넣습니다.

## 다음 단계

파일이 아니라 **다른 데이터베이스**에 있는 데이터를 가져와야 할 때도 있습니다. [데이터베이스 링크](./04-dblink)로 넘어갑니다.
