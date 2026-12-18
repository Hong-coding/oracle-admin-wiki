---
title: '롤로 권한 묶기'
---

# 롤로 권한 묶기

<LessonMeta level="중급" :minutes="35" prev="시스템 권한과 객체 권한을 부여하고 회수했으며, ADMIN OPTION과 GRANT OPTION의 차이를 배웠습니다." />

## 이번에 배울 것

- **롤**(role)이 무엇이고 왜 쓰는지
- 롤 만들기 · 권한 담기 · 사용자에게 주기
- **기본 롤**(default role)과 `SET ROLE`로 롤을 켜고 끄기
- **암호로 보호된 롤**
- 미리 정의된 롤 `CONNECT` · `RESOURCE` · `DBA`에 실제로 무엇이 들어 있는지
- `DBA_ROLE_PRIVS` · `ROLE_TAB_PRIVS` · `SESSION_ROLES`로 확인하기

## 먼저 알아 둘 것

- [시스템 권한과 객체 권한](./02-privileges)에서 `HANBIT`의 `SHOP.CUSTOMERS` 권한을 모두 회수했습니다. 지금 `HANBIT`에게는 `CREATE SESSION`과 `CREATE TABLE`만 있습니다.
- 롤을 만들려면 `CREATE ROLE` 시스템 권한이 필요합니다. 이 레슨은 SYSDBA로 실행합니다.

## 비유로 이해하기

회사에서 신입 사원이 올 때마다 "회의실 예약 가능, 공용 프린터 사용 가능, 영업 자료 폴더 열람 가능..."을 하나씩 적어 주면 실수가 생깁니다. 그래서 **"영업팀 출입 카드"** 라는 묶음을 만들어 두고, 사람에게는 카드 한 장만 줍니다.

- 영업 자료 폴더가 하나 늘면 **카드에만** 추가하면 됩니다. 영업팀 모두에게 한 번에 반영됩니다.
- 사람이 팀을 옮기면 카드만 회수합니다.
- 금고 열쇠처럼 민감한 카드는 **평소에는 꺼 두고**, 필요할 때 비밀번호를 대고 켜게 할 수 있습니다. 이것이 기본 롤에서 뺀 **암호로 보호된 롤**입니다.

## 개념 설명

### 롤의 구조

```mermaid
flowchart LR
  p1["SELECT ON SHOP.CUSTOMERS"] --> r1["롤 SHOP_READ"]
  p2["SELECT ON SHOP.ORDERS"] --> r1
  p3["INSERT · UPDATE · DELETE<br/>ON SHOP.ORDERS"] --> r2["롤 SHOP_WRITE<br/>암호 보호"]
  r1 -->|"기본 롤"| u["사용자 HANBIT"]
  r2 -->|"기본 롤 아님<br/>SET ROLE로 켬"| u
  r1 --> u2["다른 사용자들"]
```

롤은 시스템 권한 · 객체 권한 · 다른 롤을 담는 이름 붙은 묶음입니다. 사용자에게 롤을 주면 롤에 든 권한을 모두 받습니다. 롤에 권한을 추가하거나 빼면 그 롤을 받은 모든 사용자에게 바로 반영됩니다. 그림에서 `SHOP_READ`는 접속하자마자 켜지는 기본 롤이고, `SHOP_WRITE`는 암호를 대고 `SET ROLE`을 해야 켜집니다.

### 롤과 관련된 용어

| 용어 | 뜻 | 확인하는 곳 |
|---|---|---|
| 롤 부여 | `grant 롤 to 사용자;` | `DBA_ROLE_PRIVS` |
| 롤에 든 시스템 권한 | `grant create table to 롤;` | `ROLE_SYS_PRIVS`, `DBA_SYS_PRIVS`(`GRANTEE`=롤) |
| 롤에 든 객체 권한 | `grant select on t to 롤;` | `ROLE_TAB_PRIVS`, `DBA_TAB_PRIVS` |
| 기본 롤 | 접속할 때 자동으로 켜지는 롤 | `DBA_ROLE_PRIVS.DEFAULT_ROLE` |
| `SET ROLE` | 세션 중에 롤을 켜거나 끔 | `SESSION_ROLES` |
| 암호 보호 롤 | `SET ROLE`할 때 암호가 필요한 롤 | `DBA_ROLES.AUTHENTICATION_TYPE` |
| `WITH ADMIN OPTION` | 받은 롤을 남에게 다시 줄 수 있음(연쇄 회수 안 됨) | `DBA_ROLE_PRIVS.ADMIN_OPTION` |

### 롤로 받은 권한의 한계

- 롤은 **세션이 시작될 때** 켜집니다. 이미 접속해 있는 사용자에게 롤을 새로 주면, 다시 접속하거나 `SET ROLE`을 해야 반영됩니다. 반대로 롤에 **권한을 추가**하는 것은 이미 켜진 롤에도 바로 반영됩니다.
- 롤로 받은 권한은 **정의자 권한(definer's rights) PL/SQL 프로시저 · 뷰 안에서는 쓰이지 않습니다.** 프로시저 안에서 다른 스키마 테이블을 쓰려면 객체 권한을 사용자에게 직접 줘야 합니다. "SQL*Plus에서는 되는데 프로시저 컴파일하면 `ORA-00942`가 나요"의 흔한 원인입니다.

### 미리 정의된 롤

오라클에는 설치할 때 만들어지는 롤이 있습니다. 이름만 보고 주면 생각보다 많은 권한이 넘어갈 수 있으므로, 실제 내용을 확인하고 씁니다.

| 롤 | 이 실습 DB에서 확인한 내용 | 주의 |
|---|---|---|
| `CONNECT` | `CREATE SESSION`, `SET CONTAINER` (2개) | 예전 버전에서는 더 많은 권한이 들어 있었던 것으로 알려져 있음 |
| `RESOURCE` | `CREATE TABLE` · `CREATE PROCEDURE` · `CREATE SEQUENCE` 등 15개 | 12c부터 `UNLIMITED TABLESPACE`를 자동으로 주지 않는 것으로 알려져 있음(공식 문서 확인) |
| `DBA` | 시스템 권한 287개 | 업무 계정에 주지 않음 |

## 실습

출력은 2026-12-17 실습 컨테이너(Oracle AI Database 26ai Free 23.26.4)에서 실행한 결과입니다. DBA 쪽 SQL은 SYSDBA로 접속해 `alter session set container=FREEPDB1;`을 먼저 실행한 뒤 실행했고, `HANBIT` 쪽은 `sqlplus hanbit/"Hanbit#2026b"@//localhost:1521/FREEPDB1`로 접속했습니다. 롤 암호 `RolePw#1`도 **실습용 예시 암호**입니다.

### 1단계: 이름이 겹치지 않는지 확인

**확인할 것:** 롤과 사용자는 같은 이름 공간을 씁니다.

```sql
select role from dba_roles where role like 'SHOP%';
select username from dba_users where username like 'SHOP%';
```

롤 이름이 사용자 이름(예: `SHOP`)과 같으면 `ORA-01921`(롤) 또는 `ORA-01920`(사용자) 오류가 납니다. 그래서 롤은 `SHOP_READ`처럼 용도를 붙여 짓습니다.

### 2단계: 읽기 롤과 쓰기 롤 만들기

**확인할 것:** 읽기 롤은 일반 롤, 쓰기 롤은 암호 보호 롤로 만들고, 쓰기 롤은 기본 롤에서 뺍니다.

```sql
create role shop_read;
grant select on shop.customers to shop_read;
grant select on shop.orders to shop_read;
grant shop_read to hanbit;
create role shop_write identified by "RolePw#1";
grant insert, update, delete on shop.orders to shop_write;
grant shop_write to hanbit;
alter user hanbit default role all except shop_write;
```

```text
Role created.


Grant succeeded.


Grant succeeded.


Grant succeeded.


Role created.


Grant succeeded.


Grant succeeded.


User altered.
```

`default role all except shop_write`는 "받은 롤 중 `SHOP_WRITE`만 빼고 모두 기본 롤로"라는 뜻입니다.

### 3단계: 롤 부여 상태 확인

**확인할 것:** `DEFAULT_ROLE` 열이 롤마다 다릅니다.

```sql
col granted_role for a12
select grantee, granted_role, admin_option, default_role from dba_role_privs where grantee='HANBIT';
select role, owner, table_name, privilege from role_tab_privs where role like 'SHOP%' order by 1,3,4;
```

```text
GRANTEE
--------------------------------------------------------------------------------------------------------------------------------
GRANTED_ROLE ADM DEF
------------ --- ---
HANBIT
SHOP_READ    NO  YES

HANBIT
SHOP_WRITE   NO  NO


2 rows selected.


ROLE
--------------------------------------------------------------------------------------------------------------------------------
OWNER
--------------------------------------------------------------------------------------------------------------------------------
TABLE_NAME
--------------------------------------------------------------------------------------------------------------------------------
PRIVILEGE
----------------------------------------
SHOP_READ
SHOP
CUSTOMERS
SELECT

SHOP_READ
SHOP
ORDERS
SELECT

SHOP_WRITE
SHOP
ORDERS
DELETE

SHOP_WRITE
SHOP
ORDERS
INSERT

SHOP_WRITE
SHOP
ORDERS
UPDATE


5 rows selected.
```

(열 너비가 넓어 SQL*Plus가 한 행을 여러 줄로 접어 출력했습니다.) `SHOP_READ`는 `DEF=YES`, `SHOP_WRITE`는 `DEF=NO`입니다.

### 4단계: 미리 정의된 롤 들여다보기

**확인할 것:** `DBA`에 시스템 권한이 몇 개인지, `CONNECT` · `RESOURCE`에 무엇이 있는지 봅니다.

```sql
select count(*) from dba_sys_privs where grantee='DBA';
select privilege from dba_sys_privs where grantee in ('CONNECT','RESOURCE') order by 1;
```

```text
  COUNT(*)
----------
       287

1 row selected.


PRIVILEGE
----------------------------------------
CREATE ANALYTIC VIEW
CREATE ATTRIBUTE DIMENSION
CREATE CLUSTER
CREATE HIERARCHY
CREATE INDEXTYPE
CREATE MATERIALIZED VIEW
CREATE OPERATOR
CREATE PROCEDURE
CREATE PROPERTY GRAPH
CREATE SEQUENCE
CREATE SESSION
CREATE SYNONYM
CREATE TABLE
CREATE TRIGGER
CREATE TYPE
CREATE VIEW
SET CONTAINER

17 rows selected.
```

두 롤을 합쳐 17개입니다. 따로 조회해 보면(2026-12-18 추가 조회) `CONNECT`는 `CREATE SESSION`, `SET CONTAINER` 2개이고 나머지 15개가 `RESOURCE`입니다. `RESOURCE`에 `UNLIMITED TABLESPACE`는 없으므로, `RESOURCE`를 줘도 할당량은 따로 줘야 합니다. `DBA` 롤의 287개는 버전 · 옵션에 따라 다릅니다.

### 5단계: 기본 롤과 SET ROLE 확인

**확인할 것:** 접속 직후에는 `SHOP_READ`만 켜져 있고, 암호를 대고 `SET ROLE`을 하면 `SHOP_WRITE`도 켜집니다.

`HANBIT`으로 접속해 실행합니다.

```sql
select * from session_roles;
delete from shop.orders where order_id=-1;
set role shop_read, shop_write identified by "RolePw#1";
select * from session_roles;
delete from shop.orders where order_id=-1;
```

```text
ROLE
--------------------------------------------------------------------------------
SHOP_READ

delete from shop.orders where order_id=-1
                 *
ERROR at line 1:
ORA-41900: missing DELETE privilege on "SHOP"."ORDERS"
Help: https://docs.oracle.com/error-help/db/ora-41900/



Role set.


ROLE
--------------------------------------------------------------------------------
SHOP_READ
SHOP_WRITE


0 rows deleted.
```

- 접속 직후 `SESSION_ROLES`에는 기본 롤 `SHOP_READ`만 있습니다. `SELECT`는 있지만 `DELETE`가 없으므로 `ORA-41900`이 났습니다.
- `SET ROLE ... IDENTIFIED BY`로 암호를 대자 `SHOP_WRITE`가 켜지고 `DELETE`가 실행되었습니다. `order_id=-1`은 없는 값이라 `0 rows deleted`로, 실습 데이터는 바뀌지 않았습니다.
- `SET ROLE`은 **목록에 적은 롤만** 켜고 나머지는 끕니다. 그래서 `shop_read`도 함께 적었습니다. `set role none;`은 모든 롤을 끕니다.

::: info 19c에서는
19c에서는 5단계 첫 번째 `DELETE`가 `ORA-01031: insufficient privileges`로 나오는 것으로 알려져 있습니다(실행하지 않음). 26ai의 `ORA-41900`은 어떤 권한이 빠졌는지 알려 줍니다.
:::

::: tip 암호 보호 롤의 한계
롤 암호를 애플리케이션 코드나 설정 파일에 적어 두면 보호 효과가 없습니다. 더 강하게 통제하려면 특정 PL/SQL 패키지 안에서만 롤을 켤 수 있게 하는 보안 애플리케이션 롤(`create role ... identified using 패키지`)이 있습니다. 이 위키에서는 실행해 보지 않았습니다.
:::

### 6단계: 되돌리는 방법

**확인할 것:** 롤을 지우기 전에 누가 그 롤을 받았는지 봅니다(이 실습에서는 다음 레슨을 위해 롤을 남겨 둡니다).

```sql
select grantee from dba_role_privs where granted_role in ('SHOP_READ','SHOP_WRITE');
```

되돌리는 SQL(실행하지 않음):

```sql
revoke shop_write from hanbit;     -- 한 사용자에게서만 회수
drop role shop_write;              -- 롤 자체 삭제: 받은 모든 사용자에게서 즉시 사라짐
```

::: warning DROP ROLE
롤을 지우면 그 롤을 받은 **모든** 사용자와 롤에서 권한이 사라집니다. 지우기 전에 위 조회로 영향 범위를 확인하고, `ROLE_TAB_PRIVS` · `ROLE_SYS_PRIVS` 조회 결과를 저장해 두면 같은 롤을 다시 만들 수 있습니다.
:::

## 자주 하는 오해

- **많이 하는 생각:** "개발자에게 `CONNECT`, `RESOURCE`를 주면 무난하다."
  **실제로는:** `RESOURCE`만으로도 테이블 · 프로시저 · 트리거 · 타입 등 15가지 객체를 만들 수 있습니다. 필요한 것만 담은 롤을 직접 만드는 것이 최소 권한 원칙에 맞습니다.
- **많이 하는 생각:** "롤을 주면 바로 쓸 수 있다."
  **실제로는:** 이미 접속한 세션에는 다시 접속하거나 `SET ROLE`을 해야 켜집니다. 기본 롤에서 뺀 롤은 매번 `SET ROLE`이 필요합니다.
- **많이 하는 생각:** "롤로 받은 권한은 어디서나 똑같이 쓰인다."
  **실제로는:** 정의자 권한 프로시저와 뷰 안에서는 롤 권한이 쓰이지 않습니다. 그 경우 객체 권한을 사용자에게 직접 줍니다.
- **많이 하는 생각:** "`DBA` 롤은 SYSDBA와 같다."
  **실제로는:** `DBA`는 시스템 권한 묶음이고, SYSDBA는 인스턴스를 켜고 끌 수 있는 관리 권한입니다. `DBA` 롤로는 `STARTUP` · `SHUTDOWN`을 할 수 없습니다.

## 직접 해 보기

### 문제 1. 롤에 든 권한 찾기 ⭐

`SHOP_READ` 롤에 든 객체 권한과 이 롤을 받은 사용자를 찾는 SQL을 씁니다.

::: details 정답 보기
```sql
select owner, table_name, privilege from role_tab_privs where role = 'SHOP_READ';
select grantee, default_role from dba_role_privs where granted_role = 'SHOP_READ';
```
:::

### 문제 2. 기본 롤 바꾸기 ⭐

`HANBIT`이 접속할 때 아무 롤도 켜지지 않게 하려면 어떻게 하나요? 되돌리는 방법도 적습니다.

::: details 정답 보기
```sql
alter user hanbit default role none;
-- 되돌리기(이 실습의 원래 상태)
alter user hanbit default role all except shop_write;
```
:::

### 문제 3. 보고서 롤 설계 ⭐⭐

보고서 담당자 5명이 `SHOP.CUSTOMERS`와 `SHOP.ORDERS`를 조회만 하고, 뷰를 만들 수 있어야 합니다. 롤 하나로 설계하고 확인 SQL을 씁니다.

::: details 정답 보기
```sql
create role shop_report;
grant select on shop.customers to shop_report;
grant select on shop.orders to shop_report;
grant create view to shop_report;
grant shop_report to rpt_user;   -- 5명에게 각각
select privilege from role_sys_privs where role = 'SHOP_REPORT';
select table_name, privilege from role_tab_privs where role = 'SHOP_REPORT';
```

주의: 담당자가 자기 스키마에 `SHOP.ORDERS`를 조회하는 **뷰**를 만들면, 뷰 안에서는 롤 권한이 쓰이지 않으므로 뷰를 만들 때 권한 오류가 납니다(19c에서는 `ORA-01031`로 알려져 있으며, 이 위키에서는 실행해 보지 않았습니다). 이 경우 `SELECT`를 사용자에게 직접 줘야 합니다.
:::

### 문제 4. 프로시저 안에서만 안 될 때 ⭐⭐

`HANBIT`이 SQL*Plus에서는 `select count(*) from shop.orders;`가 되는데, 같은 SQL을 넣은 자기 프로시저를 컴파일하면 `ORA-00942`가 납니다. 이유와 해결책은?

::: details 정답 보기
`SHOP.ORDERS` 조회 권한을 롤(`SHOP_READ`)로 받았기 때문입니다. 정의자 권한 프로시저는 컴파일 · 실행할 때 롤 권한을 쓰지 않습니다. 해결책은 `grant select on shop.orders to hanbit;`처럼 사용자에게 직접 주는 것입니다(또는 호출자 권한 `AUTHID CURRENT_USER`로 만드는 방법이 있습니다).
:::

### 문제 5. 롤 삭제 영향 분석 ⭐⭐⭐

`SHOP_WRITE` 롤을 지우기 전에 확인할 것을 SQL로 모두 적고, 지운 뒤 같은 상태로 되돌리는 순서를 씁니다.

::: details 정답 보기
```sql
select grantee, admin_option, default_role from dba_role_privs where granted_role = 'SHOP_WRITE';
select owner, table_name, privilege from role_tab_privs where role = 'SHOP_WRITE';
select privilege from role_sys_privs where role = 'SHOP_WRITE';
select granted_role from role_role_privs where role = 'SHOP_WRITE';  -- 롤 안에 든 롤
```

되돌리기: `create role shop_write identified by ...;` → 저장해 둔 권한을 다시 `GRANT` → 받았던 사용자에게 다시 `GRANT` → 기본 롤 설정(`alter user ... default role ...`)도 원래대로 맞춥니다.
:::

## 확인 퀴즈

1. 롤을 쓰면 좋은 점 두 가지는 무엇인가요?
2. 기본 롤이 아닌 롤은 어떻게 켜나요?
3. `SET ROLE shop_write identified by ...;`만 실행하면 원래 켜져 있던 `SHOP_READ`는 어떻게 되나요?
4. 이 실습 DB에서 `CONNECT` 롤에 든 시스템 권한은 무엇인가요?
5. 롤로 받은 권한이 쓰이지 않는 곳은 어디인가요?

::: details 정답 보기
1. 권한을 묶어 한 번에 주고 거둘 수 있고, 롤에 권한을 추가 · 삭제하면 롤을 받은 모든 사용자에게 한 번에 반영됩니다.
2. `SET ROLE 롤이름;`으로 켭니다. 암호 보호 롤이면 `IDENTIFIED BY 암호`를 붙입니다.
3. 꺼집니다. `SET ROLE`은 적은 롤만 켜고 나머지는 끄기 때문입니다.
4. `CREATE SESSION`과 `SET CONTAINER`입니다.
5. 정의자 권한 PL/SQL 프로시저 · 함수 · 패키지와 뷰 안입니다.
:::

## 정리

- 롤은 권한을 묶은 이름이고, 롤을 받으면 그 안의 권한을 모두 받습니다.
- 기본 롤은 접속할 때 켜지고, 기본 롤이 아닌 롤은 `SET ROLE`로 켭니다. 암호 보호 롤은 암호가 필요합니다.
- `DBA_ROLE_PRIVS`로 누가 어떤 롤을 받았는지, `ROLE_TAB_PRIVS` · `ROLE_SYS_PRIVS`로 롤 안의 권한을, `SESSION_ROLES`로 지금 켜진 롤을 봅니다.
- `CONNECT`(2개) · `RESOURCE`(15개) · `DBA`(287개)의 내용을 확인하고, 업무에 맞는 롤을 직접 설계합니다.
- 롤 권한은 정의자 권한 프로시저와 뷰 안에서 쓰이지 않습니다.

## 다음 단계

권한을 정리했으니, 이제 계정 자체를 지킬 차례입니다. 암호를 몇 번 틀리면 잠글지, 암호를 얼마나 복잡하게 할지 정하는 [프로파일과 암호 정책](./04-profiles-password)으로 넘어갑니다.
