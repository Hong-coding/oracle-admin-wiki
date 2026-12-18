---
title: 패치와 업그레이드
---

# 패치와 업그레이드

<LessonMeta level="고급" :minutes="35" prev="DBMS_SCHEDULER로 잡을 만들고 실행 이력과 실패 원인을 확인하는 방법을 배웠습니다." />

## 이번에 배울 것

- 패치와 업그레이드의 차이, 릴리스와 지원 기간의 관계
- RU(Release Update)와 원오프(one-off, interim) 패치
- 패치가 **바이너리(Oracle Home)** 와 **DB 딕셔너리** 두 곳에 적용되는 이유: `opatch apply`와 `datapatch`
- `opatch version` · `opatch lspatches` · `DBA_REGISTRY_SQLPATCH` · `DBA_REGISTRY`로 현재 상태 확인하기
- 19c RU 적용 절차와 되돌리기(예시)
- 업그레이드 경로와 AutoUpgrade 개념(예시)

## 먼저 알아 둘 것

- **Oracle Home**은 오라클 소프트웨어(실행 파일 · 라이브러리)가 설치된 디렉터리입니다. 실습 컨테이너에서는 `/opt/oracle/product/26ai/dbhomeFree`입니다([실습 환경 만들기](../part0-start/02-lab-setup)).
- **데이터 딕셔너리**는 DB 안에 저장된 객체 정의와 PL/SQL 패키지입니다([데이터 딕셔너리와 동적 성능 뷰](../part0-start/04-dictionary-views)).
- 패치 전에는 반드시 백업합니다. RMAN 백업은 [RMAN 백업 시작하기](../part7-backup/02-rman-backup)에서, 되돌릴 지점을 만드는 보장 복원 지점은 [플래시백](../part7-backup/06-flashback)에서 배웠습니다.

## 비유로 이해하기

스마트폰을 생각해 봅니다.

- **보안 업데이트**(매달 · 분기마다 오는 작은 업데이트)는 **패치**입니다. 같은 버전 안에서 버그와 취약점을 고칩니다. 오라클의 RU가 여기에 해당합니다.
- **새 운영체제 버전**(예: 버전 15 → 16)은 **업그레이드**입니다. 기능이 바뀌고, 앱이 잘 도는지 미리 확인해야 합니다.
- 업데이트는 **폰 본체(Oracle Home)** 에만 깔면 끝나는 게 아니라, **저장된 데이터와 앱 설정(DB 딕셔너리)** 도 새 버전에 맞게 바꿔야 할 때가 있습니다. 오라클은 이 두 번째 단계를 `datapatch`가 합니다.

## 개념 설명

### 패치는 두 단계로 적용된다

```mermaid
flowchart LR
  ru["RU 패치 파일"] --> op["1 opatch apply<br/>Oracle Home의 바이너리 교체"]
  op --> st["DB · 리스너 재기동"]
  st --> dp["2 datapatch<br/>딕셔너리의 SQL · PL/SQL 갱신"]
  dp --> reg["DBA_REGISTRY_SQLPATCH에 기록"]
  op --> inv["opatch lspatches에 기록"]
```

RU 같은 패치는 실행 파일만 바꾸는 부분(바이너리)과 DB 안의 패키지 · 뷰를 고치는 부분(SQL)이 함께 들어 있습니다. `opatch apply`는 Oracle Home의 파일을 바꾸고 그 기록을 **Oracle Home 인벤토리**에 남기며, `datapatch`는 열려 있는 DB(멀티테넌트면 CDB와 모든 PDB)에 SQL 부분을 적용하고 그 기록을 **`DBA_REGISTRY_SQLPATCH`** 에 남깁니다. 둘 중 하나만 하면 바이너리와 딕셔너리의 버전이 어긋난 상태가 됩니다.

### 패치의 종류

| 종류 | 내용 | 주기 |
|---|---|---|
| RU(Release Update) | 보안 · 버그 수정을 모은 정기 묶음. 운영 DB에 적용하는 기본 단위 | 분기마다(1 · 4 · 7 · 10월)로 알려져 있음 |
| 원오프(one-off, interim) 패치 | 특정 버그 하나를 고치는 개별 패치. RU 위에 얹음 | 필요할 때 |
| OJVM 패치 | DB 안의 Java 가상 머신용 패치 | RU와 함께 나오는 경우가 많음 |

이 밖의 패치 종류와 정확한 일정은 버전마다 다르므로 My Oracle Support(MOS, 오라클 고객 지원 사이트)의 패치 안내 문서에서 확인합니다. 패치를 받으려면 유효한 지원 계약이 필요합니다.

### 릴리스와 지원 기간

오라클은 몇 년에 한 번 **장기 지원 릴리스**(Long Term Release)를 내고, 그 사이의 릴리스는 지원 기간이 짧습니다.

| 릴리스 | 성격 | 지원 일정(확인 필요) |
|---|---|---|
| 19c | 현업에서 가장 많이 쓰는 장기 지원 릴리스 | Premier Support 2029-12-31, Extended Support 2032-12-31로 **연장되었다는 보도**가 있습니다. 반드시 MOS 문서 742060.1과 Oracle Lifetime Support Policy 문서에서 확인합니다. |
| 23ai → 26ai | 23ai의 새 이름이 26ai입니다. 장기 지원 릴리스로 알려져 있습니다. | 공식 문서에서 확인합니다. |

지원 일정은 바뀔 수 있으므로 이 표를 근거로 계획을 세우지 말고 공식 문서를 기준으로 합니다.

## 실습

실습 컨테이너에서 **조회만** 합니다. OS 명령은 컨테이너 안의 oracle 사용자로 실행합니다.

### 1단계. OPatch 버전과 설치된 패치 확인

확인할 것: OPatch 도구의 버전과 Oracle Home에 적용된 원오프 · RU 패치 목록.

```bash
$ $ORACLE_HOME/OPatch/opatch version
$ $ORACLE_HOME/OPatch/opatch lspatches
```

```text
OPatch Version: 12.2.0.1.52

OPatch succeeded.
There are no Interim patches installed in this Oracle Home "/opt/oracle/product/26ai/dbhomeFree".

OPatch succeeded.
```

- **OPatch**는 Oracle Home에 패치를 적용 · 제거 · 조회하는 도구입니다. 버전 번호(`12.2.0.1.x`)는 DB 버전과 별개이며, RU마다 "OPatch 최소 버전"이 정해져 있어 패치 전에 OPatch부터 최신으로 바꾸는 경우가 많습니다.
- `lspatches` 결과는 **"설치된 개별(Interim) 패치가 없다"** 입니다.

### 2단계. DB 쪽 패치 이력 확인

확인할 것: `datapatch`로 적용된 SQL 패치 이력과 구성 요소 버전.

```sql
col action for a10
col description for a60
select patch_id, action, status, to_char(action_time,'YYYY-MM-DD') dt, description
  from dba_registry_sqlpatch;
col comp_id for a10
select comp_id, version_full, status from dba_registry;
```

```text
no rows selected


COMP_ID    VERSION_FULL                   STATUS
---------- ------------------------------ -----------
CATALOG    23.26.4.0.0                    VALID
CATPROC    23.26.4.0.0                    VALID
RAC        23.26.4.0.0                    OPTION OFF
JAVAVM     23.26.4.0.0                    VALID
XML        23.26.4.0.0                    VALID
CATJAVA    23.26.4.0.0                    VALID
APS        23.26.4.0.0                    VALID
XDB        23.26.4.0.0                    VALID
OWM        23.26.4.0.0                    VALID
CONTEXT    23.26.4.0.0                    VALID
XOQ        23.26.4.0.0                    VALID
SDO        23.26.4.0.0                    VALID
OLS        23.26.4.0.0                    VALID
DV         23.26.4.0.0                    VALID

14 rows selected.
```

- `DBA_REGISTRY_SQLPATCH`가 **비어 있습니다.** 이 DB에는 `datapatch`로 적용된 패치가 없다는 뜻입니다.
- `DBA_REGISTRY`의 구성 요소는 모두 `23.26.4.0.0`이고 `VALID`입니다(RAC는 단일 인스턴스라 `OPTION OFF`). 업그레이드 · 패치 뒤에는 이 목록이 모두 `VALID`인지 꼭 확인합니다. `INVALID`가 있으면 무효 객체를 다시 컴파일(`utlrp.sql`)하고 원인을 찾습니다.

1 · 2단계 결과는 Oracle Database Free의 안내와 맞습니다. 오라클의 Free FAQ는 **Free 에디션에는 RU 같은 개별 패치가 제공되지 않고, 고쳐진 내용은 새 버전(새 설치 이미지)으로 나온다**고 안내합니다. 그래서 실습 컨테이너에서는 패치를 적용해 볼 수 없고, 새 버전을 쓰려면 새 이미지로 컨테이너를 다시 만듭니다. 최신 안내는 Free FAQ에서 확인합니다.

::: info 버전 번호 23.26.4
`23.26.4.0.0`은 이 실습 이미지의 전체 버전 번호입니다. 23ai의 새 이름이 26ai이므로 앞자리는 23으로 유지되는 것으로 보입니다. 각 자리의 정확한 뜻(릴리스 · 업데이트 번호 체계)은 공식 문서에서 확인합니다.
:::

### 3단계. 19c RU 적용 절차(예시)

아래는 19c 단일 인스턴스에 RU를 적용하는 일반적인 흐름입니다. **예시(실행하지 않음)** 이며, 실제로는 RU와 함께 배포되는 README의 절차를 그대로 따릅니다. 패치 번호 `NNNNNNNN`과 경로는 예시 값입니다.

```bash
# 0) 준비: 백업 · 현재 상태 기록
$ rman target / <<< "backup database plus archivelog;"
$ $ORACLE_HOME/OPatch/opatch lspatches > /tmp/before_patch.txt

# 1) OPatch를 README가 요구하는 버전 이상으로 교체(압축 해제)
$ $ORACLE_HOME/OPatch/opatch version

# 2) 충돌 사전 점검
$ cd /stage/NNNNNNNN
$ $ORACLE_HOME/OPatch/opatch prereq CheckConflictAgainstOHWithDetail -ph ./

# 3) 이 Oracle Home을 쓰는 DB와 리스너를 모두 내림
$ sqlplus / as sysdba <<< "shutdown immediate"
$ lsnrctl stop

# 4) 바이너리 패치
$ $ORACLE_HOME/OPatch/opatch apply

# 5) DB · 리스너를 올리고 모든 PDB를 엶
$ lsnrctl start
$ sqlplus / as sysdba <<< "startup
alter pluggable database all open;"

# 6) SQL 패치(CDB · PDB 모두)
$ $ORACLE_HOME/OPatch/datapatch -verbose

# 7) 확인
$ $ORACLE_HOME/OPatch/opatch lspatches
$ sqlplus / as sysdba <<< "select patch_id, action, status from dba_registry_sqlpatch;
@?/rdbms/admin/utlrp.sql"
```

::: danger 운영 DB 패치 전 확인 목록
- **범위 확인**: 같은 Oracle Home을 쓰는 DB가 몇 개인지(`/etc/oratab`), 모두 내려야 합니다.
- **백업**: 전체 RMAN 백업과 Oracle Home 디렉터리 백업(tar). 가능하면 보장 복원 지점도 만듭니다.
- **실행**: 업무 중단 시간을 공지하고, 개발 · 검증 서버에서 먼저 같은 절차로 해 봅니다.
- **확인**: `opatch lspatches`, `DBA_REGISTRY_SQLPATCH`의 `STATUS=SUCCESS`, `DBA_REGISTRY` 전체 `VALID`, 무효 객체 수, 경고 로그.
- **되돌리기**: `opatch rollback -id NNNNNNNN`으로 바이너리를 되돌리고, DB를 올린 뒤 `datapatch -verbose`를 다시 실행해 SQL 부분도 되돌립니다. 정확한 순서는 README의 Rollback 절을 따릅니다.
:::

운영에서는 기존 Oracle Home을 그대로 두고 **새 Oracle Home에 패치를 적용한 뒤 DB만 옮겨 오는 방식**(out-of-place patching)도 많이 씁니다. 중단 시간이 짧고, 문제가 생기면 옛 Home으로 바로 돌아갈 수 있습니다.

### 4단계. 업그레이드와 AutoUpgrade(예시)

업그레이드는 DB를 새 릴리스(예: 19c → 26ai)로 옮기는 일입니다. 패치보다 범위가 커서 애플리케이션 호환성 검증이 필요합니다.

| 항목 | 내용 |
|---|---|
| 경로 | 19c에서 26ai로는 직접 업그레이드할 수 있는 것으로 알려져 있습니다. 더 오래된 버전은 중간 버전을 거쳐야 할 수 있습니다. 지원 경로는 Upgrade Guide에서 확인합니다. |
| 비CDB | 21c부터 비CDB(멀티테넌트가 아닌 구조)는 지원되지 않으므로, 19c 비CDB는 업그레이드하면서 PDB로 바꿔야 합니다. |
| 도구 | **AutoUpgrade**(`autoupgrade.jar`): 사전 점검 · 자동 수정 · 업그레이드 · 사후 작업을 설정 파일 하나로 수행하는 오라클 권장 도구 |
| 다른 방법 | Data Pump로 새 DB에 옮기기, 새 버전 CDB에 PDB를 언플러그 · 플러그 |

AutoUpgrade의 일반적인 흐름은 다음과 같습니다. **예시(실행하지 않음)** 이며 경로 · SID는 예시 값입니다.

```text
# 설정 파일 예: /home/oracle/upg.cfg
global.autoupg_log_dir=/home/oracle/upg_logs
upg1.source_home=/u01/app/oracle/product/19.0.0/dbhome_1
upg1.target_home=/u01/app/oracle/product/26ai/dbhome_1
upg1.sid=ORCL
```

```bash
$ java -jar autoupgrade.jar -config /home/oracle/upg.cfg -mode analyze   # 사전 점검 보고서
$ java -jar autoupgrade.jar -config /home/oracle/upg.cfg -mode fixups    # 고칠 수 있는 것 자동 수정
$ java -jar autoupgrade.jar -config /home/oracle/upg.cfg -mode deploy    # 실제 업그레이드
```

`analyze` 모드는 DB를 바꾸지 않고 보고서만 만들므로, 업그레이드 계획을 세울 때 가장 먼저 돌려 봅니다. 업그레이드 전에는 보장 복원 지점을 만들어 두면 실패했을 때 플래시백으로 되돌릴 수 있습니다(AutoUpgrade가 자동으로 만드는 설정도 있습니다).

::: info 19c에서는
19c는 패치 적용 대상이 되는 버전이라 `DBA_REGISTRY_SQLPATCH`에 RU 적용 이력(`PATCH_ID`, `ACTION=APPLY`, `STATUS=SUCCESS`, `DESCRIPTION=Database Release Update : 19.xx...`)이 여러 줄 쌓여 있는 것이 정상입니다. 실습 컨테이너처럼 비어 있다면 설치 이후 한 번도 RU를 적용하지 않았다는 뜻이므로 점검 대상입니다.
:::

## 자주 하는 오해

- **많이 하는 생각:** "`opatch apply`가 성공하면 패치가 끝난 것이다."
  **실제로는:** SQL 부분은 `datapatch`를 실행해야 DB에 적용됩니다. `DBA_REGISTRY_SQLPATCH`에 `SUCCESS`가 보여야 끝입니다.
- **많이 하는 생각:** "Free 에디션도 RU를 받아 적용하면 된다."
  **실제로는:** Free FAQ에 따르면 Free에는 개별 패치가 제공되지 않고, 새 버전 이미지로 바꿉니다. 실습 출력에서도 패치 이력이 비어 있었습니다.
- **많이 하는 생각:** "패치는 버그를 고치는 것이라 위험하지 않다."
  **실제로는:** 패치도 동작을 바꿀 수 있고, 적용 중에는 DB를 내려야 합니다. 검증 서버에서 먼저 하고, 백업과 되돌리는 방법을 준비합니다.
- **많이 하는 생각:** "업그레이드는 새 버전을 설치하고 DB를 열면 끝난다."
  **실제로는:** 딕셔너리 업그레이드, 비CDB → PDB 전환, 파라미터 · 기능 변경 점검, 애플리케이션 검증이 필요합니다. AutoUpgrade의 `analyze` 보고서로 할 일을 먼저 파악합니다.

## 직접 해 보기

### 문제 1. 현재 버전 한 줄로 보기 ⭐

인스턴스의 전체 버전 번호를 조회하세요.

::: details 정답 보기
```sql
select instance_name, version_full from v$instance;
select banner_full from v$version;
```
실습 컨테이너라면 `23.26.4.0.0`이 나올 것입니다. `VERSION_FULL`은 18c부터 생긴 열로, 적용된 RU까지 반영된 번호를 보여 줍니다.
:::

### 문제 2. 무효 객체 확인 ⭐

패치 뒤 점검처럼, 오라클 기본 계정을 제외한 무효 객체 수를 소유자별로 세세요.

::: details 정답 보기
```sql
select owner, object_type, count(*)
  from dba_objects
 where status = 'INVALID' and oracle_maintained = 'N'
 group by owner, object_type;
```
`ORACLE_MAINTAINED='N'`으로 오라클이 관리하는 계정을 뺍니다. 패치 전 결과를 저장해 두고 패치 뒤와 비교하면, 패치로 새로 생긴 무효 객체만 찾을 수 있습니다. 다시 컴파일은 `@?/rdbms/admin/utlrp.sql`로 합니다.
:::

### 문제 3. 패치 작업 계획서 쓰기 ⭐⭐

19c 운영 DB에 분기 RU를 적용하는 작업 계획서의 목차를 "사전 · 작업 · 사후 · 되돌리기"로 나눠 쓰세요.

::: details 정답 보기
- **사전**: 대상 Home · DB 목록, README 확인(OPatch 최소 버전 · 알려진 문제), 검증 서버 선적용 결과, 충돌 점검(`opatch prereq`), 전체 백업 · Home 백업, 무효 객체 · `DBA_REGISTRY` 기준값 저장, 중단 공지.
- **작업**: DB · 리스너 종료 → `opatch apply` → 기동 · 모든 PDB 열기 → `datapatch -verbose`.
- **사후**: `opatch lspatches`, `DBA_REGISTRY_SQLPATCH` SUCCESS, `DBA_REGISTRY` VALID, 무효 객체 비교 · `utlrp.sql`, 경고 로그, 업무 확인, 작업 결과 공유.
- **되돌리기**: 실패 판단 기준(시간 · 오류), `opatch rollback` → 기동 → `datapatch`, 최악의 경우 백업에서 복원.
:::

### 문제 4. 지원 일정 확인하기 ⭐⭐

회사에서 "19c 지원이 언제 끝나니 업그레이드 계획을 세워 달라"는 요청을 받았습니다. 어디서 무엇을 확인해야 할까요?

::: details 정답 보기
- My Oracle Support의 **문서 742060.1**(릴리스별 지원 일정)과 오라클 웹사이트의 **Lifetime Support Policy** 문서에서 19c의 Premier · Extended Support 종료일을 확인합니다. 보도된 날짜(2029-12-31 · 2032-12-31)는 공식 문서와 대조한 뒤에만 씁니다.
- Extended Support는 별도 비용이 드는 경우가 많으므로 계약 담당 부서에 확인합니다.
- 업그레이드 대상 릴리스(26ai)의 지원 경로와 애플리케이션 · 미들웨어 지원 여부를 함께 확인합니다.
:::

## 확인 퀴즈

1. RU 패치는 어떤 두 단계로 적용되나요? 각각의 기록은 어디서 확인하나요?
2. 실습 컨테이너의 `opatch lspatches`와 `DBA_REGISTRY_SQLPATCH` 결과는 어땠고, 그 이유는 무엇인가요?
3. 패치 뒤 `DBA_REGISTRY`에서 무엇을 확인하나요?
4. 19c 비CDB를 26ai로 업그레이드할 때 함께 해야 하는 구조 변경은 무엇인가요?
5. AutoUpgrade의 `analyze` 모드는 무엇을 하나요?

::: details 정답 보기
1. `opatch apply`(Oracle Home 바이너리, `opatch lspatches`로 확인)와 `datapatch`(DB 딕셔너리, `DBA_REGISTRY_SQLPATCH`로 확인)입니다.
2. 둘 다 비어 있었습니다(`There are no Interim patches installed`, `no rows selected`). Free 에디션에는 개별 패치가 제공되지 않고 새 버전 이미지로 바뀌기 때문입니다.
3. 모든 구성 요소의 `STATUS`가 `VALID`인지와 `VERSION_FULL`이 기대한 버전인지 확인합니다.
4. 21c부터 비CDB가 지원되지 않으므로 PDB로 바꿔야 합니다.
5. DB를 바꾸지 않고 업그레이드 사전 점검 보고서를 만듭니다.
:::

## 정리

- 패치는 같은 릴리스 안의 수정(RU · 원오프), 업그레이드는 새 릴리스로의 이동입니다.
- RU는 `opatch apply`(바이너리)와 `datapatch`(딕셔너리) 두 단계로 적용하고, `opatch lspatches`와 `DBA_REGISTRY_SQLPATCH`로 각각 확인합니다.
- 실습 컨테이너(Free)는 패치 이력이 비어 있으며, Free에는 개별 패치가 제공되지 않습니다.
- 패치 · 업그레이드는 백업 → 검증 서버 선적용 → 작업 → 확인 → 되돌리기 준비 순서로 합니다.
- 지원 일정은 보도가 아니라 MOS 742060.1과 Lifetime Support Policy로 확인합니다.

## 다음 단계

Part 8을 마쳤습니다. 이제 배운 것을 묶어 매일 하는 점검부터 장애 대응, 종합 실습과 모의시험까지 해 봅니다. [Part 9. 실전과 수료 점검](../part9-completion/)의 [일일 점검표와 점검 스크립트](../part9-completion/01-daily-check)로 넘어갑니다.
