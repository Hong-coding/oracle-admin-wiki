---
title: '감사: 누가 무엇을 했는지 남기기'
---

# 감사: 누가 무엇을 했는지 남기기

<LessonMeta level="중급" :minutes="40" prev="프로파일로 로그인 실패 횟수와 암호 복잡도 정책을 적용했습니다." />

## 이번에 배울 것

- **감사**(auditing)가 무엇이고 왜 필요한지
- **통합 감사**(Unified Auditing)와 예전 **표준 감사**의 차이
- 감사 정책 만들기(`CREATE AUDIT POLICY`) → 켜기(`AUDIT POLICY`) → 조회 → 끄기(`NOAUDIT POLICY`) → 지우기
- 성공 · 실패만 골라 기록하기(`WHENEVER [NOT] SUCCESSFUL`)
- `UNIFIED_AUDIT_TRAIL`에서 기록 찾기
- 감사 기록이 쌓일 때의 정리(`DBMS_AUDIT_MGMT`) 개념

## 먼저 알아 둘 것

- [프로파일과 암호 정책](./04-profiles-password)에서 로그인을 3번 틀리면 계정이 잠기는 것을 봤습니다. 이 레슨에서는 그 실패 시도를 기록으로 남깁니다.
- 감사 정책을 관리하려면 `AUDIT_ADMIN` 롤(또는 `AUDIT SYSTEM` 권한)이, 감사 기록을 조회만 하려면 `AUDIT_VIEWER` 롤이 필요합니다. 이 레슨은 SYSDBA로 실행합니다.

## 비유로 이해하기

건물 출입구의 **CCTV와 출입 기록부**를 생각해 봅니다.

- 출입 카드(계정)와 출입 권한(권한 · 롤)은 "누가 들어올 수 있는지"를 정합니다.
- CCTV(감사)는 "누가 **실제로** 언제 들어와서 무엇을 했는지"를 남깁니다.
- 모든 복도를 24시간 녹화하면 저장 공간이 금방 찹니다. 그래서 **금고실 앞**과 **출입 실패**처럼 중요한 곳만 골라 찍습니다. 이 "어디를 찍을지" 규칙이 **감사 정책**입니다.
- 녹화 파일은 보관 기간이 지나면 정리합니다(감사 기록 정리).

사고가 난 **뒤에** CCTV를 설치하면 이미 늦습니다. 감사도 미리 켜 두어야 합니다.

## 개념 설명

### 통합 감사의 흐름

```mermaid
flowchart LR
  pol["CREATE AUDIT POLICY<br/>무엇을 기록할지 정의"] --> en["AUDIT POLICY<br/>켜기 · 대상 · 성공/실패"]
  en --> act["사용자 동작<br/>DELETE · 로그인 실패"]
  act --> rec["감사 레코드 기록<br/>AUDSYS 스키마"]
  rec --> view["UNIFIED_AUDIT_TRAIL<br/>조회"]
  rec --> mgmt["DBMS_AUDIT_MGMT<br/>오래된 기록 정리"]
```

감사 정책은 **정의**(`CREATE AUDIT POLICY`)와 **활성화**(`AUDIT POLICY`)가 나뉘어 있습니다. 정책을 켜면 해당 동작이 일어날 때 감사 레코드가 `AUDSYS` 스키마의 내부 테이블에 쓰이고, `UNIFIED_AUDIT_TRAIL` 뷰로 조회합니다. 기록이 쌓이면 `DBMS_AUDIT_MGMT`로 오래된 것을 지웁니다.

### 통합 감사와 표준 감사

| 구분 | 표준 감사(traditional) | 통합 감사(unified) |
|---|---|---|
| 설정 방법 | `AUDIT_TRAIL` 파라미터 + `AUDIT SELECT TABLE ...` 같은 개별 문 | `CREATE AUDIT POLICY` + `AUDIT POLICY` |
| 기록 위치 | `SYS.AUD$`(`DBA_AUDIT_TRAIL`), OS 파일 등 여러 곳 | `AUDSYS` 스키마 한 곳(`UNIFIED_AUDIT_TRAIL`) |
| 관리 단위 | 문장 · 객체별 옵션 | 이름 붙은 정책 |
| 26ai | 쓸 수 없는 것으로 알려져 있음(23ai에서 지원 중단) | 기본 · 유일한 방식 |
| 19c | 쓸 수 있음 | 쓸 수 있음(기본은 두 방식을 함께 쓰는 혼합 모드) |

`V$OPTION`의 `Unified Auditing` 값이 `TRUE`면 통합 감사만 쓰는 **순수 통합 감사 모드**, `FALSE`면 **혼합 모드**(mixed mode)입니다.

::: info 19c에서는
19c를 새로 설치하면 기본이 **혼합 모드**(통합 감사 정책과 표준 감사를 함께 쓸 수 있음)이고, 순수 통합 감사 모드로 바꾸려면 오라클 바이너리를 다시 링크해야 하는 것으로 알려져 있습니다. 표준 감사는 21c에서 사용 중단 예고(deprecated), 23ai에서 지원 중단(desupported)된 것으로 알려져 있습니다. 이 위키에서는 19c에서 실행해 보지 않았으므로, 운영 DB의 모드는 `select value from v$option where parameter='Unified Auditing';`로 직접 확인하고 공식 문서를 참고하세요.
:::

### 정책에 담을 수 있는 것

| 절 | 예 | 뜻 |
|---|---|---|
| `ACTIONS` (객체) | `actions delete on shop.orders` | 특정 객체에 대한 동작 |
| `ACTIONS` (일반) | `actions logon`, `actions create table` | 객체와 무관한 동작 |
| `PRIVILEGES` | `privileges select any table` | 특정 시스템 권한을 **써서** 한 동작 |
| `ROLES` | `roles dba` | 롤로 받은 권한을 써서 한 동작 |
| `WHEN` | `when 'sys_context(''userenv'',''session_user'') = ''HANBIT''' evaluate per session` | 조건에 맞을 때만 |

켤 때(`AUDIT POLICY`) 붙이는 옵션:

| 옵션 | 뜻 |
|---|---|
| (없음) | 모든 사용자, 성공 · 실패 모두 |
| `BY 사용자` / `EXCEPT 사용자` | 특정 사용자만 / 특정 사용자만 빼고 |
| `BY USERS WITH GRANTED ROLES 롤` | 특정 롤을 받은 사용자만 |
| `WHENEVER SUCCESSFUL` / `WHENEVER NOT SUCCESSFUL` | 성공만 / 실패만 |

## 실습

출력은 2026-12-17 실습 컨테이너(Oracle AI Database 26ai Free 23.26.4)에서 실행한 결과이며, 시각은 실행할 때마다 다릅니다. SQL은 SYSDBA로 접속해 `alter session set container=FREEPDB1;`을 먼저 실행한 뒤 실행했습니다. 암호는 **실습용 예시 암호**입니다.

### 1단계: 지금 켜져 있는 정책 확인

**확인할 것:** 이 PDB에서 이미 켜진 정책이 있는지 봅니다.

```sql
col policy_name for a28
select policy_name, enabled_option, entity_name from audit_unified_enabled_policies;
```

```text
no rows selected
```

이 실습 이미지의 `FREEPDB1`에는 켜진 감사 정책이 하나도 없었습니다. 오라클이 미리 만들어 둔 정책은 있지만 켜져 있지 않은 상태입니다. 2026-12-18에 추가로 조회한 결과는 다음과 같습니다.

```sql
select parameter, value from v$option where parameter='Unified Auditing';
select distinct policy_name from audit_unified_policies where policy_name like 'ORA%' order by 1;
```

```text
PARAMETER                                                        VALUE
---------------------------------------------------------------- ----------------------------------------------------------------
Unified Auditing                                                 TRUE

1 row selected.


POLICY_NAME
--------------------------------------------------------------------------------------------------------------------------------
ORA$DICTIONARY_SENS_COL_ACCESS
ORA$DICTIONARY_SNET_RPC_ACCESS
ORA_ACCOUNT_MGMT
ORA_ALL_TOPLEVEL_ACTIONS
ORA_CIS_RECOMMENDATIONS
ORA_DATABASE_PARAMETER
ORA_DV_DEFAULT_PROTECTION
ORA_DV_SCHEMA_CHANGES
ORA_LOGIN_LOGOUT
ORA_LOGON_FAILURES
ORA_LOGON_LOGOFF
ORA_OLS_SCHEMA_CHANGES
ORA_RAS_POLICY_MGMT
ORA_RAS_SESSION_MGMT
ORA_SECURECONFIG
ORA_STIG_RECOMMENDATIONS

16 rows selected.
```

- `Unified Auditing = TRUE`이므로 순수 통합 감사 모드입니다.
- `ORA_SECURECONFIG`(보안 관련 주요 동작), `ORA_LOGON_FAILURES`(로그인 실패) 등 미리 정의된 정책이 있습니다. 일반 설치에서는 이 중 일부(`ORA_SECURECONFIG`, `ORA_LOGON_FAILURES` 등)가 기본으로 켜져 있는 것으로 알려져 있지만, 이 실습 이미지에서는 꺼져 있었습니다. 운영 DB에서는 1단계 조회로 직접 확인합니다.

### 2단계: 정책 만들고 켜기

**확인할 것:** 업무 테이블 변경은 성공 · 실패 모두, 로그인은 실패만 기록합니다.

```sql
create audit policy shop_dml_pol actions delete on shop.orders, update on shop.customers;
audit policy shop_dml_pol;
create audit policy logon_fail_pol actions logon;
audit policy logon_fail_pol whenever not successful;
```

```text
Audit policy created.


Audit succeeded.


Audit policy created.


Audit succeeded.
```

### 3단계: 켜진 정책 확인

**확인할 것:** `SUCCESS` · `FAILURE` 열로 무엇을 기록하는지 봅니다.

```sql
select policy_name, enabled_option, entity_name, success, failure from audit_unified_enabled_policies where policy_name like '%_POL';
```

```text
POLICY_NAME                  ENABLED_OPTION
---------------------------- ---------------
ENTITY_NAME
--------------------------------------------------------------------------------------------------------------------------------
SUC FAI
--- ---
SHOP_DML_POL                 BY USER
ALL USERS
YES YES

LOGON_FAIL_POL               BY USER
ALL USERS
NO  YES


2 rows selected.
```

(열 너비가 넓어 SQL*Plus가 한 행을 세 줄로 접어 출력했습니다.) `SHOP_DML_POL`은 모든 사용자의 성공 · 실패를 기록하고, `LOGON_FAIL_POL`은 실패(`FAI=YES`)만 기록합니다.

### 4단계: 기록될 동작 일으키기

**확인할 것:** 로그인 실패 한 번, `SHOP.ORDERS` 삭제 한 번을 일으킵니다.

```bash
$ echo exit | sqlplus -L "hanbit/nope@//localhost:1521/FREEPDB1" | grep ORA-
```

```text
ORA-01017: invalid credential or not authorized; logon denied
```

이어서 `SHOP` 사용자(`Oaw_Lab_2026`)로 접속해 한 행을 지우고 바로 되돌립니다.

```sql
delete from orders where order_id=200000;
rollback;
```

```text
1 row deleted.


Rollback complete.
```

`ROLLBACK`으로 데이터는 원래대로 돌아갔지만, **DELETE 문을 실행했다는 감사 기록은 남습니다**. 감사 기록은 트랜잭션 롤백과 별개입니다.

### 5단계: 감사 기록 조회

**확인할 것:** 두 동작이 정책 이름과 함께 기록되었는지 봅니다.

먼저 예전 문서에 자주 나오는 "메모리에 있는 감사 기록을 디스크로 내리는" 프로시저를 실행해 봤습니다.

```sql
exec dbms_audit_mgmt.flush_unified_audit_trail
```

```text
BEGIN dbms_audit_mgmt.flush_unified_audit_trail; END;

                      *
ERROR at line 1:
ORA-06550: line 1, column 23:
PLS-00302: component 'FLUSH_UNIFIED_AUDIT_TRAIL' must be declared
ORA-06550: line 1, column 7:
PL/SQL: Statement ignored
Help: https://docs.oracle.com/error-help/db/ora-06550/
```

26ai에는 이 프로시저가 없었습니다. 23ai부터 감사 레코드를 메모리 큐에 모았다가 내리는 방식 대신 바로 테이블에 쓰는 구조로 바뀌면서 이 프로시저가 빠진 것으로 알려져 있습니다. 정확한 내용은 공식 문서에서 확인하세요. 아래처럼 flush 없이 바로 조회해도 기록이 보였습니다.

```sql
col dbusername for a8
col action_name for a8
col object_name for a10
col unified_audit_policies for a16
select to_char(event_timestamp,'HH24:MI:SS') t, dbusername, action_name, object_schema||'.'||object_name obj, return_code, unified_audit_policies from unified_audit_trail where unified_audit_policies like '%_POL%' order by event_timestamp;
```

```text
T        DBUSERNA ACTION_N
-------- -------- --------
OBJ
----------------------------------------------------------------------------------------------------------------------------------
RETURN_CODE UNIFIED_AUDIT_PO
----------- ----------------
23:19:50 HANBIT   LOGON
.
       1017 LOGON_FAIL_POL

23:19:50 SHOP     DELETE
SHOP.ORDERS
          0 SHOP_DML_POL


2 rows selected.
```

- 첫 행: `HANBIT`의 `LOGON` 시도가 `RETURN_CODE 1017`(= `ORA-01017`, 암호 틀림)로 기록되었습니다. 로그인에는 대상 객체가 없어 `OBJ`가 `.`으로 나왔습니다.
- 둘째 행: `SHOP`의 `DELETE`가 `RETURN_CODE 0`(성공)으로 기록되었습니다. 롤백했어도 기록은 남았습니다.
- `RETURN_CODE`가 0이 아니면 실패한 동작이고, 그 값이 ORA 오류 번호입니다.

실무에서 자주 보는 열은 다음과 같습니다.

| 열 | 뜻 |
|---|---|
| `EVENT_TIMESTAMP` | 동작 시각 |
| `DBUSERNAME` | DB 사용자 |
| `OS_USERNAME` · `USERHOST` · `CLIENT_PROGRAM_NAME` | 어느 PC · 프로그램에서 왔는지 |
| `ACTION_NAME` · `OBJECT_SCHEMA` · `OBJECT_NAME` | 무엇을 했는지 |
| `SQL_TEXT` | 실행한 SQL(정책에 따라 남음) |
| `RETURN_CODE` | 0이면 성공, 아니면 ORA 오류 번호 |
| `UNIFIED_AUDIT_POLICIES` | 어느 정책 때문에 기록되었는지 |

### 6단계: 정책 끄고 지우기

**확인할 것:** 끄기(`NOAUDIT`)와 지우기(`DROP`)는 별개입니다.

```sql
noaudit policy shop_dml_pol;
noaudit policy logon_fail_pol;
drop audit policy shop_dml_pol;
drop audit policy logon_fail_pol;
```

```text
Noaudit succeeded.


Noaudit succeeded.


Audit Policy dropped.


Audit Policy dropped.
```

켜져 있는 정책은 먼저 `NOAUDIT`으로 꺼야 지울 수 있습니다. 정책을 지워도 **이미 남은 감사 기록은 지워지지 않습니다.**

::: warning 감사 정책을 끄기 전에
감사를 끄면 그 사이의 동작은 기록되지 않고, 나중에 되돌릴 방법이 없습니다. 운영 DB에서 끄기 전에는 보안 담당자의 승인을 받고, 끈 시각과 사유를 기록해 둡니다. 다시 켤 때는 같은 `AUDIT POLICY` 문(옵션 포함)을 실행하므로, 끄기 전에 `AUDIT_UNIFIED_ENABLED_POLICIES` 조회 결과를 저장해 둡니다. 감사 정책을 바꾸는 동작 자체도 통합 감사에서는 항상 기록되는 것으로 알려져 있습니다.
:::

### 감사 기록 정리: DBMS_AUDIT_MGMT

감사 기록은 `SYSAUX` 테이블스페이스에 계속 쌓입니다(이 실습 DB에서 `DBA_AUDIT_MGMT_CONFIG_PARAMS`의 `DB AUDIT TABLESPACE`가 `UNIFIED AUDIT TRAIL`에 대해 `SYSAUX`로 나왔습니다. 2026-12-18 조회). 정리하지 않으면 `SYSAUX`가 가득 차는 장애로 이어질 수 있습니다. 정리는 `DBMS_AUDIT_MGMT` 패키지로 합니다. 이 위키에서는 실행해 보지 않았으므로 흐름만 적습니다.

```mermaid
flowchart LR
  a1["보관 기준 시각 설정<br/>SET_LAST_ARCHIVE_TIMESTAMP"] --> a2["기준 이전 기록 삭제<br/>CLEAN_AUDIT_TRAIL"]
  a2 --> a3["정기 실행<br/>CREATE_PURGE_JOB"]
```

1. 감사 기록을 외부(보관용 DB, 로그 시스템 등)로 옮긴 뒤 "여기까지는 보관했다"는 시각을 `SET_LAST_ARCHIVE_TIMESTAMP`로 정합니다.
2. `CLEAN_AUDIT_TRAIL`로 그 시각 이전 기록을 지웁니다.
3. `CREATE_PURGE_JOB`으로 정기 작업을 만들어 자동화합니다.

정확한 인자와 버전별 차이는 공식 문서에서 확인하고, 보관 기간은 회사 보안 규정과 담당 부서에 확인합니다. 감사 기록이 차지하는 공간은 [공간 사용률 점검과 부족 대응](../part3-storage/03-space-monitoring)의 방법으로 `SYSAUX` 사용률을 보며 함께 점검합니다.

::: danger 감사 기록 삭제
감사 기록 삭제는 되돌릴 수 없고, 감사 기록은 사고 조사와 규정 준수의 증거입니다. 보관 정책을 담당 부서와 정한 뒤, 보관(백업 · 외부 저장)이 끝난 기록만 지웁니다.
:::

## 자주 하는 오해

- **많이 하는 생각:** "`CREATE AUDIT POLICY`를 했으니 이제 기록된다."
  **실제로는:** 정책은 정의일 뿐이고, `AUDIT POLICY`로 켜야 기록됩니다. `AUDIT_UNIFIED_ENABLED_POLICIES`에 나와야 켜진 것입니다.
- **많이 하는 생각:** "롤백한 DELETE는 감사 기록에도 남지 않는다."
  **실제로는:** 이 실습처럼 롤백해도 감사 기록은 남습니다. 감사는 "실행했다"는 사실을 기록합니다.
- **많이 하는 생각:** "감사를 많이 켤수록 안전하다."
  **실제로는:** 모든 SELECT를 기록하면 성능이 떨어지고 `SYSAUX`가 빠르게 찹니다. 중요한 객체 · 동작 · 실패만 골라 기록하고 정리 작업을 함께 둡니다.
- **많이 하는 생각:** "26ai에서도 `dbms_audit_mgmt.flush_unified_audit_trail`을 먼저 실행해야 기록이 보인다."
  **실제로는:** 이 실습 DB에는 그 프로시저가 없었고(`PLS-00302`), flush 없이 바로 조회되었습니다.

## 직접 해 보기

### 문제 1. 켜진 정책 확인 ⭐

지금 이 PDB에서 켜진 감사 정책과, 각 정책이 성공 · 실패 중 무엇을 기록하는지 확인하는 SQL을 씁니다.

::: details 정답 보기
```sql
select policy_name, enabled_option, entity_name, success, failure
  from audit_unified_enabled_policies;
```
:::

### 문제 2. 실패한 접속만 찾기 ⭐

어제부터 오늘까지 로그인에 실패한 기록을 사용자 · 접속 PC별로 세는 SQL을 씁니다(로그인 실패 정책이 켜져 있다고 가정).

::: details 정답 보기
```sql
select dbusername, userhost, count(*)
  from unified_audit_trail
 where action_name = 'LOGON'
   and return_code <> 0
   and event_timestamp >= trunc(systimestamp) - 1
 group by dbusername, userhost
 order by 3 desc;
```
:::

### 문제 3. 권한 사용 감사 ⭐⭐

누군가 `SELECT ANY TABLE`이나 `DROP ANY TABLE` 권한을 **써서** 한 동작을 모두 기록하는 정책을 만들고 켭니다. 되돌리는 SQL도 씁니다.

::: details 정답 보기
```sql
create audit policy any_priv_pol privileges select any table, drop any table;
audit policy any_priv_pol;
-- 되돌리기
noaudit policy any_priv_pol;
drop audit policy any_priv_pol;
```

자기 테이블을 조회하는 것처럼 `ANY` 권한 없이도 되는 동작은 기록되지 않습니다.
:::

### 문제 4. 특정 사용자 제외 ⭐⭐

`SHOP_DML_POL`을 켜되, 배치 계정 `BATCH_USER`의 동작은 기록하지 않으려면 어떻게 하나요? 이때의 위험은?

::: details 정답 보기
```sql
audit policy shop_dml_pol except batch_user;
```

배치 계정의 동작이 전혀 남지 않으므로, 배치 계정 암호가 유출되어 다른 사람이 쓰면 추적할 수 없습니다. 제외하기보다 `WHEN` 조건(예: 특정 프로그램 이름이 아닐 때만)으로 범위를 좁히는 방법도 검토합니다.
:::

### 문제 5. 누가 주문을 지웠나 ⭐⭐⭐

"어제 `SHOP.ORDERS`의 주문 몇 건이 사라졌다"는 신고를 받았습니다. 감사 정책이 켜져 있었을 때와 꺼져 있었을 때 각각 무엇을 할 수 있는지 설명합니다.

::: details 정답 보기
- **켜져 있었을 때:** `unified_audit_trail`에서 `object_name='ORDERS' and action_name='DELETE'`인 기록의 시각 · 사용자 · 접속 PC · `SQL_TEXT`를 조회해 누가 지웠는지 찾습니다.
- **꺼져 있었을 때:** 누가 지웠는지는 알 수 없습니다. 데이터 자체는 UNDO가 남아 있으면 플래시백 쿼리로, 아니면 백업으로 되살리는 방법을 검토합니다([플래시백](../part7-backup/06-flashback)).
- 재발 방지로 중요 테이블의 `DELETE` · `UPDATE` 감사 정책을 켜 둡니다.
:::

## 확인 퀴즈

1. 감사 정책을 만든 뒤 실제로 기록이 시작되게 하려면 어떤 문을 실행해야 하나요?
2. `AUDIT POLICY logon_fail_pol WHENEVER NOT SUCCESSFUL;`은 무엇을 기록하나요?
3. `UNIFIED_AUDIT_TRAIL`의 `RETURN_CODE`가 1017이면 무슨 뜻인가요?
4. 19c의 기본 감사 모드와 26ai의 감사 방식은 어떻게 다른가요?
5. 감사 기록을 정리하지 않으면 어떤 문제가 생길 수 있나요?

::: details 정답 보기
1. `AUDIT POLICY 정책이름;`입니다. `CREATE AUDIT POLICY`는 정의만 합니다.
2. 로그인 동작 중 **실패한 것만** 기록합니다.
3. `ORA-01017`(잘못된 사용자 이름 · 암호)로 실패한 동작입니다.
4. 19c는 표준 감사와 통합 감사를 함께 쓰는 혼합 모드가 기본이고, 26ai는 통합 감사만 씁니다(표준 감사는 23ai에서 지원 중단된 것으로 알려져 있음).
5. 감사 기록이 저장되는 테이블스페이스(기본 `SYSAUX`)가 가득 차서 장애가 날 수 있습니다.
:::

## 정리

- 감사는 누가 언제 무엇을 했는지 기록하며, 사고가 나기 전에 켜 두어야 합니다.
- 통합 감사는 `CREATE AUDIT POLICY`로 정의하고 `AUDIT POLICY`로 켜며, `NOAUDIT`으로 끄고 `DROP AUDIT POLICY`로 지웁니다.
- `WHENEVER [NOT] SUCCESSFUL`과 `BY` · `EXCEPT`로 기록 범위를 좁힙니다.
- 기록은 `UNIFIED_AUDIT_TRAIL`에서 보고, `RETURN_CODE`가 0이 아니면 실패한 동작입니다. 롤백한 동작도 기록됩니다.
- 26ai에는 `FLUSH_UNIFIED_AUDIT_TRAIL`이 없었고 기록이 바로 조회되었습니다.
- 감사 기록은 `DBMS_AUDIT_MGMT`로 보관 후 정기적으로 정리합니다.

## 다음 단계

Part 4를 마쳤습니다. 이제 계정이 다루는 **객체**로 넘어가, 제약 조건 · 인덱스 상태를 관리하고 잠금과 읽기 일관성을 배웁니다. [Part 5. 객체와 동시성 관리](../part5-objects/)로 넘어갑니다.
