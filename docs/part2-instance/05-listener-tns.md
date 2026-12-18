---
title: '리스너와 접속: listener.ora · tnsnames.ora'
---

# 리스너와 접속: listener.ora · tnsnames.ora

<LessonMeta level="초급" :minutes="45" prev="경고 로그와 ADR의 구조를 알고, adrci와 oerr로 오류를 찾았습니다." />

## 이번에 배울 것

- 리스너(listener)가 하는 일과, 접속이 이루어지는 과정
- 오라클 네트워크 설정 파일 세 가지: `listener.ora` · `tnsnames.ora` · `sqlnet.ora`
- 이름 해석 방법: Easy Connect와 로컬 이름(tnsnames)
- **동적 등록**(LREG)과 **정적 등록**(`SID_LIST_LISTENER`)의 차이
- `lsnrctl status` · `services` · `stop` · `start`, `tnsping`
- 리스너를 직접 멈추고 켜 보며 `ORA-12541` → `ORA-12514` → 등록 → 접속 순서로 진단하기
- `ALTER SYSTEM REGISTER`와 `LOCAL_LISTENER`

## 먼저 알아 둘 것

- 서비스 이름 `FREEPDB1`로 PDB에 접속하는 Easy Connect 문자열(`//localhost:1521/FREEPDB1`)을 [SQL*Plus로 접속하기](../part0-start/03-sqlplus)에서 썼습니다.
- LREG가 리스너에 서비스를 등록하는 백그라운드 프로세스라는 것을 [프로세스 구조](../part1-architecture/03-processes)에서 배웠습니다.
- 인스턴스를 내리면 네트워크 접속이 `ORA-12514`로 실패하는 것을 [STARTUP과 SHUTDOWN 단계](./02-startup-shutdown)에서 봤습니다.
- 이 레슨의 실습은 리스너를 멈춥니다. 실습 컨테이너에서만 합니다.

## 비유로 이해하기

리스너는 **회사 대표 전화의 교환원**입니다.

- 손님(클라이언트)은 대표 번호(호스트:1521)로 전화해 "영업부(서비스 이름) 부탁합니다"라고 말합니다.
- 교환원은 **내선 목록**(등록된 서비스)을 보고 영업부 담당자(서버 프로세스)에게 전화를 **넘겨 줍니다.** 그다음부터 손님과 담당자가 직접 통화하고, 교환원은 빠집니다.
- 내선 목록은 두 가지로 채워집니다.
  - **동적 등록**: 각 부서(인스턴스)가 출근하면 스스로 교환원에게 "영업부 자리에 있습니다"라고 알립니다(LREG). 부서가 퇴근하면(인스턴스 종료) 목록에서 빠집니다.
  - **정적 등록**: 교환원이 들고 있는 **인쇄된 내선표**(`listener.ora`)에 미리 적어 둡니다. 부서가 자리에 없어도 목록에는 있어서, 연결은 해 줍니다(자리 비운 부서에 들어가 불을 켜는 관리자만 쓸모가 있습니다).
- 교환원이 없으면(리스너 중지) 대표 번호는 아예 받지 않습니다(`ORA-12541`). 교환원은 있는데 그런 부서를 모르면 "그런 부서는 없습니다"(`ORA-12514`)라고 합니다.

## 개념 설명

### 접속이 이루어지는 과정

```mermaid
sequenceDiagram
  participant C as 클라이언트
  participant L as 리스너 (1521)
  participant I as 인스턴스
  participant S as 서버 프로세스
  I->>L: LREG가 서비스 등록 (동적 등록)
  C->>L: 서비스 이름 FREEPDB1로 접속 요청
  L->>L: 등록된 서비스 목록에서 찾기
  L->>S: 전용 서버 프로세스 생성
  L-->>C: 연결을 서버 프로세스에 넘김
  C->>S: 이후 SQL은 서버 프로세스와 직접
```

인스턴스가 시작되면 LREG가 서비스 목록을 리스너에 등록합니다. 클라이언트가 서비스 이름으로 요청하면 리스너는 그 서비스를 가진 인스턴스에 서버 프로세스를 만들고 연결을 넘깁니다. **연결이 넘어간 뒤에는 리스너를 거치지 않습니다.** 그래서 리스너를 멈춰도 이미 접속한 세션은 끊기지 않습니다.

### 네트워크 설정 파일 세 가지

기본 위치는 `$ORACLE_HOME/network/admin`이고, 환경 변수 `TNS_ADMIN`으로 다른 폴더를 지정할 수 있습니다.

| 파일 | 어디에 두나 | 담는 것 |
|---|---|---|
| `listener.ora` | DB 서버 | 리스너 이름, 듣는 주소(프로토콜 · 호스트 · 포트), 정적 등록 목록 |
| `tnsnames.ora` | 클라이언트(서버에도 있을 수 있음) | 접속 별칭 → 접속 기술자(호스트 · 포트 · 서비스 이름) |
| `sqlnet.ora` | 둘 다 | 이름 해석 순서, 접속 시간 제한, 암호화 등 네트워크 옵션 |

### 이름 해석 방법

클라이언트가 `@` 뒤에 쓴 문자열을 실제 주소로 바꾸는 방법입니다. `sqlnet.ora`의 `NAMES.DIRECTORY_PATH`로 순서를 정합니다.

| 방법 | 쓰는 모양 | 필요한 것 |
|---|---|---|
| **Easy Connect** | `@//localhost:1521/FREEPDB1` | 없음(주소를 직접 씀) |
| **로컬 이름(tnsnames)** | `@FREEPDB1` | 클라이언트의 `tnsnames.ora`에 별칭 정의 |
| 디렉터리 이름(LDAP) | `@별칭` | LDAP 서버 |

로컬 이름에서 별칭을 찾지 못하면 `ORA-12154: TNS:could not resolve the connect identifier specified`가 납니다(이 위키에서는 실행해 보지 않았습니다. 26ai에서는 메시지 문구가 다를 수 있습니다).

### 동적 등록과 정적 등록

수료 평가에서 자주 나오는 비교입니다.

| 항목 | 동적 등록(Dynamic) | 정적 등록(Static) |
|---|---|---|
| 누가 등록하나 | 인스턴스의 **LREG** 프로세스(11g까지는 PMON) | DBA가 `listener.ora`의 `SID_LIST_LISTENER`에 적음 |
| 설정 | `LOCAL_LISTENER` 파라미터(비어 있으면 같은 서버의 1521번 기본 리스너) | `listener.ora` 수정 후 `lsnrctl reload` |
| 인스턴스가 꺼지면 | 목록에서 **사라짐** → `ORA-12514` | 목록에 **남음** |
| `lsnrctl status`의 표시 | `status READY` (또는 BLOCKED) | `status UNKNOWN` |
| 등록 주기 | 시작 시 + 주기적. `ALTER SYSTEM REGISTER`로 즉시 | 리스너가 시작 · reload 될 때 |
| 필요한 때 | 대부분의 일반 접속 | **꺼진 인스턴스에 원격으로 SYSDBA 접속해 STARTUP**(RMAN DUPLICATE, Data Guard, 원격 관리 도구) |

`READY`는 "인스턴스가 직접 알려 와서 지금 접속을 받을 수 있다"는 뜻이고, `UNKNOWN`은 "적혀 있긴 하지만 인스턴스 상태는 모른다"는 뜻입니다.

### lsnrctl 명령

| 명령 | 하는 일 |
|---|---|
| `lsnrctl status` | 리스너 상태, 설정 파일 위치, 듣는 주소, 서비스 요약 |
| `lsnrctl services` | 서비스별 핸들러(전용 서버 · 디스패처)와 접속 수 |
| `lsnrctl start` / `stop` | 리스너 시작 · 중지 |
| `lsnrctl reload` | 리스너를 멈추지 않고 `listener.ora`를 다시 읽음 |

이름이 `LISTENER`가 아닌 리스너는 `lsnrctl status 리스너이름`처럼 이름을 붙입니다.

## 실습

### 1단계. 리스너 상태 보기

**무엇을 확인하나:** 리스너가 어디서 듣고, 어떤 서비스를 알고 있는지

```bash
$ lsnrctl status
```

```text
LSNRCTL for Linux: Version 23.26.4.0.0 - Production on 17-DEC-2026 08:06:39

Copyright (c) 1991, 2026, Oracle.  All rights reserved.

Connecting to (DESCRIPTION=(ADDRESS=(PROTOCOL=IPC)(KEY=EXTPROC_FOR_FREE)))
STATUS of the LISTENER
------------------------
Alias                     LISTENER
Version                   TNSLSNR for Linux: Version 23.26.4.0.0 - Production
Start Date                17-DEC-2026 07:58:41
Uptime                    0 days 0 hr. 7 min. 58 sec
Trace Level               off
Security                  ON: Local OS Authentication
SNMP                      OFF
Default Service           FREE
Listener Parameter File   /opt/oracle/product/26ai/dbhomeFree/network/admin/listener.ora
Listener Log File         /opt/oracle/diag/tnslsnr/f1507735200e/listener/alert/log.xml
Listening Endpoints Summary...
  (DESCRIPTION=(ADDRESS=(PROTOCOL=ipc)(KEY=EXTPROC_FOR_FREE)))
  (DESCRIPTION=(ADDRESS=(PROTOCOL=tcp)(HOST=f1507735200e)(PORT=1521)))
Services Summary...
Service "607eba1b6be10e8ae0636402000a9bd7" has 1 instance(s).
  Instance "FREE", status READY, has 1 handler(s) for this service...
Service "FREE" has 1 instance(s).
  Instance "FREE", status READY, has 1 handler(s) for this service...
Service "FREEXDB" has 1 instance(s).
  Instance "FREE", status READY, has 1 handler(s) for this service...
Service "freepdb1" has 1 instance(s).
  Instance "FREE", status READY, has 1 handler(s) for this service...
The command completed successfully
```

| 항목 | 읽는 법 |
|---|---|
| `Alias LISTENER` | 리스너 이름(기본값) |
| `Start Date` · `Uptime` | 언제부터 돌고 있나. 컨테이너가 시작된 07:58:41 |
| `Listener Parameter File` | 읽은 `listener.ora` 위치 |
| `Listener Log File` | 리스너의 ADR 로그(Part 2-4의 `diag/tnslsnr/...`) |
| `Listening Endpoints` | TCP 1521번과 IPC(같은 서버 안의 프로세스 간 통신)에서 듣고 있음 |
| `Services Summary` | 등록된 서비스. 모두 `status READY` → **동적 등록** |

서비스 네 개의 뜻입니다.

- `FREE`: CDB의 기본 서비스. 이것으로 접속하면 `CDB$ROOT`로 들어갑니다.
- `freepdb1`: PDB `FREEPDB1`의 서비스.
- `FREEXDB`: XML DB · HTTP 접속용 디스패처 서비스(PFILE의 `*.dispatchers` 설정).
- `607eba1b...`: PDB의 고유 ID(GUID)로 만든 내부 서비스로 보입니다. 직접 쓰지 않습니다.

### 2단계. 설정 파일 읽기

**무엇을 확인하나:** `listener.ora`, `tnsnames.ora`, `sqlnet.ora`의 실제 내용

```bash
$ cat $ORACLE_HOME/network/admin/listener.ora
```

```text
LISTENER =
  (DESCRIPTION_LIST =
    (DESCRIPTION =
      (ADDRESS = (PROTOCOL = IPC)(KEY = EXTPROC_FOR_FREE))
      (ADDRESS = (PROTOCOL = TCP)(HOST=)(PORT = 1521))
    )
  )

DEFAULT_SERVICE_LISTENER = FREE
```

- `LISTENER`라는 리스너가 IPC와 TCP 1521에서 듣습니다. `HOST=`가 비어 있으면 이 서버의 호스트 이름으로 듣습니다(1단계의 `HOST=f1507735200e`).
- **`SID_LIST_LISTENER`가 없습니다.** 즉 정적 등록이 하나도 없고, 모든 서비스가 동적 등록입니다. 그래서 인스턴스가 꺼지면 서비스가 사라집니다.
- `DEFAULT_SERVICE_LISTENER = FREE`는 서비스 이름 없이 접속했을 때 쓸 기본 서비스입니다(1단계의 `Default Service FREE`).

```bash
$ cat $ORACLE_HOME/network/admin/tnsnames.ora
```

```text
FREE =
  (DESCRIPTION =
    (ADDRESS = (PROTOCOL = TCP)(HOST=)(PORT = 1521))
    (CONNECT_DATA =
      (SERVER = DEDICATED)
      (SERVICE_NAME = FREE)
    )
  )

FREEPDB1 =
  (DESCRIPTION =
    (ADDRESS = (PROTOCOL = TCP)(HOST=)(PORT = 1521))
    (CONNECT_DATA =
      (SERVER = DEDICATED)
      (SERVICE_NAME = FREEPDB1)
    )
  )

EXTPROC_CONNECTION_DATA =
  (DESCRIPTION =
    (ADDRESS_LIST =
      (ADDRESS = (PROTOCOL = IPC)(KEY = EXTPROC_FOR_FREE))
    )
    (CONNECT_DATA =
      (SID = PLSExtProc)
      (PRESENTATION = RO)
    )
  )
```

별칭 `FREEPDB1`을 정의해 두었으므로 `sqlplus system/Oaw_Lab_2026@FREEPDB1`처럼 짧게 접속할 수 있습니다. `SERVER = DEDICATED`는 전용 서버로 접속하라는 뜻입니다(Part 1-3).

이 레슨을 쓰면서 함께 확인한 `sqlnet.ora`입니다.

```bash
$ cat $ORACLE_HOME/network/admin/sqlnet.ora
```

```text
NAMES.DIRECTORY_PATH = (EZCONNECT, TNSNAMES)
# See https://github.com/gvenzl/oci-oracle-xe/issues/43
DISABLE_OOB=ON
BREAK_POLL_SKIP=1000
```

`NAMES.DIRECTORY_PATH`가 Easy Connect를 먼저, 그다음 tnsnames를 쓰도록 정합니다. 나머지 두 줄은 이 이미지가 컨테이너 네트워크 호환을 위해 넣은 설정입니다. 이 세 파일은 모두 볼륨의 `dbconfig` 폴더로 가는 링크입니다(Part 0-2).

### 3단계. tnsping

**무엇을 확인하나:** 별칭이 해석되고 리스너에 닿는지

```bash
$ tnsping FREEPDB1
```

```text
TNS Ping Utility for Linux: Version 23.26.4.0.0 - Production on 17-DEC-2026 08:06:42

Copyright (c) 1997, 2026, Oracle.  All rights reserved.

Used parameter files:
/opt/oracle/product/26ai/dbhomeFree/network/admin/sqlnet.ora


Used TNSNAMES adapter to resolve the alias
Attempting to contact (DESCRIPTION = (ADDRESS = (PROTOCOL = TCP)(HOST=)(PORT = 1521)) (CONNECT_DATA = (SERVER = DEDICATED) (SERVICE_NAME = FREEPDB1)))
OK (0 msec)
```

`Used TNSNAMES adapter`로 별칭을 해석했고, 리스너에 닿아 `OK`가 났습니다. 없는 별칭이면 이렇습니다.

```bash
$ tnsping NOPE
```

```text
Used parameter files:
/opt/oracle/product/26ai/dbhomeFree/network/admin/sqlnet.ora

TNS-03505: Failed to resolve name
```

::: warning tnsping은 서비스를 확인하지 않습니다
`tnsping`의 `OK`는 "별칭을 해석했고 **리스너가 응답했다**"는 뜻일 뿐, 그 서비스가 리스너에 등록되어 있는지, DB가 열려 있는지는 확인하지 않습니다. 아래 6단계처럼 서비스가 없어도 `tnsping`은 `OK`가 날 수 있습니다. 최종 확인은 실제로 SQL*Plus로 접속해 봅니다.
:::

### 4단계. 리스너를 멈추면

**무엇을 확인하나:** `ORA-12541`

::: danger 리스너 중지
`lsnrctl stop`을 하면 그 순간부터 **새 네트워크 접속이 모두 실패**합니다. 이미 접속한 세션은 유지됩니다. 운영 서버에서는 점검 시간에만, 실습 컨테이너에서만 해 봅니다. 되돌리는 방법은 `lsnrctl start`입니다.
:::

```bash
$ lsnrctl stop
$ sqlplus -L system/Oaw_Lab_2026@//localhost:1521/FREEPDB1
```

```text
Connecting to (DESCRIPTION=(ADDRESS=(PROTOCOL=IPC)(KEY=EXTPROC_FOR_FREE)))
The command completed successfully

SQL*Plus: Release 23.26.4.0.0 - Production on Thu Dec 17 08:07:03 2026
Version 23.26.4.0.0

Copyright (c) 1982, 2026, Oracle.  All rights reserved.

ERROR:
ORA-12541: Cannot connect. No listener at host 127.0.0.1 port 1521.
Help: https://docs.oracle.com/error-help/db/ora-12541/
```

리스너가 없으니 1521번 포트에서 아무도 받지 않습니다. `ORA-12541`은 "그 주소에 리스너가 없다"는 뜻입니다. 호스트 · 포트가 틀렸을 때도 같은 오류가 납니다.

### 5단계. 리스너를 다시 켠 직후

**무엇을 확인하나:** 리스너는 떴지만 서비스가 아직 없음 → `ORA-12514`

```bash
$ lsnrctl start
```

출력의 마지막 부분입니다(`tail -8`로 잘라 저장했습니다).

```text
Default Service           FREE
Listener Parameter File   /opt/oracle/product/26ai/dbhomeFree/network/admin/listener.ora
Listener Log File         /opt/oracle/diag/tnslsnr/f1507735200e/listener/alert/log.xml
Listening Endpoints Summary...
  (DESCRIPTION=(ADDRESS=(PROTOCOL=ipc)(KEY=EXTPROC_FOR_FREE)))
  (DESCRIPTION=(ADDRESS=(PROTOCOL=tcp)(HOST=f1507735200e)(PORT=1521)))
The listener supports no services
The command completed successfully
```

**`The listener supports no services`**: 리스너는 떴지만 서비스가 하나도 없습니다. 정적 등록이 없고, 인스턴스의 LREG가 아직 새 리스너에 등록하지 않았기 때문입니다. Part 0-2의 `docker logs`에서도 DB가 뜨기 전 리스너가 같은 메시지를 냈습니다.

바로 접속해 보면(출력의 마지막 5줄만 저장했습니다)

```bash
$ sqlplus -L system/Oaw_Lab_2026@//localhost:1521/FREEPDB1
```

```text
Help: https://docs.oracle.com/error-help/db/ora-12514/


SP2-0751: Unable to connect to Oracle.  Exiting SQL*Plus
Help: https://docs.oracle.com/error-help/db/sp2-0751/
```

저장한 부분에는 `Help:` 링크만 남았지만, 링크가 가리키는 오류는 `ORA-12514`(서비스가 리스너에 등록되어 있지 않음)입니다. 리스너에는 닿았지만 `FREEPDB1` 서비스를 모르는 상태입니다.

### 6단계. 즉시 등록하기

**무엇을 확인하나:** `ALTER SYSTEM REGISTER`로 LREG가 바로 등록

LREG는 주기적으로 등록을 시도하므로 잠시 기다리면 저절로 등록되지만, 바로 등록하게 할 수 있습니다.

```sql
alter system register;
```

```text
System altered.
```

몇 초 뒤 서비스 목록을 봅니다(앞 30줄).

```bash
$ lsnrctl services
```

```text
Connecting to (DESCRIPTION=(ADDRESS=(PROTOCOL=IPC)(KEY=EXTPROC_FOR_FREE)))
Services Summary...
Service "607eba1b6be10e8ae0636402000a9bd7" has 1 instance(s).
  Instance "FREE", status READY, has 1 handler(s) for this service...
    Handler(s):
      "DEDICATED" established:0 refused:0 state:ready
         LOCAL SERVER
Service "FREE" has 1 instance(s).
  Instance "FREE", status READY, has 1 handler(s) for this service...
    Handler(s):
      "DEDICATED" established:0 refused:0 state:ready
         LOCAL SERVER
Service "FREEXDB" has 1 instance(s).
  Instance "FREE", status READY, has 1 handler(s) for this service...
    Handler(s):
      "D000" established:0 refused:0 current:0 max:1022 state:ready
         DISPATCHER <machine: f1507735200e, pid: 1389>
         (ADDRESS=(PROTOCOL=tcp)(HOST=f1507735200e)(PORT=38479))
Service "freepdb1" has 1 instance(s).
  Instance "FREE", status READY, has 1 handler(s) for this service...
    Handler(s):
      "DEDICATED" established:0 refused:0 state:ready
         LOCAL SERVER
The command completed successfully
```

- 서비스 네 개가 다시 `status READY`로 등록되었습니다.
- `lsnrctl services`는 `status`보다 자세히 **핸들러**를 보여 줍니다. `"DEDICATED" ... LOCAL SERVER`는 전용 서버 프로세스를 만들어 넘긴다는 뜻이고, `established:0`은 리스너가 다시 시작된 뒤 넘긴 접속 수입니다.
- `FREEXDB`의 핸들러 `D000`은 디스패처(공유 서버 방식의 접수 창구)입니다(Part 1-3).

### 7단계. 다시 접속: 이번에는 ORA-01109

**무엇을 확인하나:** 리스너 단계를 통과하면 다음 단계의 문제가 드러남

```bash
$ sqlplus -L system/Oaw_Lab_2026@//localhost:1521/FREEPDB1
```

출력의 마지막 5줄입니다.

```text
Help: https://docs.oracle.com/error-help/db/ora-01109/


SP2-0751: Unable to connect to Oracle.  Exiting SQL*Plus
Help: https://docs.oracle.com/error-help/db/sp2-0751/
```

이번에는 `ORA-01109`(DB가 열려 있지 않음)입니다. 리스너는 `freepdb1` 서비스를 알고 서버 프로세스까지 넘겼지만, **PDB `FREEPDB1` 자체가 닫혀(MOUNTED) 있었습니다.** Part 2-2의 `STARTUP RESTRICT` 뒤 PDB가 열리지 않았던 문제가 여기서 드러난 것입니다. 이 문제는 다음 날 `ALTER PLUGGABLE DATABASE FREEPDB1 OPEN`과 `SAVE STATE`로 해결했습니다([STARTUP과 SHUTDOWN 단계](./02-startup-shutdown) 8단계).

PDB가 닫혀 있어도 서비스가 등록된 것은, CDB가 열려 있으면 PDB 서비스가 리스너에 등록될 수 있기 때문으로 보입니다. **"서비스가 READY = 접속 가능"은 아니라는 점**을 이 실습에서 기억합니다.

### 8단계. 접속 오류 진단 순서

**무엇을 확인하나:** 지금까지 본 오류를 접속 과정 순서로 정리

```mermaid
flowchart TD
  a["접속 시도"] --> b{"별칭 해석 OK?"}
  b -->|"아니요"| e1["ORA-12154 · TNS-03505<br/>tnsnames.ora · sqlnet.ora 확인"]
  b -->|"예"| c{"리스너 응답?"}
  c -->|"아니요"| e2["ORA-12541<br/>lsnrctl status · 호스트 · 포트 · 방화벽"]
  c -->|"예"| d{"서비스 등록됨?"}
  d -->|"아니요"| e3["ORA-12514<br/>DB 기동 확인 · ALTER SYSTEM REGISTER"]
  d -->|"예"| f{"DB · PDB 열림?"}
  f -->|"아니요"| e4["ORA-01109 · ORA-01033<br/>show pdbs · ALTER PLUGGABLE DATABASE OPEN"]
  f -->|"예"| g{"인증 성공?"}
  g -->|"아니요"| e5["ORA-01017<br/>사용자 · 암호"]
  g -->|"예"| ok["접속 성공"]
```

접속은 이름 해석 → 리스너 → 서비스 → DB 상태 → 인증 순서로 진행되고, **어느 단계에서 멈췄는지가 오류 번호로 드러납니다.** 오류를 받으면 이 그림에서 위치를 찾고 그 단계만 확인하면 됩니다.

| 오류 | 의미 | 이 위키에서 실제로 본 곳 |
|---|---|---|
| `TNS-03505` | 이름을 해석하지 못함(tnsping) | 이 레슨 3단계 |
| `ORA-12541` | 리스너 없음 | 이 레슨 4단계 |
| `ORA-12514` | 서비스 미등록 | 이 레슨 5단계, Part 0-3, Part 2-2 |
| `ORA-01109` | DB(PDB)가 열려 있지 않음 | 이 레슨 7단계 |
| `ORA-01017` | 인증 실패 | Part 0-3 |

`ORA-01033`(DB가 시작 또는 종료 중)은 이 위키에서 실행해 보지 않았습니다.

### 9단계. 정적 등록 설정 예

**무엇을 확인하나:** 꺼진 인스턴스에 원격으로 접속하기 위한 설정

실습 DB에는 정적 등록이 없어서, 인스턴스를 내리면 원격 접속이 `ORA-12514`로 실패했습니다(Part 2-2 6단계). 원격에서도 꺼진 인스턴스에 SYSDBA로 접속해 `STARTUP` 하려면 `listener.ora`에 다음과 같이 정적 등록을 추가합니다.

예시(실행하지 않음):

```text
SID_LIST_LISTENER =
  (SID_LIST =
    (SID_DESC =
      (GLOBAL_DBNAME = FREE_STATIC)
      (ORACLE_HOME = /opt/oracle/product/26ai/dbhomeFree)
      (SID_NAME = FREE)
    )
  )
```

추가한 뒤 `lsnrctl reload`를 하면 `lsnrctl status`에 `Service "FREE_STATIC" ... Instance "FREE", status UNKNOWN`처럼 나오는 것으로 알려져 있습니다. 동적 등록 서비스와 이름이 겹치지 않게 별도의 이름(`GLOBAL_DBNAME`)을 쓰는 것이 일반적입니다. 원격 SYSDBA 접속에는 암호 파일(Part 0-3)도 필요합니다.

::: warning listener.ora를 고칠 때
리스너 설정을 잘못 고치면 리스너가 시작되지 않아 모든 원격 접속이 끊깁니다.

1. 확인: `lsnrctl status`로 지금 상태와 설정 파일 위치를 확인합니다.
2. 백업: `cp listener.ora listener.ora.bak`
3. 실행: 파일을 고치고 `lsnrctl reload`(리스너를 멈추지 않음)
4. 확인: `lsnrctl status`와 실제 접속. 실패하면 백업 파일로 되돌리고 다시 `reload`.

이 이미지에서는 `listener.ora`가 볼륨의 `dbconfig` 폴더로 가는 링크이므로, 링크가 가리키는 원본이 바뀐다는 점도 기억합니다.
:::

### 10단계. LOCAL_LISTENER

**무엇을 확인하나:** 인스턴스가 어느 리스너에 등록하는지

```sql
show parameter local_listener
```

실습 DB의 `LOCAL_LISTENER`는 빈 값입니다(Part 2-3의 PFILE에 `*.local_listener=''`). 비어 있으면 LREG는 **같은 서버의 기본 주소(TCP 1521)** 에 있는 리스너에 등록합니다. 리스너를 1522 같은 다른 포트에서 띄우면 `LOCAL_LISTENER`에 그 주소를 넣어야 동적 등록이 됩니다.

예시(실행하지 않음):

```sql
alter system set local_listener='(ADDRESS=(PROTOCOL=TCP)(HOST=localhost)(PORT=1522))' scope=both;
alter system register;
```

::: info 19c에서는
리스너 구조, 설정 파일, 동적 · 정적 등록, `lsnrctl` 명령은 19c와 같습니다. 다만 19c의 오류 메시지는 `ORA-12541: TNS:no listener`, `ORA-12514: TNS:listener does not currently know of service requested in connect descriptor`처럼 짧고, 26ai처럼 호스트 · 포트 · `CONNECTION_ID`를 알려 주지 않습니다.
:::

## 자주 하는 오해

- **많이 하는 생각:** "리스너를 멈추면 접속한 사용자가 모두 끊긴다."
  **실제로는:** 리스너는 연결을 서버 프로세스에 넘긴 뒤 빠지므로, 이미 접속한 세션은 유지됩니다. 새 접속만 실패합니다.
- **많이 하는 생각:** "`tnsping`이 OK면 DB에 접속할 수 있다."
  **실제로는:** `tnsping`은 이름 해석과 리스너 응답만 확인합니다. 서비스 등록, DB · PDB 상태, 계정은 확인하지 않습니다.
- **많이 하는 생각:** "서비스가 `status READY`면 접속된다."
  **실제로는:** 실습 7단계처럼 서비스가 READY여도 PDB가 닫혀 있으면 `ORA-01109`가 납니다.
- **많이 하는 생각:** "`tnsnames.ora`는 DB 서버에 있어야 한다."
  **실제로는:** `tnsnames.ora`는 **접속하는 쪽(클라이언트)** 이 별칭을 해석할 때 쓰는 파일입니다. 서버의 리스너는 `listener.ora`를 읽습니다. Easy Connect를 쓰면 `tnsnames.ora`가 없어도 됩니다.
- **많이 하는 생각:** "리스너 등록은 PMON이 한다."
  **실제로는:** 12c부터는 LREG가 합니다.

## 직접 해 보기

### 문제 1. 상태 읽기 ⭐

`lsnrctl status`의 `Services Summary`에서 어떤 서비스는 `status READY`, 어떤 서비스는 `status UNKNOWN`입니다. 각각 무엇을 뜻하나요?

::: details 정답 보기
`READY`는 인스턴스가 LREG로 직접 알려 온 동적 등록 서비스이고, `UNKNOWN`은 `listener.ora`의 `SID_LIST_LISTENER`에 적힌 정적 등록 서비스(인스턴스 상태를 리스너가 모름)입니다.
:::

### 문제 2. 별칭으로 접속하기 ⭐

실습 컨테이너 안에서 `tnsnames.ora`의 별칭을 써서 SHOP 사용자로 접속하는 명령을 씁니다.

::: details 정답 보기
```bash
$ sqlplus shop/Oaw_Lab_2026@FREEPDB1
```

`sqlnet.ora`의 `NAMES.DIRECTORY_PATH`에 `TNSNAMES`가 있으므로 별칭 `FREEPDB1`이 해석됩니다.
:::

### 문제 3. 오류 단계 찾기 ⭐⭐

다음 상황에서 어느 단계의 문제이고, 무엇부터 확인할까요?

1. 서버를 재부팅한 뒤 모든 애플리케이션이 `ORA-12541`을 받는다.
2. DB를 막 `STARTUP` 한 직후 1~2분 동안 `ORA-12514`가 났다가 저절로 사라졌다.
3. 개발자 PC에서만 `ORA-12154`가 나고 서버에서는 같은 별칭으로 접속된다.

::: details 정답 보기
1. 리스너가 자동으로 시작되지 않았습니다. 서버에서 `lsnrctl status` → `lsnrctl start`, 그리고 리스너 자동 시작 설정을 확인합니다.
2. 인스턴스가 뜬 뒤 LREG가 리스너에 등록하기까지의 짧은 틈입니다. 급하면 `alter system register;`
3. 개발자 PC의 `tnsnames.ora`에 그 별칭이 없거나, 클라이언트가 다른 `TNS_ADMIN` 폴더를 보고 있습니다. 개발자 PC의 설정 파일 위치와 내용을 확인하거나 Easy Connect를 씁니다.
:::

### 문제 4. 리스너 장애 재현 ⭐⭐

실습 4~6단계를 직접 해 보고, `lsnrctl start` 직후와 `alter system register` 뒤의 `lsnrctl status` 서비스 요약이 어떻게 다른지 적습니다.

::: details 정답 보기
`lsnrctl start` 직후에는 `The listener supports no services`가 나오고, `alter system register` 뒤에는 `FREE`, `FREEXDB`, `freepdb1` 등의 서비스가 `status READY`로 나옵니다. 실습 뒤에는 `lsnrctl status`로 리스너가 떠 있는지, `show pdbs`로 `FREEPDB1`이 열려 있는지 꼭 확인합니다.
:::

### 문제 5. 정적 등록이 필요한 이유 ⭐⭐⭐

원격 관리 서버에서 RMAN으로 실습 DB를 복제(DUPLICATE)하려면, 대상 인스턴스를 NOMOUNT 상태로 원격 접속해야 합니다. 실습 DB의 지금 리스너 설정으로는 왜 안 되는지, 무엇을 추가해야 하는지 설명합니다.

::: details 정답 보기
NOMOUNT 상태나 꺼진 인스턴스는 동적 등록이 없거나 제한적이어서, 원격 접속 시 리스너가 서비스를 찾지 못해 `ORA-12514`가 납니다(Part 2-2 6단계에서 확인). 실습 DB의 `listener.ora`에는 `SID_LIST_LISTENER`가 없으므로, 9단계처럼 정적 등록(`GLOBAL_DBNAME`, `ORACLE_HOME`, `SID_NAME`)을 추가하고 `lsnrctl reload` 한 뒤 그 서비스 이름으로 접속해야 합니다. 원격 SYSDBA 인증을 위해 암호 파일도 필요합니다.
:::

## 확인 퀴즈

1. 리스너의 설정 파일과, 클라이언트가 별칭을 해석할 때 쓰는 파일은 각각 무엇인가요?
2. 동적 등록은 어느 프로세스가 하며, 즉시 등록시키는 명령은 무엇인가요?
3. 정적 등록은 어디에 무엇을 적어 설정하며, 언제 필요한가요?
4. `ORA-12541`과 `ORA-12514`의 차이는 무엇인가요?
5. 리스너를 중지하면 이미 접속한 세션은 어떻게 되나요?

::: details 정답 보기
1. 리스너는 `listener.ora`, 클라이언트 별칭은 `tnsnames.ora`입니다(해석 순서는 `sqlnet.ora`).
2. LREG가 하며, `ALTER SYSTEM REGISTER`로 즉시 등록시킵니다.
3. `listener.ora`의 `SID_LIST_LISTENER`에 `GLOBAL_DBNAME` · `ORACLE_HOME` · `SID_NAME`을 적습니다. 꺼진(또는 NOMOUNT) 인스턴스에 원격으로 접속해 시작 · 복제할 때 필요합니다.
4. `ORA-12541`은 그 주소에 리스너가 없다는 것, `ORA-12514`는 리스너는 있지만 요청한 서비스가 등록되어 있지 않다는 것입니다.
5. 유지됩니다. 리스너는 연결을 서버 프로세스에 넘긴 뒤 관여하지 않기 때문입니다.
:::

## 정리

- 리스너는 서비스 이름으로 온 접속 요청을 받아 서버 프로세스에 넘겨 주고 빠지는 교환원입니다.
- 서버는 `listener.ora`, 클라이언트는 `tnsnames.ora`(또는 Easy Connect), 이름 해석 순서는 `sqlnet.ora`의 `NAMES.DIRECTORY_PATH`가 정합니다.
- 동적 등록(LREG, `READY`)은 인스턴스가 꺼지면 사라지고, 정적 등록(`SID_LIST_LISTENER`, `UNKNOWN`)은 남아 원격 시작 · 복제에 쓰입니다.
- 실습에서 리스너 중지 → `ORA-12541`, 재시작 직후 → `ORA-12514`, `ALTER SYSTEM REGISTER` 뒤 → PDB가 닫혀 있어 `ORA-01109` 순서로 오류가 바뀌었습니다.
- 접속 오류는 이름 해석 → 리스너 → 서비스 → DB 상태 → 인증 순서로 단계를 찾아 진단합니다.

## 다음 단계

Part 2를 마쳤습니다. 이제 데이터가 실제로 저장되는 곳을 다룹니다. [Part 3. 저장 구조 관리](../part3-storage/)로 넘어갑니다.
