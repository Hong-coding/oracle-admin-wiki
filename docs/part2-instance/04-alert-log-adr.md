---
title: 경고 로그와 ADR
---

# 경고 로그와 ADR

<LessonMeta level="초급" :minutes="35" prev="SPFILE · PFILE, SCOPE, 동적 · 정적 파라미터를 실습하고 PFILE로 백업했습니다." />

## 이번에 배울 것

- 경고 로그(alert log)에 무엇이 기록되는지
- ADR(Automatic Diagnostic Repository)의 디렉터리 구조와 `DIAGNOSTIC_DEST`
- `V$DIAG_INFO`로 경고 로그 · 트레이스 위치 찾기
- 경고 로그를 읽는 세 가지 방법: 파일(`tail`, `grep`), SQL(`V$DIAG_ALERT_EXT`), `adrci`
- 트레이스 파일 · 인시던트 · 문제(problem)
- 실습 DB의 경고 로그에서 실제 오류 읽기: `ORA-00800`, `ORA-65054`
- `oerr`로 오류 번호의 원인과 조치 찾기
- ADR 보관 정책과 정리

## 먼저 알아 둘 것

- 파라미터 `DIAGNOSTIC_DEST`가 `/opt/oracle`로 설정된 것을 [초기화 파라미터](./03-parameters)의 PFILE에서 봤습니다.
- NOMOUNT 단계에서 경고 로그가 열린다는 것을 [STARTUP과 SHUTDOWN 단계](./02-startup-shutdown)에서 배웠습니다.
- 이 레슨은 컨테이너 안에서 `sqlplus / as sysdba`와 리눅스 명령(`tail`, `grep`)을 함께 씁니다.

## 비유로 이해하기

경고 로그는 **건물의 관리 일지**입니다.

- 문을 연 시각과 닫은 시각(STARTUP · SHUTDOWN), 설비 설정을 바꾼 기록(`ALTER SYSTEM`), 정전 · 누수 같은 사고(ORA- 오류)가 시간 순서대로 적힙니다.
- 사고가 크면 별도의 **사고 보고서 폴더**(인시던트)를 만들고, 그 순간의 현장 사진(덤프 · 트레이스)을 넣어 둡니다.
- 이 모든 기록을 보관하는 **문서 보관실**이 ADR입니다. 보관실에는 정해진 기간이 지나면 오래된 서류를 정리하는 규칙(보관 정책)이 있습니다.

DBA는 아침마다 관리 일지부터 펼칩니다. 장애가 나면 가장 먼저 여는 것도 이 일지입니다.

## 개념 설명

### 경고 로그에 기록되는 것

| 기록 | 예 |
|---|---|
| 시작 · 종료 | `Starting ORACLE instance`, `Completed: ALTER DATABASE OPEN`, `Shutting down instance` |
| 시작 시 적용된 파라미터 | 기본값이 아닌 파라미터 목록 |
| 구조를 바꾸는 명령 | `ALTER SYSTEM SET ...`, `CREATE TABLESPACE`, `ALTER DATABASE ...` |
| 로그 전환 · 아카이브 | `Thread 1 advanced to log sequence 3` |
| 내부 오류 · 심각한 오류 | `ORA-00600`, `ORA-07445`, `ORA-01578`(블록 손상) |
| 공간 · 자원 문제 | `ORA-01653`(테이블스페이스 확장 실패), 아카이브 대상 공간 부족 |
| 인스턴스 복구 | SMON의 롤 포워드 · 롤백 진행 |

일반 사용자의 SQL 오류(예: 없는 테이블 조회)는 경고 로그에 남지 않습니다. **인스턴스 수준의 사건**이 남습니다.

### ADR 구조

11g부터 경고 로그 · 트레이스 · 덤프는 모두 **ADR**이라는 정해진 디렉터리 구조에 저장됩니다. ADR의 최상위(ADR Base)는 `DIAGNOSTIC_DEST` 파라미터로 정합니다.

```mermaid
flowchart TD
  base["ADR Base<br/>DIAGNOSTIC_DEST = /opt/oracle"] --> diag["diag"]
  diag --> rdbms["rdbms"]
  diag --> tns["tnslsnr (리스너)"]
  rdbms --> dbn["free (DB 이름, 소문자)"]
  dbn --> home["FREE (인스턴스 이름) = ADR Home"]
  home --> alert["alert<br/>log.xml (XML 경고 로그)"]
  home --> trace["trace<br/>alert_FREE.log · *.trc"]
  home --> inc["incident<br/>인시던트별 덤프"]
  home --> hm["hm · cdump · ..."]
```

ADR Base 아래 `diag/제품/DB이름/인스턴스이름`이 **ADR Home**입니다. 리스너도 `diag/tnslsnr/호스트/리스너이름` 아래에 자기 ADR Home을 가집니다.

| 하위 폴더 | 담는 것 |
|---|---|
| `alert` | XML 형식의 경고 로그(`log.xml`). `adrci`가 읽는 원본 |
| `trace` | **텍스트 경고 로그 `alert_<SID>.log`**, 백그라운드 · 서버 프로세스의 트레이스 파일(`.trc`) |
| `incident` | 심각한 오류마다 만들어지는 인시던트 폴더(덤프, 트레이스) |
| `cdump` | 코어 덤프 |
| `hm` | Health Monitor 점검 결과 |

사람이 `tail`로 읽는 텍스트 경고 로그는 `alert` 폴더가 아니라 **`trace` 폴더**에 있습니다. 헷갈리기 쉬운 부분입니다.

::: info 19c에서는
19c도 ADR 구조가 같습니다. 오래된 자료의 `BACKGROUND_DUMP_DEST`, `USER_DUMP_DEST` 파라미터는 11g부터 ADR로 대체되어 쓰지 않습니다. 실습 DB의 `V$DIAG_INFO`에 보이는 **Attention Log**(`attention_FREE.log`, 사람이 꼭 봐야 할 사건만 모은 JSON 형식 로그)는 21c부터 생긴 것으로 알려져 있어 19c에는 없습니다.
:::

### 트레이스 · 인시던트 · 문제

| 용어 | 뜻 |
|---|---|
| 트레이스 파일 | 프로세스가 남기는 상세 진단 기록. 파일 이름은 `<SID>_<프로세스>_<OS번호>.trc` |
| **문제**(problem) | 같은 종류의 심각한 오류. **문제 키**(problem key)로 구분(예: `ORA 800`) |
| **인시던트**(incident) | 문제가 실제로 한 번 일어난 것. 일어날 때마다 인시던트 ID가 붙고 `incident` 폴더에 덤프가 남음 |

문제 하나에 인시던트가 여러 개 쌓일 수 있습니다. 오라클 지원 조직에 문의할 때는 `adrci`의 `ips` 명령으로 인시던트를 묶어 보냅니다(이 위키에서는 다루지 않습니다).

## 실습

### 1단계. ADR 위치 찾기

**무엇을 확인하나:** `V$DIAG_INFO`로 경고 로그 · 트레이스 경로 찾기

```sql
col name for a22
col value for a70
select name, value from v$diag_info;
```

```text
NAME                   VALUE
---------------------- ----------------------------------------------------------------------
Diag Enabled           TRUE
ADR Base               /opt/oracle
ADR Home               /opt/oracle/diag/rdbms/free/FREE
Diag Trace             /opt/oracle/diag/rdbms/free/FREE/trace
Diag Alert             /opt/oracle/diag/rdbms/free/FREE/alert
Diag Incident          /opt/oracle/diag/rdbms/free/FREE/incident
Diag Cdump             /opt/oracle/diag/rdbms/free/FREE/cdump
Health Monitor         /opt/oracle/diag/rdbms/free/FREE/hm
Default Trace File     /opt/oracle/diag/rdbms/free/FREE/trace/FREE_ora_1416.trc
Active Problem Count   1
Active Incident Count  8

13 rows selected.
```

출력 13줄 가운데 `ORACLE_HOME`과 `Attention Log` 두 줄은 앞 레슨들에서 본 내용이라 위에서는 뺐습니다. 실제 출력에는 다음 두 줄이 이어집니다.

```text
ORACLE_HOME            /opt/oracle/product/26ai/dbhomeFree
Attention Log          /opt/oracle/diag/rdbms/free/FREE/trace/attention_FREE.log
```

- **Diag Trace** 폴더에 텍스트 경고 로그 `alert_FREE.log`가 있습니다. 경고 로그를 찾을 때 이 값을 봅니다.
- `Default Trace File`은 **지금 이 세션**의 트레이스 파일입니다. `FREE_ora_1416.trc`의 1416은 서버 프로세스의 OS 번호입니다.
- `Active Problem Count` 1, `Active Incident Count` 8: 처리되지 않은 문제 1종류, 인시던트 8건이 있습니다. 4단계에서 무엇인지 봅니다.

### 2단계. 로그 전환으로 기록 남겨 보기

**무엇을 확인하나:** DBA 명령이 경고 로그에 남는지

```sql
alter system switch logfile;
```

```text
System altered.
```

`ALTER SYSTEM SWITCH LOGFILE`은 지금 쓰고 있는 리두 로그 그룹을 강제로 다음 그룹으로 넘깁니다(Part 3-5). 안전한 명령이라 기록 확인용으로 씁니다.

### 3단계. 파일로 경고 로그 읽기

**무엇을 확인하나:** `tail`로 최근 기록, `grep`으로 오류 찾기

```bash
$ tail -15 /opt/oracle/diag/rdbms/free/FREE/trace/alert_FREE.log
```

```text
ORA-65054: Cannot open a pluggable database in the desired mode. PDB is opening in read write mode, CDB is opened in read write mode.
2026-12-17T08:06:34.252717+00:00
Errors in file /opt/oracle/diag/rdbms/free/FREE/trace/FREE_ora_1396.trc:
ORA-65054: Cannot open a pluggable database in the desired mode. PDB is opening in read write mode, CDB is opened in read write mode.
Completed: ALTER DATABASE OPEN
2026-12-17T08:06:34.802983+00:00
ALTER SYSTEM disable restricted session;
WARNING: AQ 12C time manager not started,                     no enabled queue
2026-12-17T08:06:36.374927+00:00
ALTER SYSTEM SET open_cursors=400 SCOPE=MEMORY;
2026-12-17T08:06:36.732066+00:00
ALTER SYSTEM RESET open_cursors SCOPE=SPFILE;
2026-12-17T08:06:37.353426+00:00
Thread 1 advanced to log sequence 3 (LGWR switch),  current SCN: 3127198
  Current log# 3 seq# 3 mem# 0: /opt/oracle/oradata/FREE/redo03.log
```

이 15줄에 앞 레슨들에서 한 일이 그대로 남아 있습니다.

- `ORA-65054` ... `Completed: ALTER DATABASE OPEN`: Part 2-2의 `STARTUP RESTRICT`에서 CDB는 열렸지만 PDB를 여는 과정이 실패한 기록입니다. `Errors in file ...FREE_ora_1396.trc`는 자세한 내용이 담긴 트레이스 파일을 알려 줍니다.
- `ALTER SYSTEM disable restricted session;`: Part 2-2 7단계.
- `ALTER SYSTEM SET open_cursors=400 SCOPE=MEMORY;`, `ALTER SYSTEM RESET open_cursors SCOPE=SPFILE;`: Part 2-3. 실패한 명령(`processes`, `comment` 위치 오류)은 남지 않았습니다.
- `Thread 1 advanced to log sequence 3`: 2단계의 로그 전환. 지금 `redo03.log`(그룹 3)를 쓰고 있습니다.
- 각 기록 앞의 시각은 `2026-12-17T08:06:34.252717+00:00` 형식(ISO 8601, UTC)입니다.

오류만 골라 보려면 `grep`을 씁니다.

```bash
$ grep -n 'ORA-' /opt/oracle/diag/rdbms/free/FREE/trace/alert_FREE.log | tail -5
```

```text
637:ORA-00800: soft external error, arguments: [Set Priority Failed], [LGWR], [Check traces and OS configuration], [Check Oracle document and MOS notes], []
866:ORA-00800: soft external error, arguments: [Set Priority Failed], [VKTM], [Check traces and OS configuration], [Check Oracle document and MOS notes], []
877:ORA-00800: soft external error, arguments: [Set Priority Failed], [LGWR], [Check traces and OS configuration], [Check Oracle document and MOS notes], []
942:ORA-65054: Cannot open a pluggable database in the desired mode. PDB is opening in read write mode, CDB is opened in read write mode.
945:ORA-65054: Cannot open a pluggable database in the desired mode. PDB is opening in read write mode, CDB is opened in read write mode.
```

`-n`은 줄 번호를 붙입니다. 줄 번호를 알면 `sed -n '630,640p' 파일`처럼 앞뒤 문맥을 볼 수 있습니다.

### 4단계. 실습 DB의 오류 해석하기

**무엇을 확인하나:** 경고 로그의 오류가 모두 장애는 아니다

**`ORA-00800: soft external error ... [Set Priority Failed], [LGWR]`**

- LGWR · VKTM 같은 시간에 민감한 프로세스의 OS 우선순위를 높이려 했는데 OS가 허락하지 않았다는 **경고**입니다.
- Docker 컨테이너는 기본적으로 프로세스 우선순위를 바꾸는 권한이 없어서, **컨테이너 환경에서 흔히 나는 경고**입니다. 실습 DB의 동작에는 문제가 없었습니다.
- 인스턴스를 시작할 때마다 나므로 1단계의 `Active Incident Count` 8은 대부분 이것입니다(6단계에서 확인).
- 실제 리눅스 운영 서버에서 이 오류가 나면 OS 설정을 확인해야 할 수 있습니다. 메시지대로 트레이스와 OS 설정, 지원 문서를 확인합니다.

**`ORA-65054: Cannot open a pluggable database in the desired mode`**

- Part 2-2의 `STARTUP RESTRICT` 때 `FREEPDB1`이 열리지 못한 기록입니다. 이것은 실제로 업무에 영향을 준 오류였습니다(PDB 접속 불가 → `ALTER PLUGGABLE DATABASE FREEPDB1 OPEN`으로 해결).

경고 로그를 읽을 때는 **"이 오류가 언제 처음 나왔고, 매번 나는가, 업무에 영향이 있는가"** 를 함께 봅니다. 매 시작마다 나는 환경 경고와, 특정 시점에 처음 나온 오류를 구분하는 것이 핵심입니다.

### 5단계. SQL로 경고 로그 읽기

**무엇을 확인하나:** `V$DIAG_ALERT_EXT`

```sql
select originating_timestamp, message_text from v$diag_alert_ext where rownum<=1;
```

```text
ORIGINATING_TIMESTAMP
---------------------------------------------------------------------------
MESSAGE_TEXT
----------------------------------------------------------------------------------------------------------------------------------
17-DEC-26 07.58.54.243000000 AM +00:00
Adjusting the default value of parameter "parallel_max_servers" from 0 to 1.


1 row selected.
```

`V$DIAG_ALERT_EXT`는 XML 경고 로그(`alert/log.xml`)를 테이블처럼 보여 줍니다. 서버에 OS로 로그인할 수 없고 SQL만 쓸 수 있을 때 유용합니다. 위 결과는 순서를 정하지 않고 한 줄만 뽑아 가장 오래된 기록이 나왔습니다. 최근 오류를 보려면 이렇게 조건을 줍니다(출력 생략).

```sql
select originating_timestamp, message_text
  from v$diag_alert_ext
 where message_text like '%ORA-%'
   and originating_timestamp > systimestamp - interval '1' day
 order by originating_timestamp;
```

`V$DIAG_ALERT_EXT`는 로그 파일 전체를 읽으므로 로그가 크면 느릴 수 있습니다. 시간 조건을 꼭 붙입니다.

### 6단계. adrci로 읽기

**무엇을 확인하나:** ADR 전용 도구 `adrci`의 기본 명령

`adrci`는 ADR의 여러 홈(DB, 리스너 ...)을 다루는 명령줄 도구입니다. `exec=`로 한 줄 명령을 줄 수 있습니다.

```bash
$ adrci exec="show homes"
```

```text
ADR Homes: 
diag/tnslsnr/f1507735200e/listener
diag/orapwd/fd5d65063ffb/kuzr
diag/rdbms/free/FREE
diag/clients/user_oracle/host_691615152_116
```

리스너(`tnslsnr`), DB(`rdbms/free/FREE`) 등 ADR Home이 여러 개 있습니다. 명령을 내리기 전에 `set home`으로 하나를 고릅니다.

```bash
$ adrci exec="set home diag/rdbms/free/FREE; show alert -tail 5"
```

```text
2026-12-17 08:06:35.199000 +00:00
WARNING: AQ 12C time manager not started,                     no enabled queue
2026-12-17 08:06:36.374000 +00:00
ALTER SYSTEM SET open_cursors=400 SCOPE=MEMORY;
ALTER SYSTEM RESET open_cursors SCOPE=SPFILE;
Thread 1 advanced to log sequence 3 (LGWR switch),  current SCN: 3127198
  Current log# 3 seq# 3 mem# 0: /opt/oracle/oradata/FREE/redo03.log
```

`show alert -tail 5`는 마지막 5개 기록을 보여 줍니다. 대화형 `adrci`에서 `show alert -tail -f`를 쓰면 `tail -f`처럼 새 기록을 계속 따라갑니다.

인시던트 목록입니다.

```bash
$ adrci exec="set home diag/rdbms/free/FREE; show incident"
```

```text
ADR Home = /opt/oracle/diag/rdbms/free/FREE:
*************************************************************************
INCIDENT_ID          PROBLEM_KEY                                                 CREATE_TIME                              
-------------------- ----------------------------------------------------------- ---------------------------------------- 
41                   ORA 800                                                     2026-12-17 07:59:01.513000 +00:00       
161                  ORA 800                                                     2026-12-17 07:59:02.305000 +00:00       
1643                 ORA 800                                                     2026-12-17 08:04:55.186000 +00:00       
1763                 ORA 800                                                     2026-12-17 08:04:56.956000 +00:00       
3245                 ORA 800                                                     2026-12-17 08:05:36.786000 +00:00       
3365                 ORA 800                                                     2026-12-17 08:05:37.818000 +00:00       
4847                 ORA 800                                                     2026-12-17 08:06:16.887000 +00:00       
4967                 ORA 800                                                     2026-12-17 08:06:19.573000 +00:00       
8 rows fetched
```

인시던트 8건이 모두 **같은 문제 키 `ORA 800`** 입니다(1단계의 `Active Problem Count` 1, `Active Incident Count` 8과 일치). 시각을 보면 07:59(컨테이너 첫 시작), 08:04 · 08:05 · 08:06(Part 2-2에서 네 번 시작)에 두 건씩 생겼습니다. 시작할 때마다 LGWR · VKTM의 우선순위 설정이 실패한 것입니다.

### 7단계. ADR 보관 정책

**무엇을 확인하나:** 오래된 진단 파일이 언제 지워지는지

```bash
$ adrci exec="set home diag/rdbms/free/FREE; show control"
```

실제 출력은 열이 매우 많아 한 줄이 300자가 넘습니다. 보관 정책에 관한 열만 옮기면 다음과 같습니다.

```text
SHORTP_POLICY        LONGP_POLICY
-------------------- --------------------
504                  504
```

| 정책 | 단위 | 대상 | 실습 DB |
|---|---|---|---|
| `SHORTP_POLICY` | 시간 | 트레이스 파일, 코어 덤프 등 | 504시간(21일) |
| `LONGP_POLICY` | 시간 | 인시던트, 경고 로그 등 | 504시간(21일) |

일반 설치의 기본값은 SHORTP 720시간(30일), LONGP 8760시간(365일)으로 알려져 있으므로, 이 이미지는 값을 줄여 둔 것으로 보입니다. ADR은 MMON이 정책에 따라 자동으로 정리합니다. 바꾸거나 직접 지우는 명령은 다음과 같습니다.

예시(실행하지 않음):

```bash
$ adrci exec="set home diag/rdbms/free/FREE; set control (SHORTP_POLICY=360)"
$ adrci exec="set home diag/rdbms/free/FREE; purge -age 10080 -type trace"
```

`purge -age`의 단위는 분입니다(10080분 = 7일). 텍스트 경고 로그 `alert_<SID>.log`는 ADR 정책으로 지워지지 않고 계속 커지므로, 운영에서는 OS 도구(logrotate 등)로 주기적으로 잘라 보관합니다.

::: warning 진단 파일을 지울 때
트레이스와 인시던트는 장애 원인 분석과 지원 문의의 증거입니다. 장애 조사가 끝나지 않았다면 지우지 않습니다. 디스크가 부족해 정리해야 한다면 `purge`로 오래된 것부터, 그리고 실습 컨테이너가 아닌 운영 서버라면 담당자와 협의한 뒤 지웁니다.
:::

### 8단계. oerr로 오류 번호 찾기

**무엇을 확인하나:** 서버에서 바로 오류의 원인과 조치 보기

`oerr`는 오류 번호의 설명을 보여 주는 도구입니다. 인터넷이 안 되는 운영 서버에서 특히 유용합니다.

```bash
$ oerr ora 1555
```

```text
01555, 00000, "snapshot too old: rollback segment number %s with name \"%s\" too small"
// *Cause: rollback records needed by a reader for consistent read are
//	   overwritten by other writers
// *Action: If in Automatic Undo Management mode, increase undo_retention
//          setting. Otherwise, use larger rollback segments
```

`*Cause`(원인)와 `*Action`(조치)이 나옵니다. `ORA-01555`는 Part 5-5에서 다룹니다. 리스너 오류 `ORA-12514`도 찾아봅니다(앞부분만 옮겼습니다).

```bash
$ oerr ora 12514
```

```text
12514, 00000, "Cannot connect to database. Service %s is not registered with the listener at %s. (CONNECTION_ID=%s)"
// *Cause:  A listener process initially handles all connections to Oracle
//          Database. The connection request received by the listener
//          specified a service name (usually for a database service) that
//          either has not been dynamically registered with the listener or
//          that has not been statically configured in the listener's
//          listener.ora configuration file. This error may be a temporary
//          condition that occurs after the listener has started but before the
//          database instance registers with the listener.
...
```

원인 설명에 "동적으로 등록되지 않았거나, `listener.ora`에 정적으로 설정되지 않은 서비스"라고 적혀 있습니다. 다음 레슨의 주제입니다.

## 자주 하는 오해

- **많이 하는 생각:** "경고 로그는 `alert` 폴더에 있다."
  **실제로는:** `alert` 폴더에는 XML 형식의 `log.xml`이 있고, 사람이 읽는 텍스트 경고 로그 `alert_<SID>.log`는 `trace` 폴더에 있습니다. `V$DIAG_INFO`의 `Diag Trace`를 봅니다.
- **많이 하는 생각:** "경고 로그에 `ORA-`가 있으면 모두 장애다."
  **실제로는:** 실습 DB의 `ORA-00800 Set Priority Failed`처럼 환경 때문에 시작할 때마다 나는 경고도 있습니다. 언제부터, 얼마나 자주, 업무 영향이 있는지 함께 판단합니다.
- **많이 하는 생각:** "사용자의 SQL 오류도 경고 로그에 남는다."
  **실제로는:** 경고 로그에는 인스턴스 수준 사건만 남습니다. `ORA-00942`(테이블 없음) 같은 일반 SQL 오류는 남지 않습니다. 이런 오류를 기록하려면 감사(Part 4-5)나 애플리케이션 로그를 씁니다.
- **많이 하는 생각:** "ADR이 알아서 정리하니 경고 로그 크기는 신경 쓰지 않아도 된다."
  **실제로는:** 텍스트 경고 로그는 ADR 정책으로 지워지지 않고 계속 커집니다. 주기적으로 잘라 보관합니다.

## 직접 해 보기

### 문제 1. 경고 로그 위치 ⭐

`V$DIAG_INFO`에서 텍스트 경고 로그가 있는 폴더만 조회하는 SQL을 씁니다.

::: details 정답 보기
```sql
select value from v$diag_info where name = 'Diag Trace';
```

결과 폴더 안의 `alert_<SID>.log`가 텍스트 경고 로그입니다. 실습 DB는 `/opt/oracle/diag/rdbms/free/FREE/trace/alert_FREE.log`입니다.
:::

### 문제 2. 시작 기록 찾기 ⭐

경고 로그에서 DB가 열린 기록(`Completed: ALTER DATABASE OPEN`)이 몇 번 있는지 세는 리눅스 명령을 씁니다.

::: details 정답 보기
```bash
$ grep -c 'Completed: ALTER DATABASE OPEN' /opt/oracle/diag/rdbms/free/FREE/trace/alert_FREE.log
```

```text
5
```

`-c`는 일치하는 줄 수를 셉니다. 위 결과는 이 레슨을 쓰는 시점(다른 파트 실습까지 마친 뒤)에 실습 DB에서 센 값이며, 실습을 얼마나 했느냐에 따라 다릅니다. `STARTUP`이 OPEN 단계에서 실패했거나 MOUNT까지만 올린 시작은 이 줄을 남기지 않으므로, 시작 횟수와 정확히 같지 않을 수 있습니다.
:::

### 문제 3. 리스너의 로그 ⭐⭐

`adrci`의 `show homes` 결과를 보고, 리스너의 경고 로그 마지막 10개 기록을 보는 명령을 씁니다.

::: details 정답 보기
```bash
$ adrci exec="set home diag/tnslsnr/f1507735200e/listener; show alert -tail 10"
```

호스트 이름 부분(`f1507735200e`)은 컨테이너마다 다르므로 `show homes`에서 확인한 값으로 바꿉니다. 리스너의 접속 기록은 Part 2-5에서 다룹니다.
:::

### 문제 4. 오류 해석 ⭐⭐

아침 점검에서 경고 로그에 다음 줄을 발견했습니다. 무엇을 뜻하며 무엇을 확인할까요? `oerr`로 찾아본다고 가정하고 답합니다.

```text
ORA-01653: unable to extend table SHOP.ORDERS by 128 in tablespace OAW_DATA
```

::: details 정답 보기
`SHOP.ORDERS` 테이블이 `OAW_DATA` 테이블스페이스에서 공간을 더 할당받지 못했다는 뜻입니다. 이 테이블에 INSERT가 실패하고 있을 것입니다. 테이블스페이스 사용률과 데이터 파일의 자동 확장 설정(`DBA_DATA_FILES.AUTOEXTENSIBLE`, `MAXBYTES`), 디스크 여유 공간을 확인하고 데이터 파일을 늘리거나 추가합니다([Part 3-3](../part3-storage/03-space-monitoring)). 이 오류 줄은 설명용 예시이며 실습 DB에서 실제로 나온 것이 아닙니다.
:::

### 문제 5. 인시던트 분석 ⭐⭐⭐

6단계의 인시던트 목록을 보고, 이 인시던트들이 언제 생겼는지와 Part 2-2의 실습을 연결해 설명합니다. 그리고 운영 서버에서 같은 목록을 봤다면 무엇을 더 확인할지 적습니다.

::: details 정답 보기
인시던트는 07:59에 두 건(컨테이너 첫 시작), 08:04 · 08:05 · 08:06에 두 건씩 생겼습니다. 08:04~08:06은 Part 2-2에서 `STARTUP NOMOUNT`, `STARTUP`(ABORT 후), `STARTUP RESTRICT` 등으로 인스턴스를 여러 번 시작한 시각입니다. 시작할 때마다 LGWR과 VKTM의 우선순위 설정이 실패해 두 건씩 남은 것입니다.

운영 서버라면 인시던트 폴더의 트레이스에서 정확한 실패 이유를 보고, OS 설정(프로세스 우선순위 관련 권한, 지원 문서의 권고)을 확인하며, 시작할 때마다 반복되는지 아니면 특정 시점부터 나기 시작했는지 경고 로그 전체에서 확인합니다.
:::

## 확인 퀴즈

1. ADR Base를 정하는 파라미터는 무엇인가요?
2. 텍스트 경고 로그 파일의 이름과 들어 있는 ADR 하위 폴더는 무엇인가요?
3. 경고 로그를 SQL로 조회하는 뷰는 무엇인가요?
4. 문제(problem)와 인시던트(incident)의 차이는 무엇인가요?
5. 서버에서 오류 번호의 원인과 조치를 바로 보는 도구는 무엇인가요?

::: details 정답 보기
1. `DIAGNOSTIC_DEST`입니다.
2. `alert_<SID>.log`이며, ADR Home 아래 `trace` 폴더에 있습니다.
3. `V$DIAG_ALERT_EXT`입니다.
4. 문제는 같은 종류의 심각한 오류(문제 키로 구분)이고, 인시던트는 그 문제가 실제로 한 번 일어난 것입니다. 문제 하나에 인시던트가 여러 개 있을 수 있습니다.
5. `oerr`입니다(예: `oerr ora 1555`).
:::

## 정리

- 경고 로그에는 시작 · 종료, 구조 변경 명령, 로그 전환, 심각한 오류 같은 인스턴스 수준 사건이 시간 순서로 남습니다.
- ADR은 `DIAGNOSTIC_DEST/diag/rdbms/DB이름/SID` 구조이며, 텍스트 경고 로그는 `trace/alert_<SID>.log`, XML은 `alert/log.xml`입니다.
- 위치는 `V$DIAG_INFO`, 내용은 `tail` · `grep`, `V$DIAG_ALERT_EXT`, `adrci`로 읽습니다.
- 실습 DB의 `ORA-00800 Set Priority Failed`는 컨테이너 환경에서 시작할 때마다 나는 경고이고, `ORA-65054`는 PDB가 열리지 않은 실제 문제였습니다.
- 인시던트는 문제 키별로 묶이며, ADR은 보관 정책(SHORTP · LONGP)에 따라 정리되지만 텍스트 경고 로그는 따로 관리해야 합니다.

## 다음 단계

경고 로그 다음으로 DBA가 많이 보는 것은 접속 문제입니다. [리스너와 접속: listener.ora · tnsnames.ora](./05-listener-tns)로 넘어갑니다.
