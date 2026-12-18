---
title: '실습 환경 만들기: Docker로 Oracle Database Free 띄우기'
---

# 실습 환경 만들기: Docker로 Oracle Database Free 띄우기

<LessonMeta level="입문" :minutes="40" prev="DBA 업무의 여섯 갈래와 이 위키의 지도를 봤습니다." />

## 이번에 배울 것

- 실습에 Docker 컨테이너를 쓰는 이유와 26ai Free의 한도
- Docker Desktop 준비와 메모리 할당
- `docker run` 한 줄로 실습 DB 띄우기: 이름 · 포트 · 메모리 · 볼륨 · 암호
- `docker logs`로 `DATABASE IS READY TO USE!` 확인하기
- 컨테이너 안으로 들어가 오라클 환경 변수와 파일 위치 확인하기
- 내 PC의 SQL Developer 같은 클라이언트로 `localhost:1521/FREEPDB1`에 접속하기
- 컨테이너를 멈추고 다시 켜고, 처음부터 다시 만드는 방법

## 먼저 알아 둘 것

- **Docker**는 프로그램과 그 프로그램이 필요한 운영체제 파일을 통째로 묶은 **이미지**를 받아, 격리된 **컨테이너**로 실행해 주는 도구입니다. 오라클을 리눅스 서버에 설치하는 대신, 이미 설치와 DB 생성이 끝난 이미지를 받아 실행합니다.
- 이 위키는 커뮤니티에서 관리하는 `gvenzl/oracle-free` 이미지를 씁니다. Oracle이 직접 배포하는 이미지가 아니므로, 회사에서 쓰려면 사내 정책과 라이선스 조건을 담당 부서에 확인합니다.
- Windows 11 기준이며, PowerShell 명령은 `PS>` 뒤에 적었습니다. `PS>`는 치지 않습니다.

## 비유로 이해하기

오라클을 직접 설치하는 것은 **빈 땅에 창고를 짓는 일**입니다. 리눅스 서버를 준비하고, 사용자 · 그룹을 만들고, 커널 값을 맞추고, 설치 프로그램을 돌리고, DB를 생성해야 합니다(이 과정은 [설치와 DB 생성](../part2-instance/01-install-dbca)에서 배웁니다).

Docker 이미지를 쓰는 것은 **조립식 창고를 트럭으로 받아 내려놓는 일**입니다. 창고는 이미 다 지어져 있고, 우리는 자리(포트)와 전기 용량(메모리)과 짐을 보관할 별도 창고(볼륨)만 정해 주면 됩니다. 창고를 부숴도(컨테이너 삭제) 별도 창고에 둔 짐(데이터 파일)은 남습니다.

## 개념 설명

### 실습 DB의 구성

```mermaid
flowchart LR
  pc["내 PC<br/>Windows 11"] --> dd["Docker Desktop<br/>WSL 2"]
  dd --> ct["컨테이너 oaw-db<br/>메모리 3GB 제한"]
  ct --> inst["인스턴스 FREE<br/>CDB"]
  inst --> pdb["PDB FREEPDB1"]
  ct --> vol["볼륨 oaw-data<br/>/opt/oracle/oradata"]
  pc -->|"localhost:1521"| ct
```

내 PC의 Docker Desktop 위에서 컨테이너 `oaw-db`가 돌고, 그 안에서 오라클 인스턴스 `FREE`가 실행됩니다. 실습 대부분은 PDB `FREEPDB1`에서 합니다. 데이터 파일은 볼륨 `oaw-data`에 저장되므로 컨테이너를 지우고 다시 만들어도 DB가 남습니다. 내 PC의 프로그램은 `localhost:1521`로 컨테이너 안의 리스너에 접속합니다.

| 항목 | 값 | 뜻 |
|---|---|---|
| 이미지 | `gvenzl/oracle-free:23.26.4-full` | Oracle AI Database 26ai Free 23.26.4, 전체 기능판 |
| 컨테이너 이름 | `oaw-db` | 이 위키의 모든 명령이 이 이름을 씁니다 |
| 포트 | `1521:1521` | 내 PC의 1521번을 컨테이너의 리스너 포트 1521번에 연결 |
| 메모리 제한 | `-m 3g` | 컨테이너가 쓸 수 있는 메모리 상한 |
| 공유 메모리 | `--shm-size=1g` | 리눅스 공유 메모리(`/dev/shm`) 크기 |
| 볼륨 | `oaw-data:/opt/oracle/oradata` | 데이터 파일 · 설정 파일을 담는 저장소 |
| 암호 | `ORACLE_PASSWORD=Oaw_Lab_2026` | SYS · SYSTEM · PDBADMIN 암호(실습용 예시 값) |
| CDB / PDB | `FREE` / `FREEPDB1` | 이미지에 정해져 있는 이름 |

### 26ai Free의 한도

Oracle Database Free는 무료로 쓸 수 있는 대신 자원 한도가 있습니다(Oracle Database Free FAQ 기준).

| 항목 | 한도 | 넘으면 |
|---|---|---|
| CPU | 포그라운드 프로세스 기준 2개 | 더 많은 코어가 있어도 2개만 씀(이 실습 DB의 `cpu_count`는 2) |
| 메모리 | SGA + PGA 합계 2GB | 이 실습 DB는 `sga_target` 1536M + `pga_aggregate_target` 512M = 2GB |
| 사용자 데이터 | 12GB | `ORA-12954` 오류 |
| 패치 | 제공되지 않음 | 새 버전 이미지로 바꿔야 함 |

DB 자체는 SGA + PGA 2GB를 쓰지만, 오라클 프로세스와 운영체제가 쓰는 메모리가 더 있으므로 컨테이너에는 3GB를 줍니다. 이 위키를 쓰는 동안 실제로 측정한 컨테이너 메모리 사용량은 약 1.4GB였습니다(실행할 때마다 다릅니다).

::: info 19c에서는
19c는 Free 버전이 없습니다. 실습용으로 무료로 쓸 수 있는 19c는 없고, Enterprise Edition · Standard Edition 2를 라이선스 조건에 따라 설치해야 합니다. 이전 무료판인 21c XE도 있지만 이 위키는 26ai Free를 기준으로 합니다. 운영에 어떤 에디션을 쓸 수 있는지는 담당 부서 · 라이선스 계약을 확인합니다.
:::

### 볼륨이 중요한 이유

컨테이너 안의 파일은 컨테이너를 지우면 함께 사라집니다. 그래서 데이터 파일이 들어 있는 `/opt/oracle/oradata`를 Docker **볼륨**에 연결합니다. 이 이미지는 SPFILE · 암호 파일 · 리스너 설정 파일도 볼륨 안의 `dbconfig` 폴더에 두고, 원래 위치에는 링크만 둡니다(아래 실습 4단계에서 확인합니다). 그래서 볼륨만 남아 있으면 컨테이너를 새로 만들어도 같은 DB가 그대로 뜹니다.

## 실습

### 1단계. Docker Desktop 준비

**무엇을 확인하나:** Docker가 동작하고 메모리가 충분한지

1. Docker Desktop을 설치하고 실행합니다(WSL 2 백엔드 사용).
2. 메모리가 부족하면 Docker Desktop이 쓰는 WSL 2 메모리를 늘립니다. 기본값은 PC 메모리의 절반 정도이므로 8GB PC라면 약 4GB입니다. 3GB 컨테이너를 띄우기에는 빠듯하므로 다른 프로그램을 줄이거나 16GB PC를 권합니다.
3. PowerShell에서 버전을 확인합니다.

```powershell
PS> docker version --format '{{.Server.Version}}'
```

버전 숫자가 나오면 Docker 엔진이 실행 중입니다. 오류가 나면 Docker Desktop을 먼저 실행합니다.

### 2단계. 볼륨 만들고 컨테이너 띄우기

**무엇을 확인하나:** 컨테이너가 만들어져 실행 중인지

```powershell
PS> docker volume create oaw-data
PS> docker run -d --name oaw-db `
      -p 1521:1521 `
      -m 3g --shm-size=1g `
      -e ORACLE_PASSWORD=Oaw_Lab_2026 `
      -v oaw-data:/opt/oracle/oradata `
      gvenzl/oracle-free:23.26.4-full
```

- PowerShell에서 줄을 나눌 때는 줄 끝에 백틱(`` ` ``)을 붙입니다. 한 줄로 이어 써도 됩니다.
- 처음 실행하면 이미지(이 실습 PC에서 4.58GB)를 내려받으므로 네트워크에 따라 몇 분 걸립니다.

```powershell
PS> docker ps --filter name=oaw-db
```

```text
NAMES     IMAGE                             STATUS          PORTS
oaw-db    gvenzl/oracle-free:23.26.4-full   Up 29 minutes   0.0.0.0:1521->1521/tcp
```

위 출력은 실습 컨테이너에서 `--format`으로 열을 골라 본 결과입니다. `STATUS`가 `Up`이면 컨테이너가 실행 중입니다. 그렇다고 DB가 다 뜬 것은 아닙니다. 다음 단계에서 로그를 봅니다.

::: warning 암호를 명령줄에 넣는 것
`-e ORACLE_PASSWORD=...`로 준 값은 `docker inspect`나 컨테이너의 환경 변수에서 누구나 볼 수 있습니다. 실습용 PC에서만 이렇게 쓰고, 운영 환경에서는 비밀 관리 도구를 씁니다.
:::

### 3단계. `docker logs`로 준비 완료 확인

**무엇을 확인하나:** DB가 접속을 받을 준비가 됐는지

```powershell
PS> docker logs -f oaw-db
```

`-f`는 로그를 계속 따라가며 보여 줍니다. 처음 띄울 때의 실제 로그 앞부분입니다(중간을 줄였습니다).

```text
CONTAINER: starting up...
CONTAINER: first database startup, initializing...
CONTAINER: uncompressing database data files, please wait...
CONTAINER: done uncompressing database data files, duration: 317 seconds.
CONTAINER: starting up Oracle Database...

LSNRCTL for Linux: Version 23.26.4.0.0 - Production on 17-DEC-2026 07:58:40
...
Listening on: (DESCRIPTION=(ADDRESS=(PROTOCOL=tcp)(HOST=f1507735200e)(PORT=1521)))
...
The listener supports no services
The command completed successfully
ORACLE instance started.

Total System Global Area 1603452272 bytes
Fixed Size		    5086576 bytes
Variable Size		  436207616 bytes
Database Buffers	 1157627904 bytes
Redo Buffers		    4530176 bytes
Database mounted.
Database opened.
...
CONTAINER: Resetting SYS and SYSTEM passwords.

User altered.


User altered.


#########################
DATABASE IS READY TO USE!
#########################
```

로그를 위에서 아래로 읽으면 DB가 뜨는 순서가 보입니다.

1. 데이터 파일 압축 해제(처음 한 번만, 이 PC에서 317초)
2. **리스너 시작** — 이때는 아직 `The listener supports no services`(등록된 서비스 없음)입니다.
3. **인스턴스 시작**(SGA 할당) → **마운트** → **오픈** — Part 2-2에서 배울 STARTUP 세 단계가 그대로 찍혀 있습니다.
4. SYS · SYSTEM 암호를 `ORACLE_PASSWORD` 값으로 바꿈
5. **`DATABASE IS READY TO USE!`** — 이 줄이 나오면 접속할 수 있습니다.

그 뒤로는 경고 로그(alert log) 내용이 계속 이어집니다. `Ctrl+C`로 따라가기를 멈춰도 컨테이너는 계속 돕니다. 시각과 호스트 이름(`f1507735200e`)은 실행할 때마다 다릅니다.

### 4단계. 컨테이너 안으로 들어가기

**무엇을 확인하나:** 오라클 환경 변수와 주요 파일 위치

```powershell
PS> docker exec -it oaw-db bash
```

이제 컨테이너 안의 리눅스 셸입니다. 프롬프트의 사용자는 `oracle`입니다. 오라클 관련 환경 변수를 봅니다.

```bash
$ env | grep ^ORACLE
```

```text
ORACLE_SID=FREE
ORACLE_BASE=/opt/oracle
ORACLE_HOME=/opt/oracle/product/26ai/dbhomeFree
ORACLE_PASSWORD=Oaw_Lab_2026
ORACLE_BASE_HOME=/opt/oracle/product/26ai/dbhomeFree
ORACLE_BASE_CONFIG=/opt/oracle/product/26ai/dbhomeFree
```

| 변수 | 값 | 뜻 |
|---|---|---|
| `ORACLE_SID` | FREE | 접속할 인스턴스 이름. `/ as sysdba`로 접속할 때 이 값으로 인스턴스를 찾습니다 |
| `ORACLE_BASE` | `/opt/oracle` | 오라클 관련 파일의 최상위 폴더. 진단 로그(ADR)도 이 아래에 생깁니다 |
| `ORACLE_HOME` | `/opt/oracle/product/26ai/dbhomeFree` | 오라클 소프트웨어(실행 파일 · 라이브러리)가 설치된 폴더 |

데이터 파일이 있는 폴더를 봅니다.

```bash
$ ls -la /opt/oracle/oradata/FREE
```

```text
total 2516920
drwxr-xr-x 4 oracle oinstall       4096 Nov 17 19:14 .
drwxrwxrwx 4 oracle oinstall       4096 Dec 17 07:58 ..
drwxr-xr-x 2 oracle oinstall       4096 Nov 17 19:16 FREEPDB1
-rwxr-xr-x 1 oracle oinstall   18792448 Dec 17 07:59 control01.ctl
-rwxr-xr-x 1 oracle oinstall   18792448 Dec 17 07:59 control02.ctl
drwxr-xr-x 2 oracle oinstall       4096 Nov 17 19:14 pdbseed
-rwxr-xr-x 1 oracle oinstall  209715712 Dec 17 07:59 redo01.log
-rwxr-xr-x 1 oracle oinstall  209715712 Dec 17 07:59 redo02.log
-rwxr-xr-x 1 oracle oinstall  209715712 Dec 17 07:59 redo03.log
-rwxr-xr-x 1 oracle oinstall  713039872 Dec 17 07:59 sysaux01.dbf
-rwxr-xr-x 1 oracle oinstall 1132470272 Dec 17 07:59 system01.dbf
-rwxr-xr-x 1 oracle oinstall   20979712 Nov 17 19:15 temp01.dbf
-rwxr-xr-x 1 oracle oinstall   36708352 Dec 17 07:59 undotbs01.dbf
-rwxr-xr-x 1 oracle oinstall    7348224 Dec 17 07:59 users01.dbf
```

`.ctl`은 컨트롤 파일, `.log`는 온라인 리두 로그, `.dbf`는 데이터 파일입니다. 이 세 종류가 "데이터베이스"를 이루는 파일이라는 것을 [인스턴스와 데이터베이스](../part1-architecture/01-instance-database)에서 배웁니다. `FREEPDB1`과 `pdbseed` 폴더에는 각 PDB의 데이터 파일이 있습니다.

파라미터 파일 폴더(`$ORACLE_HOME/dbs`)를 보면 이 이미지가 설정 파일을 볼륨에 두는 방식이 보입니다.

```bash
$ ls -la $ORACLE_HOME/dbs
```

```text
total 18380
drwxr-xr-x 1 oracle oinstall     4096 Dec 18 01:56 .
drwxrwxr-x 1 oracle oinstall     4096 Dec 18 01:56 ..
-rw-rw---- 1 oracle oinstall     1544 Dec 18 01:56 hc_FREE.dat
-rw-r----- 1 oracle oinstall     3079 May 14  2015 init.ora
-rw-r----- 1 oracle oinstall       24 Nov 17 19:13 lkFREE
lrwxrwxrwx 1 oracle oinstall       43 Dec 18 01:40 orapwFREE -> /opt/oracle/oradata/dbconfig/FREE/orapwFREE
-rw-r----- 1 oracle oinstall 18792448 Dec 18 01:57 snapcf_FREE.f
lrwxrwxrwx 1 oracle oinstall       48 Dec 18 01:40 spfileFREE.ora -> /opt/oracle/oradata/dbconfig/FREE/spfileFREE.ora
```

`spfileFREE.ora`(서버 파라미터 파일)와 `orapwFREE`(암호 파일)가 `->`로 볼륨 안의 `dbconfig` 폴더를 가리키는 링크입니다. `snapcf_FREE.f`는 RMAN 백업 실습(Part 7) 뒤에 생긴 스냅숏 컨트롤 파일이라 처음에는 없을 수 있습니다.

::: info 이 컨테이너에 없는 명령
이 이미지는 크기를 줄이려고 `ps`, `free` 같은 명령을 넣지 않았습니다. 실제로 실행하면 이렇게 나옵니다.

```text
/tmp/lab00.sh: line 14: free: command not found
/tmp/lab00.sh: line 54: ps: command not found
```

프로세스는 SQL로 `V$PROCESS`를, 메모리는 내 PC에서 `docker stats oaw-db --no-stream`을 보면 됩니다. 일반 리눅스 서버에서는 `ps -ef | grep pmon`처럼 확인하는 것이 보통입니다.
:::

### 5단계. SQL*Plus로 첫 접속

**무엇을 확인하나:** 컨테이너 안에서 DB에 접속되는지

```bash
$ sqlplus / as sysdba
```

```text
SQL*Plus: Release 23.26.4.0.0 - Production on Thu Dec 17 07:59:53 2026
Version 23.26.4.0.0

Copyright (c) 1982, 2026, Oracle.  All rights reserved.


Connected to:
Oracle AI Database 26ai Free Release 23.26.4.0.0 - Develop, Learn, and Run for Free
Version 23.26.4.0.0
```

`Connected to:`가 나오면 성공입니다. `exit`로 나옵니다. 접속 방식은 다음 레슨에서 자세히 봅니다.

내 PC에서 컨테이너 셸을 거치지 않고 바로 SQL*Plus를 띄울 수도 있습니다.

```powershell
PS> docker exec -it oaw-db sqlplus / as sysdba
```

### 6단계. 내 PC의 클라이언트로 접속하기

**무엇을 확인하나:** 포트 연결이 동작하는지

SQL Developer, DBeaver 같은 GUI 도구에서 새 연결을 만들고 다음 값을 넣습니다.

| 항목 | 값 |
|---|---|
| 사용자 이름 | `system` (또는 실습 스키마 `shop`) |
| 암호 | `Oaw_Lab_2026` |
| 호스트 | `localhost` |
| 포트 | `1521` |
| 서비스 이름 | `FREEPDB1` (SID가 아니라 **서비스 이름**을 고릅니다) |

한 줄로 쓰는 Easy Connect 형식으로는 `localhost:1521/FREEPDB1`입니다. 내 PC에 Oracle Instant Client의 SQL*Plus가 있다면 이렇게 접속합니다.

```powershell
PS> sqlplus system/Oaw_Lab_2026@//localhost:1521/FREEPDB1
```

::: tip SID와 서비스 이름
`FREE`는 인스턴스 이름(SID)이고, `FREEPDB1`은 PDB의 서비스 이름입니다. PDB에는 SID로 접속할 수 없으므로 클라이언트 설정에서 반드시 "서비스 이름"을 고릅니다. 이 차이는 [리스너와 접속](../part2-instance/05-listener-tns)에서 다룹니다.
:::

### 7단계. 멈추기 · 다시 켜기 · 처음부터 다시 만들기

**무엇을 확인하나:** 컨테이너 생명 주기와 데이터 보존

```powershell
PS> docker stop oaw-db
PS> docker start oaw-db
```

`docker stop`은 컨테이너 안의 DB를 종료한 뒤 컨테이너를 멈춥니다. 다시 `docker start` 하면 두 번째부터는 압축 해제 없이 바로 뜨고, `docker logs`에 다시 `DATABASE IS READY TO USE!`가 찍힙니다.

::: danger 처음부터 다시 만들기 (볼륨 삭제)
실습 중 DB를 되살릴 수 없을 만큼 망가뜨렸다면 컨테이너와 볼륨을 지우고 2단계부터 다시 합니다. **볼륨을 지우면 그동안 만든 테이블과 백업이 모두 사라지고 되돌릴 수 없습니다.** 반드시 실습 컨테이너인지 이름을 확인합니다.

```powershell
PS> docker ps -a --filter name=oaw-db
PS> docker rm -f oaw-db
PS> docker volume rm oaw-data
```

1. 첫 줄로 지울 대상이 `oaw-db`인지 확인합니다.
2. 남겨야 할 데이터가 있다면 먼저 Data Pump로 내보냅니다([Part 6-1](../part6-movement/01-expdp)).
3. 컨테이너만 지우고(`docker rm -f`) 볼륨을 남기면, 다시 `docker run` 했을 때 같은 DB가 그대로 뜹니다.
:::

## 자주 하는 오해

- **많이 하는 생각:** "`docker ps`에 `Up`이 보이면 바로 접속할 수 있다."
  **실제로는:** 컨테이너가 돌기 시작한 것일 뿐, DB는 아직 압축 해제나 오픈 중일 수 있습니다. `docker logs`에서 `DATABASE IS READY TO USE!`를 확인해야 합니다. 그 전에 접속하면 `ORA-12514`(서비스가 리스너에 아직 등록되지 않음)가 납니다.
- **많이 하는 생각:** "컨테이너를 지우면 DB도 사라진다."
  **실제로는:** 데이터 파일과 설정 파일이 볼륨 `oaw-data`에 있으므로 컨테이너만 지우면 DB는 남습니다. 볼륨까지 지워야 사라집니다.
- **많이 하는 생각:** "메모리를 많이 주면 DB가 그만큼 더 쓴다."
  **실제로는:** Free 버전은 SGA + PGA를 2GB까지만 씁니다. 컨테이너에 8GB를 줘도 DB가 쓰는 양은 늘지 않습니다.
- **많이 하는 생각:** "클라이언트 접속 설정에 SID로 `FREEPDB1`을 넣으면 된다."
  **실제로는:** `FREEPDB1`은 서비스 이름입니다. SID 칸에 넣으면 접속이 되지 않습니다.

## 직접 해 보기

### 문제 1. 준비 완료 줄만 찾기 ⭐

`docker logs` 전체를 보지 않고 `DATABASE IS READY TO USE!` 줄이 있는지만 확인하는 PowerShell 명령을 써 봅니다.

::: details 정답 보기
```powershell
PS> docker logs oaw-db 2>&1 | Select-String 'READY TO USE'
```

`2>&1`은 오류 출력도 함께 넘기기 위해 붙입니다. 줄이 하나 이상 나오면 준비가 끝난 것입니다. 컨테이너를 여러 번 재시작했다면 시작할 때마다 한 줄씩 나옵니다.
:::

### 문제 2. 메모리 사용량 보기 ⭐

컨테이너가 지금 메모리를 얼마나 쓰고 있고 상한이 얼마인지 확인합니다.

::: details 정답 보기
```powershell
PS> docker stats oaw-db --no-stream
```

`MEM USAGE / LIMIT` 열에 사용량과 상한(`3GiB`)이 나옵니다. 이 위키를 쓸 때는 약 1.4GiB였습니다.
:::

### 문제 3. 볼륨이 데이터를 지키는지 확인하기 ⭐⭐

컨테이너만 지우고 다시 만들었을 때 DB가 남아 있는지 확인하는 순서를 적어 봅니다. (실제로 해 볼 때는 실습 컨테이너인지 꼭 확인합니다)

::: details 정답 보기
1. `docker rm -f oaw-db`로 컨테이너만 지웁니다(볼륨은 그대로).
2. 2단계의 `docker run` 명령을 같은 볼륨 이름으로 다시 실행합니다.
3. `docker logs`에 압축 해제 줄 없이 바로 시작 로그가 나오는지 봅니다.
4. 접속해서 전에 만든 테이블(예: Part 1-4의 `SHOP.ORDERS`)이 남아 있는지 조회합니다.
:::

### 문제 4. 포트를 바꿔 띄우기 ⭐⭐⭐

내 PC의 1521번 포트를 이미 다른 프로그램이 쓰고 있다면 어떻게 해야 할까요? 내 PC 쪽 포트를 1522로 바꾸는 `docker run` 옵션과 그때의 Easy Connect 문자열을 적습니다.

::: details 정답 보기
`-p 1522:1521`로 바꿉니다. 앞이 내 PC 포트, 뒤가 컨테이너 안 포트입니다. 컨테이너 안의 리스너는 그대로 1521번을 씁니다.

내 PC에서 접속할 때는 `localhost:1522/FREEPDB1`을 씁니다. 컨테이너 안에서 접속할 때는 여전히 `localhost:1521/FREEPDB1`입니다.
:::

## 확인 퀴즈

1. 이 위키의 실습 컨테이너 이름, CDB 이름, PDB 이름은 무엇인가요?
2. DB가 접속을 받을 준비가 됐는지 확인하려면 어떤 명령으로 어떤 줄을 찾나요?
3. 26ai Free의 메모리 · 사용자 데이터 한도는 얼마이며, 데이터 한도를 넘으면 어떤 오류가 나나요?
4. 볼륨 `oaw-data`를 컨테이너의 어느 경로에 연결하며, 왜 그렇게 하나요?
5. `ORACLE_HOME`과 `ORACLE_SID`는 각각 무엇을 가리키나요?

::: details 정답 보기
1. 컨테이너 `oaw-db`, CDB `FREE`, PDB `FREEPDB1`입니다.
2. `docker logs oaw-db`에서 `DATABASE IS READY TO USE!` 줄을 찾습니다.
3. SGA + PGA 합계 2GB, 사용자 데이터 12GB이며, 데이터 한도를 넘으면 `ORA-12954`가 납니다(Oracle Database Free FAQ 기준).
4. `/opt/oracle/oradata`에 연결합니다. 데이터 파일과 이 이미지의 설정 파일(`dbconfig`)이 여기에 있어서, 컨테이너를 지우고 다시 만들어도 DB가 보존됩니다.
5. `ORACLE_HOME`은 오라클 소프트웨어가 설치된 폴더, `ORACLE_SID`는 접속할 인스턴스 이름입니다.
:::

## 정리

- 실습 DB는 `docker run`으로 띄운 컨테이너 `oaw-db`(26ai Free 23.26.4, 메모리 3GB 제한, 볼륨 `oaw-data`)입니다.
- `docker logs`에 `DATABASE IS READY TO USE!`가 나와야 접속할 수 있고, 그 앞의 로그에는 리스너 시작 → 인스턴스 시작 → 마운트 → 오픈 순서가 찍힙니다.
- `docker exec -it oaw-db bash`로 들어가면 `ORACLE_HOME`, `ORACLE_SID`와 데이터 파일 · 파라미터 파일 위치를 볼 수 있습니다.
- 내 PC의 클라이언트는 `localhost:1521/FREEPDB1`(서비스 이름)로 접속합니다.
- 볼륨을 지우면 DB가 사라지므로, 처음부터 다시 만들 때만 지웁니다.

## 다음 단계

실습 DB가 떴습니다. [SQL*Plus로 접속하기: SYS · SYSTEM · SYSDBA](./03-sqlplus)에서 여러 방식으로 접속해 봅니다.
