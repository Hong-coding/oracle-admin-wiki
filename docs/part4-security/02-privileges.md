---
title: '시스템 권한과 객체 권한'
---

# 시스템 권한과 객체 권한

<LessonMeta level="중급" :minutes="45" prev="사용자를 만들고 할당량을 주며 계정을 잠그고 풀었습니다." />

## 이번에 배울 것

- **시스템 권한**과 **객체 권한**의 차이
- `GRANT` · `REVOKE` 문법과 열(column) 단위 권한
- 권한이 없을 때 나오는 오류: `ORA-01031` · `ORA-00942` · `ORA-41900`
- `DBA_SYS_PRIVS` · `DBA_TAB_PRIVS` · `DBA_COL_PRIVS` · `SESSION_PRIVS`로 권한 확인하기
- `WITH ADMIN OPTION`과 `WITH GRANT OPTION`의 차이, 특히 **회수할 때의 차이**
- 최소 권한 원칙과 `ANY` 권한의 위험

## 먼저 알아 둘 것

- [사용자 생성과 관리](./01-users)에서 만든 `HANBIT` 계정(암호 `Hanbit#2026b`, 실습용 예시 암호)이 있고, 지금은 `CREATE SESSION` 권한만 있습니다.
- 테이블 `SHOP.CUSTOMERS`는 `SHOP` 사용자가 소유합니다. 소유자는 자기 객체에 대해 모든 권한을 가지므로 따로 권한을 받을 필요가 없습니다.

## 비유로 이해하기

회사 건물의 출입 권한을 생각해 봅니다.

- **시스템 권한**은 "회의실을 **예약할 수 있다**", "새 프로젝트 폴더를 **만들 수 있다**"처럼 **어떤 종류의 행동**을 할 수 있는 자격입니다. 특정 회의실을 가리키지 않습니다.
- **객체 권한**은 "영업팀 캐비닛을 **열어 볼 수 있다**"처럼 **특정 물건**에 대한 권한입니다. 캐비닛 주인(소유자)이 빌려줍니다.
- "다른 사람에게도 이 열쇠를 복사해 줄 수 있다"는 추가 권한이 `WITH ADMIN OPTION`(시스템 권한용) · `WITH GRANT OPTION`(객체 권한용)입니다.

차이는 열쇠를 회수할 때 드러납니다. 캐비닛 열쇠(객체 권한)는 원래 사람에게서 회수하면 그 사람이 복사해 준 열쇠도 **모두 무효**가 됩니다. 회의실 예약 자격(시스템 권한)은 원래 사람에게서 거둬도 그 사람이 이미 나눠 준 자격은 **그대로 남습니다**.

## 개념 설명

### 두 종류의 권한

```mermaid
flowchart TD
  p["권한"] --> sp["시스템 권한<br/>DB 전체에서 어떤 종류의 일"]
  p --> op["객체 권한<br/>특정 객체에 대한 일"]
  sp --> sp1["CREATE SESSION<br/>CREATE TABLE"]
  sp --> sp2["SELECT ANY TABLE<br/>DROP ANY TABLE"]
  op --> op1["SELECT ON SHOP.CUSTOMERS"]
  op --> op2["UPDATE (GRADE) ON SHOP.CUSTOMERS"]
```

권한은 크게 둘로 나뉩니다. 시스템 권한은 대상 객체를 지정하지 않고 "무엇을 할 수 있는가"를 정하고, 객체 권한은 특정 테이블 · 뷰 · 프로시저에 대해 "무엇을 할 수 있는가"를 정합니다. 이름에 `ANY`가 붙은 시스템 권한은 **모든 스키마의** 객체에 작용하므로 매우 강력합니다.

| 구분 | 시스템 권한 | 객체 권한 |
|---|---|---|
| 대상 | DB 전체(특정 객체 없음) | 특정 객체(테이블 · 뷰 · 시퀀스 · 프로시저 등) |
| 예 | `CREATE SESSION`, `CREATE TABLE`, `CREATE USER`, `SELECT ANY TABLE` | `SELECT`, `INSERT`, `UPDATE`, `DELETE`, `EXECUTE`, `REFERENCES`, `INDEX`, `ALTER` |
| 누가 줄 수 있나 | `WITH ADMIN OPTION`으로 받은 사람, `GRANT ANY PRIVILEGE` 보유자 | 객체 소유자, `WITH GRANT OPTION`으로 받은 사람, `GRANT ANY OBJECT PRIVILEGE` 보유자 |
| 재부여 옵션 | `WITH ADMIN OPTION` | `WITH GRANT OPTION` |
| 회수 시 연쇄 | **연쇄 회수 안 됨** | **연쇄 회수됨** |
| 확인 뷰 | `DBA_SYS_PRIVS` | `DBA_TAB_PRIVS`, `DBA_COL_PRIVS` |
| 문법 | `grant create table to hanbit;` | `grant select on shop.customers to hanbit;` |

### 열 단위 권한

`INSERT` · `UPDATE` · `REFERENCES`는 열을 지정해 줄 수 있습니다. 예를 들어 `grant update (grade) on shop.customers to hanbit;`은 `GRADE` 열만 바꿀 수 있게 합니다. `SELECT`는 열 단위로 줄 수 없으므로, 일부 열만 보여 주려면 뷰를 만들어 뷰에 권한을 줍니다.

### WITH ADMIN OPTION과 WITH GRANT OPTION: 회수할 때

```mermaid
flowchart LR
  dba1["DBA"] -->|"CREATE TABLE<br/>WITH ADMIN OPTION"| a1["A"]
  a1 -->|"CREATE TABLE"| b1["B"]
  own["SHOP 소유자"] -->|"SELECT ON CUSTOMERS<br/>WITH GRANT OPTION"| a2["A"]
  a2 -->|"SELECT ON CUSTOMERS"| b2["B"]
```

위쪽은 시스템 권한, 아래쪽은 객체 권한입니다. 두 경우 모두 A가 받은 권한을 B에게 다시 주었습니다. 이제 A에게서 권한을 회수하면 결과가 다릅니다.

| 상황 | 시스템 권한(`WITH ADMIN OPTION`) | 객체 권한(`WITH GRANT OPTION`) |
|---|---|---|
| A에게서 `REVOKE` | A의 권한만 사라짐 | A의 권한이 사라짐 |
| B의 권한 | **그대로 남음** | **함께 사라짐**(연쇄 회수, cascade) |
| 이유 | 시스템 권한은 누가 줬는지(grantor) 추적해 연쇄 회수하지 않음 | 객체 권한은 `GRANTOR`가 기록되고, 준 사람의 권한이 사라지면 그 사람이 준 권한도 무효 |
| 실무 영향 | 퇴사자의 권한을 거둔 뒤에도 그가 나눠 준 권한이 남아 있는지 따로 찾아야 함 | 퇴사자의 권한을 거두면 그가 나눠 준 사람들의 업무가 갑자기 멈출 수 있음 |

이 표는 수료 평가에 자주 나옵니다. 이 위키에서는 연쇄 회수 자체를 실행해 보지는 않았으므로 출력 없이 원리만 적습니다. 직접 확인하려면 `DBA_TAB_PRIVS`의 `GRANTOR` 열을 보면 됩니다. 객체 권한은 "누가 누구에게 줬는지"가 행마다 남습니다.

::: tip 롤에 대한 ADMIN OPTION
롤을 줄 때도 `grant shop_read to hanbit with admin option;`처럼 `WITH ADMIN OPTION`을 씁니다. 롤은 시스템 권한과 같은 규칙을 따르므로 연쇄 회수되지 않습니다.
:::

### 권한이 없을 때의 오류

| 상황 | 26ai 오류 | 뜻 |
|---|---|---|
| 시스템 권한 없음(예: `CREATE TABLE` 없이 테이블 생성) | `ORA-01031: insufficient privileges` | 그 종류의 일을 할 자격이 없음 |
| 객체에 대한 권한이 하나도 없음 | `ORA-00942: table or view ... does not exist` | 권한이 없는 객체는 존재 자체를 알려 주지 않음 |
| 객체 권한 중 일부만 있음(예: `SELECT`는 있고 `UPDATE`는 없음) | `ORA-41900: missing UPDATE privilege on ...` | 어떤 권한이 빠졌는지 알려 줌 |

`ORA-00942`가 "없다"고 말하는 것은 보안 때문입니다. 권한이 없는 사람에게 "그 테이블은 있지만 권한이 없다"고 알려 주면 테이블 이름을 알아낼 수 있기 때문입니다.

## 실습

출력은 2026-12-17 실습 컨테이너(Oracle AI Database 26ai Free 23.26.4)에서 실행한 결과입니다. DBA 쪽 SQL은 SYSDBA로 접속해 `alter session set container=FREEPDB1;`을 먼저 실행한 뒤 실행했고, `HANBIT` 쪽 SQL은 `sqlplus hanbit/"Hanbit#2026b"@//localhost:1521/FREEPDB1`로 접속해 실행했습니다(실습용 예시 암호).

### 1단계: 권한 없이 시도하기

**확인할 것:** 시스템 권한이 없을 때와 객체 권한이 없을 때 오류가 다릅니다.

`HANBIT`으로 접속해 실행합니다.

```sql
create table t1 (id number);
select count(*) from shop.customers;
```

```text
create table t1 (id number)
*
ERROR at line 1:
ORA-01031: insufficient privileges
Help: https://docs.oracle.com/error-help/db/ora-01031/


select count(*) from shop.customers
                          *
ERROR at line 1:
ORA-00942: table or view "SHOP"."CUSTOMERS" does not exist
Help: https://docs.oracle.com/error-help/db/ora-00942/
```

테이블 생성은 시스템 권한이 없어 `ORA-01031`, `SHOP.CUSTOMERS` 조회는 객체 권한이 없어 `ORA-00942`가 났습니다. 테이블은 분명히 있는데도 "없다"고 나옵니다.

### 2단계: 권한 부여하기

**확인할 것:** 시스템 권한 하나, 객체 권한 하나, 열 단위 권한 하나를 줍니다.

SYSDBA로 실행합니다.

```sql
grant create table to hanbit;
grant select on shop.customers to hanbit;
grant select, update (grade) on shop.customers to hanbit with grant option;
```

```text
Grant succeeded.


Grant succeeded.


Grant succeeded.
```

세 번째 문은 `SELECT`를 다시 주면서 `WITH GRANT OPTION`을 붙이고, `UPDATE`는 `GRADE` 열에만 줍니다.

### 3단계: 받은 권한 확인하기

**확인할 것:** 시스템 권한 · 객체 권한 · 열 권한이 각각 다른 뷰에 나옵니다.

```sql
col grantee for a10
col privilege for a20
select grantee, privilege, admin_option from dba_sys_privs where grantee='HANBIT';
select grantee, owner, table_name, privilege, grantable from dba_tab_privs where grantee='HANBIT';
select grantee, table_name, column_name, privilege from dba_col_privs where grantee='HANBIT';
```

```text
GRANTEE    PRIVILEGE            ADM
---------- -------------------- ---
HANBIT     CREATE TABLE         NO
HANBIT     CREATE SESSION       NO

2 rows selected.


GRANTEE
----------
OWNER
--------------------------------------------------------------------------------------------------------------------------------
TABLE_NAME
--------------------------------------------------------------------------------------------------------------------------------
PRIVILEGE            GRA
-------------------- ---
HANBIT
SHOP
CUSTOMERS
SELECT               YES


1 row selected.


GRANTEE
----------
TABLE_NAME
--------------------------------------------------------------------------------------------------------------------------------
COLUMN_NAME
--------------------------------------------------------------------------------------------------------------------------------
PRIVILEGE
--------------------
HANBIT
CUSTOMERS
GRADE
UPDATE


1 row selected.
```

(열 너비가 넓어 SQL*Plus가 한 행을 여러 줄로 접어 출력했습니다.)

- `DBA_SYS_PRIVS`: 시스템 권한 2개, `ADMIN_OPTION`은 모두 `NO`입니다.
- `DBA_TAB_PRIVS`: `SELECT`가 한 행만 있고 `GRANTABLE`이 `YES`입니다. 같은 권한을 두 번 주면 행이 늘지 않고, 나중에 붙인 `WITH GRANT OPTION`이 반영됩니다.
- `DBA_COL_PRIVS`: 열 단위 `UPDATE`는 테이블 권한 뷰가 아니라 열 권한 뷰에 나옵니다.

### 4단계: 권한 범위 안과 밖에서 시도하기

**확인할 것:** `GRADE` 열은 바뀌고 `CUST_NAME` 열은 거부됩니다.

`HANBIT`으로 접속해 실행합니다.

```sql
create table t1 (id number);
insert into t1 values (1);
select count(*) from shop.customers;
update shop.customers set cust_name='X' where cust_id=1;
update shop.customers set grade='GOLD' where cust_id=1;
rollback;
select * from session_privs;
```

```text
Table created.


1 row created.


  COUNT(*)
----------
      1000

update shop.customers set cust_name='X' where cust_id=1
            *
ERROR at line 1:
ORA-41900: missing UPDATE privilege on "SHOP"."CUSTOMERS"
Help: https://docs.oracle.com/error-help/db/ora-41900/



1 row updated.


Rollback complete.


PRIVILEGE
----------------------------------------
CREATE TABLE
CREATE SESSION
```

- 이제 `T1`을 만들고 행을 넣을 수 있습니다. `HANBIT`은 01 레슨에서 `OAW_DATA`에 10MB 할당량을 받았기 때문에 INSERT도 성공했습니다.
- `CUST_NAME` 변경은 `ORA-41900`으로 거부되고, `GRADE` 변경은 성공했습니다. 실습 데이터가 바뀌지 않도록 `ROLLBACK`으로 되돌렸습니다.
- `SESSION_PRIVS`는 **지금 세션에서 켜져 있는 시스템 권한**만 보여 줍니다. 객체 권한은 나오지 않습니다.

::: info 19c에서는
26ai는 객체 권한 중 일부가 빠졌을 때 `ORA-41900: missing UPDATE privilege on "SHOP"."CUSTOMERS"`처럼 **빠진 권한 이름**을 알려 줍니다. 19c에서는 같은 상황에서 `ORA-01031: insufficient privileges`가 나오는 것으로 알려져 있습니다. 이 위키에서는 19c에서 실행해 보지 않았습니다. 19c 운영 DB에서 `ORA-01031`을 보면 시스템 권한뿐 아니라 객체 권한(어느 동작이 빠졌는지)도 함께 의심합니다.
:::

### 5단계: 권한 회수하기

**확인할 것:** 회수 전에 무엇을 회수할지 확인하고, 회수 후 사라졌는지 봅니다.

회수 전 범위 확인(SYSDBA):

```sql
select grantee, privilege, grantor, grantable from dba_tab_privs where grantee='HANBIT' and table_name='CUSTOMERS';
```

`HANBIT`이 `WITH GRANT OPTION`으로 다른 사람에게 권한을 다시 줬다면 `GRANTOR='HANBIT'`인 행이 있을 것입니다. 회수하면 그 행들도 함께 사라지므로 먼저 확인합니다.

```sql
select grantee, table_name, privilege from dba_tab_privs where grantor='HANBIT';
```

확인이 끝났으면 회수합니다.

```sql
revoke select, update on shop.customers from hanbit;
```

```text
Revoke succeeded.
```

`UPDATE`를 회수하면 열 단위로 준 `UPDATE (GRADE)`도 함께 회수됩니다. 열 하나만 골라 회수하는 문법은 없으므로, 일부 열만 남기려면 전체를 회수한 뒤 필요한 열만 다시 줍니다.

시스템 권한 `CREATE TABLE`은 03 레슨에서도 쓰므로 남겨 둡니다. 회수하려면 `revoke create table from hanbit;`을 씁니다. 시스템 권한을 회수해도 **이미 만든 테이블 `T1`은 그대로** 남습니다.

::: warning 권한 회수는 업무 중단을 부를 수 있습니다
회수한 권한은 다시 `GRANT`하면 되돌릴 수 있지만, 그 사이 애플리케이션이 오류를 냅니다. 특히 객체 권한은 연쇄 회수되므로, 회수하기 전에 `GRANTOR`로 누가 영향을 받는지 확인하고 원래 권한을 기록해 둡니다(예: 회수 전 `DBA_TAB_PRIVS` 조회 결과를 저장). 되돌릴 때는 기록해 둔 대로 다시 `GRANT`합니다.
:::

### 최소 권한 원칙과 ANY 권한

이름에 `ANY`가 붙은 시스템 권한은 SYS 소유를 제외한 **모든 스키마**에 작용합니다.

| 권한 | 할 수 있는 일 | 위험 |
|---|---|---|
| `SELECT ANY TABLE` | 모든 스키마의 테이블 조회 | 개인정보 테이블도 조회 가능 |
| `DROP ANY TABLE` | 모든 스키마의 테이블 삭제 | 실수 한 번으로 업무 테이블 삭제 |
| `GRANT ANY PRIVILEGE` | 모든 시스템 권한을 남에게 부여 | 사실상 DBA와 같음 |
| `ALTER USER` | 다른 사용자 암호 변경 | 다른 계정으로 로그인 가능 |

개발자가 "다른 스키마 테이블 조회가 필요해요"라고 하면 `SELECT ANY TABLE` 대신 필요한 테이블에 객체 권한을 주거나, 다음 레슨의 롤로 묶어 줍니다.

## 자주 하는 오해

- **많이 하는 생각:** "`ORA-00942`가 나왔으니 테이블이 없다."
  **실제로는:** 권한이 없어도 같은 오류가 납니다. SYSDBA로 `DBA_TABLES`를 조회해 테이블이 있는지 먼저 확인합니다.
- **많이 하는 생각:** "권한을 회수하면 그 사람이 다른 사람에게 준 권한도 항상 같이 사라진다."
  **실제로는:** 객체 권한(`WITH GRANT OPTION`)만 연쇄 회수됩니다. 시스템 권한과 롤(`WITH ADMIN OPTION`)은 연쇄 회수되지 않습니다.
- **많이 하는 생각:** "`CREATE TABLE`을 회수하면 만든 테이블도 지워진다."
  **실제로는:** 앞으로 새 테이블을 못 만들 뿐, 기존 테이블은 남습니다. 자기 테이블은 소유자이므로 계속 조회 · 변경할 수 있습니다.
- **많이 하는 생각:** "`SESSION_PRIVS`에 안 나오니 객체 권한이 없다."
  **실제로는:** `SESSION_PRIVS`는 시스템 권한만 보여 줍니다. 자기가 받은 객체 권한은 `USER_TAB_PRIVS`에서 봅니다.

## 직접 해 보기

### 문제 1. 권한 분류 ⭐

다음을 시스템 권한과 객체 권한으로 나눕니다: `CREATE VIEW`, `EXECUTE ON SHOP.CALC_PKG`, `SELECT ANY TABLE`, `REFERENCES ON SHOP.CUSTOMERS`, `CREATE SESSION`.

::: details 정답 보기
- 시스템 권한: `CREATE VIEW`, `SELECT ANY TABLE`, `CREATE SESSION`
- 객체 권한: `EXECUTE ON SHOP.CALC_PKG`, `REFERENCES ON SHOP.CUSTOMERS`

`ON 객체`가 붙으면 객체 권한입니다.
:::

### 문제 2. 오류로 원인 짐작하기 ⭐

`HANBIT`이 `delete from shop.orders where order_id=1;`을 실행했더니 `ORA-41900: missing DELETE privilege on "SHOP"."ORDERS"`가 났습니다. `HANBIT`은 `SHOP.ORDERS`에 대해 어떤 상태인가요?

::: details 정답 보기
`SHOP.ORDERS`에 대한 객체 권한이 **일부는 있지만**(예: `SELECT`) `DELETE`는 없습니다. 권한이 하나도 없었다면 `ORA-00942`가 났을 것입니다. 이 상황은 03 레슨 실습에서 실제로 나옵니다.
:::

### 문제 3. 열 단위 권한 ⭐⭐

`HANBIT`이 `SHOP.CUSTOMERS`의 `GRADE`와 `REG_DT`만 바꿀 수 있게 하고, 확인하는 SQL을 씁니다.

::: details 정답 보기
```sql
grant update (grade, reg_dt) on shop.customers to hanbit;
select column_name, privilege from dba_col_privs where grantee='HANBIT' and table_name='CUSTOMERS';
```

되돌리기: `revoke update on shop.customers from hanbit;`
:::

### 문제 4. 연쇄 회수 ⭐⭐

SHOP이 A에게 `SELECT ON CUSTOMERS WITH GRANT OPTION`을 주고, A가 B에게, B가 C에게 `SELECT`를 주었습니다. SHOP이 A에게서 회수하면 B와 C는 어떻게 되나요? `CREATE TABLE ... WITH ADMIN OPTION`으로 같은 일을 했다면요?

::: details 정답 보기
- 객체 권한: A · B · C 모두 권한을 잃습니다(연쇄 회수).
- 시스템 권한: A만 잃고 B · C는 그대로 남습니다.

B가 C에게 다시 주려면 B도 `WITH GRANT OPTION`(또는 `WITH ADMIN OPTION`)으로 받았어야 합니다.
:::

### 문제 5. 누가 누구에게 줬나 ⭐⭐⭐

퇴사자 `OLD_DEV`에게서 권한을 회수하기 전에, 그가 다른 사람에게 다시 준 권한을 모두 찾는 SQL을 씁니다. 시스템 권한 쪽은 왜 찾기 어려운지도 설명합니다.

::: details 정답 보기
```sql
-- 객체 권한: GRANTOR가 기록되므로 바로 찾을 수 있음
select grantee, owner, table_name, privilege from dba_tab_privs where grantor = 'OLD_DEV';
-- 시스템 권한: OLD_DEV가 ADMIN OPTION을 가졌는지만 확인 가능
select privilege from dba_sys_privs where grantee = 'OLD_DEV' and admin_option = 'YES';
```

`DBA_SYS_PRIVS`에는 `GRANTOR` 열이 없어 누가 줬는지 남지 않습니다. 그래서 시스템 권한은 연쇄 회수도 되지 않고, `OLD_DEV`가 나눠 준 시스템 권한을 찾으려면 감사 기록(05 레슨)을 봐야 합니다.
:::

## 확인 퀴즈

1. 시스템 권한과 객체 권한의 차이를 한 문장으로 설명하세요.
2. `WITH ADMIN OPTION`과 `WITH GRANT OPTION`은 각각 어떤 권한에 쓰나요? 회수할 때 어떤 차이가 있나요?
3. 권한이 없는 테이블을 조회하면 `ORA-00942`가 나오는 이유는 무엇인가요?
4. `SELECT` 권한을 열 단위로 줄 수 있나요? 없다면 어떻게 하나요?
5. 26ai에서 `ORA-41900`은 어떤 상황에 나오나요?

::: details 정답 보기
1. 시스템 권한은 DB 전체에서 어떤 종류의 일을 할 수 있는 자격이고, 객체 권한은 특정 객체에 대해 특정 동작을 할 수 있는 자격입니다.
2. `WITH ADMIN OPTION`은 시스템 권한과 롤, `WITH GRANT OPTION`은 객체 권한에 씁니다. 시스템 권한은 연쇄 회수되지 않고, 객체 권한은 준 사람의 권한을 회수하면 그 사람이 다시 준 권한도 함께 회수됩니다.
3. 권한이 없는 사람에게 객체가 있다는 사실조차 알려 주지 않기 위해서입니다.
4. 줄 수 없습니다. 필요한 열만 고른 뷰를 만들고 뷰에 `SELECT`를 줍니다.
5. 객체 권한 중 일부는 있고 필요한 권한(예: `UPDATE`)이 빠졌을 때 나옵니다. 19c에서는 같은 상황에 `ORA-01031`이 나오는 것으로 알려져 있습니다.
:::

## 정리

- 시스템 권한은 "어떤 종류의 일", 객체 권한은 "특정 객체에 대한 일"입니다.
- `DBA_SYS_PRIVS` · `DBA_TAB_PRIVS` · `DBA_COL_PRIVS`로 받은 권한을, `SESSION_PRIVS`로 지금 켜진 시스템 권한을 확인합니다.
- 권한이 없으면 시스템 권한은 `ORA-01031`, 객체는 `ORA-00942`, 26ai에서 일부 객체 권한이 빠지면 `ORA-41900`이 납니다.
- `WITH GRANT OPTION`(객체 권한)은 연쇄 회수되고, `WITH ADMIN OPTION`(시스템 권한 · 롤)은 연쇄 회수되지 않습니다.
- `ANY` 권한은 모든 스키마에 작용하므로 최소 권한 원칙에 따라 객체 권한이나 롤로 대신합니다.

## 다음 단계

사람이 열 명, 테이블이 백 개라면 `GRANT`를 천 번 해야 합니다. 권한을 묶어서 한 번에 주는 방법이 롤입니다. [롤로 권한 묶기](./03-roles)로 넘어갑니다.
