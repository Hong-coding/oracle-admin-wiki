---
title: 데이터베이스 링크
---

# 데이터베이스 링크

<LessonMeta level="중급" :minutes="35" prev="SQL*Loader와 외부 테이블로 CSV 파일을 적재하고 조회했습니다." />

## 이번에 배울 것

- 데이터베이스 링크(DB 링크)가 무엇이고, 접속이 어느 쪽에서 일어나는지
- 링크의 종류: 전용(private) · 공용(public), 고정 사용자 · 현재 사용자
- `CREATE DATABASE LINK`와 `USING` 접속 문자열
- 원격 테이블 조회와 로컬 테이블과의 조인
- 원격 조회 뒤의 트랜잭션과 `ALTER SESSION CLOSE DATABASE LINK`
- 링크의 보안 · 성능 주의점과 자주 만나는 오류

## 먼저 알아 둘 것

- 02 레슨에서 `SHOP` 스키마를 `SHOP_DEV`로 복사했습니다. 이 레슨은 `SHOP_DEV`를 **다른 DB에 있는 스키마라고 생각하고** 링크로 조회합니다.
- 실습 컨테이너에는 DB가 하나뿐이라, **같은 PDB 안에서 자기 자신을 가리키는 링크**(루프백 링크)로 시연합니다. 문법과 동작은 다른 서버의 DB를 가리킬 때와 같고, 다른 점은 `USING`의 호스트 이름뿐입니다.
- Part 2의 리스너 · 서비스 이름, EZConnect(`//호스트:포트/서비스`) 형식을 알면 좋습니다.

## 비유로 이해하기

DB 링크는 우리 회사(로컬 DB) 안에 둔 **다른 회사 직통 전화**입니다. 직원(사용자)이 "저쪽 창고 재고 알려 줘"(`SELECT ... FROM orders@dev_link`)라고 하면, 회사 교환원(로컬 DB 서버)이 직통 전화로 저쪽에 전화를 겁니다. 이때 전화를 거는 쪽은 **직원 본인이 아니라 회사 교환원**입니다. 그래서 저쪽 전화번호(`USING` 접속 문자열)는 교환원 자리에서 통해야 하고, 저쪽에서 알려 주는 계정(`CONNECT TO`)으로 볼 수 있는 것만 보입니다.

직통 전화 옆에 저쪽 계정과 암호가 적힌 메모가 붙어 있는 셈이라, 누가 이 전화를 쓸 수 있는지(전용 · 공용)를 신중하게 정해야 합니다.

## 개념 설명

### 접속은 DB 서버가 한다

```mermaid
sequenceDiagram
  participant U as 사용자 SHOP
  participant L as 로컬 DB 서버
  participant R as 원격 DB 서버
  U->>L: SELECT FROM orders@dev_link
  L->>R: SHOP_DEV 계정으로 접속
  R-->>L: 결과 행
  L-->>U: 결과 행
```

사용자가 `테이블@링크이름`을 쓰면, **로컬 DB 서버가** 링크 정의에 적힌 계정으로 원격 DB에 접속해 결과를 받아 와 사용자에게 돌려줍니다. 사용자 PC는 원격 DB에 직접 닿지 않아도 됩니다. 반대로 **로컬 DB 서버에서** 원격 DB로 가는 네트워크 · 방화벽 · 이름 해석이 되어야 합니다.

### 링크의 종류

| 구분 | 종류 | 뜻 |
|---|---|---|
| 누가 쓰나 | 전용(private, 기본) | 만든 사용자만 사용 |
| | 공용(`PUBLIC`) | DB의 모든 사용자가 사용 |
| 어떤 계정으로 붙나 | 고정 사용자(`CONNECT TO 사용자 IDENTIFIED BY 암호`) | 링크에 저장된 계정으로 접속 |
| | 현재 사용자(`CONNECT TO CURRENT_USER`) | 지금 사용자와 같은 계정으로 접속(전역 사용자 설정 필요) |
| | 접속 사용자(`CONNECT TO` 생략) | 지금 사용자의 이름 · 암호로 접속 |

필요한 권한은 `CREATE DATABASE LINK`(전용), `CREATE PUBLIC DATABASE LINK`(공용)입니다.

### USING 접속 문자열

| 형식 | 예 | 주의 |
|---|---|---|
| EZConnect | `USING '//dbhost:1521/ORCLPDB'` | 서버에 tnsnames.ora가 없어도 됨 |
| TNS 별칭 | `USING 'ORCL_DEV'` | **DB 서버의** tnsnames.ora에 별칭이 있어야 함 |
| 전체 기술자 | `USING '(DESCRIPTION=(ADDRESS=...)(CONNECT_DATA=...))'` | 길지만 파일에 의존하지 않음 |

### 확인하는 뷰

| 뷰 | 내용 |
|---|---|
| `USER_DB_LINKS` | 내가 만든 링크(`DB_LINK`, `USERNAME`, `HOST`) |
| `DBA_DB_LINKS` | DB의 모든 링크(`OWNER`가 `PUBLIC`이면 공용) |
| `V$DBLINK` | 내 세션에서 지금 열려 있는 링크 |

::: info 19c에서는
`CREATE DATABASE LINK` 문법, 전용 · 공용 구분, 확인하는 뷰는 19c와 같습니다. 멀티테넌트에서 링크는 **PDB 안의 객체**라서, 링크를 만든 PDB에서만 보입니다. 이것도 19c와 같습니다.
:::

## 실습

출력은 2026-12-17에 `oaw-db` 컨테이너에서 실제로 실행한 결과입니다. 앞에서 밝힌 대로 **같은 PDB 안의 루프백 링크**로 시연합니다.

### 1. 링크를 만들 권한 주기

**확인할 것:** `SHOP`에게 전용 링크 생성 권한이 생기는지.

```sql
-- SYSDBA로 접속
ALTER SESSION SET CONTAINER = FREEPDB1;
GRANT CREATE DATABASE LINK TO shop;
```

```text
Session altered.

Grant succeeded.
```

### 2. 링크 만들기

**확인할 것:** 링크가 만들어지는 시점에 원격 접속을 검사하는지.

`SHOP`으로 접속해 `SHOP_DEV` 계정으로 붙는 링크를 만듭니다.

```bash
$ sqlplus shop/Oaw_Lab_2026@//localhost:1521/FREEPDB1
```

```sql
CREATE DATABASE LINK dev_link
  CONNECT TO shop_dev IDENTIFIED BY "Oaw_Lab_2026"
  USING '//localhost:1521/FREEPDB1';
```

```text
Database link created.
```

링크는 만들어졌지만, 이 시점에 오라클은 **원격 접속을 시험하지 않습니다.** 계정 이름이나 암호가 틀려도 링크는 만들어지고, 처음 쓸 때 오류가 납니다. 그래서 링크를 만든 뒤에는 꼭 한 번 조회해 봅니다.

실습에서는 링크를 만든 뒤 `SHOP_DEV`의 암호를 맞추고 접속 권한을 확인했습니다(SYSDBA).

```sql
ALTER SESSION SET CONTAINER = FREEPDB1;
ALTER USER shop_dev IDENTIFIED BY "Oaw_Lab_2026" ACCOUNT UNLOCK;
GRANT CREATE SESSION TO shop_dev;
```

```text
Session altered.

User altered.

Grant succeeded.
```

### 3. 링크 정의 확인

**확인할 것:** 링크 이름 · 접속 계정 · 접속 문자열.

다시 `SHOP`으로 접속한 세션에서 실행합니다.

```sql
COL db_link FOR a10
COL host FOR a30
SELECT db_link, username, host FROM user_db_links;
```

```text
DB_LINK
----------
USERNAME
--------------------------------------------------------------------------------
HOST
------------------------------
DEV_LINK
SHOP_DEV
//localhost:1521/FREEPDB1
```

(`USERNAME` 컬럼 머리줄이 길어 줄였습니다.)

- 링크 이름은 대문자 `DEV_LINK`로 저장됩니다.
- 암호는 이 뷰에 나오지 않지만, DB 내부에는 저장되어 있습니다.
- `GLOBAL_NAMES` 파라미터가 `TRUE`인 환경에서는 링크 이름이 원격 DB의 전역 이름과 같아야 합니다. 링크 이름 규칙이 맞지 않으면 ORA-02085가 납니다.

### 4. 원격 테이블 조회와 조인

**확인할 것:** `테이블@링크`로 원격 테이블을 읽고, 로컬 테이블과 조인할 수 있는지.

```sql
SELECT COUNT(*) FROM orders@dev_link;

SELECT c.grade, COUNT(*)
FROM   customers c
JOIN   orders@dev_link o ON o.cust_id = c.cust_id
GROUP  BY c.grade
ORDER  BY 1;
```

```text
  COUNT(*)
----------
    200000

GRADE        COUNT(*)
---------- ----------
BASIC           66600
GOLD            66600
SILVER          66800
```

- 첫 조회는 원격(`SHOP_DEV`)의 `ORDERS` 200,000행을 셌습니다.
- 둘째 조회는 로컬 `SHOP.CUSTOMERS`와 원격 `SHOP_DEV.ORDERS`를 조인했습니다. 세 등급의 합이 200,000으로 맞습니다.

자주 쓰는 원격 테이블은 동의어(synonym)로 감춰 두면 SQL을 바꾸지 않고 링크를 교체할 수 있습니다(예시, 실행하지 않음).

```sql
CREATE SYNONYM dev_orders FOR orders@dev_link;
SELECT COUNT(*) FROM dev_orders;
```

::: tip 조인은 어디서 처리될까
원격 테이블과 조인하면 옵티마이저가 원격에서 행을 가져와 로컬에서 조인하는 경우가 많습니다. 원격 테이블이 크면 네트워크로 많은 행이 오가 느려질 수 있습니다. 원격 쪽에서 먼저 걸러지도록 조건을 주거나, 실행 계획에서 `REMOTE` 단계를 확인합니다. `DRIVING_SITE` 힌트로 원격에서 조인하게 할 수도 있습니다.
:::

### 5. 링크 닫고 지우기

**확인할 것:** 원격 조회 뒤 링크를 닫으려면 무엇이 먼저 필요한지.

```sql
COMMIT;
ALTER SESSION CLOSE DATABASE LINK dev_link;
DROP DATABASE LINK dev_link;
```

```text
Commit complete.

Session altered.

Database link dropped.
```

- 원격 객체를 조회하면 오라클은 **분산 트랜잭션**의 일부로 링크를 엽니다. `SELECT`만 했어도 트랜잭션이 열린 상태로 여겨져, `COMMIT`(또는 `ROLLBACK`) 없이 링크를 닫으려 하면 ORA-02080 같은 오류가 날 수 있습니다. 그래서 먼저 `COMMIT`했습니다.
- 링크를 닫지 않아도 세션이 끝나면 원격 세션이 닫힙니다. 다만 오래 붙어 있는 세션(커넥션 풀)에서는 원격 세션이 계속 남아 원격 DB의 자원을 씁니다.

마지막으로 실습용 스키마를 지웠습니다(SYSDBA). 지우기 전에 `SHOP_DEV`가 02 레슨에서 들여온 실습용 스키마이고 다른 객체가 없다는 것을 확인했습니다.

```sql
ALTER SESSION SET CONTAINER = FREEPDB1;
DROP USER shop_dev CASCADE;
```

```text
Session altered.

User dropped.
```

::: danger DROP USER ... CASCADE
`CASCADE`는 그 사용자의 모든 객체를 함께 지웁니다. 운영에서는 실행 전에 `SELECT object_type, COUNT(*) FROM dba_objects WHERE owner = '대상' GROUP BY object_type`으로 범위를 확인하고, `expdp schemas=대상`으로 받아 둔 뒤 실행합니다. 되돌릴 때는 그 덤프를 `impdp`로 들여옵니다.
:::

### 6. 자주 만나는 오류

| 오류 | 뜻 | 확인할 것 |
|---|---|---|
| ORA-12154 | 접속 별칭을 찾지 못함 | **DB 서버의** tnsnames.ora, 또는 EZConnect로 바꾸기 |
| ORA-12541 | 원격 리스너 없음 | 호스트 · 포트, 원격 리스너 상태, 방화벽 |
| ORA-12514 | 리스너가 서비스 이름을 모름 | 원격의 서비스 이름(`lsnrctl status`) |
| ORA-01017 | 계정 · 암호 틀림 | 링크의 `CONNECT TO ... IDENTIFIED BY` |
| ORA-02019 | 링크 이름을 찾지 못함 | 링크가 있는 스키마 · PDB인지, 이름 철자 |
| ORA-02085 | 링크 이름이 전역 이름과 다름 | `GLOBAL_NAMES` 설정 |

이 오류들은 이번 실습에서 일부러 내 보지 않았습니다. 오류 번호와 뜻만 정리했습니다.

::: warning 링크의 보안
- 고정 사용자 링크에는 원격 계정과 암호가 저장됩니다. 원격 계정에는 **꼭 필요한 테이블의 조회 권한만** 줍니다.
- **공용 링크**는 DB의 모든 사용자가 원격 DB에 접속할 수 있게 하므로 꼭 필요할 때만 만듭니다.
- 원격 쪽 암호를 바꾸면 링크도 다시 만들어야 합니다(만들지 않으면 ORA-01017).
- 운영 DB에서 개발 DB로, 또는 그 반대로 가는 링크는 보안 검토 대상인 경우가 많습니다. 만들기 전에 담당자에게 확인합니다.
:::

## 자주 하는 오해

- **많이 하는 생각:** "DB 링크로 조회하면 내 PC가 원격 DB에 접속한다."
  **실제로는:** **로컬 DB 서버**가 접속합니다. 그래서 `USING`의 호스트 · 별칭은 DB 서버 기준으로 통해야 합니다.
- **많이 하는 생각:** "링크가 만들어졌으니 접속도 된다."
  **실제로는:** 만들 때는 접속을 검사하지 않습니다. 계정 · 암호 · 주소가 틀려도 만들어지고 처음 쓸 때 실패합니다.
- **많이 하는 생각:** "`SELECT`만 했으니 `COMMIT`은 필요 없다."
  **실제로는:** 원격 조회는 분산 트랜잭션을 엽니다. 링크를 닫으려면 먼저 `COMMIT`이나 `ROLLBACK`이 필요합니다.
- **많이 하는 생각:** "공용 링크로 만들어 두면 편하다."
  **실제로는:** 모든 사용자가 저장된 계정으로 원격 DB에 접근할 수 있게 됩니다. 편한 만큼 위험합니다.

## 직접 해 보기

### 문제 1. 링크 목록 ⭐

DB에 있는 모든 링크와 소유자, 공용 링크 여부를 보는 SQL을 씁니다.

::: details 정답 보기
```sql
SELECT owner, db_link, username, host FROM dba_db_links ORDER BY owner, db_link;
```
`OWNER`가 `PUBLIC`이면 공용 링크입니다.
:::

### 문제 2. 원격 테이블 복사 ⭐⭐

링크로 원격 `ORDERS` 가운데 `STATUS = 'CANCEL'`인 행만 로컬 테이블 `ORDERS_CANCEL`로 복사하는 SQL을 씁니다.

::: details 정답 보기
```sql
CREATE TABLE orders_cancel AS
SELECT * FROM orders@dev_link WHERE status = 'CANCEL';
```
조건을 함께 보내면 원격에서 걸러진 행만 네트워크로 옵니다.
:::

### 문제 3. 오류 진단 ⭐⭐

링크를 쓰니 ORA-12154가 납니다. 사용자 PC의 tnsnames.ora에는 별칭이 있습니다. 무엇이 문제인가요?

::: details 정답 보기
링크는 **DB 서버**가 접속하므로, DB 서버의 tnsnames.ora(`$ORACLE_HOME/network/admin` 또는 `TNS_ADMIN`)에 별칭이 있어야 합니다. 서버 파일에 추가하거나, 링크를 EZConnect(`USING '//호스트:포트/서비스'`)로 다시 만듭니다.
:::

### 문제 4. 권한 설계 ⭐⭐⭐

보고서 사용자 `REPORT`가 원격 DB의 `SALES.ORDERS`만 조회해야 합니다. 원격 쪽과 로컬 쪽에서 각각 무엇을 만들고 어떤 권한을 주는지 설계합니다.

::: details 정답 보기
- 원격: 조회 전용 계정(예: `LINK_RO`)을 만들고 `CREATE SESSION`, `SELECT ON sales.orders`만 줍니다.
- 로컬: `REPORT`에게 `CREATE DATABASE LINK`를 주고, `REPORT` 스키마에 전용 링크 `CONNECT TO link_ro`를 만듭니다(공용 링크 대신). 필요하면 `CREATE SYNONYM orders_remote FOR sales.orders@링크`로 감춥니다.
:::

## 확인 퀴즈

1. DB 링크로 원격 테이블을 조회할 때 원격 DB에 접속하는 주체는 누구인가요?
2. 전용 링크와 공용 링크를 만들 때 필요한 권한은 각각 무엇인가요?
3. 링크를 만든 직후 원격 계정의 암호가 틀렸다면, 언제 오류가 나나요?
4. 원격 테이블을 조회한 뒤 `ALTER SESSION CLOSE DATABASE LINK` 전에 해야 할 일은 무엇인가요?
5. 이번 실습은 왜 같은 PDB를 가리키는 링크로 했고, 실제 다른 DB를 가리킬 때 달라지는 것은 무엇인가요?

::: details 정답 보기
1. **로컬 DB 서버**가 링크에 저장된(또는 지정된) 계정으로 접속합니다.
2. 전용은 `CREATE DATABASE LINK`, 공용은 `CREATE PUBLIC DATABASE LINK`입니다.
3. 만들 때는 검사하지 않으므로, **처음 링크를 사용할 때** ORA-01017이 납니다.
4. `COMMIT` 또는 `ROLLBACK`으로 분산 트랜잭션을 끝냅니다.
5. 실습 컨테이너에 DB가 하나뿐이라 루프백으로 시연했습니다. 실제로는 `USING`의 호스트 · 포트 · 서비스 이름이 원격 서버로 바뀌고, 로컬 DB 서버에서 원격으로 가는 네트워크가 열려 있어야 합니다.
:::

## 정리

- DB 링크는 `테이블@링크`로 다른 DB의 객체를 조회하게 해 주며, 접속은 **로컬 DB 서버**가 합니다.
- 전용 · 공용, 고정 사용자 · 현재 사용자 링크가 있고, 고정 사용자 링크에는 원격 계정 암호가 저장됩니다.
- 링크는 만들 때 접속을 검사하지 않으므로 만든 뒤 꼭 조회해 봅니다.
- 원격 조회 뒤 링크를 닫으려면 먼저 `COMMIT` · `ROLLBACK`이 필요합니다.
- 원격 계정은 최소 권한으로, 공용 링크는 꼭 필요할 때만 만듭니다.

## 다음 단계

Part 6에서 데이터를 옮기는 방법을 익혔습니다. Data Pump는 논리 백업으로도 쓰이지만, 데이터 파일이 사라지는 장애에는 물리 백업이 필요합니다. [Part 7. 백업과 복구](../part7-backup/)로 넘어갑니다.
