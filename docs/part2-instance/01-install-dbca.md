---
title: '설치와 데이터베이스 생성: OUI · DBCA 개요'
---

# 설치와 데이터베이스 생성: OUI · DBCA 개요

<LessonMeta level="초급" :minutes="35" prev="CDB · PDB 구조와 공통 · 로컬 사용자, PDB 만들기 · 열기 · 저장 상태를 배웠습니다." />

## 이번에 배울 것

- "소프트웨어 설치"와 "데이터베이스 생성"이 서로 다른 단계라는 것
- 19c 리눅스 설치의 사전 준비: OS 사용자 · 그룹, 커널 값, 패키지
- OFA(Optimal Flexible Architecture) 디렉터리 구조와 환경 변수
- OUI(Oracle Universal Installer)로 소프트웨어 설치하기: 흐름과 `root.sh`
- NETCA로 리스너 만들기, DBCA(Database Configuration Assistant)로 DB 만들기
- DBCA에서 고르는 값 중 나중에 바꾸기 어려운 것(문자 집합, 블록 크기)
- 실습 컨테이너가 이 과정을 어떻게 미리 끝내 두었는지

## 먼저 알아 둘 것

- 이 레슨에는 **실습이 없습니다.** 실습 DB는 Docker 이미지에 이미 설치 · 생성되어 있기 때문입니다. 19c 설치 명령은 모두 **예시(실행하지 않음)** 로 표시했습니다. 실습 컨테이너에서 확인한 출력만 실제 출력입니다.
- `ORACLE_HOME`(소프트웨어 위치)과 `ORACLE_SID`(인스턴스 이름)는 [실습 환경 만들기](../part0-start/02-lab-setup)에서 봤습니다.
- 데이터베이스 = 데이터 파일 · 컨트롤 파일 · 리두 로그 파일([인스턴스와 데이터베이스](../part1-architecture/01-instance-database)).

## 비유로 이해하기

**공장 짓기**를 생각해 봅니다.

1. **부지 정리**(사전 준비): 땅을 고르고 전기 · 수도를 끌어옵니다. 리눅스에 사용자 · 그룹을 만들고 커널 값과 패키지를 맞추는 일입니다.
2. **기계 설치**(OUI, 소프트웨어 설치): 공장 건물에 생산 기계를 들여놓습니다. `ORACLE_HOME`에 실행 파일과 라이브러리를 까는 일입니다. 기계만 있고 아직 생산은 없습니다.
3. **생산 라인 가동**(DBCA, DB 생성): 기계를 써서 실제 제품 창고(데이터 파일 · 컨트롤 파일 · 리두 로그)를 만들고 라인을 돌립니다.

기계 한 세트(`ORACLE_HOME` 하나)로 생산 라인(DB) 여러 개를 돌릴 수도 있고, 기계를 새 모델로 바꿀 때(패치 · 업그레이드)는 새 기계를 옆에 설치한 뒤 라인을 옮깁니다(Part 8-6).

## 개념 설명

### 전체 흐름

```mermaid
flowchart TD
  p1["1 사전 준비<br/>OS 사용자 · 그룹 · 커널 값 · 패키지"] --> p2["2 디렉터리 · 환경 변수<br/>OFA 구조"]
  p2 --> p3["3 소프트웨어 설치<br/>OUI(runInstaller) → root.sh"]
  p3 --> p4["4 패치 적용<br/>릴리스 업데이트(RU)"]
  p4 --> p5["5 리스너 생성<br/>NETCA"]
  p5 --> p6["6 DB 생성<br/>DBCA"]
  p6 --> p7["7 생성 후 점검<br/>oratab · 접속 · 백업"]
```

1~4는 **소프트웨어**의 일이고, 5~7이 **데이터베이스**의 일입니다. 설치(OUI)와 생성(DBCA)은 따로 실행되는 별개의 도구라는 점이 시험에 자주 나옵니다.

| 도구 | 하는 일 | 실행 파일 |
|---|---|---|
| OUI(Oracle Universal Installer) | 오라클 소프트웨어 설치 · 제거, 인벤토리 관리 | `$ORACLE_HOME/runInstaller` |
| NETCA(Net Configuration Assistant) | 리스너 · 이름 해석 방법 설정 | `$ORACLE_HOME/bin/netca` |
| DBCA(Database Configuration Assistant) | DB 생성 · 삭제 · 템플릿 관리, PDB 생성 | `$ORACLE_HOME/bin/dbca` |
| OPatch | 패치 적용 · 조회 | `$ORACLE_HOME/OPatch/opatch` |

실습 컨테이너에도 이 도구들이 들어 있습니다. Part 0-2에서 `$ORACLE_HOME/bin`을 조회했을 때 `dbca`, `netca`, `lsnrctl`, `sqlplus`, `rman` 등이 보였고, `$ORACLE_HOME/OPatch` 폴더에는 `datapatch` 등이 있었습니다.

### 1단계. 사전 준비

19c를 Oracle Linux 8에 설치한다고 가정합니다.

**OS 그룹**은 오라클의 관리 권한과 연결됩니다. OS 사용자가 어느 그룹에 속하느냐에 따라 `/ as sysdba` 같은 OS 인증이 허용됩니다([SQL*Plus로 접속하기](../part0-start/03-sqlplus)).

| OS 그룹 | 역할 | 연결되는 관리 권한 |
|---|---|---|
| `oinstall` | 오라클 인벤토리 소유(설치 · 패치 권한) | - |
| `dba` | OSDBA 그룹 | SYSDBA |
| `oper` | OSOPER 그룹 | SYSOPER |
| `backupdba` | OSBACKUPDBA 그룹 | SYSBACKUP |
| `dgdba` | OSDGDBA 그룹 | SYSDG |
| `kmdba` | OSKMDBA 그룹 | SYSKM |

Oracle Linux에서는 **preinstall 패키지** 하나로 `oracle` 사용자, 기본 그룹, 커널 파라미터(`/etc/sysctl.conf`의 공유 메모리 · 세마포어 값), 자원 제한(`limits.conf`), 필요한 패키지를 한꺼번에 맞출 수 있습니다.

예시(실행하지 않음, root로 실행):

```bash
$ dnf install -y oracle-database-preinstall-19c
$ id oracle
```

`id oracle` 결과에 `oinstall`, `dba` 등이 보이면 준비된 것입니다. Red Hat 계열이 아닌 OS나 preinstall 패키지를 쓸 수 없는 환경에서는 설치 문서의 사전 요구사항 표를 보고 하나씩 맞춥니다. 지원 OS와 커널 버전은 버전마다 다르므로 반드시 설치 문서에서 확인합니다.

### 2단계. OFA 디렉터리와 환경 변수

**OFA**(Optimal Flexible Architecture)는 오라클이 권장하는 디렉터리 이름 규칙입니다. 여러 버전과 여러 DB를 한 서버에 두어도 헷갈리지 않게 합니다.

| 경로(19c 예) | 뜻 | 실습 컨테이너의 대응 경로 |
|---|---|---|
| `/u01/app/oracle` | `ORACLE_BASE` | `/opt/oracle` |
| `/u01/app/oracle/product/19.0.0/dbhome_1` | `ORACLE_HOME` | `/opt/oracle/product/26ai/dbhomeFree` |
| `/u01/app/oraInventory` | 중앙 인벤토리(설치된 홈 목록) | `/opt/oracle/oraInventory` |
| `/u01/app/oracle/oradata/ORCL` | 데이터 파일 | `/opt/oracle/oradata/FREE` |
| `/u01/app/oracle/admin/ORCL/adump` | 감사 파일 등 DB별 관리 파일 | `/opt/oracle/admin/FREE` |
| `/u01/app/oracle/fast_recovery_area` | 빠른 복구 영역(FRA) | (Part 3-6에서 설정) |
| `/u01/app/oracle/diag` | ADR(경고 로그 · 트레이스) | `/opt/oracle/diag` |

경로 이름의 `u01`, `dbhome_1`은 관례일 뿐 바꿀 수 있습니다. 중요한 것은 **소프트웨어(`ORACLE_HOME`)와 데이터(`oradata`)를 나눠 두는 것**입니다. 운영에서는 데이터 파일 · 리두 로그 · FRA를 서로 다른 디스크에 두는 것이 보통입니다.

oracle 사용자의 `~/.bash_profile`에 환경 변수를 둡니다.

예시(실행하지 않음):

```bash
$ cat ~/.bash_profile
export ORACLE_BASE=/u01/app/oracle
export ORACLE_HOME=$ORACLE_BASE/product/19.0.0/dbhome_1
export ORACLE_SID=ORCL
export PATH=$ORACLE_HOME/bin:$PATH
```

실습 컨테이너의 `/opt/oracle` 아래를 보면 같은 구조가 보입니다(이 레슨을 쓰면서 확인한 실제 출력입니다).

```bash
$ ls /opt/oracle
```

```text
admin
audit
cfgtoollogs
container-entrypoint.sh
createAppUser
createDatabase
diag
healthcheck.sh
oraInventory
oradata
product
resetPassword
```

`admin`, `diag`, `oraInventory`, `oradata`, `product`가 OFA 구조이고, `container-entrypoint.sh`, `createDatabase`, `healthcheck.sh` 같은 스크립트는 이 Docker 이미지가 추가한 것입니다. `cfgtoollogs`에는 DBCA · NETCA 같은 설정 도구의 로그가 남습니다.

### 3단계. OUI로 소프트웨어 설치

18c부터 오라클 DB 소프트웨어는 **이미지 기반 설치**입니다. 내려받은 zip 파일을 `ORACLE_HOME` 위치에 그대로 풀고, 그 안의 `runInstaller`를 실행합니다.

예시(실행하지 않음, oracle 사용자로 실행):

```bash
$ mkdir -p /u01/app/oracle/product/19.0.0/dbhome_1
$ cd /u01/app/oracle/product/19.0.0/dbhome_1
$ unzip -q /tmp/LINUX.X64_193000_db_home.zip
$ ./runInstaller
```

OUI 화면에서 고르는 주요 항목은 다음과 같습니다.

| OUI 항목 | 고르는 값(일반적인 예) | 설명 |
|---|---|---|
| Configuration Option | **Set Up Software Only** | 소프트웨어만 설치하고 DB는 나중에 DBCA로 만듦(권장) |
| Database Installation Option | Single instance | RAC가 아닌 단일 인스턴스 |
| Database Edition | Enterprise / Standard Edition 2 | **라이선스에 맞게** |
| Oracle Base | `/u01/app/oracle` | |
| Inventory Directory | `/u01/app/oraInventory` | 처음 설치할 때만 묻습니다 |
| OS Groups | dba · oper · backupdba ... | 위 그룹 표 |
| Prerequisite Checks | 경고 확인 | 실패 항목은 고치고 다시 검사 |

설치가 끝나면 OUI가 **root로 스크립트를 실행하라**고 안내합니다.

| 스크립트 | 언제 | 하는 일 |
|---|---|---|
| `/u01/app/oraInventory/orainstRoot.sh` | 서버에 처음 설치할 때만 | 인벤토리 권한 설정, `/etc/oraInst.loc` 생성 |
| `$ORACLE_HOME/root.sh` | 홈을 설치할 때마다 | `/etc/oratab` 생성, `dbhome` · `oraenv` 같은 도구를 `/usr/local/bin`에 복사 |

실습 컨테이너의 인벤토리 폴더에도 같은 파일이 있습니다.

```bash
$ ls /opt/oracle/oraInventory
```

```text
ContentsXML
logs
oraInst.loc
orainstRoot.sh
```

::: warning 라이선스
설치할 에디션(Enterprise · Standard Edition 2)과 옵션(파티셔닝, RAC, Diagnostics · Tuning Pack 등)은 라이선스 계약에 따라 정해집니다. 설치 화면에서 고를 수 있다고 해서 쓸 수 있는 것은 아닙니다. 담당 부서 · 라이선스 계약을 먼저 확인합니다.
:::

### 4단계. 패치 적용

19c는 분기마다 **릴리스 업데이트**(RU, Release Update)가 나옵니다. 운영 DB는 보통 **DB를 만들기 전에** 최신 RU를 홈에 적용합니다. DB를 만든 뒤에 적용하면 `datapatch`로 DB 안의 딕셔너리까지 갱신해야 하므로 단계가 늘어납니다. 패치 절차는 [패치와 업그레이드](../part8-operation/06-patch-upgrade)에서 다룹니다. 26ai Free는 패치가 제공되지 않으므로 새 버전 이미지로 바꿉니다.

### 5단계. NETCA로 리스너 만들기

**리스너**는 바깥에서 오는 접속 요청을 받아 DB로 이어 주는 프로세스입니다. NETCA로 기본 리스너(`LISTENER`, TCP 1521)를 만들면 `$ORACLE_HOME/network/admin/listener.ora`가 생깁니다.

예시(실행하지 않음):

```bash
$ netca -silent -responsefile $ORACLE_HOME/assistants/netca/netca.rsp
$ lsnrctl status
```

리스너 구성 파일과 접속 오류 진단은 [리스너와 접속](./05-listener-tns)에서 실습 컨테이너로 직접 해 봅니다.

### 6단계. DBCA로 데이터베이스 만들기

DBCA는 GUI로도, 응답 파일이나 명령줄 옵션을 준 **silent 모드**로도 실행할 수 있습니다. DBCA가 묻는 항목 가운데 특히 신중해야 할 것들입니다.

| 항목 | 고르는 값(예) | 나중에 바꾸기 |
|---|---|---|
| DB 종류 | CDB + PDB 1개 | non-CDB → CDB 전환은 별도 작업 |
| 전역 DB 이름 · SID | `ORCL` | DB 이름 변경은 큰 작업 |
| **문자 집합** | **AL32UTF8**(유니코드) | **매우 어려움**(데이터 이전 수준). 처음부터 AL32UTF8을 권장 |
| 국가별 문자 집합 | AL16UTF16 | 어려움 |
| **블록 크기**(`DB_BLOCK_SIZE`) | 8192 | **불가능**(DB를 다시 만들어야 함) |
| 저장소 | 파일 시스템 또는 ASM | 이전 작업 필요 |
| FRA · 아카이브 로그 모드 | FRA 지정, ARCHIVELOG | 나중에 바꿀 수 있음(Part 3-6) |
| 메모리 | ASMM, SGA · PGA 크기 | 파라미터로 바꿀 수 있음(Part 2-3) |
| 샘플 스키마 | 운영은 설치 안 함 | - |
| 관리 계정 암호 | SYS · SYSTEM · PDBADMIN | 바꿀 수 있음 |

블록 크기는 정말 바꿀 수 없습니다. Part 2-3의 실습에서 SPFILE에 `DB_BLOCK_SIZE`를 바꿔 넣으려 하면 `ORA-32016: parameter "db_block_size" cannot be updated in SPFILE`이 나는 것을 직접 봅니다.

19c에서 CDB 하나와 PDB 하나를 silent 모드로 만드는 명령의 예입니다.

예시(실행하지 않음):

```bash
$ dbca -silent -createDatabase \
    -templateName General_Purpose.dbc \
    -gdbName ORCL -sid ORCL \
    -createAsContainerDatabase true -numberOfPDBs 1 -pdbName ORCLPDB1 \
    -sysPassword Oaw_Lab_2026 -systemPassword Oaw_Lab_2026 -pdbAdminPassword Oaw_Lab_2026 \
    -characterSet AL32UTF8 -nationalCharacterSet AL16UTF16 \
    -storageType FS -datafileDestination /u02/oradata \
    -enableArchive true -recoveryAreaDestination /u03/fra -recoveryAreaSize 20480 \
    -memoryMgmtType auto_sga -totalMemory 4096 \
    -emConfiguration NONE
```

옵션 이름과 지원 여부는 버전마다 조금씩 다르므로 `dbca -silent -createDatabase -help`로 확인합니다. 명령줄에 암호를 쓰면 셸 기록에 남으므로, 운영에서는 응답 파일을 권한을 제한해 쓰거나 대화형으로 입력합니다.

DBCA가 DB를 만들면서 하는 일은 대략 이렇습니다.

1. 파라미터 파일 생성 → 인스턴스 시작(NOMOUNT)
2. `CREATE DATABASE`로 컨트롤 파일 · 리두 로그 · `SYSTEM` · `SYSAUX` · UNDO · TEMP 생성
3. 딕셔너리 뷰 · 내장 패키지 생성 스크립트 실행(`catalog.sql`, `catproc.sql` 등)
4. PDB 생성, SPFILE 생성, 암호 파일 생성
5. `/etc/oratab`에 항목 추가, 리스너에 등록

DBCA의 로그는 `$ORACLE_BASE/cfgtoollogs/dbca/DB이름` 아래에 남습니다. 실패했을 때 가장 먼저 보는 곳입니다.

### 7단계. 생성 후 점검

DB를 만들었으면 다음을 확인합니다.

| 점검 | 방법 |
|---|---|
| `/etc/oratab` 항목 | `SID:ORACLE_HOME:Y/N` 형식. 마지막 값은 자동 시작 스크립트가 참고 |
| 인스턴스 · PDB 상태 | `select status from v$instance;`, `show pdbs` |
| 리스너 등록 | `lsnrctl status`에 서비스가 보이는가 |
| 문자 집합 | `select value from nls_database_parameters where parameter='NLS_CHARACTERSET';` |
| 첫 전체 백업 | RMAN으로 기준 백업(Part 7-2) |

실습 컨테이너의 `/etc/oratab`입니다(주석 줄을 빼고 보면).

```bash
$ grep -v '^#' /etc/oratab
```

```text
FREE:/opt/oracle/product/26ai/dbhomeFree:N
```

`FREE` 인스턴스가 `/opt/oracle/product/26ai/dbhomeFree` 홈을 쓰고, 자동 시작 표시는 `N`입니다. 컨테이너에서는 Docker의 시작 스크립트(`container-entrypoint.sh`)가 DB를 올리므로 이 값을 쓰지 않습니다.

### 실습 컨테이너는 무엇을 미리 했나

이 위키의 Docker 이미지는 위 1~6단계를 이미지 안에 미리 끝내 두었습니다.

| 단계 | 일반 설치 | 실습 컨테이너 |
|---|---|---|
| 사전 준비 | preinstall 패키지, 사용자 · 그룹 | 이미지에 포함(Oracle Linux 8.10 기반) |
| 소프트웨어 설치 | OUI | 이미지에 포함 |
| DB 생성 | DBCA | 이미지에 미리 만든 데이터 파일을 압축해 넣어 둠. 처음 시작할 때 압축 해제(Part 0-2 로그의 `uncompressing database data files`) |
| 리스너 | NETCA | 이미지에 `listener.ora` 포함, 시작 스크립트가 `lsnrctl start` |
| 관리 암호 | DBCA에서 입력 | `ORACLE_PASSWORD` 환경 변수로 시작할 때 재설정 |

::: info 19c에서는
이 레슨의 OUI · DBCA 절차와 OFA 경로는 19c 기준입니다. 26ai Free를 Docker 없이 리눅스에 설치할 때는 OUI 대신 RPM 패키지로 설치하고 설정 스크립트로 DB를 만드는 방식이라고 알려져 있습니다. 자세한 절차는 26ai Free 설치 문서를 확인합니다.
:::

## 자주 하는 오해

- **많이 하는 생각:** "OUI로 설치하면 DB도 함께 만들어진다."
  **실제로는:** OUI의 "Create and configure a single instance database" 옵션을 고르면 이어서 DBCA를 불러 만들 뿐, 설치와 생성은 별개입니다. 운영에서는 소프트웨어만 설치하고 패치한 뒤 DBCA로 따로 만드는 것을 권장합니다.
- **많이 하는 생각:** "블록 크기와 문자 집합은 나중에 파라미터로 바꾸면 된다."
  **실제로는:** 블록 크기는 DB 생성 후 바꿀 수 없고, 문자 집합 변경은 데이터 이전에 가까운 큰 작업입니다. DBCA에서 처음부터 신중하게 고릅니다.
- **많이 하는 생각:** "`root.sh`는 실행하지 않아도 된다."
  **실제로는:** `root.sh`를 실행해야 `/etc/oratab`과 필요한 권한이 설정됩니다. 빼먹으면 이후 DBCA나 자동 시작 스크립트가 제대로 동작하지 않습니다.
- **많이 하는 생각:** "`ORACLE_HOME` 아래에 데이터 파일을 둬도 된다."
  **실제로는:** 소프트웨어와 데이터를 섞으면 패치 · 업그레이드 때 새 홈으로 옮기기 어렵고, 디스크 장애 영향도 커집니다. OFA처럼 나눠 둡니다.

## 직접 해 보기

### 문제 1. 도구 고르기 ⭐

다음 작업에 쓰는 도구는 무엇인가요?

1. 오라클 소프트웨어를 새 서버에 설치한다.
2. 새 CDB를 만든다.
3. 기본 리스너를 만든다.
4. 분기 릴리스 업데이트를 적용한다.

::: details 정답 보기
1. OUI(`runInstaller`)
2. DBCA
3. NETCA
4. OPatch(DB를 만든 뒤라면 이어서 `datapatch`)
:::

### 문제 2. OFA 경로 읽기 ⭐

`/u01/app/oracle/product/19.0.0/dbhome_2`라는 경로에서 `ORACLE_BASE`와 `ORACLE_HOME`은 각각 무엇인가요? `dbhome_2`라는 이름에서 짐작할 수 있는 것은 무엇인가요?

::: details 정답 보기
`ORACLE_BASE`는 `/u01/app/oracle`, `ORACLE_HOME`은 전체 경로 `/u01/app/oracle/product/19.0.0/dbhome_2`입니다. 같은 서버에 19c 홈이 두 개 이상 있다는 뜻일 수 있습니다(예: 패치를 적용한 새 홈을 옆에 설치한 경우).
:::

### 문제 3. 바꿀 수 없는 것 ⭐⭐

DBCA에서 고르는 값 가운데 DB를 만든 뒤 바꿀 수 없거나 매우 어려운 것을 두 가지 고르고, 실습 DB의 값을 확인하는 SQL을 씁니다.

::: details 정답 보기
블록 크기와 문자 집합입니다.

```sql
show parameter db_block_size
col parameter for a24
col value for a20
select parameter, value from nls_database_parameters
 where parameter in ('NLS_CHARACTERSET','NLS_NCHAR_CHARACTERSET');
```

실습 DB의 블록 크기는 8192입니다(Part 2-3 출력). 문자 집합은 이 레슨을 쓰면서 조회한 결과 다음과 같았습니다.

```text
PARAMETER                VALUE
------------------------ --------------------
NLS_NCHAR_CHARACTERSET   AL16UTF16
NLS_CHARACTERSET         AL32UTF8

2 rows selected.
```

권장값 그대로 AL32UTF8 · AL16UTF16입니다.
:::

### 문제 4. 설치 순서 정리 ⭐⭐⭐

새 리눅스 서버에 19c 운영 DB를 만드는 순서를 7단계로 적고, 각 단계에서 root 권한이 필요한 곳을 표시합니다.

::: details 정답 보기
1. 사전 준비: preinstall 패키지 설치, 사용자 · 그룹 · 커널 값 (root)
2. 디렉터리 생성 · 권한 부여 (root), 환경 변수 설정 (oracle)
3. zip 압축 해제 후 `runInstaller`로 소프트웨어만 설치 (oracle) → `orainstRoot.sh` · `root.sh` 실행 (root)
4. OPatch로 최신 RU 적용 (oracle)
5. NETCA로 리스너 생성 (oracle)
6. DBCA로 CDB · PDB 생성, 문자 집합 AL32UTF8 (oracle)
7. oratab · 상태 · 리스너 등록 확인, 첫 RMAN 백업 (oracle)
:::

## 확인 퀴즈

1. 소프트웨어 설치와 데이터베이스 생성에 쓰는 도구는 각각 무엇인가요?
2. OS 그룹 `dba`와 `oper`는 각각 어떤 관리 권한과 연결되나요?
3. 소프트웨어 설치 후 root로 실행하는 두 스크립트와 그중 `/etc/oratab`을 만드는 것은 무엇인가요?
4. DB를 만든 뒤 바꿀 수 없는 파라미터의 대표 예는 무엇인가요?
5. OFA에서 소프트웨어와 데이터를 나눠 두는 이유는 무엇인가요?

::: details 정답 보기
1. 소프트웨어 설치는 OUI(`runInstaller`), DB 생성은 DBCA입니다.
2. `dba`는 SYSDBA, `oper`는 SYSOPER와 연결됩니다.
3. `orainstRoot.sh`와 `root.sh`이며, `/etc/oratab`은 `root.sh`가 만듭니다.
4. `DB_BLOCK_SIZE`(블록 크기)입니다.
5. 패치 · 업그레이드 때 새 홈으로 옮기기 쉽고, 여러 버전 · 여러 DB를 헷갈리지 않게 관리하며, 디스크 장애의 영향을 나누기 위해서입니다.
:::

## 정리

- 오라클 구축은 사전 준비 → OFA 디렉터리 · 환경 변수 → OUI 설치(+`root.sh`) → 패치 → NETCA 리스너 → DBCA DB 생성 → 점검 순서입니다.
- 설치(OUI)와 DB 생성(DBCA)은 별개 단계이며, 운영에서는 소프트웨어만 설치 · 패치한 뒤 DBCA로 만듭니다.
- OS 그룹(`dba`, `oper`, `backupdba` ...)이 관리 권한(SYSDBA, SYSOPER, SYSBACKUP ...)과 연결됩니다.
- 문자 집합(AL32UTF8 권장)과 블록 크기는 DB를 만든 뒤 바꾸기 어렵거나 불가능합니다.
- 실습 컨테이너는 이 과정을 이미지 안에 미리 끝내 두었고, OFA와 같은 구조(`/opt/oracle/...`)를 씁니다.

## 다음 단계

만들어진 DB를 이제 직접 내렸다 올려 봅니다. [STARTUP과 SHUTDOWN 단계](./02-startup-shutdown)로 넘어갑니다.
