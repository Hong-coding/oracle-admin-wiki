---
title: '멀티테넌트: CDB와 PDB'
---

# 멀티테넌트: CDB와 PDB

<LessonMeta level="초급" :minutes="40" prev="SELECT · UPDATE · COMMIT이 메모리와 파일 사이에서 처리되는 과정을 숫자로 확인했습니다." />

## 이번에 배울 것

- 멀티테넌트 구조: CDB(Container Database) 하나에 PDB(Pluggable Database) 여럿
- 세 종류의 컨테이너: `CDB$ROOT` · `PDB$SEED` · 사용자 PDB
- CDB 전체가 함께 쓰는 것과 PDB마다 따로 있는 것
- 공통 사용자(`C##`)와 로컬 사용자, 그리고 실습 이미지의 특별한 설정
- PDB 만들기 · 열기 · 저장 상태(`SAVE STATE`) · 닫기 · 지우기
- 컨테이너 사이 이동과 `CON_ID`

## 먼저 알아 둘 것

- `CDB_` 뷰는 모든 컨테이너를, `DBA_` 뷰는 현재 컨테이너를 보여 줍니다([데이터 딕셔너리와 동적 성능 뷰](../part0-start/04-dictionary-views)).
- `V$DATAFILE`의 `CON_ID`가 1 · 2 · 3으로 나뉘고, 리두 로그와 컨트롤 파일은 CDB 전체가 함께 쓴다는 것을 [인스턴스와 데이터베이스](./01-instance-database)에서 봤습니다.
- 이 레슨의 실습은 PDB를 새로 만들어 약 1GB의 디스크를 쓰고, 마지막에 지웁니다.

## 비유로 이해하기

**오피스 빌딩**을 생각해 봅니다.

- **CDB**는 **빌딩 전체**입니다. 전기 · 엘리베이터 · 경비실(인스턴스, SGA, 백그라운드 프로세스, 리두 로그, 컨트롤 파일)은 빌딩 하나에 하나씩 있고 모든 입주사가 함께 씁니다.
- **`CDB$ROOT`** 는 **관리사무소**입니다. 빌딩 전체의 규칙과 공용 설비 정보(오라클 기본 딕셔너리)를 가지고 있습니다. 입주사의 업무 서류(사용자 데이터)는 여기에 두지 않습니다.
- **`PDB$SEED`** 는 **모델하우스**입니다. 새 입주사가 오면 이 모델하우스를 그대로 복사해 새 사무실을 꾸밉니다. 모델하우스 자체는 손대지 않습니다(읽기 전용).
- **사용자 PDB**(`FREEPDB1`)는 **입주사 사무실**입니다. 자기 문(서비스 이름), 자기 직원 명부(로컬 사용자), 자기 서류(테이블스페이스)를 가지며, 다른 사무실을 들여다볼 수 없습니다. 이사를 갈 때는 사무실을 통째로 떼어(unplug) 다른 빌딩에 꽂을(plug) 수 있습니다.

## 개념 설명

### 멀티테넌트 구조

```mermaid
flowchart TD
  inst["인스턴스 FREE<br/>SGA · 백그라운드 프로세스"] --> cdb["CDB FREE"]
  cdb --> root["CDB$ROOT (CON_ID 1)<br/>오라클 메타데이터 · 공통 사용자"]
  cdb --> seed["PDB$SEED (CON_ID 2)<br/>새 PDB의 틀 · 읽기 전용"]
  cdb --> pdb1["FREEPDB1 (CON_ID 3)<br/>업무 데이터 · 로컬 사용자"]
  cdb --> shared["함께 쓰는 것<br/>컨트롤 파일 · 리두 로그 · UNDO 모드 설정"]
```

인스턴스 하나가 CDB 하나를 열고, CDB 안에 루트 · 시드 · 사용자 PDB가 들어 있습니다. 애플리케이션은 자기 PDB에만 접속하므로 PDB 하나가 예전의 "DB 하나"처럼 보입니다.

| 컨테이너 | `CON_ID` | 역할 | 열린 모드 |
|---|---|---|---|
| `CDB$ROOT` | 1 | 오라클이 제공하는 메타데이터와 공통 객체 · 공통 사용자를 담음. 사용자 데이터는 두지 않음 | READ WRITE |
| `PDB$SEED` | 2 | 새 PDB를 만들 때 복사하는 틀. 수정 불가 | READ ONLY |
| 사용자 PDB | 3 이상 | 실제 업무 데이터와 애플리케이션 객체 | READ WRITE(또는 MOUNTED) |

`CON_ID` 0은 "특정 컨테이너가 아니라 CDB 전체"를 뜻합니다. `V$` 뷰에서 인스턴스 전체에 해당하는 행이 0으로 나옵니다(Part 1-2의 `V$PGASTAT`).

### CDB 전체가 함께 쓰는 것, PDB마다 따로 있는 것

| CDB 전체가 하나를 함께 씀 | PDB마다 따로 있음 |
|---|---|
| 인스턴스(SGA, 백그라운드 프로세스) | `SYSTEM` · `SYSAUX` 테이블스페이스(자기 딕셔너리) |
| 컨트롤 파일 | 사용자 테이블스페이스와 데이터 파일 |
| 온라인 리두 로그 · 아카이브 로그 | 임시 테이블스페이스(TEMP) |
| SPFILE(PDB별 값은 CDB 안에 따로 저장) | 로컬 사용자 · 롤 · 권한 |
| 문자 집합(보통 CDB와 같게) | 서비스 이름 |
| 리스너 | (로컬 언두 모드일 때) UNDO 테이블스페이스 |

실습 DB는 PDB마다 `UNDOTBS1` 데이터 파일이 있으므로(Part 1-1의 `V$DATAFILE`) **로컬 언두 모드**입니다. 12.2부터 로컬 언두가 기본입니다.

### 공통 사용자와 로컬 사용자

| 구분 | 공통 사용자(common user) | 로컬 사용자(local user) |
|---|---|---|
| 어디서 만드나 | `CDB$ROOT`에서 `CONTAINER=ALL` | PDB 안에서 (`CONTAINER=CURRENT`, 기본값) |
| 어디에 존재하나 | 루트와 **모든** PDB에 같은 이름으로 | 그 PDB에만 |
| 이름 규칙(일반 설치) | `C##` 또는 `c##`로 시작해야 함 | `C##`로 시작하면 안 됨 |
| 예 | SYS, SYSTEM, `C##OPS` | `SHOP`, `PDBADMIN` |
| 쓰는 곳 | CDB 전체를 관리하는 DBA 계정 | 애플리케이션 계정 |

이름 규칙은 `COMMON_USER_PREFIX` 파라미터가 정합니다. 기본값이 `C##`이라, 일반 설치에서 루트에 `C##` 없는 사용자를 만들면 다음 오류가 납니다.

```text
ORA-65096: invalid common user or role name
```

위 메시지는 일반 설치에서 나는 오류 번호와 메시지를 보여 주는 **예시(실행하지 않음)** 입니다. 26ai에서는 메시지가 더 길 수 있습니다.

::: warning 실습 이미지는 다릅니다: `common_user_prefix`가 빈 값
이 위키의 실습 이미지(`gvenzl/oracle-free`)는 `COMMON_USER_PREFIX`를 **빈 값**으로 설정해 두었습니다. Part 2-3에서 만든 PFILE 사본에도 `*.common_user_prefix=''`가 보입니다. 그래서 실습 DB에서는 루트에서 `C##` 없이 `create user appuser ...`를 해도 **성공합니다**(아래 실습 6단계). 일반 설치와 수료 평가 환경에서는 `ORA-65096`이 나므로, 공통 사용자는 반드시 `C##`을 붙인다고 기억합니다.
:::

이 레슨을 쓰면서 확인한 사용자별 공통 여부입니다.

```sql
select username, common, con_id from cdb_users
 where username in ('SYS','SYSTEM','PDBADMIN','SHOP') order by 1,3;
```

```text
USERNAME     COM     CON_ID
------------ --- ----------
PDBADMIN     NO           3
SHOP         NO           3
SYS          YES          1
SYS          YES          3
SYSTEM       YES          1
SYSTEM       YES          3

6 rows selected.
```

SYS와 SYSTEM은 공통 사용자라 루트(1)와 `FREEPDB1`(3)에 모두 있고, `SHOP`과 `PDBADMIN`은 `FREEPDB1`에만 있는 로컬 사용자입니다.

### PDB의 상태와 저장 상태

PDB는 CDB가 열린 뒤 따로 열고 닫습니다.

| 명령 | 뜻 |
|---|---|
| `ALTER PLUGGABLE DATABASE 이름 OPEN` | PDB를 읽기 · 쓰기로 엶 |
| `ALTER PLUGGABLE DATABASE 이름 CLOSE IMMEDIATE` | PDB를 닫음(MOUNTED 상태로) |
| `ALTER PLUGGABLE DATABASE 이름 SAVE STATE` | **지금 상태(열림)를 기억**해, CDB를 다시 시작할 때 자동으로 같은 상태로 엶 |
| `ALTER PLUGGABLE DATABASE ALL OPEN` | 모든 PDB를 엶 |

`SAVE STATE`를 하지 않은 PDB는 CDB를 재시작하면 **MOUNTED(닫힌) 상태**로 남습니다. 그러면 애플리케이션이 `ORA-01109: database not open`을 받습니다. 저장된 상태는 `DBA_PDB_SAVED_STATES`에서 확인합니다.

::: info 19c에서는
19c는 CDB가 아닌 예전 구조(non-CDB)로도 DB를 만들 수 있습니다. 다만 non-CDB는 더 이상 권장되지 않는 구조로 공지되었고, 21c부터는 CDB만 만들 수 있습니다. 현업 19c에는 non-CDB가 아직 많으므로, 접속했을 때 `select cdb from v$database;`로 먼저 확인하는 습관을 들입니다.
:::

::: warning 라이선스
19c부터 Enterprise Edition과 Standard Edition 2는 Multitenant 옵션 없이도 CDB 하나에 사용자 PDB를 3개까지 둘 수 있는 것으로 알려져 있습니다. 그보다 많이 쓰려면 별도 옵션이 필요할 수 있습니다. 정확한 조건은 버전 · 에디션별 라이선스 문서와 담당 부서에 확인합니다.
:::

## 실습

### 1단계. 지금의 컨테이너 구성

**무엇을 확인하나:** CDB 안의 컨테이너와 열린 모드

```sql
select con_id, name, open_mode from v$containers order by 1;
```

```text
    CON_ID NAME                         OPEN_MODE
---------- ---------------------------- ----------
         1 CDB$ROOT                     READ WRITE
         2 PDB$SEED                     READ ONLY
         3 FREEPDB1                     READ WRITE

3 rows selected.
```

이 출력은 이 레슨을 쓰면서 조회한 것입니다. `SHOW PDBS`는 루트를 빼고 PDB만 보여 주지만, `V$CONTAINERS`는 루트까지 보여 줍니다.

### 2단계. 시드에서 새 PDB 만들기

**무엇을 확인하나:** `PDB$SEED`를 복사해 PDB가 만들어지는지

```sql
create pluggable database labpdb admin user pdbadm identified by Oaw_Lab_2026
  file_name_convert=('/opt/oracle/oradata/FREE/pdbseed/','/opt/oracle/oradata/FREE/labpdb/');
show pdbs
```

```text
Pluggable database created.


    CON_ID CON_NAME                       OPEN MODE  RESTRICTED
---------- ------------------------------ ---------- ----------
         2 PDB$SEED                       READ ONLY  NO
         3 FREEPDB1                       READ WRITE NO
         4 LABPDB                         MOUNTED
```

- `ADMIN USER pdbadm`: 새 PDB 안에 관리용 로컬 사용자를 함께 만듭니다.
- `FILE_NAME_CONVERT`: 시드의 데이터 파일을 복사할 때 경로의 `pdbseed/`를 `labpdb/`로 바꿔 새 폴더에 둡니다. `DB_CREATE_FILE_DEST`(OMF, 파일 이름 자동 관리)를 설정해 두었다면 생략할 수 있습니다.
- 새 PDB는 `CON_ID` 4를 받고, 처음에는 **MOUNTED**(닫힌) 상태입니다.

### 3단계. 열고 상태 저장하기

**무엇을 확인하나:** PDB를 열고 재시작 뒤에도 열리도록 저장

```sql
alter pluggable database labpdb open;
alter pluggable database labpdb save state;
show pdbs
col con_name for a12
select con_name, state from dba_pdb_saved_states;
```

```text
Pluggable database altered.


Pluggable database altered.


    CON_ID CON_NAME                       OPEN MODE  RESTRICTED
---------- ------------------------------ ---------- ----------
         2 PDB$SEED                       READ ONLY  NO
         3 FREEPDB1                       READ WRITE NO
         4 LABPDB                         READ WRITE NO

CON_NAME     STATE
------------ --------------
FREEPDB1     OPEN
LABPDB       OPEN

2 rows selected.
```

`LABPDB`가 READ WRITE로 열렸고, `DBA_PDB_SAVED_STATES`에 `FREEPDB1`과 함께 `OPEN`으로 저장되었습니다. `FREEPDB1`은 이미지가 처음부터 저장해 둔 상태입니다.

### 4단계. PDB 안으로 이동하기

**무엇을 확인하나:** 공통 사용자 SYS의 컨테이너 이동

```sql
alter session set container=labpdb;
show con_name
```

```text
Session altered.


CON_NAME
------------------------------
LABPDB
```

### 5단계. PDB 안에서 공통 사용자를 만들려고 하면

**무엇을 확인하나:** 공통 DDL은 루트에서만 가능

```sql
create user c_bad identified by x container=all;
```

```text
create user c_bad identified by x container=all
*
ERROR at line 1:
ORA-65050: Common DDLs only allowed in root.
Help: https://docs.oracle.com/error-help/db/ora-65050/
```

`CONTAINER=ALL`(모든 컨테이너에 만들기)은 루트에서만 할 수 있습니다. PDB 안에서는 로컬 사용자만 만들 수 있습니다.

### 6단계. 루트에서 사용자 만들기: 실습 이미지의 특이점

**무엇을 확인하나:** `C##` 없는 사용자가 루트에서 만들어지는지

```sql
alter session set container=cdb$root;
create user appuser identified by Oaw_Lab_2026;
create user c##ops identified by Oaw_Lab_2026;
drop user c##ops;
```

```text
Session altered.


User created.


User created.


User dropped.
```

- `appuser`가 **만들어졌습니다.** 실습 이미지가 `COMMON_USER_PREFIX`를 빈 값으로 두었기 때문입니다. **일반 설치에서는 이 줄이 `ORA-65096`으로 실패합니다.**
- `c##ops`는 일반 설치에서도 만들어지는 정상적인 공통 사용자 이름입니다.
- 실습 뒤에는 루트에 만든 `appuser`도 `drop user appuser;`로 지워 둡니다. 루트에는 애플리케이션 사용자를 두지 않는 것이 원칙입니다.

::: tip 접두어 확인하기
접속한 DB의 규칙을 모르겠다면 `show parameter common_user_prefix`로 확인합니다. 실습 DB는 값이 비어 있고, 일반 설치는 `C##`입니다.
:::

### 7단계. PDB 닫고 지우기

**무엇을 확인하나:** PDB 삭제 순서

::: danger PDB 삭제는 되돌릴 수 없습니다
`DROP PLUGGABLE DATABASE ... INCLUDING DATAFILES`는 그 PDB의 데이터 파일을 디스크에서 지웁니다. 백업이 없으면 되살릴 수 없습니다. 반드시 실습 컨테이너에서, 지울 PDB 이름을 확인한 뒤 실행합니다.

1. 확인: `show pdbs`로 이름과 상태를 확인합니다. 업무 PDB(`FREEPDB1`)와 헷갈리지 않습니다.
2. 백업: 남겨야 할 데이터가 있다면 Data Pump(Part 6)나 RMAN(Part 7)으로 먼저 백업합니다. 지우지 않고 떼어 두려면 `UNPLUG ... INTO 'xml 파일'` 뒤 `KEEP DATAFILES`로 지우는 방법도 있습니다.
3. 실행: 닫고(`CLOSE IMMEDIATE`) 지웁니다.
4. 확인: `show pdbs`에서 사라졌는지 봅니다.
:::

```sql
alter pluggable database labpdb close immediate;
drop pluggable database labpdb including datafiles;
show pdbs
```

```text
Pluggable database altered.


Pluggable database dropped.


    CON_ID CON_NAME                       OPEN MODE  RESTRICTED
---------- ------------------------------ ---------- ----------
         2 PDB$SEED                       READ ONLY  NO
         3 FREEPDB1                       READ WRITE NO
```

`LABPDB`가 사라졌습니다. 열려 있는 PDB는 바로 지울 수 없으므로 먼저 닫습니다.

### 8단계. PDB의 서비스 이름

**무엇을 확인하나:** PDB마다 서비스가 생기고 리스너에 등록되는지

```sql
col name for a16
col network_name for a16
select name, network_name, con_id from v$services order by con_id, name;
```

```text
NAME             NETWORK_NAME         CON_ID
---------------- ---------------- ----------
SYS$BACKGROUND                             1
SYS$USERS                                  1
free             free                      1
freeXDB          freeXDB                   1
freepdb1         freepdb1                  3

5 rows selected.
```

이 출력은 이 레슨을 쓰면서 조회한 것입니다. `FREEPDB1`(`CON_ID` 3)에는 같은 이름의 서비스 `freepdb1`이 있습니다. PDB를 만들면 PDB 이름과 같은 서비스가 자동으로 생기고, LREG가 리스너에 등록합니다. 그래서 `@//localhost:1521/FREEPDB1`로 PDB에 바로 접속할 수 있습니다([리스너와 접속](../part2-instance/05-listener-tns)).

## 자주 하는 오해

- **많이 하는 생각:** "PDB마다 인스턴스가 따로 있다."
  **실제로는:** 인스턴스(SGA, 백그라운드 프로세스)는 CDB에 하나뿐이고 모든 PDB가 함께 씁니다. PDB를 닫아도 인스턴스는 그대로입니다.
- **많이 하는 생각:** "`CDB$ROOT`에 애플리케이션 테이블을 만들어도 된다."
  **실제로는:** 루트에는 오라클 메타데이터와 공통 객체만 둡니다. 업무 데이터는 PDB에 둡니다. 실습 이미지에서 루트에 `C##` 없는 사용자가 만들어진다고 해서 그렇게 쓰면 안 됩니다.
- **많이 하는 생각:** "PDB를 열어 두면 CDB를 재시작해도 열려 있다."
  **실제로는:** `SAVE STATE`를 해 두어야 재시작 뒤에 자동으로 열립니다. 그렇지 않으면 MOUNTED로 남아 `ORA-01109`가 납니다. Part 2-2에서는 `STARTUP RESTRICT` 뒤 `FREEPDB1`이 열리지 않는 사례도 봅니다.
- **많이 하는 생각:** "공통 사용자는 어느 PDB에서든 모든 권한이 있다."
  **실제로는:** 공통 사용자는 모든 컨테이너에 **존재**할 뿐, 권한은 컨테이너마다 따로(또는 `CONTAINER=ALL`로 공통으로) 줘야 합니다(Part 4).

## 직접 해 보기

### 문제 1. 공유되는 것 고르기 ⭐

다음 중 CDB 전체가 하나를 함께 쓰는 것을 모두 고릅니다: SGA, 컨트롤 파일, `SYSTEM` 테이블스페이스, 온라인 리두 로그, 로컬 사용자, 백그라운드 프로세스, TEMP 테이블스페이스

::: details 정답 보기
SGA, 컨트롤 파일, 온라인 리두 로그, 백그라운드 프로세스입니다. `SYSTEM` · TEMP 테이블스페이스와 로컬 사용자는 PDB마다 따로 있습니다.
:::

### 문제 2. 사용자 이름 판단 ⭐

일반 설치(`COMMON_USER_PREFIX`=`C##`)에서 다음 명령은 성공할까요?

1. 루트에서 `create user c##dba1 identified by Oaw_Lab_2026;`
2. 루트에서 `create user dba1 identified by Oaw_Lab_2026;`
3. `FREEPDB1`에서 `create user hanbit identified by Oaw_Lab_2026;`
4. `FREEPDB1`에서 `create user c##x identified by Oaw_Lab_2026 container=all;`

::: details 정답 보기
1. 성공 — 공통 사용자
2. 실패 — `ORA-65096`(실습 이미지에서는 성공하지만 일반 설치에서는 실패)
3. 성공 — 로컬 사용자
4. 실패 — `ORA-65050`(공통 DDL은 루트에서만)
:::

### 문제 3. 재시작 뒤 PDB가 닫혀 있을 때 ⭐⭐

CDB를 재시작했더니 업무 PDB `APPPDB`가 MOUNTED로 남아 애플리케이션이 `ORA-01109`를 받습니다. 지금 열고, 다음 재시작부터 자동으로 열리게 하는 명령 두 줄을 씁니다.

::: details 정답 보기
```sql
alter pluggable database apppdb open;
alter pluggable database apppdb save state;
```

`select con_name, state from dba_pdb_saved_states;`로 저장되었는지 확인합니다. 실습 DB에서 실제로 이 상황이 생겨 같은 방법으로 해결한 기록이 [STARTUP과 SHUTDOWN 단계](../part2-instance/02-startup-shutdown)에 있습니다.
:::

### 문제 4. PDB 만들고 지우기 ⭐⭐⭐

실습 2 · 3 · 7단계를 참고해, `hrpdb`라는 PDB를 만들어 열고, 그 안에 로컬 사용자 `hanbit`을 만든 뒤, PDB를 닫고 지우는 전체 명령을 씁니다. 실습 컨테이너에서만 실행합니다.

::: details 정답 보기
```sql
create pluggable database hrpdb admin user pdbadm identified by Oaw_Lab_2026
  file_name_convert=('/opt/oracle/oradata/FREE/pdbseed/','/opt/oracle/oradata/FREE/hrpdb/');
alter pluggable database hrpdb open;
alter session set container=hrpdb;
create user hanbit identified by Oaw_Lab_2026;
alter session set container=cdb$root;
alter pluggable database hrpdb close immediate;
drop pluggable database hrpdb including datafiles;
show pdbs
```

PDB를 지우면 그 안의 로컬 사용자 `hanbit`도 함께 사라집니다. 이 정답 자체는 이 위키에서 실행하지 않았고, 같은 형태의 `labpdb` 실습(2 · 3 · 7단계)은 실행했습니다.
:::

## 확인 퀴즈

1. CDB에 들어 있는 세 종류의 컨테이너와 각각의 `CON_ID`는 무엇인가요?
2. `PDB$SEED`의 역할은 무엇이며, 왜 READ ONLY인가요?
3. 일반 설치에서 공통 사용자 이름은 어떤 접두어로 시작해야 하며, 어긋나면 어떤 오류가 나나요?
4. CDB 재시작 뒤 PDB가 자동으로 열리게 하는 명령은 무엇인가요?
5. 실습 이미지에서 루트에 `C##` 없는 사용자가 만들어지는 이유는 무엇인가요?

::: details 정답 보기
1. `CDB$ROOT`(1), `PDB$SEED`(2), 사용자 PDB(3 이상)입니다.
2. 새 PDB를 만들 때 복사하는 틀입니다. 틀이 바뀌면 새 PDB가 모두 영향을 받으므로 수정하지 못하게 읽기 전용으로 둡니다.
3. `C##`(또는 `c##`)이며, 어긋나면 `ORA-65096`이 납니다.
4. `ALTER PLUGGABLE DATABASE 이름 SAVE STATE`입니다(PDB를 연 상태에서).
5. 실습 이미지가 `COMMON_USER_PREFIX`를 빈 값으로 설정해 두었기 때문입니다. 일반 설치와 다릅니다.
:::

## 정리

- CDB 하나에 `CDB$ROOT`(1) · `PDB$SEED`(2) · 사용자 PDB(3~)가 들어 있고, 인스턴스 · 컨트롤 파일 · 리두 로그는 CDB 전체가 함께 씁니다.
- PDB마다 `SYSTEM` · `SYSAUX` · (로컬 언두면) UNDO · TEMP · 사용자 테이블스페이스와 서비스 이름이 있습니다.
- 공통 사용자는 루트에서 `C##`을 붙여 만들고(일반 설치), 로컬 사용자는 PDB 안에서 만듭니다. 실습 이미지는 `common_user_prefix`가 빈 값이라 예외입니다.
- PDB는 `OPEN` · `CLOSE`로 따로 열고 닫으며, `SAVE STATE`를 해야 재시작 뒤에도 자동으로 열립니다.
- PDB를 지울 때는 닫은 뒤 `DROP PLUGGABLE DATABASE ... INCLUDING DATAFILES`를 쓰고, 되돌릴 수 없으므로 확인과 백업을 먼저 합니다.

## 다음 단계

Part 1을 마쳤습니다. 이제 이 구조를 직접 켜고 끄고 설정을 바꿔 봅니다. [Part 2. 인스턴스와 네트워크 관리](../part2-instance/)로 넘어갑니다.
