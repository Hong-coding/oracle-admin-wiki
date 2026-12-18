---
title: '사용자 생성과 관리: 계정 · 할당량 · 잠금'
---

# 사용자 생성과 관리: 계정 · 할당량 · 잠금

<LessonMeta level="중급" :minutes="40" prev="아카이브 로그 모드와 FRA로 저장 구조 관리를 마쳤습니다." />

## 이번에 배울 것

- 오라클에서 **사용자**와 **스키마**가 같은 것을 가리키는 이유
- `CREATE USER`의 주요 절: 암호 · 기본 테이블스페이스 · 임시 테이블스페이스 · 할당량 · 프로파일
- `DBA_USERS`와 `DBA_TS_QUOTAS`로 계정 상태와 할당량 확인하기
- 계정 잠금(`ACCOUNT LOCK`)과 암호 만료(`PASSWORD EXPIRE`), 그때 나오는 오류
- 로그인할 수 없는 계정(`NO AUTHENTICATION`) 만들기
- 계정을 지우기 전에 확인할 것과 `DROP USER ... CASCADE`의 위험

## 먼저 알아 둘 것

- 테이블스페이스는 데이터를 담는 논리적인 그릇이고, 그 아래에 실제 데이터 파일이 있습니다. [논리 구조와 물리 구조](../part3-storage/01-logical-physical)에서 다뤘습니다.
- 멀티테넌트 구조에서 업무용 계정은 **PDB 안에** 만드는 **로컬 사용자**입니다. CDB 루트에 만드는 공통 사용자(`C##` 접두사)와 다릅니다. [멀티테넌트: CDB와 PDB](../part1-architecture/05-multitenant)를 참고합니다.
- 계정 생성 · 변경은 `CREATE USER` · `ALTER USER` 시스템 권한이 필요하므로 이 레슨은 SYSDBA로 실행합니다.

## 비유로 이해하기

회사 건물에 새 직원이 들어왔다고 생각해 봅니다.

- **사원증(계정과 암호)** 을 발급합니다. 사원증이 없으면 건물에 들어올 수 없습니다.
- **자기 책상과 서랍(스키마)** 이 생깁니다. 사원증 이름과 서랍 이름이 같습니다. 오라클에서도 사용자 `HANBIT`이 만든 테이블은 `HANBIT` 스키마에 들어갑니다.
- **창고 사용 한도(할당량)** 를 정합니다. "3층 창고(OAW_DATA)는 10MB까지"처럼 정해 두지 않으면 창고에 짐을 넣을 수 없습니다.
- 휴직하면 **사원증을 정지(계정 잠금)** 합니다. 사원증을 없애지 않았으니 서랍 안 물건은 그대로입니다.
- 비밀번호를 오래 안 바꾸면 **다음 출입 때 바꾸라고 요구(암호 만료)** 합니다.

사원증을 폐기하면서 서랍째 버리는 것이 `DROP USER ... CASCADE`입니다. 서랍 안 서류도 함께 사라집니다.

## 개념 설명

### 사용자 = 스키마

```mermaid
flowchart LR
  u["사용자 HANBIT<br/>암호 · 상태 · 프로파일"] --> s["스키마 HANBIT<br/>HANBIT이 소유한 객체 모음"]
  s --> t1["테이블 T1"]
  s --> v1["뷰 · 인덱스 · 프로시저"]
  u --> q["할당량<br/>OAW_DATA 10MB"]
  q --> ts["테이블스페이스 OAW_DATA"]
  t1 -->|"세그먼트 저장"| ts
```

오라클에서 사용자를 만들면 같은 이름의 스키마(그 사용자가 소유한 객체의 모음)가 함께 생깁니다. 스키마의 테이블은 테이블스페이스에 세그먼트로 저장되고, 사용자가 그 테이블스페이스에 공간을 쓸 수 있는지는 **할당량**이 정합니다.

| 용어 | 뜻 | 확인하는 뷰 |
|---|---|---|
| 사용자(user) | 로그인 단위. 암호 · 계정 상태 · 프로파일을 가짐 | `DBA_USERS` |
| 스키마(schema) | 사용자가 소유한 객체의 모음. 이름이 사용자와 같음 | `DBA_OBJECTS`(`OWNER` 열) |
| 기본 테이블스페이스 | 테이블스페이스를 지정하지 않고 만든 세그먼트가 들어가는 곳 | `DBA_USERS.DEFAULT_TABLESPACE` |
| 임시 테이블스페이스 | 정렬 · 해시 조인이 메모리를 넘칠 때 쓰는 곳 | `DBA_USERS.TEMPORARY_TABLESPACE` |
| 할당량(quota) | 테이블스페이스별로 쓸 수 있는 최대 크기 | `DBA_TS_QUOTAS` |
| 프로파일(profile) | 암호 정책과 자원 제한 묶음 | `DBA_USERS.PROFILE` |

### CREATE USER의 절

```sql
create user 사용자이름 identified by "암호"
  default tablespace 테이블스페이스
  temporary tablespace 임시테이블스페이스
  quota 크기 on 테이블스페이스      -- 또는 quota unlimited on ...
  profile 프로파일이름
  account lock | unlock
  password expire;
```

- `DEFAULT TABLESPACE`를 빼면 DB의 기본 영구 테이블스페이스(`DATABASE_PROPERTIES`의 `DEFAULT_PERMANENT_TABLESPACE`, 이 실습 DB에서는 `USERS`)가 쓰입니다.
- `QUOTA`를 주지 않으면 그 테이블스페이스에 세그먼트를 만들 수 없습니다. **기본 테이블스페이스를 지정했다고 할당량이 생기는 것이 아닙니다.**
- `UNLIMITED TABLESPACE` 시스템 권한을 주면 모든 테이블스페이스에 무제한으로 쓸 수 있지만, SYSTEM 테이블스페이스까지 포함되므로 업무 계정에는 권하지 않습니다.
- 암호에 `#`처럼 특수 문자가 있으면 큰따옴표로 감쌉니다. 큰따옴표로 감싼 암호는 대소문자를 구분합니다.

### 계정 상태

```mermaid
stateDiagram-v2
  [*] --> OPEN: CREATE USER
  OPEN --> LOCKED: ALTER USER ACCOUNT LOCK
  LOCKED --> OPEN: ALTER USER ACCOUNT UNLOCK
  OPEN --> EXPIRED: ALTER USER PASSWORD EXPIRE
  EXPIRED --> OPEN: 새 암호로 변경
  OPEN --> LOCKED_TIMED: 로그인 실패 횟수 초과
  LOCKED_TIMED --> OPEN: 잠금 시간 경과 또는 UNLOCK
```

계정은 보통 `OPEN` 상태이고, DBA가 직접 잠그면 `LOCKED`, 암호를 만료시키면 `EXPIRED`, 프로파일의 로그인 실패 횟수를 넘기면 `LOCKED(TIMED)`가 됩니다. `LOCKED(TIMED)`는 04 레슨에서 직접 만들어 봅니다.

| `ACCOUNT_STATUS` | 뜻 | 접속할 때 오류 |
|---|---|---|
| `OPEN` | 정상 | 없음 |
| `LOCKED` | DBA가 잠금 | `ORA-28000` |
| `LOCKED(TIMED)` | 로그인 실패 횟수 초과로 자동 잠금 | `ORA-28000` |
| `EXPIRED` | 암호 만료. 접속 시 새 암호 입력 요구 | `ORA-28001` |
| `EXPIRED(GRACE)` | 암호 수명이 지나 유예 기간 중. 경고만 나옴 | 경고 `ORA-28002` |

## 실습

출력은 2026-12-17 실습 컨테이너(Oracle AI Database 26ai Free 23.26.4)에서 실행한 결과이며, 날짜 · SID는 실행할 때마다 다릅니다. SQL은 SYSDBA로 접속해 `alter session set container=FREEPDB1;`을 먼저 실행한 뒤 실행했습니다(출력의 `Session altered.`는 그 결과입니다). 암호는 모두 **실습용 예시 암호**입니다.

### 1단계: 같은 이름의 계정이 있는지 확인

**확인할 것:** 만들기 전에 이름이 겹치지 않는지 봅니다.

```sql
select username, account_status from dba_users where username='HANBIT';
```

`no rows selected`가 나와야 새로 만들 수 있습니다. 이미 있으면 `ORA-01920: user name 'HANBIT' conflicts with another user or role name`이 납니다.

### 2단계: 계정 만들기

**확인할 것:** 기본 테이블스페이스와 할당량을 함께 지정합니다.

```sql
create user hanbit identified by "Hanbit#2026" default tablespace oaw_data temporary tablespace temp quota 10m on oaw_data;
grant create session to hanbit;
```

```text
User created.


Grant succeeded.
```

`CREATE SESSION`은 접속 권한입니다. 계정만 만들고 이 권한을 주지 않으면 로그인할 수 없습니다(권한은 02 레슨에서 자세히 다룹니다).

### 3단계: 계정과 할당량 확인

**확인할 것:** 기본 테이블스페이스, 프로파일, 할당량이 의도대로 들어갔는지 봅니다.

```sql
col username for a10
col account_status for a16
col default_tablespace for a12
select username, account_status, default_tablespace, temporary_tablespace, created, profile from dba_users where username='HANBIT';
select tablespace_name, bytes, max_bytes from dba_ts_quotas where username='HANBIT';
```

```text
USERNAME   ACCOUNT_STATUS   DEFAULT_TABL TEMPORARY_TABLESPACE           CREATED
---------- ---------------- ------------ ------------------------------ ------------------
PROFILE
--------------------------------------------------------------------------------------------------------------------------------
HANBIT     OPEN             OAW_DATA     TEMP                           17-DEC-26
DEFAULT


1 row selected.


TABLESPACE_NAME                     BYTES  MAX_BYTES
------------------------------ ---------- ----------
OAW_DATA                                0   10485760

1 row selected.
```

- 프로파일을 지정하지 않았으므로 `DEFAULT` 프로파일이 붙었습니다(한 줄이 길어 SQL*Plus가 `PROFILE` 열을 다음 줄로 접어 출력했습니다).
- `BYTES`는 지금 쓰고 있는 크기(0), `MAX_BYTES`는 할당량 10MB(10 × 1024 × 1024 = 10485760)입니다. 무제한 할당량이면 `MAX_BYTES`가 `-1`로 나옵니다.

::: tip 할당량이 없을 때의 오류
할당량이 없는 테이블스페이스에 데이터를 넣으면 `ORA-01950: The user SHOP has insufficient quota on tablespace OAW_SMALL.`처럼 실패합니다. 이 출력은 [테이블스페이스 생성 · 확장 · 삭제](../part3-storage/02-tablespace) 실습에서 실제로 나왔습니다. 26ai는 테이블을 만들 때 세그먼트를 바로 만들지 않으므로(지연 세그먼트 생성), `CREATE TABLE`은 성공하고 **첫 INSERT에서** 오류가 나는 경우가 많습니다.
:::

할당량을 늘리거나 거둘 때는 다음처럼 합니다(실행하지 않음).

```sql
alter user hanbit quota 50m on oaw_data;        -- 늘리기
alter user hanbit quota 0 on oaw_data;          -- 새 공간 할당 금지(기존 데이터는 그대로)
```

### 4단계: 계정 잠그기

**확인할 것:** 잠근 계정은 암호가 맞아도 들어올 수 없습니다.

```sql
alter user hanbit account lock;
select username, account_status from dba_users where username='HANBIT';
```

```text
User altered.


USERNAME   ACCOUNT_STATUS
---------- ----------------
HANBIT     LOCKED

1 row selected.
```

컨테이너 안에서 `HANBIT`으로 접속해 봅니다(출력은 오류 줄만 골라 실었습니다).

```bash
$ sqlplus -L "hanbit/Hanbit#2026@//localhost:1521/FREEPDB1"
```

```text
ERROR:
ORA-28000: The account is locked; login denied.
Help: https://docs.oracle.com/error-help/db/ora-28000/
```

### 5단계: 잠금 풀고 암호 만료시키기

**확인할 것:** 만료된 계정은 접속할 때 새 암호를 요구받습니다.

```sql
alter user hanbit account unlock;
alter user hanbit password expire;
```

```text
User altered.


User altered.
```

같은 암호로 다시 접속합니다(오류 줄만 실음).

```text
ERROR:
ORA-28001: The account has expired. The password must be changed.
Help: https://docs.oracle.com/error-help/db/ora-28001/
```

대화형 SQL*Plus라면 이 오류 뒤에 `New password:` 입력 창이 나옵니다. 이 실습은 스크립트로 실행했으므로 DBA가 새 암호를 정해 주었습니다.

```sql
alter user hanbit identified by "Hanbit#2026b";
```

```text
User altered.
```

::: tip 신규 계정에 자주 쓰는 방법
계정을 만들어 전달할 때 `password expire`를 함께 걸어 두면, 사용자가 처음 접속할 때 자기만 아는 암호로 바꾸게 할 수 있습니다. DBA가 정한 임시 암호가 계속 쓰이는 것을 막습니다.
:::

### 6단계: 로그인할 수 없는 계정 만들기

**확인할 것:** 객체만 소유하고 아무도 직접 로그인하지 않는 스키마 계정을 만듭니다.

```sql
create user nologin_u no authentication;
select username, authentication_type, account_status from dba_users where username in ('HANBIT','NOLOGIN_U','SHOP');
drop user nologin_u;
```

```text
User created.


USERNAME
--------------------------------------------------------------------------------------------------------------------------------
AUTHENTI ACCOUNT_STATUS
-------- --------------------------------
NOLOGIN_U
NONE     OPEN

SHOP
PASSWORD OPEN

HANBIT
PASSWORD OPEN


3 rows selected.


User dropped.
```

`AUTHENTICATION_TYPE`이 `NONE`이면 암호가 없어 아무도 로그인할 수 없습니다. 애플리케이션 테이블을 소유하는 "주인 스키마"를 이렇게 만들어 두면, 누군가 그 스키마로 직접 접속해 테이블을 지우는 일을 막을 수 있습니다. `NO AUTHENTICATION`은 18c부터 쓸 수 있는 것으로 알려져 있습니다. 공식 문서에서 확인하세요.

### 7단계: 계정을 지우기 전에 확인할 것

**확인할 것:** 지울 계정이 무엇을 소유하고 있는지, 지금 접속 중인지 봅니다(조회만 하고 지우지는 않습니다).

```sql
select object_type, count(*) from dba_objects where owner='HANBIT' group by object_type;
select sid, serial#, status, machine from v$session where username='HANBIT';
select grantee, privilege from dba_tab_privs where owner='HANBIT';
```

- 첫 줄: 소유한 객체가 있으면 `CASCADE` 없이는 지워지지 않습니다(`ORA-01922: CASCADE must be specified to drop 'HANBIT'`).
- 둘째 줄: 접속 중인 세션이 있으면 `ORA-01940: cannot drop a user that is currently connected`가 납니다.
- 셋째 줄: 이 계정의 객체를 다른 사람에게 권한으로 주었다면, 계정을 지우는 순간 그 사람들의 권한도 사라집니다.

::: danger DROP USER ... CASCADE
`drop user hanbit cascade;`는 계정과 **그 계정이 소유한 모든 테이블 · 인덱스 · 데이터**를 지웁니다. 휴지통(recyclebin)에도 남지 않으므로 되돌리려면 백업에서 복구해야 합니다.

1. **범위 확인:** 위 7단계의 SELECT로 객체 수 · 세션 · 다른 사람에게 준 권한을 확인합니다.
2. **백업:** Data Pump로 스키마를 내보냅니다(`expdp ... schemas=HANBIT`, [Data Pump로 내보내기](../part6-movement/01-expdp)).
3. **단계적으로:** 먼저 `alter user hanbit account lock;`으로 잠가 두고 일정 기간 문제가 없는지 봅니다. 잠금은 `account unlock`으로 바로 되돌릴 수 있습니다.
4. **실행 · 확인:** 승인을 받은 뒤 `DROP USER ... CASCADE`를 실행하고 `DBA_USERS`에서 사라졌는지 확인합니다.
5. **되돌리기:** 2단계의 덤프 파일로 `impdp`해 되살립니다.
:::

## 자주 하는 오해

- **많이 하는 생각:** "기본 테이블스페이스를 지정했으니 거기에 테이블을 만들 수 있다."
  **실제로는:** 기본 테이블스페이스는 "어디에 만들지"만 정합니다. 할당량이나 `UNLIMITED TABLESPACE` 권한이 없으면 `ORA-01950`으로 실패합니다.
- **많이 하는 생각:** "계정을 잠그면 그 계정의 테이블도 못 쓴다."
  **실제로는:** 잠금은 그 계정으로 **로그인**하는 것만 막습니다. 다른 사용자가 권한을 받아 그 테이블을 조회하는 것은 그대로 됩니다.
- **많이 하는 생각:** "사용자와 스키마는 별개라서 스키마를 따로 만들어야 한다."
  **실제로는:** 오라클에서는 사용자를 만들면 같은 이름의 스키마가 생깁니다. `CREATE SCHEMA` 문은 있지만 여러 객체를 한 번에 만드는 용도이지 스키마를 새로 만드는 문이 아닙니다.
- **많이 하는 생각:** "할당량을 0으로 줄이면 기존 데이터가 지워진다."
  **실제로는:** 이미 할당된 공간은 그대로 남습니다. 새로 공간을 할당하는 것만 막힙니다.

## 직접 해 보기

### 문제 1. 계정 상태 읽기 ⭐

`DBA_USERS`의 `ACCOUNT_STATUS`가 `LOCKED`, `EXPIRED`, `LOCKED(TIMED)`일 때 각각 접속하면 어떤 오류가 나는지 적습니다.

::: details 정답 보기
- `LOCKED`: `ORA-28000` (계정 잠김)
- `EXPIRED`: `ORA-28001` (암호 만료, 새 암호 요구)
- `LOCKED(TIMED)`: `ORA-28000` (로그인 실패 횟수 초과로 잠김, 잠금 시간이 지나면 자동으로 풀림)
:::

### 문제 2. 할당량 확인 ⭐

`HANBIT`의 할당량 사용률(%)을 구하는 SQL을 씁니다.

::: details 정답 보기
```sql
select tablespace_name, bytes, max_bytes,
       case when max_bytes = -1 then null else round(bytes / max_bytes * 100, 1) end pct
  from dba_ts_quotas
 where username = 'HANBIT';
```

`MAX_BYTES = -1`은 무제한이므로 사용률을 계산하지 않습니다.
:::

### 문제 3. 신규 계정 요청 처리 ⭐⭐

"보고서 담당자 계정 `RPT_USER`를 만들어 주세요. 데이터는 `OAW_DATA`에 20MB까지, 처음 접속할 때 암호를 바꾸게 해 주세요." 이 요청을 처리하는 SQL과 확인 SQL을 씁니다.

::: details 정답 보기
```sql
select username from dba_users where username = 'RPT_USER';   -- 이름 중복 확인
create user rpt_user identified by "Oaw_Lab_2026"
  default tablespace oaw_data temporary tablespace temp
  quota 20m on oaw_data
  password expire;
grant create session to rpt_user;
select username, account_status, default_tablespace from dba_users where username = 'RPT_USER';
select tablespace_name, max_bytes from dba_ts_quotas where username = 'RPT_USER';
```

`ACCOUNT_STATUS`가 `EXPIRED`로 나오면 맞습니다. 되돌리려면 `drop user rpt_user;`(객체를 만들기 전이므로 `CASCADE` 불필요)를 실행합니다.
:::

### 문제 4. 지우면 안 되는 이유 찾기 ⭐⭐

퇴사자 계정 `OLD_DEV`를 지워 달라는 요청을 받았습니다. 지우기 전에 확인할 것 세 가지와 각각의 SQL을 적습니다.

::: details 정답 보기
1. 소유 객체: `select object_type, count(*) from dba_objects where owner='OLD_DEV' group by object_type;`
2. 접속 중인 세션: `select sid, serial# from v$session where username='OLD_DEV';`
3. 다른 사람에게 준 객체 권한: `select grantee, table_name, privilege from dba_tab_privs where owner='OLD_DEV';`

객체가 있다면 다른 계정이 그 테이블을 쓰고 있을 수 있으므로, 먼저 잠그고(`account lock`) Data Pump로 백업한 뒤 승인을 받아 지웁니다.
:::

### 문제 5. 로그인 없는 소유자 스키마 ⭐⭐⭐

애플리케이션 테이블을 소유하는 `APP_OWNER`는 아무도 직접 로그인하지 못하게 하고, 배포 담당자만 이 스키마에 테이블을 만들게 하려 합니다. 어떻게 만들면 될지 설명합니다.

::: details 정답 보기
- `create user app_owner no authentication default tablespace oaw_data quota 100m on oaw_data;`로 로그인할 수 없는 계정을 만듭니다.
- 배포 담당자에게는 프록시 인증(`alter user app_owner grant connect through 배포담당자;`)을 주어 배포할 때만 `APP_OWNER`로 들어가게 하는 방법이 알려져 있습니다. 이 위키에서는 실행해 보지 않았으므로 공식 문서에서 확인한 뒤 씁니다.
- 할당량은 `APP_OWNER`에게 줍니다. 테이블은 소유자의 할당량을 쓰기 때문입니다.
:::

## 확인 퀴즈

1. 오라클에서 사용자와 스키마는 어떤 관계인가요?
2. 사용자를 만들 때 할당량을 주지 않고 기본 테이블스페이스만 지정했습니다. 이 사용자가 `CREATE TABLE` 권한을 받아 테이블을 만들고 행을 넣으면 어떻게 되나요?
3. `ACCOUNT LOCK`과 `PASSWORD EXPIRE`의 차이는 무엇인가요?
4. `DBA_TS_QUOTAS`의 `MAX_BYTES`가 `-1`이면 무슨 뜻인가요?
5. `DROP USER`에 `CASCADE`가 필요한 경우는 언제인가요?

::: details 정답 보기
1. 사용자를 만들면 같은 이름의 스키마가 생기고, 그 사용자가 만든 객체가 스키마에 들어갑니다. 사실상 1:1입니다.
2. 26ai에서는 지연 세그먼트 생성 때문에 `CREATE TABLE`은 성공할 수 있지만, 첫 INSERT에서 세그먼트를 만들 때 `ORA-01950`(할당량 부족)으로 실패합니다.
3. `ACCOUNT LOCK`은 로그인 자체를 막고(`ORA-28000`), `PASSWORD EXPIRE`는 로그인할 때 새 암호로 바꾸게 합니다(`ORA-28001`).
4. 무제한 할당량(`QUOTA UNLIMITED`)입니다.
5. 사용자가 객체를 하나라도 소유하고 있을 때입니다. `CASCADE`는 그 객체를 모두 함께 지웁니다.
:::

## 정리

- 사용자를 만들면 같은 이름의 스키마가 생기고, 기본 · 임시 테이블스페이스와 프로파일이 붙습니다.
- 할당량은 테이블스페이스별로 따로 주며, 없으면 `ORA-01950`으로 공간을 쓸 수 없습니다.
- `DBA_USERS`로 계정 상태 · 프로파일을, `DBA_TS_QUOTAS`로 할당량을 확인합니다.
- 잠금은 `ORA-28000`, 암호 만료는 `ORA-28001`로 나타납니다.
- `NO AUTHENTICATION` 계정은 객체를 소유만 하고 로그인은 할 수 없습니다.
- 계정 삭제는 소유 객체 · 세션 · 권한 확인 → 잠금 → 백업 → 승인 → 삭제 순서로 합니다.

## 다음 단계

`HANBIT`은 지금 접속(`CREATE SESSION`)밖에 할 수 없습니다. 테이블을 만들고 `SHOP`의 데이터를 보려면 권한이 필요합니다. [시스템 권한과 객체 권한](./02-privileges)으로 넘어갑니다.
