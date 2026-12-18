---
title: 'Data Pump로 들여오기: impdp와 REMAP'
---

# Data Pump로 들여오기: impdp와 REMAP

<LessonMeta level="중급" :minutes="45" prev="expdp로 SHOP 스키마를 shop_01.dmp로 내보냈습니다." />

## 이번에 배울 것

- `impdp`가 덤프 파일을 읽어 객체를 만드는 순서
- `REMAP_SCHEMA`로 다른 이름의 스키마에 들여오기
- 들여온 결과를 SQL로 검증하기
- 이미 있는 테이블을 만났을 때: `TABLE_EXISTS_ACTION`(SKIP · APPEND · TRUNCATE · REPLACE)과 ORA-39151
- `SQLFILE`로 덤프 안의 DDL을 스크립트로 뽑기
- `REMAP_TABLESPACE` · `REMAP_TABLE` · `TRANSFORM`, 그리고 덤프 파일 없이 옮기는 `NETWORK_LINK`

## 먼저 알아 둘 것

- 지난 레슨에서 만든 `/opt/oracle/oradata/dpump/shop_01.dmp`(전체)와 `shop_meta.dmp`(구조만)를 씁니다.
- 디렉터리 객체 `DP_DIR`과 `SYSTEM`의 권한은 지난 레슨에서 만들었습니다.
- 들여오기를 하는 계정이 다른 스키마로 객체를 만들려면 `DATAPUMP_IMP_FULL_DATABASE` 롤이 필요합니다. `SYSTEM`은 이미 가지고 있습니다.

## 비유로 이해하기

이삿짐 상자(덤프 파일)를 새 집에서 푸는 장면입니다. 상자에는 "**SHOP**네 짐"이라고 적혀 있지만, 새 집 주인은 **SHOP_DEV**입니다. 상자를 열면서 이름표만 바꿔 붙이면(`REMAP_SCHEMA`) 됩니다. 새 집에 같은 이름의 가구가 이미 있다면 선택지는 넷입니다. 그냥 두고 넘어가기(SKIP), 서랍에 물건만 더 넣기(APPEND), 서랍을 비우고 다시 채우기(TRUNCATE), 가구를 버리고 새로 조립하기(REPLACE).

짐을 풀지 않고 **조립 설명서만 복사**해 둘 수도 있습니다. 그것이 `SQLFILE`입니다.

## 개념 설명

### impdp가 객체를 만드는 순서

```mermaid
flowchart TD
  u["USER · 권한 · 할당량"] --> t["TABLE 정의"]
  t --> d["TABLE_DATA 행 적재"]
  d --> g["OBJECT_GRANT"]
  g --> i["INDEX"]
  i --> c["CONSTRAINT · REF_CONSTRAINT"]
  c --> s["통계 정보"]
```

`impdp`는 사용자를 먼저 만들고, 테이블을 만든 뒤 **행을 먼저 넣고 나서** 인덱스와 제약 조건을 만듭니다. 인덱스가 없는 상태에서 행을 넣는 편이 훨씬 빠르고, 외래 키 같은 제약 조건을 나중에 걸면 테이블 순서와 상관없이 적재할 수 있기 때문입니다. 실습 출력의 `Processing object type` 줄이 이 순서대로 나옵니다.

### REMAP 계열 파라미터

| 파라미터 | 바꾸는 것 | 예 |
|---|---|---|
| `REMAP_SCHEMA` | 스키마(소유자) 이름 | `REMAP_SCHEMA=SHOP:SHOP_DEV` |
| `REMAP_TABLESPACE` | 세그먼트가 들어갈 테이블스페이스 | `REMAP_TABLESPACE=OAW_DATA:USERS` |
| `REMAP_TABLE` | 테이블 이름 | `REMAP_TABLE=SHOP.CUSTOMERS:CUSTOMERS_OLD` |
| `REMAP_DATA` | 컬럼 값을 함수로 변환(마스킹 등) | `REMAP_DATA=SHOP.CUSTOMERS.CUST_NAME:pkg.mask` |
| `REMAP_DATAFILE` | 전체 모드에서 데이터 파일 경로 | 다른 OS로 옮길 때 |

대상 DB에 원본과 같은 테이블스페이스가 없으면 테이블 생성이 ORA-00959로 실패합니다. 그럴 때 `REMAP_TABLESPACE`를 씁니다.

### TABLE_EXISTS_ACTION

이미 같은 이름의 테이블이 있을 때의 동작입니다.

| 값 | 기존 테이블 | 기존 행 | 덤프의 행 | 쓰는 때 |
|---|---|---|---|---|
| `SKIP` (기본) | 그대로 | 그대로 | 넣지 않음 | 실수로 덮어쓰지 않도록 |
| `APPEND` | 그대로 | 그대로 | 뒤에 추가 | 데이터만 더할 때(중복 키 주의) |
| `TRUNCATE` | 그대로(구조 · 권한 유지) | 모두 삭제 | 새로 넣음 | 구조는 두고 내용만 교체 |
| `REPLACE` | **DROP 후 다시 생성** | 사라짐 | 새로 넣음 | 구조까지 덤프 기준으로 |

`CONTENT=DATA_ONLY`일 때는 기본값이 `SKIP`이 아니라 `APPEND`입니다. 테이블 정의를 만들지 않는 작업이라 "이미 있는 테이블에 넣는다"가 기본이기 때문입니다.

::: warning TRUNCATE와 REPLACE는 되돌리기 어렵습니다
`TRUNCATE`와 `REPLACE`는 대상 테이블의 기존 행을 지웁니다. 실행 전에 **대상이 맞는지 SELECT로 확인**하고(`SELECT COUNT(*) FROM 대상 테이블`), 필요하면 대상 테이블을 먼저 `expdp`로 받아 두거나 `CREATE TABLE ... AS SELECT`로 복사해 둡니다. 잘못 들여왔다면 받아 둔 덤프를 `TABLE_EXISTS_ACTION=REPLACE`로 다시 넣어 되돌립니다.
:::

### SQLFILE: 실행하지 않고 DDL만 뽑기

`SQLFILE=파일이름`을 주면 `impdp`는 **아무것도 만들지 않고**, 만들었을 DDL을 디렉터리 객체의 파일로 씁니다. 운영에 적용하기 전에 "덤프에 무엇이 들었는지", "테이블스페이스 이름이 무엇인지"를 보는 데 씁니다.

### 덤프 파일 없이 옮기기: NETWORK_LINK

```mermaid
flowchart LR
  src["원본 DB"] -->|"DB 링크로 직접 읽기"| tgt["대상 DB의 impdp"]
  tgt --> obj["대상 스키마에 생성"]
```

`impdp ... NETWORK_LINK=링크이름`을 주면, 대상 DB가 **DB 링크**(04 레슨)로 원본 DB를 직접 읽어 들입니다. 덤프 파일을 만들고 복사하는 단계가 없어 디스크가 부족할 때 유용합니다. 대신 네트워크로 데이터가 흐르므로 느릴 수 있고, LONG 컬럼 같은 일부 형식은 제한이 있습니다. 이번 실습에서는 실행하지 않았습니다.

```bash
$ impdp system@//localhost:1521/FREEPDB1 network_link=src_link schemas=SHOP remap_schema=SHOP:SHOP_COPY
```

(예시, 실행하지 않음. `src_link`는 원본 DB를 가리키는 DB 링크입니다.)

::: info 19c에서는
`REMAP_*`, `TABLE_EXISTS_ACTION`, `SQLFILE`, `NETWORK_LINK`의 사용법은 19c와 같습니다. 26ai의 오류 메시지는 19c보다 길고 `Help:` 링크가 붙는다는 점만 다릅니다.
:::

## 실습

출력은 2026-12-17에 `oaw-db` 컨테이너에서 실제로 실행한 결과입니다. 시각 · 경과 시간은 실행할 때마다 다릅니다.

### 1. 다른 이름의 스키마로 들여오기

**확인할 것:** `SHOP`의 덤프가 `SHOP_DEV`로 들어가고, 사용자까지 자동으로 만들어지는지.

```bash
$ impdp system/Oaw_Lab_2026@//localhost:1521/FREEPDB1 directory=DP_DIR dumpfile=shop_%U.dmp remap_schema=SHOP:SHOP_DEV logfile=shop_imp.log
```

```text
Import: Release 23.26.4.0.0 - Production on Thu Dec 17 23:32:14 2026
Version 23.26.4.0.0

Copyright (c) 1982, 2026, Oracle and/or its affiliates.  All rights reserved.

Connected to: Oracle AI Database 26ai Free Release 23.26.4.0.0 - Develop, Learn, and Run for Free
Master table "SYSTEM"."SYS_IMPORT_FULL_01" successfully loaded/unloaded
Starting "SYSTEM"."SYS_IMPORT_FULL_01":  system/********@//localhost:1521/FREEPDB1 directory=DP_DIR dumpfile=shop_%U.dmp remap_schema=SHOP:SHOP_DEV logfile=shop_imp.log
Processing object type SCHEMA_EXPORT/USER
Processing object type SCHEMA_EXPORT/SYSTEM_GRANT
Processing object type SCHEMA_EXPORT/DEFAULT_ROLE
Processing object type SCHEMA_EXPORT/TABLESPACE_QUOTA
Processing object type SCHEMA_EXPORT/PRE_SCHEMA/PROCACT_SCHEMA/LOGREP
Processing object type SCHEMA_EXPORT/TABLE/TABLE
Processing object type SCHEMA_EXPORT/TABLE/TABLE_DATA
. . imported "SHOP_DEV"."ORDERS"                           5.9 MB  200000 rows
. . imported "SHOP_DEV"."CUSTOMERS"                       36.5 KB    1000 rows
Processing object type SCHEMA_EXPORT/TABLE/GRANT/OWNER_GRANT/OBJECT_GRANT
Processing object type SCHEMA_EXPORT/TABLE/INDEX/INDEX
Processing object type SCHEMA_EXPORT/TABLE/CONSTRAINT/CONSTRAINT
Processing object type SCHEMA_EXPORT/TABLE/INDEX/STATISTICS/INDEX_STATISTICS
Processing object type SCHEMA_EXPORT/TABLE/CONSTRAINT/REF_CONSTRAINT
Processing object type SCHEMA_EXPORT/TABLE/STATISTICS/TABLE_STATISTICS
Job "SYSTEM"."SYS_IMPORT_FULL_01" successfully completed at Thu Dec 17 23:32:57 2026 elapsed 0 00:00:41
```

- 작업 이름이 `SYS_IMPORT_FULL_01`입니다. 모드를 지정하지 않으면 **덤프에 든 것 전부**(FULL)를 들여옵니다. 덤프 자체가 스키마 모드라 결과는 `SHOP` 스키마 전체입니다.
- `USER` → `TABLE` → `TABLE_DATA` → `INDEX` → `CONSTRAINT` 순서가 앞의 그림과 같습니다.
- 행 수 200000, 1000이 내보낼 때와 같습니다.

### 2. 들여온 결과 검증하기

**확인할 것:** 객체 수 · 행 수 · 계정 상태가 원본과 맞는지.

```sql
ALTER SESSION SET CONTAINER = FREEPDB1;
SELECT object_type, COUNT(*) FROM dba_objects
WHERE  owner = 'SHOP_DEV' GROUP BY object_type ORDER BY 1;
SELECT COUNT(*) FROM shop_dev.orders;
SELECT username, account_status FROM dba_users WHERE username = 'SHOP_DEV';
```

```text
OBJECT_TYPE               COUNT(*)
----------------------- ----------
INDEX                            3
TABLE                            2

2 rows selected.

  COUNT(*)
----------
    200000

1 row selected.

USERNAME
--------------------------------------------------------------------------------
ACCOUNT_STATUS
--------------------------------
SHOP_DEV
OPEN

1 row selected.
```

(`USERNAME` 컬럼 머리줄이 길어 줄였습니다.)

- 인덱스 3개는 `CUSTOMERS_PK`, `ORDERS_PK`, `ORDERS_CUST_IX`입니다.
- `SHOP_DEV` 계정은 `OPEN` 상태로 만들어졌습니다. 암호는 원본 `SHOP`의 암호 해시가 그대로 복사됩니다(4단계 `SQLFILE`에서 확인). 개발 환경에 운영 계정과 같은 암호가 생기는 셈이므로, 들여온 뒤 **암호를 바꾸는 것**이 좋습니다.

### 3. 이미 있는 테이블: 기본값 SKIP과 ORA-39151

**확인할 것:** 같은 테이블을 한 번 더 들여오면 무슨 일이 생기는지.

`CUSTOMERS` 테이블만 한 번 더 들여옵니다. `TABLE_EXISTS_ACTION`은 주지 않았습니다.

```bash
$ impdp system/Oaw_Lab_2026@//localhost:1521/FREEPDB1 directory=DP_DIR dumpfile=shop_%U.dmp remap_schema=SHOP:SHOP_DEV tables=SHOP.CUSTOMERS nologfile=yes
```

오류와 작업 결과 줄만 옮깁니다.

```text
ORA-39151: Table "SHOP_DEV"."CUSTOMERS" exists. All dependent metadata and data will be skipped due to table_exists_action of skip
Job "SYSTEM"."SYS_IMPORT_TABLE_01" completed with 1 error(s) at Thu Dec 17 23:33:18 2026 elapsed 0 00:00:08
```

- 기본값 `SKIP` 때문에 테이블과 그 아래 객체 · 데이터를 **모두 건너뛰었습니다.**
- 작업은 `completed with 1 error(s)`로 끝났습니다. 배치에서 `impdp`를 돌린다면 이 줄을 감시해야 합니다. "끝났다"와 "성공했다"는 다릅니다.
- `tables=SHOP.CUSTOMERS`처럼 **원본 스키마 이름**으로 지정하고, `REMAP_SCHEMA`가 대상 이름으로 바꿉니다.

### 4. REPLACE로 다시 들여오기

**확인할 것:** `TABLE_EXISTS_ACTION=REPLACE`로 테이블을 지우고 다시 만드는지.

실행 전 범위 확인: 대상은 `SHOP_DEV.CUSTOMERS` 하나입니다. 개발용으로 방금 만든 테이블이라 백업은 생략했습니다.

```bash
$ impdp system/Oaw_Lab_2026@//localhost:1521/FREEPDB1 directory=DP_DIR dumpfile=shop_%U.dmp remap_schema=SHOP:SHOP_DEV tables=SHOP.CUSTOMERS table_exists_action=replace nologfile=yes
```

결과 줄만 옮깁니다.

```text
. . imported "SHOP_DEV"."CUSTOMERS"                       36.5 KB    1000 rows
Job "SYSTEM"."SYS_IMPORT_TABLE_01" successfully completed at Thu Dec 17 23:34:01 2026 elapsed 0 00:00:34
```

이번에는 1000행이 들어가고 오류 없이 끝났습니다. `REPLACE`는 테이블을 DROP하고 다시 만들기 때문에, 대상에서 따로 준 권한이나 트리거가 있었다면 덤프에 있는 것만 남습니다. 구조와 권한을 유지하고 내용만 바꾸려면 `TRUNCATE`를 씁니다.

### 5. SQLFILE로 DDL 뽑기

**확인할 것:** 덤프를 실행하지 않고 DDL 스크립트만 얻을 수 있는지.

지난 레슨의 구조만 담은 덤프 `shop_meta.dmp`를 씁니다.

```bash
$ impdp system/Oaw_Lab_2026@//localhost:1521/FREEPDB1 directory=DP_DIR dumpfile=shop_meta.dmp sqlfile=shop_ddl.sql nologfile=yes
$ head -30 /opt/oracle/oradata/dpump/shop_ddl.sql
```

```text
Job "SYSTEM"."SYS_SQL_FILE_FULL_01" successfully completed at Thu Dec 17 23:34:13 2026 elapsed 0 00:00:05

-- CONNECT SYSTEM
ALTER SESSION SET EVENTS '10150 TRACE NAME CONTEXT FOREVER, LEVEL 1';
ALTER SESSION SET EVENTS '10904 TRACE NAME CONTEXT FOREVER, LEVEL 1';
ALTER SESSION SET EVENTS '25475 TRACE NAME CONTEXT FOREVER, LEVEL 1';
ALTER SESSION SET EVENTS '10407 TRACE NAME CONTEXT FOREVER, LEVEL 1';
ALTER SESSION SET EVENTS '10851 TRACE NAME CONTEXT FOREVER, LEVEL 1';
GSMADMIN_INTERNAL.DBMS_GSM_UTILITY.TurnOffTrigger routine
ALTER SESSION SET EVENTS '22830 TRACE NAME CONTEXT FOREVER, LEVEL 192 ';
-- new object type path: SCHEMA_EXPORT/USER
 CREATE USER "SHOP" IDENTIFIED BY VALUES 'S:E19A0E6140...(줄임)...'
      DEFAULT TABLESPACE "OAW_DATA"
      TEMPORARY TABLESPACE "TEMP";
-- new object type path: SCHEMA_EXPORT/SYSTEM_GRANT
GRANT CREATE SESSION TO "SHOP";
GRANT CREATE TABLE TO "SHOP";
GRANT CREATE VIEW TO "SHOP";
GRANT CREATE SEQUENCE TO "SHOP";
GRANT CREATE PROCEDURE TO "SHOP";
-- new object type path: SCHEMA_EXPORT/DEFAULT_ROLE
 ALTER USER "SHOP" DEFAULT ROLE ALL;
-- new object type path: SCHEMA_EXPORT/TABLESPACE_QUOTA
DECLARE
  TEMP_COUNT NUMBER;
  SQLSTR VARCHAR2(200);
BEGIN
  SQLSTR := 'ALTER USER "SHOP" QUOTA UNLIMITED ON "OAW_DATA"';
  EXECUTE IMMEDIATE SQLSTR;
EXCEPTION
  WHEN OTHERS THEN
    IF SQLCODE = -30041 THEN
```

- 실제로 만든 객체는 없습니다(`SYS_SQL_FILE_FULL_01` 작업).
- `IDENTIFIED BY VALUES '...'`에 **암호 해시**가 그대로 들어 있습니다. 출력에서는 해시 대부분을 `(줄임)`으로 가렸습니다. 덤프 파일과 SQLFILE을 외부에 공유하면 안 되는 이유입니다.
- `DEFAULT TABLESPACE "OAW_DATA"`를 보면, 대상 DB에 `OAW_DATA`가 없을 때 `REMAP_TABLESPACE`가 필요하다는 것을 미리 알 수 있습니다.
- 맨 위의 `ALTER SESSION SET EVENTS` 줄들은 Data Pump가 내부적으로 쓰는 설정입니다. 스크립트로 손수 실행할 때는 빼도 됩니다.

### 6. 세그먼트 속성 빼고 들여오기(예시)

**확인할 것:** 저장 속성 때문에 실패할 때 쓰는 `TRANSFORM`.

원본의 `STORAGE` · `TABLESPACE` 절을 빼고 대상 사용자의 기본 테이블스페이스에 만들고 싶을 때 씁니다. 이번 실습에서는 실행하지 않았습니다.

```bash
$ impdp system@//localhost:1521/FREEPDB1 directory=DP_DIR dumpfile=shop_%U.dmp remap_schema=SHOP:SHOP_TEST transform=SEGMENT_ATTRIBUTES:N
```

정리하면 대상 환경이 다를 때 고르는 파라미터는 이렇습니다.

| 상황 | 쓰는 파라미터 |
|---|---|
| 스키마 이름이 달라야 함 | `REMAP_SCHEMA` |
| 대상에 같은 테이블스페이스가 없음 | `REMAP_TABLESPACE` 또는 `TRANSFORM=SEGMENT_ATTRIBUTES:N` |
| 원본과 다른 이름으로 테이블 하나만 복원 | `TABLES=` + `REMAP_TABLE` |
| 대상 DB 버전이 더 낮음 | 내보낼 때 `expdp ... VERSION=대상버전` |
| 덤프 파일을 둘 공간이 없음 | `NETWORK_LINK` |
| 개인정보를 가려서 넣어야 함 | `REMAP_DATA` 또는 적재 후 UPDATE |

## 자주 하는 오해

- **많이 하는 생각:** "`impdp`가 `successfully`라고 안 하면 아무것도 안 들어간 것이다."
  **실제로는:** `completed with N error(s)`는 **일부는 들어가고 일부는 실패**했다는 뜻입니다. 로그에서 `ORA-` 줄을 하나씩 확인해야 합니다.
- **많이 하는 생각:** "같은 테이블이 있으면 덮어쓴다."
  **실제로는:** 기본값은 `SKIP`이라 아무것도 하지 않고 ORA-39151만 남깁니다. 덮어쓰려면 `TRUNCATE`나 `REPLACE`를 명시합니다.
- **많이 하는 생각:** "`REMAP_SCHEMA`를 쓰려면 대상 사용자를 먼저 만들어야 한다."
  **실제로는:** 스키마 모드 덤프에는 사용자 생성 문장이 있어서 자동으로 만들어집니다. 테이블 모드 덤프라면 미리 만들어야 합니다.
- **많이 하는 생각:** "`SQLFILE`을 주면 DDL도 뽑고 들여오기도 한다."
  **실제로는:** `SQLFILE`을 주면 **아무것도 만들지 않습니다.** 스크립트만 씁니다.

## 직접 해 보기

### 문제 1. 행 수 대조 ⭐

들여온 `SHOP_DEV.CUSTOMERS`와 원본 `SHOP.CUSTOMERS`의 행 수를 한 문장으로 비교하는 SQL을 씁니다.

::: details 정답 보기
```sql
SELECT (SELECT COUNT(*) FROM shop.customers)     AS src,
       (SELECT COUNT(*) FROM shop_dev.customers) AS tgt
FROM   dual;
```
:::

### 문제 2. 테이블 이름 바꿔 복원 ⭐⭐

`shop_01.dmp`에서 `SHOP.CUSTOMERS`만 꺼내 `SHOP.CUSTOMERS_OLD`라는 이름으로 원래 스키마에 넣고 싶습니다. 명령을 씁니다.

::: details 정답 보기
```bash
$ impdp system@//localhost:1521/FREEPDB1 directory=DP_DIR dumpfile=shop_%U.dmp tables=SHOP.CUSTOMERS remap_table=SHOP.CUSTOMERS:CUSTOMERS_OLD
```
인덱스와 제약 조건도 함께 만들어지는데, 이름이 원본과 같으면 충돌(ORA-00955)할 수 있습니다. 이때는 `EXCLUDE=INDEX,CONSTRAINT`를 붙이거나 들여온 뒤 따로 만듭니다.
:::

### 문제 3. 값 고르기 ⭐⭐

개발 DB의 `SHOP_DEV.ORDERS`에 개발자가 컬럼 주석과 권한을 추가해 두었습니다. 구조와 권한은 그대로 두고 운영 덤프의 최신 행으로만 바꾸고 싶다면 `TABLE_EXISTS_ACTION`을 무엇으로 주나요?

::: details 정답 보기
`TRUNCATE`입니다. 테이블을 지우지 않고 행만 비운 뒤 다시 넣으므로 구조와 권한이 유지됩니다. `REPLACE`는 테이블을 DROP하고 덤프 기준으로 다시 만들어 추가한 것이 사라집니다.
:::

### 문제 4. 테이블스페이스가 없을 때 ⭐⭐

다른 DB에 `shop_01.dmp`를 들여오려니 `OAW_DATA` 테이블스페이스가 없다는 오류가 납니다. 대상 DB에는 `USERS`가 있습니다. 해결 방법 두 가지를 씁니다.

::: details 정답 보기
- `REMAP_TABLESPACE=OAW_DATA:USERS`
- `TRANSFORM=SEGMENT_ATTRIBUTES:N`(테이블스페이스 · 저장 속성을 빼서 대상 사용자의 기본 테이블스페이스에 생성)

대상 사용자에게 그 테이블스페이스 할당량이 있는지도 확인합니다.
:::

### 문제 5. 배치 결과 판정 ⭐⭐⭐

매일 밤 `impdp`를 돌리는 배치가 있습니다. 어떤 문자열로 성공 · 부분 실패를 판정해야 하나요? ORA-39151만 나는 경우는 어떻게 다루면 좋을까요?

::: details 정답 보기
- 로그 마지막 줄이 `successfully completed`이면 성공, `completed with N error(s)`이면 부분 실패, 그 밖(예: `ORA-39002`로 시작 못 함)은 실패로 봅니다.
- ORA-39151은 "이미 있어서 건너뜀"이라 의도한 것일 수도 있습니다. 배치의 목적이 최신 데이터 교체라면 `TABLE_EXISTS_ACTION`을 명시해 이 오류가 나지 않게 만들고, 남은 `ORA-` 줄은 모두 실패로 다루는 편이 안전합니다.
:::

## 확인 퀴즈

1. `TABLE_EXISTS_ACTION`의 기본값은 무엇이고, 그때 이미 있는 테이블을 만나면 어떤 오류 번호가 남나요?
2. `TRUNCATE`와 `REPLACE`의 차이는 무엇인가요?
3. `SQLFILE`을 주고 `impdp`를 실행하면 대상 DB에는 무엇이 생기나요?
4. `impdp`가 인덱스를 행 적재 **뒤에** 만드는 이유는 무엇인가요?
5. 덤프 파일 없이 원본 DB에서 바로 들여오는 파라미터는 무엇이고, 무엇이 필요하나요?

::: details 정답 보기
1. `SKIP`이며, ORA-39151이 남고 그 테이블의 정의 · 데이터 · 하위 객체를 모두 건너뜁니다.
2. `TRUNCATE`는 테이블을 두고 행만 지운 뒤 넣고(구조 · 권한 유지), `REPLACE`는 테이블을 DROP하고 덤프 정의로 다시 만든 뒤 넣습니다.
3. 아무 객체도 생기지 않습니다. 디렉터리 객체 폴더에 DDL 스크립트 파일만 생깁니다.
4. 인덱스가 없을 때 행을 넣는 것이 훨씬 빠르고, 제약 조건을 나중에 걸면 테이블 간 적재 순서를 신경 쓰지 않아도 되기 때문입니다.
5. `NETWORK_LINK`이며, 대상 DB에 원본 DB를 가리키는 **DB 링크**가 있어야 합니다.
:::

## 정리

- `impdp`는 사용자 → 테이블 → 행 → 인덱스 → 제약 조건 → 통계 순서로 객체를 만듭니다.
- `REMAP_SCHEMA` · `REMAP_TABLESPACE` · `REMAP_TABLE`로 대상 환경에 맞게 이름과 위치를 바꿉니다.
- `TABLE_EXISTS_ACTION` 기본값은 `SKIP`(ORA-39151)이고, 내용만 바꾸려면 `TRUNCATE`, 구조까지 바꾸려면 `REPLACE`입니다.
- `completed with N error(s)`는 부분 실패입니다. 로그의 `ORA-` 줄을 반드시 확인합니다.
- `SQLFILE`은 아무것도 만들지 않고 DDL만 뽑으며, 그 안에는 암호 해시도 들어 있습니다.

## 다음 단계

Data Pump는 오라클끼리 주고받는 형식입니다. 다른 시스템이 보낸 **CSV 파일**은 어떻게 넣을까요? [SQL\*Loader와 외부 테이블](./03-sqlldr-external)로 넘어갑니다.
