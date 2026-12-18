---
title: '프로파일과 암호 정책'
---

# 프로파일과 암호 정책

<LessonMeta level="중급" :minutes="40" prev="롤로 권한을 묶고, 기본 롤과 암호 보호 롤로 권한이 켜지는 시점을 조절했습니다." />

## 이번에 배울 것

- **프로파일**(profile)이 무엇이고 사용자에게 어떻게 붙는지
- 암호 관련 항목: 로그인 실패 횟수 · 잠금 시간 · 암호 수명 · 유예 기간 · 재사용 제한 · 검증 함수
- 자원 관련 항목: 세션 수 · 유휴 시간 등과 `RESOURCE_LIMIT` 파라미터
- 암호 검증 함수 `ORA12C_VERIFY_FUNCTION`이 거부하는 모습(`ORA-28003` + `ORA-20000`)
- 로그인을 3번 틀려 `LOCKED(TIMED)`가 되는 과정
- 서비스 계정에 암호 만료 정책을 걸 때의 주의점

## 먼저 알아 둘 것

- [사용자 생성과 관리](./01-users)에서 `DBA_USERS.PROFILE` 열에 `DEFAULT`가 나왔습니다. 프로파일을 지정하지 않은 사용자는 모두 `DEFAULT` 프로파일을 씁니다.
- 계정 상태 `LOCKED`와 `LOCKED(TIMED)`의 차이를 01 레슨의 표에서 확인해 둡니다.
- 프로파일을 만들려면 `CREATE PROFILE` 시스템 권한이 필요합니다. 이 레슨은 SYSDBA로 실행합니다.

## 비유로 이해하기

회사 출입 보안 규정을 생각해 봅니다.

- "출입 카드 비밀번호를 **3번 틀리면** 카드를 **1분간 정지**한다."
- "비밀번호는 **90일마다** 바꾸고, **최근 5개**와 같은 것은 못 쓴다."
- "비밀번호는 **8자 이상**, 이름이 들어가면 안 된다."
- "한 사람이 동시에 **두 개의 출입구**만 쓸 수 있다. 자리를 **30분** 비우면 로그아웃한다."

이 규정집이 **프로파일**이고, 직원마다 어떤 규정집을 적용할지 정합니다. 앞의 세 줄은 **암호 항목**, 마지막 줄은 **자원 항목**입니다.

## 개념 설명

### 프로파일과 사용자

```mermaid
flowchart LR
  def["DEFAULT 프로파일<br/>실패 10회 · 수명 180일"] --> u1["SHOP"]
  def --> u2["그 밖의 사용자"]
  app["APP_PROF 프로파일<br/>실패 3회 · 수명 90일 · 검증 함수"] --> u3["HANBIT"]
  app -.->|"DEFAULT로 둔 항목은<br/>DEFAULT 프로파일 값 사용"| def
```

모든 사용자는 프로파일 하나를 가집니다. 지정하지 않으면 `DEFAULT` 프로파일입니다. 새 프로파일에서 값을 정하지 않은 항목은 `DEFAULT`로 표시되고, 그 값은 `DEFAULT` 프로파일에서 가져옵니다. 그래서 `DEFAULT` 프로파일을 바꾸면 따로 지정하지 않은 모든 사용자에게 영향이 갑니다.

### 암호 항목

| 항목 | 뜻 | 26ai `DEFAULT` 값(이 실습 DB) |
|---|---|---|
| `FAILED_LOGIN_ATTEMPTS` | 연속으로 몇 번 틀리면 잠글지 | 10 |
| `PASSWORD_LOCK_TIME` | 실패로 잠긴 뒤 자동으로 풀리기까지(일) | 1 |
| `PASSWORD_LIFE_TIME` | 암호를 쓸 수 있는 기간(일) | 180 |
| `PASSWORD_GRACE_TIME` | 수명이 지난 뒤 경고만 주며 기다리는 기간(일) | 7 |
| `PASSWORD_REUSE_TIME` | 같은 암호를 다시 쓰려면 지나야 하는 기간(일) | UNLIMITED |
| `PASSWORD_REUSE_MAX` | 같은 암호를 다시 쓰려면 바꿔야 하는 횟수 | UNLIMITED |
| `PASSWORD_VERIFY_FUNCTION` | 암호 복잡도를 검사하는 PL/SQL 함수 | NULL(검사 안 함) |
| `INACTIVE_ACCOUNT_TIME` | 이 기간(일) 동안 로그인이 없으면 계정 잠금 | 365 |
| `PASSWORD_ROLLOVER_TIME` | 암호를 바꾼 뒤 옛 암호도 함께 허용하는 기간(일) | 0(허용 안 함) |

- 시간 단위는 **일**입니다. 1분은 `1/1440`, 1시간은 `1/24`로 씁니다.
- `PASSWORD_REUSE_TIME`과 `PASSWORD_REUSE_MAX`는 **둘 다** 값을 정해야 재사용 제한이 동작합니다. 하나만 정하고 다른 하나가 `UNLIMITED`면 같은 암호를 다시 쓸 수 없게 되는 것으로 알려져 있습니다. 운영에 적용하기 전에 공식 문서에서 확인하세요.
- `INACTIVE_ACCOUNT_TIME`은 18c, `PASSWORD_ROLLOVER_TIME`은 21c(19c는 일부 릴리스 업데이트)부터 생긴 것으로 알려져 있습니다. 공식 문서에서 확인하세요.

### 자원 항목과 RESOURCE_LIMIT

| 항목 | 뜻 |
|---|---|
| `SESSIONS_PER_USER` | 한 사용자가 동시에 열 수 있는 세션 수 |
| `IDLE_TIME` | 아무것도 하지 않는 세션을 끊기까지(분) |
| `CONNECT_TIME` | 한 세션이 접속해 있을 수 있는 최대 시간(분) |
| `CPU_PER_SESSION` · `CPU_PER_CALL` | 세션 · 호출당 CPU 시간(1/100초) |
| `LOGICAL_READS_PER_SESSION` · `LOGICAL_READS_PER_CALL` | 세션 · 호출당 읽을 수 있는 블록 수 |
| `PRIVATE_SGA` | 공유 서버 세션이 쓸 수 있는 SGA 크기 |
| `COMPOSITE_LIMIT` | 위 항목들을 가중치로 합친 값 |

자원 항목(`RESOURCE_TYPE='KERNEL'`)은 초기화 파라미터 **`RESOURCE_LIMIT`가 `TRUE`일 때만** 강제됩니다. 암호 항목은 이 파라미터와 상관없이 항상 적용됩니다. 26ai와 19c 모두 `RESOURCE_LIMIT`의 기본값은 `TRUE`로 알려져 있지만, 예전 버전에서 업그레이드한 DB는 `FALSE`로 남아 있을 수 있으므로 `show parameter resource_limit`로 확인합니다. CPU · I/O를 세밀하게 나누려면 프로파일보다 Database Resource Manager를 쓰는 것이 권장됩니다.

### 암호 검증 함수

`PASSWORD_VERIFY_FUNCTION`에 함수를 지정하면, `CREATE USER` · `ALTER USER ... IDENTIFIED BY`로 암호를 정할 때마다 함수가 검사합니다. 오라클은 `ORA12C_VERIFY_FUNCTION` 등 몇 가지 예제 함수를 제공합니다. 검사에 걸리면 `ORA-28003`과 함께 함수가 낸 이유(`ORA-20000` 등)가 나옵니다. 이 함수의 정확한 규칙(최소 길이, 문자 종류 수 등)은 버전마다 다를 수 있으므로, 쓰기 전에 함수 소스(`$ORACLE_HOME/rdbms/admin/catpvf.sql`로 알려져 있음)나 공식 문서를 확인합니다.

## 실습

출력은 2026-12-17 실습 컨테이너(Oracle AI Database 26ai Free 23.26.4)에서 실행한 결과이며, 날짜는 실행할 때마다 다릅니다. SQL은 SYSDBA로 접속해 `alter session set container=FREEPDB1;`을 먼저 실행한 뒤 실행했습니다. 암호는 모두 **실습용 예시 암호**입니다.

### 1단계: DEFAULT 프로파일의 암호 항목 보기

**확인할 것:** 지금 모든 사용자에게 적용되는 기본 정책을 확인합니다.

```sql
col resource_name for a26
col limit for a12
select resource_name, limit from dba_profiles where profile='DEFAULT' and resource_type='PASSWORD' order by 1;
```

```text
RESOURCE_NAME              LIMIT
-------------------------- ------------
FAILED_LOGIN_ATTEMPTS      10
INACTIVE_ACCOUNT_TIME      365
PASSWORD_GRACE_TIME        7
PASSWORD_LIFE_TIME         180
PASSWORD_LOCK_TIME         1
PASSWORD_REUSE_MAX         UNLIMITED
PASSWORD_REUSE_TIME        UNLIMITED
PASSWORD_ROLLOVER_TIME     0
PASSWORD_VERIFY_FUNCTION   NULL

9 rows selected.
```

기본값만으로도 10번 틀리면 1일 잠금, 180일마다 암호 변경이 강제됩니다. 검증 함수는 없습니다.

### 2단계: 업무용 프로파일 만들고 붙이기

**확인할 것:** 실패 3회 · 잠금 1분 · 수명 90일 · 재사용 5회 · 검증 함수 · 세션 2개 · 유휴 30분을 정합니다.

```sql
create profile app_prof limit failed_login_attempts 3 password_lock_time 1/1440 password_life_time 90 password_reuse_max 5 password_verify_function ora12c_verify_function sessions_per_user 2 idle_time 30;
alter user hanbit profile app_prof;
alter system set resource_limit=true;
```

```text
Profile created.


User altered.


System altered.
```

- `password_lock_time 1/1440`은 실습을 빨리 보기 위한 1분입니다. 운영에서는 보통 더 길게 잡습니다.
- `alter system set resource_limit=true;`는 `SESSIONS_PER_USER` · `IDLE_TIME` 같은 자원 항목을 강제하려고 실행했습니다(기본값이 이미 `TRUE`라면 바뀌는 것은 없습니다).

::: warning 파라미터 변경
`ALTER SYSTEM`은 인스턴스 전체에 영향을 줍니다. 바꾸기 전에 `show parameter resource_limit`로 현재 값을 기록해 두고, 되돌릴 때는 `alter system set resource_limit=원래값;`을 실행합니다. 파라미터 변경 방법은 [초기화 파라미터](../part2-instance/03-parameters)에서 다뤘습니다.
:::

### 3단계: 만든 프로파일 확인

**확인할 것:** 정하지 않은 항목은 `DEFAULT`로 표시됩니다.

아래 출력은 이 레슨을 쓰면서 2026-12-18에 같은 DB에서 추가로 조회한 결과입니다.

```sql
col limit for a24
select resource_name, resource_type, limit from dba_profiles where profile='APP_PROF' order by resource_type, resource_name;
```

```text
RESOURCE_NAME                    RESOURCE LIMIT
-------------------------------- -------- ------------------------
COMPOSITE_LIMIT                  KERNEL   DEFAULT
CONNECT_TIME                     KERNEL   DEFAULT
CPU_PER_CALL                     KERNEL   DEFAULT
CPU_PER_SESSION                  KERNEL   DEFAULT
IDLE_TIME                        KERNEL   30
LOGICAL_READS_PER_CALL           KERNEL   DEFAULT
LOGICAL_READS_PER_SESSION        KERNEL   DEFAULT
PRIVATE_SGA                      KERNEL   DEFAULT
SESSIONS_PER_USER                KERNEL   2
FAILED_LOGIN_ATTEMPTS            PASSWORD 3
INACTIVE_ACCOUNT_TIME            PASSWORD DEFAULT
PASSWORD_GRACE_TIME              PASSWORD DEFAULT
PASSWORD_LIFE_TIME               PASSWORD 90
PASSWORD_LOCK_TIME               PASSWORD .0006
PASSWORD_REUSE_MAX               PASSWORD 5
PASSWORD_REUSE_TIME              PASSWORD DEFAULT
PASSWORD_ROLLOVER_TIME           PASSWORD DEFAULT
PASSWORD_VERIFY_FUNCTION         PASSWORD ORA12C_VERIFY_FUNCTION

18 rows selected.
```

`PASSWORD_LOCK_TIME`의 `.0006`은 1/1440(약 0.000694)을 줄여 보여 준 값입니다. `DEFAULT`로 나온 항목은 `DEFAULT` 프로파일의 값을 따릅니다. 예를 들어 `PASSWORD_GRACE_TIME`은 7일입니다.

### 4단계: 검증 함수에 걸리는 암호

**확인할 것:** 너무 짧은 암호와 사용자 이름이 들어간 암호가 거부됩니다.

```sql
alter user hanbit identified by simple;
alter user hanbit identified by "Hanbit#2026c";
```

```text
alter user hanbit identified by simple
*
ERROR at line 1:
ORA-28003: The password chosen did not meet the required complexity rules set by your organization.
ORA-20000: password length less than 8 characters
Help: https://docs.oracle.com/error-help/db/ora-28003/


alter user hanbit identified by "Hanbit#2026c"
*
ERROR at line 1:
ORA-28003: The password chosen did not meet the required complexity rules set by your organization.
ORA-20000: password contains the user name
Help: https://docs.oracle.com/error-help/db/ora-28003/
```

- `simple`은 6자라서 "8자 미만"으로 거부되었습니다.
- `Hanbit#2026c`는 길이 · 문자 종류는 충분하지만 사용자 이름 `HANBIT`이 들어 있어 거부되었습니다(대소문자를 가리지 않고 검사합니다).
- **SYSDBA가 다른 사용자의 암호를 바꿀 때도** 검증 함수가 동작했습니다. 두 번 모두 실패했으므로 `HANBIT`의 암호는 01 레슨에서 정한 `Hanbit#2026b` 그대로입니다.

### 5단계: 로그인 3번 실패 → 자동 잠금

**확인할 것:** 3번 틀리면 4번째에는 암호와 관계없이 잠금 오류가 납니다.

컨테이너 안에서 틀린 암호(`bad`)로 3번 접속하고, 이어서 한 번 더 접속했습니다(출력은 `ORA-` 줄만 골라 실었습니다).

```bash
$ for i in 1 2 3; do echo exit | sqlplus -L "hanbit/bad@//localhost:1521/FREEPDB1" | grep ORA- ; done
$ echo exit | sqlplus -L "hanbit/Hanbit#2026c@//localhost:1521/FREEPDB1" | grep ORA-
```

```text
ORA-01017: invalid credential or not authorized; logon denied
ORA-01017: invalid credential or not authorized; logon denied
ORA-01017: invalid credential or not authorized; logon denied
ORA-28000: The account is locked; login denied.
```

4번째 접속에 쓴 `Hanbit#2026c`는 4단계에서 거부되어 실제 암호가 아니지만, 계정이 이미 잠겼기 때문에 암호를 검사하기 전에 `ORA-28000`이 나왔습니다. 올바른 암호를 넣었어도 같은 결과입니다.

```sql
select username, account_status, lock_date from dba_users where username='HANBIT';
alter user hanbit account unlock;
```

```text
USERNAME
--------------------------------------------------------------------------------------------------------------------------------
ACCOUNT_STATUS                   LOCK_DATE
-------------------------------- ------------------
HANBIT
LOCKED(TIMED)                    17-DEC-26


1 row selected.


User altered.
```

`LOCKED(TIMED)`는 `PASSWORD_LOCK_TIME`(여기서는 1분)이 지나면 자동으로 풀립니다. 기다리지 않고 바로 풀려면 `ACCOUNT UNLOCK`을 씁니다.

::: tip 잠금 원인 찾기
"계정이 자꾸 잠겨요"라는 요청은 대부분 **옛 암호를 가진 프로그램이 계속 접속을 시도**하는 경우입니다. 잠금만 풀면 곧 다시 잠깁니다. 05 레슨의 로그인 실패 감사 정책으로 어느 클라이언트(`USERHOST`, `OS_USERNAME`)에서 실패가 나는지 찾은 뒤 그쪽 설정을 고칩니다.
:::

### 6단계: 되돌리는 방법

**확인할 것:** 프로파일을 지우기 전에 누가 쓰는지 확인합니다(이 실습은 프로파일을 남겨 두었습니다).

```sql
select username from dba_users where profile='APP_PROF';
```

되돌리는 SQL(실행하지 않음):

```sql
alter user hanbit profile default;     -- 사용자를 DEFAULT 프로파일로
drop profile app_prof;                 -- 쓰는 사용자가 없을 때
drop profile app_prof cascade;         -- 쓰는 사용자를 모두 DEFAULT로 돌리고 삭제
```

`CASCADE` 없이 사용자가 남아 있는 프로파일을 지우면 오류가 납니다.

## 자주 하는 오해

- **많이 하는 생각:** "프로파일에서 `IDLE_TIME`을 정했으니 바로 적용된다."
  **실제로는:** 자원 항목은 `RESOURCE_LIMIT=TRUE`일 때만 강제됩니다. 암호 항목만 파라미터와 상관없이 적용됩니다.
- **많이 하는 생각:** "DBA가 `ALTER USER`로 바꾸는 암호는 검증 함수를 거치지 않는다."
  **실제로는:** 이 실습에서 SYSDBA가 바꾼 암호도 `ORA-28003`으로 거부되었습니다.
- **많이 하는 생각:** "`LOCKED(TIMED)`는 DBA가 풀어야만 풀린다."
  **실제로는:** `PASSWORD_LOCK_TIME`이 지나면 자동으로 풀립니다. `UNLIMITED`로 정했을 때만 DBA가 풀어야 합니다.
- **많이 하는 생각:** "보안을 위해 모든 계정에 90일 암호 만료를 거는 것이 좋다."
  **실제로는:** 애플리케이션이 쓰는 서비스 계정에 만료를 걸면 어느 날 갑자기 서비스가 멈춥니다. 서비스 계정은 별도 프로파일(수명 `UNLIMITED` 등)로 관리하고, 암호 교체 절차를 따로 둡니다.

## 직접 해 보기

### 문제 1. 시간 단위 바꾸기 ⭐

`PASSWORD_LOCK_TIME`을 30분, `PASSWORD_LIFE_TIME`을 60일로 바꾸는 SQL을 씁니다.

::: details 정답 보기
```sql
alter profile app_prof limit password_lock_time 30/1440 password_life_time 60;
```

시간 단위가 일이므로 30분은 `30/1440`(또는 `1/48`)입니다.
:::

### 문제 2. 사용자에게 적용된 값 찾기 ⭐

`HANBIT`에게 실제로 적용되는 `PASSWORD_GRACE_TIME` 값을 찾는 방법을 설명합니다.

::: details 정답 보기
1. `select profile from dba_users where username='HANBIT';` → `APP_PROF`
2. `select limit from dba_profiles where profile='APP_PROF' and resource_name='PASSWORD_GRACE_TIME';` → `DEFAULT`
3. `DEFAULT`이므로 `DEFAULT` 프로파일의 값을 봅니다 → 7일
:::

### 문제 3. 서비스 계정 프로파일 ⭐⭐

애플리케이션 접속 계정용 프로파일 `SVC_PROF`를 설계합니다. 암호는 만료되지 않고, 로그인 실패로 잠기지 않되, 동시 세션은 50개로 제한합니다. 장단점도 적습니다.

::: details 정답 보기
```sql
create profile svc_prof limit
  password_life_time unlimited
  failed_login_attempts unlimited
  sessions_per_user 50;
```

장점: 암호 만료나 잘못된 설정 하나로 서비스 전체가 멈추는 일을 막습니다. 단점: 무차별 대입 공격(암호 추측)에 잠금으로 대응할 수 없으므로, 접속 가능한 서버를 제한하고(리스너 · 방화벽) 로그인 실패 감사를 켜 두어야 합니다. 암호도 정기적으로 사람이 교체해야 합니다.
:::

### 문제 4. 오류 메시지 해석 ⭐⭐

사용자가 암호를 바꾸다가 `ORA-28003`과 `ORA-20000: password contains the user name`을 받았습니다. 무엇이 문제이고, DBA는 무엇을 안내해야 하나요?

::: details 정답 보기
프로파일의 암호 검증 함수가 "암호에 사용자 이름이 들어 있다"는 이유로 거부했습니다. 사용자 이름(대소문자 무관)이 들어가지 않는 암호로 다시 바꾸라고 안내합니다. 함수의 다른 규칙(최소 길이 등)도 함께 알려 주면 시행착오가 줄어듭니다.
:::

### 문제 5. 계정이 매일 아침 잠겨요 ⭐⭐⭐

`APP_PROF`를 쓰는 `HANBIT` 계정이 매일 아침 `LOCKED(TIMED)`가 됩니다. 원인을 찾고 조치하는 순서를 장애 대응 순서(현상 → 원인 가설 → 확인 → 조치 → 재발 방지)로 씁니다.

::: details 정답 보기
- **현상:** `DBA_USERS.ACCOUNT_STATUS='LOCKED(TIMED)'`, `LOCK_DATE`가 매일 아침.
- **원인 가설:** 옛 암호를 가진 배치 · 프로그램이 아침마다 접속을 시도해 실패 3회를 채움.
- **확인:** 로그인 실패 감사 정책(05 레슨)을 켜고 `UNIFIED_AUDIT_TRAIL`에서 `DBUSERNAME='HANBIT' and RETURN_CODE=1017`인 행의 `USERHOST` · `OS_USERNAME` · `CLIENT_PROGRAM_NAME`을 확인합니다.
- **조치:** 해당 프로그램의 접속 암호를 고친 뒤 `alter user hanbit account unlock;`
- **재발 방지:** 암호 변경 때 이 계정을 쓰는 프로그램 목록을 함께 관리하고, 서비스용이면 별도 프로파일로 분리합니다.
:::

## 확인 퀴즈

1. 프로파일을 지정하지 않고 만든 사용자에게는 어떤 프로파일이 붙나요?
2. 프로파일에서 `DEFAULT`로 표시된 항목의 값은 어디서 가져오나요?
3. `FAILED_LOGIN_ATTEMPTS 3`, `PASSWORD_LOCK_TIME 1/1440`의 뜻은 무엇인가요?
4. `SESSIONS_PER_USER`를 정했는데 제한되지 않습니다. 무엇을 확인해야 하나요?
5. 암호 검증 함수가 암호를 거부하면 어떤 오류 번호가 나오나요?

::: details 정답 보기
1. `DEFAULT` 프로파일입니다.
2. `DEFAULT` 프로파일의 같은 항목 값입니다.
3. 연속 3번 로그인에 실패하면 계정을 잠그고(`LOCKED(TIMED)`), 1분(1/1440일) 뒤에 자동으로 풉니다.
4. 초기화 파라미터 `RESOURCE_LIMIT`가 `TRUE`인지 확인합니다. 자원 항목은 이 값이 `TRUE`일 때만 강제됩니다.
5. `ORA-28003`이 나오고, 함께 함수가 정한 이유(`ORA-20000` 등)가 나옵니다.
:::

## 정리

- 프로파일은 암호 정책과 자원 제한의 묶음이고, 모든 사용자는 프로파일 하나를 가집니다(기본 `DEFAULT`).
- 암호 항목은 실패 횟수 · 잠금 시간 · 수명 · 유예 · 재사용 · 검증 함수 등이며 시간 단위는 일입니다.
- 자원 항목은 `RESOURCE_LIMIT=TRUE`일 때만 강제됩니다.
- `ORA12C_VERIFY_FUNCTION`은 짧은 암호, 사용자 이름이 든 암호를 `ORA-28003` + `ORA-20000`으로 거부합니다.
- 실패 횟수를 넘기면 `LOCKED(TIMED)`가 되고, 잠금 시간이 지나거나 `ACCOUNT UNLOCK`하면 풀립니다.
- 서비스 계정은 만료 · 잠금으로 서비스가 멈추지 않도록 별도 프로파일로 관리합니다.

## 다음 단계

로그인 실패의 원인을 찾으려면 "누가 어디서 접속을 시도했는지" 기록이 필요합니다. [감사: 누가 무엇을 했는지 남기기](./05-auditing)로 넘어갑니다.
