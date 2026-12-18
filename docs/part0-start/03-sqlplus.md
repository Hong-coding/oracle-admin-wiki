---
title: 'SQL*Plus로 접속하기: SYS · SYSTEM · SYSDBA'
---

# SQL*Plus로 접속하기: SYS · SYSTEM · SYSDBA

<LessonMeta level="입문" :minutes="35" prev="Docker로 실습 DB를 띄우고 docker logs로 준비 완료를 확인했습니다." />

## 이번에 배울 것

- SQL*Plus가 무엇이고 DBA가 왜 아직도 쓰는지
- 두 가지 접속 방식: OS 인증(`/ as sysdba`)과 네트워크 접속(Easy Connect)
- SYS와 SYSTEM의 차이
- 관리 권한 SYSDBA · SYSOPER · SYSBACKUP · SYSDG · SYSKM
- OS 인증과 암호 파일 인증
- `SHOW USER` · `SHOW CON_NAME` · `SHOW PDBS`로 내 위치 확인하기
- 접속 오류 `ORA-01017`, `ORA-12514` 읽기
- SQL*Plus 출력 다듬기(`SET LINESIZE`, `COLUMN ... FORMAT`)

## 먼저 알아 둘 것

- 실습 컨테이너 `oaw-db`가 떠 있어야 합니다. 안 떠 있으면 `docker start oaw-db` 뒤 `docker logs`로 준비 완료를 확인합니다.
- 컨테이너 안 셸에는 `docker exec -it oaw-db bash`로 들어갑니다. 이 레슨의 `$` 명령은 모두 컨테이너 안에서 칩니다.
- **CDB**는 여러 **PDB**(Pluggable Database, 업무용 DB)를 담는 그릇입니다. 지금은 "CDB의 뿌리(`CDB$ROOT`)와 업무용 방(`FREEPDB1`)이 따로 있다" 정도로만 알면 됩니다. 자세한 내용은 [멀티테넌트](../part1-architecture/05-multitenant)에서 배웁니다.

## 비유로 이해하기

DB 건물에 들어가는 문이 두 개 있다고 생각해 봅니다.

- **관리실 뒷문(OS 인증):** 건물 관리 회사 직원증(리눅스 `dba` 그룹)을 가진 사람은 암호 없이 뒷문으로 들어옵니다. 들어오면 **건물 전체 전원**을 켜고 끌 수 있습니다. `sqlplus / as sysdba`가 이 문입니다.
- **정문 안내 데스크(리스너를 통한 접속):** 방문객은 정문 안내 데스크(리스너)에 "3층 FREEPDB1 사무실에 가려고요(서비스 이름)"라고 말하고, 이름과 암호를 확인받은 뒤 들어갑니다. `sqlplus system/암호@//localhost:1521/FREEPDB1`이 이 문입니다.

건물 전원이 꺼져 있어도 관리실 직원은 뒷문으로 들어가 전원을 켤 수 있지만, 방문객은 안내 데스크조차 일하지 않으니 들어갈 수 없습니다. 이 차이가 "DB가 꺼져 있을 때는 `/ as sysdba`로만 접속할 수 있다"는 규칙입니다.

## 개념 설명

### SQL*Plus

**SQL*Plus**는 오라클과 함께 설치되는 명령줄 클라이언트입니다. 화면은 투박하지만 DBA가 계속 쓰는 이유가 있습니다.

- 오라클 소프트웨어가 있는 서버라면 **어디에나 설치되어 있습니다.**
- **인스턴스가 꺼져 있어도** 접속해서 `STARTUP` 할 수 있습니다(GUI 도구는 대부분 DB가 떠 있어야 접속됩니다).
- 스크립트로 만들어 자동 실행하기 쉽습니다. 이 위키의 실제 출력도 모두 SQL*Plus 스크립트로 얻었습니다.

### 두 가지 접속 경로

```mermaid
flowchart LR
  u1["sqlplus / as sysdba<br/>(서버 안에서)"] -->|"OS 인증<br/>ORACLE_SID로 찾음"| inst["인스턴스 FREE"]
  u2["sqlplus system/암호@//localhost:1521/FREEPDB1"] -->|"TCP 1521"| lsnr["리스너"]
  lsnr -->|"서비스 freepdb1"| inst
  inst --> root["CDB$ROOT"]
  inst --> pdb["FREEPDB1"]
```

- **로컬 OS 인증 접속:** 서버 안에서 `ORACLE_SID` 환경 변수로 인스턴스를 찾아 바로 붙습니다. 리스너를 거치지 않습니다. 접속하면 `CDB$ROOT`에 들어갑니다.
- **네트워크 접속:** 리스너에 서비스 이름을 말하고, 리스너가 그 서비스를 가진 인스턴스로 연결해 줍니다. 서비스 이름이 `FREEPDB1`이면 그 PDB 안으로 바로 들어갑니다.

### SYS와 SYSTEM

DB를 만들면 관리용 계정이 자동으로 생깁니다. 대표적인 것이 SYS와 SYSTEM입니다.

| 항목 | SYS | SYSTEM |
|---|---|---|
| 역할 | DB의 **주인**. 데이터 딕셔너리(오라클 내부 테이블)를 소유 | 관리 작업용 계정. DBA 롤을 가짐 |
| 접속 방법 | 반드시 `AS SYSDBA`(또는 다른 관리 권한)로 접속 | 일반 사용자처럼 접속 |
| 인스턴스 시작 · 종료 | 가능(SYSDBA 권한) | 불가능 |
| 딕셔너리 테이블 직접 수정 | 가능(하면 안 됨) | 불가능 |
| 접속 시 `SHOW USER` | `USER is "SYS"` | `USER is "SYSTEM"` |
| 일상 업무에 쓰는가 | 시작 · 종료 · 복구 등 꼭 필요할 때만 | 개인 DBA 계정을 따로 만들어 쓰는 것을 권장 |

::: warning SYS로 일상 업무를 하지 않습니다
SYS는 모든 검사를 건너뛸 수 있는 계정입니다. SYS 스키마에 테이블을 만들거나 딕셔너리를 잘못 건드리면 DB 전체가 망가질 수 있습니다. 실습에서는 편의상 SYS를 많이 쓰지만, 운영에서는 개인별 DBA 계정을 만들고 감사(Part 4-5)를 켜 두는 것이 일반적입니다.
:::

### 관리 권한(Administrative Privileges)

`AS SYSDBA`의 SYSDBA는 **관리 권한**입니다. 일반 권한(`CREATE TABLE` 등)과 달리 DB가 꺼져 있을 때도 쓸 수 있는 특별한 권한입니다.

| 관리 권한 | 할 수 있는 일 | 접속하면 사용자 이름은 |
|---|---|---|
| SYSDBA | 모든 것: 시작 · 종료, DB 생성, 복구, 모든 데이터 접근 | SYS |
| SYSOPER | 시작 · 종료, 마운트 · 오픈, 백업, 아카이브 로그 모드 변경. **사용자 데이터 조회 불가** | PUBLIC |
| SYSBACKUP | RMAN 백업 · 복구에 필요한 작업 | SYSBACKUP |
| SYSDG | Data Guard 운영 | SYSDG |
| SYSKM | 투명 데이터 암호화(TDE) 키 관리 | SYSKM |

SYSBACKUP · SYSDG · SYSKM은 12c에 추가된 권한으로, "백업 담당자에게 SYSDBA 전체를 주지 않기 위해" 업무별로 나눈 것입니다. 수료 평가에서는 **SYSDBA와 SYSOPER의 차이**(SYSOPER는 데이터를 볼 수 없고, 접속 사용자가 PUBLIC)가 자주 나옵니다.

### OS 인증과 암호 파일 인증

관리 권한은 DB가 꺼져 있어도 확인해야 하므로, DB 안의 사용자 테이블이 아닌 **DB 밖의 방법**으로 확인합니다.

| 방식 | 어떻게 확인하나 | 언제 쓰나 |
|---|---|---|
| OS 인증 | 리눅스 사용자가 `dba` 같은 OS 그룹에 속하면 암호 없이 `/ as sysdba` 허용 | 서버에 직접 로그인한 DBA |
| 암호 파일 인증 | `$ORACLE_HOME/dbs/orapw<SID>` 파일에 저장된 암호와 비교 | 원격에서 `sys/암호@서비스 as sysdba`로 접속할 때 |

암호 파일에 등록된 사용자는 `V$PWFILE_USERS`로 확인합니다(이 레슨 작성 중 추가로 조회한 출력입니다).

```sql
select username, sysdba, sysoper, sysbackup, sysdg, syskm from v$pwfile_users;
```

```text
USERNAME     SYSDB SYSOP SYSBA SYSDG SYSKM
------------ ----- ----- ----- ----- -----
SYS          TRUE  TRUE  FALSE FALSE FALSE

1 row selected.
```

지금은 SYS만 SYSDBA · SYSOPER로 등록되어 있습니다. 다른 사용자에게 `GRANT SYSBACKUP TO 사용자`를 하면 이 뷰에 줄이 추가됩니다. 암호 파일을 쓸지는 `REMOTE_LOGIN_PASSWORDFILE` 파라미터(이 DB는 `EXCLUSIVE`)로 정합니다.

### Easy Connect 문자열

네트워크 접속에서 `@` 뒤에 쓰는 주소 형식입니다.

```text
사용자/암호@//호스트:포트/서비스이름
system/Oaw_Lab_2026@//localhost:1521/FREEPDB1
```

포트가 1521이면 생략할 수 있고, 맨 앞 `//`도 생략할 수 있습니다. `tnsnames.ora`에 적어 둔 별칭(예: `@FREEPDB1`)으로 접속하는 방법은 [리스너와 접속](../part2-instance/05-listener-tns)에서 봅니다.

::: tip 암호를 명령줄에 쓰지 않기
`sqlplus system/암호@...`처럼 쓰면 셸 기록이나 프로세스 목록에 암호가 남을 수 있습니다. 운영에서는 `sqlplus system@//localhost:1521/FREEPDB1`처럼 암호를 빼고 실행해 프롬프트에서 입력합니다. 이 위키는 실습 편의상 예시 암호를 그대로 씁니다.
:::

## 실습

### 1단계. OS 인증으로 SYS 접속하고 위치 확인

**무엇을 확인하나:** 누구로, 어느 컨테이너에, 어떤 버전에 접속했는지

```bash
$ sqlplus / as sysdba
```

```sql
select banner_full from v$version;
show user
show con_name
```

```text
BANNER_FULL
----------------------------------------------------------------------------------------------------------------------------------
Oracle AI Database 26ai Free Release 23.26.4.0.0 - Develop, Learn, and Run for Free
Version 23.26.4.0.0


1 row selected.

USER is "SYS"

CON_NAME
------------------------------
CDB$ROOT
```

- 암호를 넣지 않았는데 SYS로 들어왔습니다. 컨테이너의 `oracle` 사용자가 OS 그룹으로 인증되었기 때문입니다.
- 로컬 OS 인증으로 접속하면 **`CDB$ROOT`** 에 들어옵니다. 업무 테이블은 PDB에 있으므로 여기서 `SHOP.ORDERS`를 찾으면 없습니다.

### 2단계. 인스턴스와 PDB 상태 보기

**무엇을 확인하나:** 인스턴스가 열려 있고 PDB가 읽기 · 쓰기로 열려 있는지

```sql
select instance_name, status, version_full, startup_time from v$instance;
show pdbs
```

```text
INSTANCE_NAME    STATUS       VERSION_FULL      STARTUP_TIME
---------------- ------------ ----------------- ------------------
FREE             OPEN         23.26.4.0.0       17-DEC-26

1 row selected.


    CON_ID CON_NAME                       OPEN MODE  RESTRICTED
---------- ------------------------------ ---------- ----------
         2 PDB$SEED                       READ ONLY  NO
         3 FREEPDB1                       READ WRITE NO
```

`STATUS`가 `OPEN`이면 인스턴스가 완전히 열린 상태입니다(Part 2-2에서 `STARTED` · `MOUNTED`도 봅니다). `SHOW PDBS`에서 `PDB$SEED`는 새 PDB를 만들 때 쓰는 읽기 전용 틀이고, `FREEPDB1`이 실습용 PDB입니다.

### 3단계. SYSTEM으로 PDB에 네트워크 접속

**무엇을 확인하나:** 리스너를 거쳐 PDB 안으로 바로 들어가는지

```bash
$ sqlplus system/Oaw_Lab_2026@//localhost:1521/FREEPDB1
```

```sql
show user
show con_name
select sys_context('USERENV','SERVICE_NAME') svc from dual;
```

```text
USER is "SYSTEM"

CON_NAME
------------------------------
FREEPDB1

SVC
--------------------------------------------------------------------------------
freepdb1
```

이번에는 `CON_NAME`이 `FREEPDB1`입니다. `SYS_CONTEXT('USERENV', ...)`는 현재 세션 정보를 돌려주는 함수로, 리스너를 거쳐 `freepdb1` 서비스로 들어왔음을 보여 줍니다.

같은 세션에서 `startup`을 쳐 본 결과입니다.

```sql
startup
```

```text
ORA-65019: pluggable database FREEPDB1 already open
Help: https://docs.oracle.com/error-help/db/ora-65019/
```

PDB 안에서 `STARTUP`은 인스턴스를 켜는 명령이 아니라 "이 PDB를 연다"는 뜻으로 해석됩니다. 이미 열려 있으므로 `ORA-65019`가 났습니다. 26ai의 오류 메시지에는 이렇게 `Help:` 링크가 붙습니다.

### 4단계. 일부러 틀려 보기: 암호 오류

**무엇을 확인하나:** 인증 실패 메시지

```bash
$ sqlplus system/wrong@//localhost:1521/FREEPDB1
```

```text
ERROR:
ORA-01017: invalid credential or not authorized; logon denied
Help: https://docs.oracle.com/error-help/db/ora-01017/


SP2-0751: Unable to connect to Oracle.  Exiting SQL*Plus
Help: https://docs.oracle.com/error-help/db/sp2-0751/
```

`ORA-01017`은 사용자 이름이나 암호가 틀렸다는 뜻입니다. **리스너까지는 도달했고 DB가 응답했다**는 뜻이기도 합니다. 네트워크 문제가 아니라 계정 문제입니다.

::: info 19c에서는
19c의 같은 오류 메시지는 `ORA-01017: invalid username/password; logon denied`이고 `Help:` 줄이 없습니다. 오류 번호는 같습니다.
:::

### 5단계. 일부러 틀려 보기: 없는 서비스

**무엇을 확인하나:** 리스너가 모르는 서비스 이름을 받았을 때의 메시지

```bash
$ sqlplus system/x@//localhost:1521/NOPE
```

```text
ERROR:
ORA-12514: Cannot connect to database. Service NOPE is not registered with the
listener at host 127.0.0.1 port 1521. (CONNECTION_ID=YtDHGV+EAfPgYwIAEawAXw==)
Help: https://docs.oracle.com/error-help/db/ora-12514/
```

`ORA-12514`는 **리스너에는 연결됐지만 그 서비스 이름을 모른다**는 뜻입니다. 서비스 이름 오타이거나, DB가 아직 리스너에 등록되기 전(막 시작한 직후)일 때 납니다. 암호 확인 단계까지 가지도 못했으므로 암호가 틀려도(`x`) 이 오류가 먼저 나옵니다. `CONNECTION_ID`는 매번 다릅니다.

| 오류 | 어디까지 갔나 | 먼저 볼 것 |
|---|---|---|
| `ORA-12541` | 리스너에 닿지 못함 | 리스너가 떠 있는가, 호스트 · 포트가 맞는가 |
| `ORA-12514` | 리스너에는 닿았지만 서비스를 모름 | 서비스 이름, DB가 떠서 등록됐는가 |
| `ORA-01017` | DB까지 갔지만 인증 실패 | 사용자 이름, 암호, 대소문자 |

리스너 오류는 [리스너와 접속](../part2-instance/05-listener-tns)에서 직접 리스너를 멈춰 가며 다시 봅니다.

### 6단계. SQL*Plus 출력 다듬기

**무엇을 확인하나:** 출력이 줄바꿈되어 읽기 어려울 때 정리하는 법

SQL*Plus는 기본 폭이 좁아 긴 열이 여러 줄로 갈라집니다. 이 위키의 스크립트는 접속할 때마다 다음 설정을 먼저 실행했습니다.

```sql
set lines 130 pages 60 tab off trimspool on feedback on
col name for a60
col member for a50
```

| 명령 | 뜻 |
|---|---|
| `SET LINESIZE 130` (`set lines`) | 한 줄 최대 폭을 130자로 |
| `SET PAGESIZE 60` (`pages`) | 60줄마다 머리글 반복 |
| `SET FEEDBACK ON` | `1 row selected.` 같은 건수 표시 |
| `COLUMN name FORMAT a60` (`col ... for`) | `NAME` 열을 문자 60칸으로 |
| `SHOW USER` · `SHOW CON_NAME` · `SHOW PDBS` | 현재 사용자 · 컨테이너 · PDB 목록 |
| `SHOW PARAMETER 이름` | 초기화 파라미터 값(Part 2-3) |
| `DESC 객체` | 테이블 · 뷰의 열 구조 |

이 설정을 매번 치기 귀찮다면 `$ORACLE_HOME/sqlplus/admin/glogin.sql`이나 현재 폴더의 `login.sql`에 넣어 두면 접속할 때마다 자동으로 실행됩니다.

### 7단계. 컨테이너 옮겨 다니기

**무엇을 확인하나:** SYS로 접속한 세션에서 PDB로 이동하는 법

```sql
alter session set container=FREEPDB1;
show con_name
alter session set container=CDB$ROOT;
```

`ALTER SESSION SET CONTAINER`는 공통 사용자(SYS 등)가 한 세션 안에서 CDB 루트와 PDB 사이를 오갈 때 씁니다. 이 위키의 실습 스크립트도 PDB 작업 전에 이 명령을 먼저 실행했습니다.

## 자주 하는 오해

- **많이 하는 생각:** "SYSTEM은 SYS와 같은 최고 관리자다."
  **실제로는:** SYSTEM은 DBA 롤을 가진 강력한 계정이지만 SYSDBA 권한이 없어 인스턴스를 시작 · 종료할 수 없습니다. DB의 주인은 SYS입니다.
- **많이 하는 생각:** "`/ as sysdba`는 암호가 없으니 보안상 위험하다."
  **실제로는:** 서버의 OS 계정이 `dba` 그룹에 속해야만 됩니다. 즉, 보안의 책임이 OS 계정 관리로 옮겨 간 것입니다. 서버 로그인 계정을 엄격히 관리하는 것이 핵심입니다.
- **많이 하는 생각:** "`ORA-12514`는 암호가 틀렸다는 뜻이다."
  **실제로는:** 리스너가 서비스 이름을 모른다는 뜻입니다. 암호를 확인하는 단계까지 가지 못했습니다. 암호 오류는 `ORA-01017`입니다.
- **많이 하는 생각:** "SYSOPER로 접속하면 SYS로 들어간다."
  **실제로는:** SYSOPER로 접속하면 사용자는 `PUBLIC`이 되고, 시작 · 종료 · 백업 같은 운영 작업만 할 수 있으며 사용자 데이터를 조회할 수 없습니다.

## 직접 해 보기

### 문제 1. 내가 어디에 있는지 ⭐

SYS로 접속한 뒤 `FREEPDB1`로 이동하고, 이동했는지 확인하는 명령 두 줄을 씁니다.

::: details 정답 보기
```sql
alter session set container=FREEPDB1;
show con_name
```

`CON_NAME`이 `FREEPDB1`로 나오면 이동한 것입니다.
:::

### 문제 2. 접속 문자열 만들기 ⭐

실습 스키마 `SHOP`(암호 `Oaw_Lab_2026`)으로 `FREEPDB1`에 Easy Connect로 접속하는 SQL*Plus 명령을 씁니다.

::: details 정답 보기
```bash
$ sqlplus shop/Oaw_Lab_2026@//localhost:1521/FREEPDB1
```

`SHOP` 스키마는 Part 1-4 실습 준비에서 만듭니다. 아직 만들지 않았다면 `ORA-01017`이 납니다.
:::

### 문제 3. 오류 메시지로 원인 나누기 ⭐⭐

동료가 다음 세 가지 오류를 보내 왔습니다. 각각 어디를 먼저 확인하라고 답할까요?

1. `ORA-01017`
2. `ORA-12514: ... Service FREEPDB is not registered with the listener ...`
3. `ORA-12541: Cannot connect. No listener at host ... port 1521.`

::: details 정답 보기
1. 사용자 이름과 암호(대소문자 포함)를 확인합니다. 네트워크는 정상입니다.
2. 서비스 이름 `FREEPDB`에 `1`이 빠졌습니다. 서비스 이름 오타가 가장 흔한 원인이고, 이름이 맞다면 DB가 떠 있는지 확인합니다.
3. 리스너가 꺼져 있거나 호스트 · 포트가 틀렸습니다. 서버에서 `lsnrctl status`로 확인합니다.
:::

### 문제 4. 관리 권한 고르기 ⭐⭐

다음 사람에게 어떤 관리 권한을 주는 것이 알맞을까요?

1. 야간 운영 담당: DB를 내렸다 올리는 일만 한다. 고객 데이터를 보면 안 된다.
2. 백업 담당: RMAN 백업과 복구만 한다.
3. 수석 DBA: 모든 작업을 한다.

::: details 정답 보기
1. SYSOPER — 시작 · 종료는 되고 사용자 데이터 조회는 안 됩니다.
2. SYSBACKUP — RMAN 작업에 필요한 권한만 있습니다.
3. SYSDBA

최소 권한 원칙(필요한 만큼만 준다)은 [Part 4](../part4-security/02-privileges)에서 자세히 다룹니다.
:::

### 문제 5. 출력 다듬기 ⭐⭐⭐

`V$DATAFILE`의 `NAME` 열이 너무 길어 줄이 갈라집니다. 열 폭을 60자로 하고 파일 번호 · 이름 · 크기(MB)를 조회하는 명령을 씁니다.

::: details 정답 보기
```sql
set lines 130
col name for a60
select file#, name, bytes/1024/1024 mb from v$datafile order by 1;
```

실제 출력은 [인스턴스와 데이터베이스](../part1-architecture/01-instance-database)에 있습니다.
:::

## 확인 퀴즈

1. SYS와 SYSTEM 중 인스턴스를 시작 · 종료할 수 있는 계정은 무엇이며, 그 이유는 무엇인가요?
2. SYSOPER로 접속하면 `SHOW USER`에 어떤 사용자가 나오며, 할 수 없는 일은 무엇인가요?
3. 원격에서 `sys/암호@서비스 as sysdba`로 접속할 때 암호는 어디에 저장된 값과 비교하나요?
4. `sqlplus / as sysdba`로 접속하면 어느 컨테이너에 들어가나요?
5. `ORA-12514`와 `ORA-01017`은 각각 접속 과정의 어느 단계에서 실패한 것인가요?

::: details 정답 보기
1. SYS입니다. SYS는 SYSDBA 관리 권한으로 접속하고, 시작 · 종료는 SYSDBA(또는 SYSOPER) 관리 권한이 있어야 할 수 있습니다. SYSTEM은 DBA 롤만 있습니다.
2. `PUBLIC`이 나옵니다. 시작 · 종료 · 백업 같은 운영 작업은 되지만 사용자 데이터를 조회할 수 없습니다.
3. 암호 파일(`$ORACLE_HOME/dbs/orapw<SID>`)입니다. `V$PWFILE_USERS`에서 등록된 사용자를 볼 수 있습니다.
4. `CDB$ROOT`입니다.
5. `ORA-12514`는 리스너 단계(서비스 이름을 모름), `ORA-01017`은 DB의 인증 단계(사용자 이름 · 암호 불일치)입니다.
:::

## 정리

- 서버 안에서는 `sqlplus / as sysdba`(OS 인증, 리스너 안 거침, `CDB$ROOT`로 접속), 밖에서는 `사용자/암호@//호스트:포트/서비스`(리스너 경유)로 접속합니다.
- SYS는 DB의 주인이고 SYSDBA로만 접속하며, SYSTEM은 DBA 롤을 가진 관리 계정입니다. 시작 · 종료는 SYSDBA · SYSOPER만 할 수 있습니다.
- 관리 권한은 DB가 꺼져 있어도 확인해야 하므로 OS 인증이나 암호 파일로 확인합니다.
- `SHOW USER` · `SHOW CON_NAME` · `SHOW PDBS`로 내 위치를 늘 확인합니다.
- `ORA-12541`(리스너 없음) → `ORA-12514`(서비스 모름) → `ORA-01017`(인증 실패) 순서로 어디까지 갔는지 판단합니다.

## 다음 단계

접속했으니 이제 DB 안의 정보를 찾아봅니다. [데이터 딕셔너리와 동적 성능 뷰](./04-dictionary-views)로 넘어갑니다.
