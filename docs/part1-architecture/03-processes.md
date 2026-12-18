---
title: '프로세스 구조: 서버 프로세스와 백그라운드 프로세스'
---

# 프로세스 구조: 서버 프로세스와 백그라운드 프로세스

<LessonMeta level="초급" :minutes="40" prev="SGA(버퍼 캐시 · 공유 풀 · 리두 로그 버퍼)와 PGA의 구성과 크기를 확인했습니다." />

## 이번에 배울 것

- 오라클의 세 가지 프로세스: 사용자(클라이언트) 프로세스 · 서버 프로세스 · 백그라운드 프로세스
- 접속(connection)과 세션(session)의 차이
- 전용 서버와 공유 서버
- 필수 백그라운드 프로세스의 역할: DBWn · LGWR · CKPT · SMON · PMON · LREG · RECO · MMON · MMAN · ARCn
- LGWR이 쓰는 때, DBWn이 쓰는 때
- `V$PROCESS` · `V$BGPROCESS` · `V$SESSION`으로 프로세스 확인하기

## 먼저 알아 둘 것

- SGA는 모든 프로세스가 공유하고, PGA는 프로세스마다 따로 있습니다([메모리 구조](./02-sga-pga)).
- 리두(redo)는 "무엇을 어떻게 바꿨는지"의 기록이고, 리두 로그 버퍼(메모리) → 리두 로그 파일(디스크) 순서로 쓰입니다.
- **체크포인트**(checkpoint)는 "버퍼 캐시에서 바뀐 블록을 데이터 파일에 써서, 그 시점까지의 변경이 데이터 파일에 반영되었다고 표시하는 일"입니다. 장애 뒤 복구를 어디서부터 시작할지 정하는 기준점이 됩니다.

## 비유로 이해하기

식당 비유를 이어 갑니다.

- **사용자 프로세스**는 **손님**입니다. 주문(SQL)을 합니다.
- **서버 프로세스**는 손님마다 배정된 **담당 웨이터**입니다. 주문을 받아 주방(SGA)에서 재료를 찾고, 없으면 창고(데이터 파일)에서 가져와 요리해서 손님에게 냅니다.
- **백그라운드 프로세스**는 손님을 직접 상대하지 않는 **주방 스태프**입니다.
  - DBWn은 **설거지 · 정리 담당**: 쓰고 난 그릇(바뀐 블록)을 모아 한꺼번에 창고로 돌려놓습니다.
  - LGWR은 **장부 담당**: 메모판(리두 로그 버퍼)의 주문 기록을 장부(리두 로그 파일)에 옮겨 적습니다. 손님이 계산(COMMIT)하면 그 즉시 장부에 적어야 영수증을 내줍니다.
  - CKPT는 **매니저**: 정기적으로 "여기까지 정리 끝" 도장을 장부와 도면(컨트롤 파일)에 찍습니다.
  - SMON은 **아침 점검 담당**: 어젯밤 갑자기 문을 닫았다면(장애) 아침에 장부를 보고 정리를 마무리합니다.
  - PMON은 **뒷정리 담당**: 손님이 계산 없이 사라지면(세션 비정상 종료) 그 테이블을 치우고 예약(잠금)을 풉니다.

## 개념 설명

### 세 가지 프로세스

```mermaid
flowchart LR
  up["사용자 프로세스<br/>SQL*Plus · 앱"] -->|"접속"| sp["서버 프로세스<br/>PGA"]
  sp -->|"블록 읽기 · 변경"| sga["SGA"]
  sp -->|"캐시에 없으면 읽기"| df["데이터 파일"]
  bg["백그라운드 프로세스"] -->|"관리"| sga
  bg -->|"쓰기"| files["데이터 파일 · 리두 로그 · 컨트롤 파일"]
```

사용자 프로세스는 오라클 바깥(내 PC의 SQL Developer, 애플리케이션 서버)에서 돌 수 있고, 서버 프로세스와 백그라운드 프로세스는 DB 서버 안에서 돕니다. 서버 프로세스는 SQL을 대신 실행하면서 필요한 블록을 **읽어 오기**는 하지만, 바뀐 블록을 데이터 파일에 **쓰는** 일은 DBWn에게 맡깁니다.

| 프로세스 | 어디서 도나 | 하는 일 | 확인하는 뷰 |
|---|---|---|---|
| 사용자(클라이언트) 프로세스 | 클라이언트 PC 또는 DB 서버 | SQL을 보내고 결과를 받음 | `V$SESSION.PROGRAM`, `MACHINE` |
| 서버 프로세스 | DB 서버 | SQL 파싱 · 실행, 블록 읽기, 결과 반환 | `V$PROCESS`, `V$SESSION` (`TYPE`=USER) |
| 백그라운드 프로세스 | DB 서버 | 쓰기 · 복구 · 감시 · 등록 등 인스턴스 유지 | `V$BGPROCESS`, `V$SESSION` (`TYPE`=BACKGROUND) |

### 접속과 세션

- **접속**(connection)은 사용자 프로세스와 인스턴스 사이의 통신 통로입니다.
- **세션**(session)은 그 통로 위에서 로그인해 만들어진 "사용자의 작업 상태"입니다. 로그인부터 로그아웃까지 이어집니다.

보통은 접속 하나에 세션 하나지만, 하나의 접속 위에 여러 세션이 있을 수도 있습니다. `V$SESSION`은 세션을, `V$PROCESS`는 프로세스를 보여 줍니다. 두 뷰는 `V$SESSION.PADDR = V$PROCESS.ADDR`로 연결됩니다.

### 전용 서버와 공유 서버

| 항목 | 전용 서버(Dedicated Server) | 공유 서버(Shared Server) |
|---|---|---|
| 구조 | 세션 하나에 서버 프로세스 하나 | 디스패처가 요청을 받아 소수의 공유 서버 프로세스에 나눔 |
| 세션 메모리 위치 | PGA | SGA(라지 풀) |
| 장점 | 단순하고 빠름 | 접속이 아주 많을 때 프로세스 수를 줄임 |
| 쓰는 곳 | 대부분의 시스템(기본값) | 짧은 요청이 많은 대량 접속 환경 |

실습 DB에서 이 레슨을 쓰면서 확인한 결과, 모든 세션이 전용 서버였습니다.

```sql
select server, count(*) from v$session group by server;
```

```text
SERVER      COUNT(*)
--------- ----------
DEDICATED         91

1 row selected.
```

91개 가운데 대부분은 백그라운드 프로세스의 세션입니다.

### 필수 백그라운드 프로세스

수료 평가에서 가장 자주 묻는 표입니다. "이 일은 어느 프로세스가 하는가?" 형태로 나옵니다.

| 프로세스 | 이름 | 하는 일 | 없으면 |
|---|---|---|---|
| **DBWn** | Database Writer | 버퍼 캐시의 **바뀐 블록(더티 버퍼)** 을 **데이터 파일**에 씀 | 버퍼 캐시가 더티 블록으로 가득 차 멈춤 |
| **LGWR** | Log Writer | 리두 로그 버퍼의 **리두 항목**을 **온라인 리두 로그 파일**에 씀 | COMMIT 불가 |
| **CKPT** | Checkpoint | 체크포인트 때 **컨트롤 파일과 데이터 파일 헤더**에 체크포인트 정보(SCN) 기록, DBWn에 쓰기 신호 | 복구 시작점을 알 수 없음 |
| **SMON** | System Monitor | 시작 시 **인스턴스 복구**, 쓰지 않는 임시 세그먼트 정리 | 비정상 종료 뒤 DB를 일관되게 열 수 없음 |
| **PMON** | Process Monitor | 비정상 종료된 프로세스 감지, 정리 작업 조율(잠금 · 자원 해제) | 끊긴 세션의 잠금이 남음 |
| **LREG** | Listener Registration | 인스턴스와 서비스 정보를 **리스너에 등록** | 리스너가 서비스를 모름(`ORA-12514`) |
| **RECO** | Recoverer | 분산 트랜잭션(DB 링크)의 미결 상태 정리 | 분산 트랜잭션이 걸린 채 남음 |
| **MMON** | Manageability Monitor | AWR 스냅숏 수집, 경고 임계값 검사 | 성능 기록 · 경고 없음 |
| **MMAN** | Memory Manager | ASMM · AMM의 메모리 크기 자동 조정 | 자동 메모리 조정 없음 |
| **ARCn** | Archiver | 다 쓴 온라인 리두 로그를 **아카이브 로그 파일**로 복사 | ARCHIVELOG 모드에서 로그 전환이 멈춤 |

몇 가지는 꼭 짚고 넘어갑니다.

- **PMON의 정리 작업**은 12c부터 **CLMN**(Cleanup Main)과 보조 프로세스 CLnn이 나눠 맡습니다. 그래서 아래 실습의 `V$BGPROCESS` 설명에서 PMON과 CLMN이 둘 다 `process cleanup`으로 나옵니다.
- **리스너 등록**은 11g까지 PMON이 했고, 12c부터 **LREG**가 합니다. 오래된 자료에서 "PMON이 리스너에 등록한다"고 적혀 있으면 지금은 LREG라고 바꿔 읽습니다.
- **ARCn**은 ARCHIVELOG 모드일 때만 실제로 돕니다. 실습 DB는 NOARCHIVELOG라서 이름은 정의되어 있지만 프로세스가 떠 있지 않습니다(Part 3-6에서 켭니다).

### LGWR이 쓰는 때

| 조건 | 설명 |
|---|---|
| 사용자가 **COMMIT** 할 때 | COMMIT은 LGWR이 기록을 마칠 때까지 기다립니다 |
| **3초**마다 | 시간 기준 |
| 리두 로그 버퍼가 **3분의 1** 찼을 때(또는 일정량 이상 쌓였을 때) | 버퍼가 넘치기 전에 |
| **DBWn이 블록을 쓰기 전에** | 그 블록의 변경에 해당하는 리두가 먼저 디스크에 있어야 함(**선 기록 원칙**, write-ahead logging) |

### DBWn이 쓰는 때

| 조건 | 설명 |
|---|---|
| **체크포인트**가 일어날 때 | CKPT가 신호를 보냄 |
| 서버 프로세스가 **빈 버퍼를 찾지 못할 때** | 더티 버퍼를 비워 자리를 만듦 |
| 테이블스페이스를 오프라인 · 읽기 전용으로 바꾸거나 백업 모드로 둘 때 | 해당 파일의 블록을 먼저 씀 |
| 테이블을 `DROP` · `TRUNCATE` 할 때 | 해당 객체의 더티 블록 처리 |

**COMMIT은 DBWn을 기다리지 않습니다.** 이것이 오라클 설계의 핵심입니다. 데이터 블록은 흩어진 위치에 쓰여야 해서(무작위 I/O) 느리지만, 리두는 파일 끝에 순서대로 덧붙이면 되므로(순차 I/O) 빠릅니다. 그래서 COMMIT 때는 리두만 확실히 디스크에 쓰고, 데이터 블록은 나중에 DBWn이 모아서 씁니다. 다음 레슨에서 이 흐름을 숫자로 확인합니다.

## 실습

### 1단계. OS에서 프로세스 보기 (이 컨테이너에서는 실패)

**무엇을 확인하나:** 일반 리눅스 서버에서 쓰는 방법과 이 컨테이너의 차이

일반 리눅스 서버에서는 다음 명령으로 오라클 백그라운드 프로세스를 봅니다.

```bash
$ ps -ef | grep -E 'pmon|smon|dbw|lgwr|ckpt' | grep -v grep
```

실습 컨테이너에서 실행한 실제 결과입니다.

```text
/tmp/lab00.sh: line 54: ps: command not found
```

이 이미지에는 `ps`가 없습니다. 대신 SQL로 확인합니다. 일반 서버라면 `ora_pmon_FREE`, `ora_lgwr_FREE`처럼 `ora_프로세스이름_SID` 형태의 프로세스가 보입니다.

### 2단계. `V$PROCESS`로 핵심 프로세스와 OS 프로세스 번호 보기

**무엇을 확인하나:** 백그라운드 프로세스가 실제 OS 프로세스로 떠 있는지

```sql
select pname, spid, program from v$process
 where pname in ('PMON','SMON','DBW0','LGWR','CKPT','LREG','MMON','RECO','CLMN','MMAN') order by 1;
```

```text
PNAME SPID                     PROGRAM
----- ------------------------ ------------------------------------------------------------------------------------
CKPT  96                       oracle@f1507735200e (CKPT)
CLMN  53                       oracle@f1507735200e (CLMN)
DBW0  89                       oracle@f1507735200e (DBW0)
LGWR  91                       oracle@f1507735200e (LGWR)
LREG  105                      oracle@f1507735200e (LREG)
MMAN  66                       oracle@f1507735200e (MMAN)
MMON  114                      oracle@f1507735200e (MMON)
PMON  50                       oracle@f1507735200e (PMON)
RECO  102                      oracle@f1507735200e (RECO)
SMON  98                       oracle@f1507735200e (SMON)

10 rows selected.
```

- `SPID`는 OS 프로세스 번호입니다. 인스턴스를 재시작할 때마다 바뀝니다.
- `PMON`(50)이 가장 먼저 떴습니다. PMON은 인스턴스가 시작할 때 처음 뜨는 프로세스 가운데 하나입니다.
- `DBW0`은 첫 번째 DB Writer입니다. 쓰기 부하가 크면 `DBW1`, `DBW2` ...를 늘릴 수 있습니다(`DB_WRITER_PROCESSES`, 실습 DB는 1).
- `PROGRAM`의 `f1507735200e`는 컨테이너 호스트 이름입니다.

### 3단계. 떠 있는 백그라운드 프로세스 수

**무엇을 확인하나:** 실제로 동작 중인 백그라운드 프로세스

```sql
select count(*) bg from v$bgprocess where paddr<>hextoraw('00');
```

```text
        BG
----------
        96

1 row selected.
```

`V$BGPROCESS`에는 이 버전에서 정의된 모든 백그라운드 프로세스가 들어 있고, 실제로 떠 있는 것만 `PADDR`(프로세스 주소)에 값이 있습니다. 이 레슨을 쓰면서 다시 세어 보니 정의된 것은 530개, 떠 있는 것은 94개였습니다. 떠 있는 수는 기능 사용과 시점에 따라 달라집니다. 필수 프로세스 몇 개만 있는 것이 아니라 90개가 넘는다는 점이 놀라울 수 있는데, 대부분은 특정 기능(진단, 자원 관리, 작업 큐 등)을 위한 보조 프로세스입니다.

### 4단계. 프로세스 설명 읽기

**무엇을 확인하나:** `V$BGPROCESS.DESCRIPTION`으로 역할 확인

```sql
col description for a50
select name, description from v$bgprocess
 where name in ('PMON','SMON','DBW0','LGWR','CKPT','LREG','MMON','RECO','CLMN','ARC0');
```

```text
NAME  DESCRIPTION
----- --------------------------------------------------
PMON  process cleanup
CLMN  process cleanup
DBW0  db writer process 0
ARC0  Archival Process 0
LGWR  Redo etc.
CKPT  checkpoint
SMON  System Monitor Process
RECO  distributed recovery
LREG  Listener Registration
MMON  Manageability Monitor Process

10 rows selected.
```

`ARC0`은 정의되어 있어 설명이 나오지만, 2단계의 `V$PROCESS` 조회에는 넣지 않았습니다. 실습 DB가 NOARCHIVELOG 모드라 떠 있지 않기 때문입니다. LGWR의 설명이 `Redo etc.`로 짧은 것은 오라클 내부 표기 그대로입니다.

### 5단계. 세션 종류별 개수

**무엇을 확인하나:** 백그라운드 세션과 사용자 세션의 비율

```sql
select type, count(*) from v$session group by type;
```

```text
TYPE         COUNT(*)
---------- ----------
BACKGROUND         89
USER                2

2 rows selected.
```

사용자 세션 2개 중 하나는 이 쿼리를 실행한 SQL*Plus 세션입니다. 백그라운드 세션 89개와 3단계의 96개가 다른 것은, 백그라운드 프로세스 가운데 세션을 갖지 않는 것도 있기 때문입니다.

### 6단계. 세션과 프로세스 연결해 보기

**무엇을 확인하나:** 내 세션의 서버 프로세스

```sql
select s.sid, s.username, s.program, p.spid, s.server
  from v$session s join v$process p on s.paddr = p.addr
 where s.sid = sys_context('USERENV','SID');
```

이 레슨을 쓰면서 실행한 결과입니다(`col program for a36`으로 열 폭을 줄였습니다).

```text
       SID USERNAME   PROGRAM                              SPID                     SERVER
---------- ---------- ------------------------------------ ------------------------ ---------
       225 SYS        sqlplus@f1507735200e (TNS V1-V3)     1827                     DEDICATED

1 row selected.
```

`SYS_CONTEXT('USERENV','SID')`는 내 세션 번호입니다. `SPID` 1827이 나에게 배정된 전용 서버 프로세스의 OS 번호입니다. 세션을 강제로 끊어야 할 때(Part 5-4, Part 8-1) 이 연결을 씁니다. SID와 SPID는 접속할 때마다 다릅니다.

::: info 19c에서는
19c도 필수 백그라운드 프로세스(DBWn · LGWR · CKPT · SMON · PMON · LREG · RECO · MMON · MMAN · ARCn)와 그 역할이 같습니다. 정의된 프로세스 총수와 보조 프로세스 구성은 버전마다 다릅니다.
:::

## 자주 하는 오해

- **많이 하는 생각:** "COMMIT 하면 DBWn이 데이터 파일에 쓴다."
  **실제로는:** COMMIT 때 쓰는 것은 **LGWR**이고, 쓰는 곳은 **리두 로그 파일**입니다. DBWn은 체크포인트 등 다른 때에 따로 씁니다. COMMIT이 끝나도 데이터 파일에는 아직 옛 값이 있을 수 있습니다.
- **많이 하는 생각:** "서버 프로세스는 SQL을 실행하면서 데이터 파일에 직접 쓴다."
  **실제로는:** 서버 프로세스는 데이터 파일에서 블록을 **읽어** 버퍼 캐시에 올리고 그 안에서 바꿀 뿐, 데이터 파일에 **쓰는** 것은 DBWn입니다.
- **많이 하는 생각:** "리스너 등록은 PMON이 한다."
  **실제로는:** 11g까지는 PMON이었지만 12c부터는 LREG가 합니다.
- **많이 하는 생각:** "DBWn이 LGWR보다 먼저 쓸 수도 있다."
  **실제로는:** 선 기록 원칙 때문에 DBWn이 블록을 쓰기 전에 그 변경의 리두가 반드시 먼저 디스크에 있어야 합니다. 필요하면 DBWn이 LGWR에게 먼저 쓰라고 요청합니다.

## 직접 해 보기

### 문제 1. 프로세스 맞히기 ⭐

다음 일을 하는 백그라운드 프로세스는 무엇인가요?

1. 비정상 종료 뒤 다시 시작할 때 인스턴스 복구를 한다.
2. 리스너에 서비스를 등록한다.
3. 체크포인트 정보를 컨트롤 파일과 데이터 파일 헤더에 기록한다.
4. 다 쓴 온라인 리두 로그를 복사해 둔다.
5. AWR 스냅숏을 수집한다.

::: details 정답 보기
1. SMON
2. LREG
3. CKPT
4. ARCn
5. MMON
:::

### 문제 2. LGWR이 쓰는 때 ⭐

LGWR이 리두 로그 버퍼를 리두 로그 파일에 쓰는 조건 네 가지를 씁니다.

::: details 정답 보기
COMMIT 할 때, 3초마다, 리두 로그 버퍼가 3분의 1 찼을 때, DBWn이 더티 버퍼를 쓰기 전에(선 기록 원칙).
:::

### 문제 3. DB Writer 개수 확인 ⭐⭐

DB Writer 프로세스를 몇 개 쓰도록 설정되어 있는지 파라미터로 확인하고, 실제로 떠 있는 DBWn을 `V$PROCESS`에서 찾는 SQL을 씁니다.

::: details 정답 보기
```sql
show parameter db_writer_processes
select pname, spid from v$process where pname like 'DBW%';
```

실습 DB의 `db_writer_processes`는 1입니다(Part 2-3의 `SHOW PARAMETER processes` 출력에 함께 나옵니다). 따라서 `DBW0` 하나가 보입니다.
:::

### 문제 4. 왜 COMMIT은 DBWn을 기다리지 않나 ⭐⭐⭐

"COMMIT 때 바뀐 데이터 블록을 바로 데이터 파일에 쓰면 더 안전하지 않나요?"라는 질문에 성능과 안전 두 측면으로 답해 봅니다.

::: details 정답 보기
- 성능: 바뀐 블록들은 데이터 파일 곳곳에 흩어져 있어 쓰려면 무작위 I/O가 많이 필요합니다. 리두는 리두 로그 파일 끝에 순서대로 덧붙이므로 훨씬 빠릅니다. COMMIT마다 블록을 쓰면 응답이 크게 느려집니다.
- 안전: 리두가 디스크에 있으면, 데이터 블록을 쓰기 전에 장애가 나도 다시 시작할 때 SMON이 리두를 다시 적용(롤 포워드)해서 커밋된 변경을 되살립니다. 그래서 리두만 확실히 써도 커밋된 데이터는 잃지 않습니다.
:::

## 확인 퀴즈

1. 사용자 프로세스 · 서버 프로세스 · 백그라운드 프로세스 중 SQL을 대신 실행하는 것은 무엇인가요?
2. 더티 버퍼를 데이터 파일에 쓰는 프로세스와, 리두를 리두 로그 파일에 쓰는 프로세스는 각각 무엇인가요?
3. 12c부터 리스너 등록을 맡은 프로세스는 무엇인가요?
4. 인스턴스 복구를 하는 프로세스와, 비정상 종료된 사용자 프로세스를 정리하는 프로세스는 각각 무엇인가요?
5. 전용 서버와 공유 서버에서 세션 메모리는 각각 어디에 있나요?

::: details 정답 보기
1. 서버 프로세스입니다.
2. DBWn(데이터 파일), LGWR(리두 로그 파일)입니다.
3. LREG입니다(11g까지는 PMON).
4. 인스턴스 복구는 SMON, 프로세스 정리는 PMON(12c부터 CLMN과 함께)입니다.
5. 전용 서버는 PGA, 공유 서버는 SGA(라지 풀)에 있습니다.
:::

## 정리

- 오라클의 프로세스는 사용자 프로세스(요청), 서버 프로세스(SQL 실행 · 블록 읽기), 백그라운드 프로세스(쓰기 · 복구 · 감시)로 나뉩니다.
- DBWn은 더티 버퍼를 데이터 파일에, LGWR은 리두를 리두 로그 파일에 쓰며, COMMIT은 LGWR만 기다립니다.
- CKPT는 체크포인트 정보를 기록하고, SMON은 인스턴스 복구, PMON(+CLMN)은 프로세스 정리, LREG는 리스너 등록을 맡습니다.
- 선 기록 원칙: 블록보다 리두가 먼저 디스크에 갑니다.
- 프로세스는 `V$PROCESS`, `V$BGPROCESS`(`PADDR`로 실행 여부), 세션은 `V$SESSION`으로 확인합니다.

## 다음 단계

이제 메모리와 프로세스를 엮어 SQL 한 문장이 처리되는 과정을 따라갑니다. [SELECT · UPDATE · COMMIT이 처리되는 과정](./04-sql-commit-flow)으로 넘어갑니다.
