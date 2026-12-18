---
title: 장애 대응 사례집
---

# 장애 대응 사례집

<LessonMeta level="마스터" :minutes="60" prev="일일 점검표와 점검 스크립트로 인스턴스부터 장시간 세션까지 한 번에 확인하는 방법을 배웠습니다." />

## 이번에 배울 것

- 장애를 **현상 → 원인 가설 → 확인 방법 → 조치 → 재발 방지** 순서로 정리하는 방법
- 장애가 났을 때 먼저 모을 정보(오류 원문 · 시각 · 경고 로그 · 최근 변경)
- 이 위키의 실습에서 **실제로 겪은** 장애 열한 가지와 그 풀이
  - 접속 장애(ORA-12541 · ORA-12514), PDB 닫힘(ORA-01109), 공간 · 할당량 부족(ORA-01950)
  - 잠금 대기 · 데드락(ORA-00060), 데이터 파일 손실(ORA-01116), 컨트롤 파일 손실(ORA-00205), 리두 멤버 손실(ORA-00313)
  - 계정 잠김(ORA-28000), SQL*Plus EXIT 자동 커밋 사고
- 실습에서 재현하지 않은 장애 두 가지의 개념 풀이: FRA 가득 참(ORA-19809 · ORA-00257), ORA-01555

## 먼저 알아 둘 것

- 사례의 오류 메시지와 출력은 이 위키의 실습 컨테이너에서 실제로 나온 것입니다. 사례마다 "재현한 레슨"을 링크했습니다. FRA 가득 참과 ORA-01555는 실습에서 재현하지 않았으므로 **예시(실행하지 않음)** 로 표시합니다.
- 26ai의 오류 메시지는 19c보다 길고 끝에 `Help: https://docs.oracle.com/error-help/db/ora-XXXXX/` 링크가 붙습니다. 그 링크에 원인과 조치가 정리되어 있습니다.
- 조치 중 파일을 지우거나 DB를 내리는 재현은 **실습 컨테이너에서만** 합니다.
- 오류 번호별 요약은 [ORA 오류 번호 사전](../appendix/03-ora-errors)에 있습니다.

## 비유로 이해하기

응급실 의사는 환자가 오면 바로 수술하지 않습니다. **증상을 듣고(현상)**, 가능한 병명 후보를 세우고(**원인 가설**), 검사로 후보를 좁히고(**확인 방법**), 그다음에 치료하고(**조치**), 퇴원할 때 생활 습관을 알려 줍니다(**재발 방지**). 검사 없이 수술부터 하면, 맞으면 다행이지만 틀리면 환자가 더 위험해집니다.

DB 장애도 같습니다. "접속이 안 돼요"라는 같은 증상이라도 리스너가 꺼졌는지, 서비스가 등록되지 않았는지, PDB가 닫혔는지, 계정이 잠겼는지에 따라 조치가 완전히 다릅니다.

## 개념 설명

### 다섯 단계

```mermaid
flowchart LR
  s1["현상<br/>오류 원문 · 시각 · 범위"] --> s2["원인 가설<br/>후보 2~4개"]
  s2 --> s3["확인 방법<br/>후보를 지우는 조회"]
  s3 --> s4["조치<br/>백업 · 실행 · 확인"]
  s4 --> s5["재발 방지<br/>설정 · 점검 · 문서"]
  s3 -->|"후보가 모두 아니면"| s2
```

확인 결과 후보가 모두 아니면 다시 가설로 돌아갑니다. 조치는 항상 **범위 확인 → 백업(또는 되돌릴 방법) → 실행 → 확인** 묶음으로 합니다.

### 먼저 모을 정보

| 정보 | 어디서 | 왜 |
|---|---|---|
| 오류 원문 전체(ORA 번호와 메시지, `Help:` 링크) | 사용자 화면 · 애플리케이션 로그 | 번호 하나로도 원인 범위가 크게 줄어듦 |
| 처음 난 시각과 지금도 나는지 | 사용자 · 모니터링 | 경고 로그 · AWR에서 그 시각을 찾음 |
| 범위(한 사람 · 한 업무 · 전체) | 사용자 | 전체면 인스턴스 · 리스너, 일부면 계정 · 객체 |
| 경고 로그 | `V$DIAG_ALERT_EXT`, `adrci show alert` | DB가 본 오류 |
| 최근 변경(배포 · 파라미터 · 패치 · 작업) | 변경 이력 · 담당자 | 장애의 상당수는 변경 직후에 남 |

정보가 부족하면 조치부터 하지 말고 이 표의 빈칸을 먼저 채웁니다. 외부 업체나 다른 팀에 공유할 때는 서버 이름 · IP · 계정 · 고객 데이터를 지웁니다.

## 실습

### 사례 1. 접속이 안 돼요: ORA-12541 · ORA-12514

**현상**

원격 접속(리스너 경유)이 실패합니다. [2-5 리스너 실습](../part2-instance/05-listener-tns)에서 두 가지 오류를 모두 겪었습니다.

```text
ERROR:
ORA-12541: Cannot connect. No listener at host 127.0.0.1 port 1521.
Help: https://docs.oracle.com/error-help/db/ora-12541/
```

```text
ERROR:
ORA-12514: Cannot connect to database. Service FREEPDB1 is not registered with
the listener at host 127.0.0.1 port 1521.
(CONNECTION_ID=YtDdYQsEBO/gYwIAEazVYQ==)
Help: https://docs.oracle.com/error-help/db/ora-12514/
```

**원인 가설**

- ORA-12541: 리스너가 꺼졌다 / 호스트 · 포트가 틀렸다 / 방화벽이 막는다.
- ORA-12514: 리스너는 살아 있는데 그 서비스가 등록되지 않았다 → 인스턴스가 내려갔다 / 등록 전이다(재시작 직후) / 서비스 이름이 틀렸다.

**확인 방법**

```bash
$ lsnrctl status          # 리스너가 응답하는지, Services Summary에 서비스가 있는지
$ lsnrctl services
$ tnsping FREEPDB1        # 별칭이 해석되는지
```

실습에서 리스너를 멈추고 다시 띄운 직후 `lsnrctl status`는 `The listener supports no services`였습니다. 리스너는 살아 있지만 DB가 아직 등록되지 않은 상태라 이때 접속하면 ORA-12514가 납니다. 인스턴스를 내린 상태에서 접속해도 ORA-12514가 났습니다([2-2](../part2-instance/02-startup-shutdown)). 없는 서비스 이름(`NOPE`)으로 접속해도 같은 오류입니다([0-3](../part0-start/03-sqlplus)).

**조치**

- 리스너가 꺼졌으면 `lsnrctl start`.
- 서비스가 없으면 인스턴스 · PDB 상태를 확인하고, 살아 있으면 `alter system register;`로 즉시 등록합니다. 실습에서는 이 명령 뒤 `freepdb1` 서비스가 `READY`로 나타났습니다.
- 서비스 이름이 틀렸으면 연결 문자열 · `tnsnames.ora`를 고칩니다.

**재발 방지**

- 일일 점검에 리스너 서비스 확인을 넣습니다([일일 점검표](./01-daily-check)).
- 서버 재부팅 때 리스너와 DB가 함께 올라오도록 기동 스크립트를 점검합니다.
- 애플리케이션 연결 문자열을 문서로 관리하고, 서비스 이름을 바꿀 때 함께 고칩니다.

### 사례 2. STARTUP RESTRICT 뒤 PDB가 닫혔어요: ORA-01109

**현상**

[2-2 실습](../part2-instance/02-startup-shutdown)에서 `STARTUP RESTRICT`로 인스턴스를 올리고 제한 모드를 해제(`ALTER SYSTEM DISABLE RESTRICTED SESSION`)한 뒤 서비스도 등록했는데, PDB 접속이 실패했습니다. 실습 로그에는 출력 끝부분만 남겨서 오류 줄이 잘리고 `Help` 링크만 남았습니다.

```text
Help: https://docs.oracle.com/error-help/db/ora-01109/
SP2-0751: Unable to connect to Oracle.  Exiting SQL*Plus
```

ORA-01109의 메시지는 "database not open"(데이터베이스가 열려 있지 않음)입니다.

**원인 가설**

- PDB가 `MOUNTED` 상태로 남았다(CDB만 열렸다).
- PDB가 `RESTRICTED`로 열려 일반 사용자가 못 들어간다.

**확인 방법**

```sql
show pdbs
select logins from v$instance;
```

다음 실습(Part 3)을 시작하기 전에 확인한 실제 상태입니다.

```text
    CON_ID CON_NAME                       OPEN MODE  RESTRICTED
---------- ------------------------------ ---------- ----------
         2 PDB$SEED                       READ ONLY  YES
         3 FREEPDB1                       MOUNTED
```

`FREEPDB1`이 **MOUNTED**였습니다. 경고 로그에는 인스턴스를 열 때 `ORA-65054: Cannot open a pluggable database in the desired mode.`가 남아 있었습니다([2-4](../part2-instance/04-alert-log-adr)). 제한 모드로 연 CDB에서 PDB를 저장된 상태(읽기 쓰기)로 자동으로 열려다 실패한 기록으로 보입니다. `LOGINS`는 제한 모드일 때 `RESTRICTED`, 해제하면 `ALLOWED`입니다.

**조치**

```sql
alter pluggable database freepdb1 open;
alter pluggable database freepdb1 save state;
show pdbs
```

```text
Pluggable database altered.

Pluggable database altered.

    CON_ID CON_NAME                       OPEN MODE  RESTRICTED
---------- ------------------------------ ---------- ----------
         2 PDB$SEED                       READ ONLY  YES
         3 FREEPDB1                       READ WRITE NO
```

**재발 방지**

- `STARTUP RESTRICT`나 비정상 재기동 뒤에는 `show pdbs`를 반드시 확인합니다. CDB가 `OPEN`이어도 PDB는 닫혀 있을 수 있습니다.
- 업무 PDB는 `SAVE STATE`로 재기동 때 자동으로 열리게 해 둡니다([1-5](../part1-architecture/05-multitenant)).
- 일일 점검의 2번 항목(PDB 상태)이 이 장애를 잡습니다.

### 사례 3. 데이터를 못 넣어요: ORA-01950 할당량 · ORA-01653 공간 부족

**현상**

[3-2 실습](../part3-storage/02-tablespace)에서 SHOP이 새 테이블스페이스의 테이블에 INSERT하자 실패했습니다.

```text
insert into shop.big_fill select level, 'x' from dual connect by level<=8000
                 *
ERROR at line 1:
ORA-01950: The user SHOP has insufficient quota on tablespace OAW_SMALL.
Help: https://docs.oracle.com/error-help/db/ora-01950/
```

**원인 가설**

- 사용자에게 그 테이블스페이스의 **할당량**(quota)이 없다(ORA-01950).
- 테이블스페이스 자체에 빈 공간이 없다(ORA-01653 · ORA-01654 등, "unable to extend").
- 테이블스페이스가 읽기 전용이다(ORA-01647).

**확인 방법**

```sql
select tablespace_name, bytes, max_bytes from dba_ts_quotas where username = 'SHOP';
select tablespace_name, round(used_percent,1) pct from dba_tablespace_usage_metrics;
select tablespace_name, status from dba_tablespaces where tablespace_name = 'OAW_SMALL';
```

실습에서는 공간(데이터 파일 자동 확장)을 늘려도 같은 ORA-01950이 다시 났습니다. 오류 번호가 공간이 아니라 **할당량**을 가리키고 있었기 때문입니다. 테이블을 만드는 것(`CREATE TABLE`)은 할당량 없이도 되지만, 행을 넣어 세그먼트가 공간을 받을 때 할당량을 검사합니다.

공간이 정말 모자라면 아래 같은 오류가 납니다. **예시 메시지(실행하지 않음)** 입니다.

```text
ORA-01653: unable to extend table SHOP.BIG_FILL by 128 in tablespace OAW_SMALL
```

**조치**

```sql
-- 할당량 부족
alter user shop quota 100m on oaw_small;      -- 또는 quota unlimited

-- 공간 부족(26ai BIGFILE: 파일 하나를 키우거나 자동 확장)
alter tablespace oaw_small resize 200m;
alter database datafile '/opt/oracle/oradata/FREE/FREEPDB1/oaw_small01.dbf' autoextend on next 10m maxsize 1g;
```

26ai의 기본 테이블스페이스는 BIGFILE이라 데이터 파일을 추가하면 `ORA-32771: cannot add file to bigfile tablespace`가 납니다(실습에서 실제로 났습니다). SMALLFILE(19c 기본)이면 `ADD DATAFILE`로 파일을 추가합니다.

**재발 방지**

- 계정을 만들 때 기본 테이블스페이스와 할당량을 함께 줍니다([4-1](../part4-security/01-users)).
- 일일 점검의 테이블스페이스 사용률과 OS 디스크 여유를 함께 봅니다.
- 자동 확장에는 반드시 `MAXSIZE`를 두고, 그 값에 가까워지면 미리 늘립니다.

### 사례 4. 화면이 멈췄어요: 잠금 대기와 데드락(ORA-00060)

**현상**

UPDATE가 끝나지 않고 멈춥니다. 다른 경우에는 `ORA-00060`이 나며 문장이 실패합니다. [5-4 실습](../part5-objects/04-locks)의 실제 출력입니다.

```text
       SID    SERIAL# USERNA STATUS   EVENT                            BLOCKING_SESSION        SEC
---------- ---------- ------ -------- -------------------------------- ---------------- ----------
        48      14756 SHOP   ACTIVE   PL/SQL lock timer                                          7
       209      12280 SHOP   ACTIVE   enq: TX - row lock contention                  48          4
```

```text
update customers set grade='A' where cust_id=2
                     *
ERROR at line 1:
ORA-00060: deadlock detected while waiting for resource
Help: https://docs.oracle.com/error-help/db/ora-00060/
```

**원인 가설**

- 잠금 대기: 어떤 세션이 행을 바꾸고 COMMIT하지 않았다(작업 중 자리 비움, 긴 배치, 애플리케이션 버그).
- 데드락: 두 세션이 서로 상대가 잡은 행을 기다린다(서로 다른 순서로 같은 행들을 갱신).

**확인 방법**

```sql
select sid, serial#, username, status, event, blocking_session, seconds_in_wait sec
  from v$session where blocking_session is not null or sid in
       (select blocking_session from v$session where blocking_session is not null);
```

위 출력에서 SID 209는 `enq: TX - row lock contention`으로 기다리고, `BLOCKING_SESSION`은 48입니다. SID 48은 COMMIT 없이 다른 일(`PL/SQL lock timer`, sleep)을 하고 있습니다. 데드락은 오라클이 스스로 감지해 한쪽 **문장**을 실패시키고, 경고 로그와 트레이스 파일에 기록합니다.

```text
FREEPDB1(3):ORA-00060: Deadlock detected. See Note 60.1 at My Oracle Support for Troubleshooting ORA-60 Errors. More info in file /opt/oracle/diag/rdbms/free/FREE/trace/FREE_ora_5424.trc.
```

**조치**

- 잠금 대기: 막는 세션(48)의 담당자에게 COMMIT · ROLLBACK을 요청합니다. 연락이 안 되면 확인 뒤 세션을 끊습니다.
  ```sql
  alter system kill session '48,14756' immediate;
  ```
  실습에서는 `ORA-00031: session marked for kill`이 나왔고, 세션 A는 `ORA-00028: session has been terminated`로 끊기고 롤백되었으며 기다리던 세션 B의 UPDATE가 진행되었습니다.
- 데드락: 오류를 받은 세션은 **문장만** 실패하고 트랜잭션은 남아 있으므로, 애플리케이션이 ROLLBACK 후 재시도해야 합니다.

**재발 방지**

- 사용자 도구의 자동 커밋 설정과 "수정 후 자리 비움"을 교육합니다.
- 데드락은 트레이스 파일의 SQL을 보고, 여러 행을 갱신하는 코드가 **항상 같은 순서**(예: 키 오름차순)로 갱신하도록 고칩니다.
- 일일 점검의 잠금 대기 항목, [8-1](../part8-operation/01-sessions-waits)의 대기 이벤트 조회를 씁니다.

### 사례 5. 데이터 파일이 없어졌어요: ORA-01116

**현상**

[7-4 실습](../part7-backup/04-complete-recovery)에서 데이터 파일을 지운(실습 컨테이너에서만) 뒤 조회하자 실패했습니다.

```text
select count(*) from customers
                     *
ERROR at line 1:
ORA-01116: error in opening database file 23
ORA-01110: data file 23: '/opt/oracle/oradata/FREE/FREEPDB1/oaw_data01.dbf'
ORA-27041: unable to open file
Linux-x86_64 Error: 2: No such file or directory
Additional information: 3
Help: https://docs.oracle.com/error-help/db/ora-01116/
```

**원인 가설**

- 파일이 지워졌다(사람 실수 · 정리 스크립트).
- 디스크 · 마운트가 빠졌다(스토리지 장애).
- 권한이 바뀌었다.

**확인 방법**

`ORA-01110`이 파일 번호와 경로를, OS 오류(`Error: 2: No such file or directory`)가 "없음"을 알려 줍니다. OS에서 경로를 확인하고(`ls -l`), `V$DATAFILE` · `V$RECOVER_FILE`로 DB가 그 파일을 어떻게 보는지 봅니다.

**조치**

데이터 파일 하나만 잃었고 아카이브 로그 모드 + 백업이 있으면, **다른 데이터는 계속 쓰면서** 그 파일만 복구합니다.

```sql
alter database datafile 23 offline;
```

```text
RMAN> restore datafile 23;
RMAN> recover datafile 23;
```

```sql
alter database datafile 23 online;
```

실습에서는 복구 뒤 백업 이후에 넣은 행(`AFTER_BACKUP`)까지 살아 있었습니다. 아카이브 로그로 마지막 커밋까지 되살리는 **완전 복구**입니다.

**재발 방지**

- 데이터 파일 경로를 정리 스크립트 · 백업 스크립트의 삭제 대상에서 확실히 뺍니다.
- 정기 백업과 `RESTORE ... VALIDATE`로 "복구할 수 있는 상태"를 유지합니다([7-3](../part7-backup/03-retention-catalog)).
- 아카이브 로그 모드를 유지합니다. NOARCHIVELOG였다면 백업 이후의 변경은 잃습니다.

### 사례 6. DB가 MOUNT 단계에서 멈췄어요: ORA-00205 컨트롤 파일 손실

**현상**

[7-7 실습](../part7-backup/07-control-redo-loss)에서 컨트롤 파일 세 개를 모두 지운(실습 컨테이너에서만) 뒤 `STARTUP`하자 인스턴스는 떴지만 마운트하지 못했습니다.

```text
ORACLE instance started.
...
ORA-00205: error in identifying control file, check alert log for more info
Help: https://docs.oracle.com/error-help/db/ora-00205/
```

**원인 가설**

- 컨트롤 파일이 모두(또는 일부) 없어졌거나 깨졌다.
- `control_files` 파라미터의 경로가 틀렸다.

**확인 방법**

경고 로그에 어느 파일을 못 열었는지 나옵니다(실습: `ORA-00210: cannot open the specified control file`, `ORA-00202: control file: '/opt/oracle/oradata/FREE/...'`). `show parameter control_files`와 OS의 파일 존재를 비교합니다. 다중화된 것 중 **하나만** 잃었다면 남은 파일을 복사하고 기동하면 됩니다.

**조치(모두 잃었을 때)**

```text
RMAN> restore controlfile from autobackup;
RMAN> alter database mount;
RMAN> recover database;
RMAN> alter database open resetlogs;
```

실습에서는 자동 백업을 FRA에서 찾아 세 위치에 복원했고, `RECOVER`가 아카이브와 온라인 리두를 적용한 뒤 `RESETLOGS`로 열렸습니다. 열린 뒤 `V$DATABASE_INCARNATION`에 새 인카네이션(3번)이 생겼습니다.

**재발 방지**

- 컨트롤 파일을 **서로 다른 디스크**에 다중화합니다([3-5](../part3-storage/05-controlfile-redo)).
- `CONFIGURE CONTROLFILE AUTOBACKUP ON`을 유지합니다.
- RESETLOGS 뒤에는 이전 백업으로 되돌아가기 어려우므로 **즉시 새 전체 백업**을 받습니다(실습도 그렇게 했습니다).

### 사례 7. 경고 로그에 리두 멤버 오류가 반복돼요: ORA-00313 · ORA-00312

**현상**

DB는 정상으로 도는데 경고 로그에 리두 로그 오류가 쌓입니다. [7-7 실습](../part7-backup/07-control-redo-loss)에서 다중화된 멤버 하나를 지운(실습 컨테이너에서만) 뒤의 기록입니다.

```text
2627:ORA-00312: online log 1 thread 1: '/opt/oracle/oradata/FREE/redo01b.log'
2633:ORA-00313: open failed for members of log group 1 of thread 1
2634:ORA-00312: online log 1 thread 1: '/opt/oracle/oradata/FREE/redo01b.log'
```

**원인 가설**

- 다중화된 리두 멤버 하나가 없어졌거나 깨졌다(그룹의 다른 멤버는 정상).
- 그룹의 모든 멤버를 잃었다(훨씬 심각, DB가 멈출 수 있음).

**확인 방법**

```sql
select group#, status from v$log order by 1;
select group#, status, member from v$logfile order by group#, member;
```

그룹에 정상 멤버가 남아 있어 DB는 계속 돌았습니다. 멤버의 `STATUS`가 `INVALID`이면 문제 멤버입니다.

**조치**

해당 그룹이 `INACTIVE`가 될 때까지 로그 스위치 · 체크포인트를 한 뒤 멤버를 지우고 다시 추가합니다.

```sql
alter system checkpoint;
alter database drop logfile member '/opt/oracle/oradata/FREE/redo01b.log';
alter database add logfile member '/opt/oracle/oradata/FREE/redo01b.log' to group 1;
```

실습에서는 이 과정으로 그룹마다 멤버 두 개가 다시 정상으로 돌아왔습니다. 그룹의 **모든** 멤버를 잃었다면 그룹 상태(`INACTIVE` · `ACTIVE` · `CURRENT`)에 따라 `CLEAR LOGFILE`부터 불완전 복구까지 조치가 달라집니다([7-7](../part7-backup/07-control-redo-loss)).

**재발 방지**

- 리두 멤버는 그룹마다 둘 이상, 서로 다른 디스크에 둡니다.
- 경고 로그 점검에서 `ORA-00312` · `ORA-00313`을 "즉시 조치" 목록에 넣습니다. DB가 멀쩡해 보여도 다중화가 깨진 상태입니다.

### 사례 8. 계정이 잠겼어요: ORA-28000

**현상**

[4-4 실습](../part4-security/04-profiles-password)에서 틀린 암호로 세 번 접속한 뒤, 맞는 암호로도 접속이 거부되었습니다.

```text
ORA-01017: invalid credential or not authorized; logon denied
ORA-01017: invalid credential or not authorized; logon denied
ORA-01017: invalid credential or not authorized; logon denied
ORA-28000: The account is locked; login denied.
```

**원인 가설**

- 프로파일의 `FAILED_LOGIN_ATTEMPTS`를 넘었다(누군가 틀린 암호로 반복 접속).
- DBA가 일부러 잠갔다(`ACCOUNT LOCK`).
- 암호가 만료되었다면 오류가 다릅니다(ORA-28001).

**확인 방법**

```sql
select username, account_status, lock_date, profile from dba_users where username = 'HANBIT';
select resource_name, limit from dba_profiles
 where profile = 'APP_PROF' and resource_name in ('FAILED_LOGIN_ATTEMPTS','PASSWORD_LOCK_TIME');
```

실습에서 `ACCOUNT_STATUS`는 `LOCKED(TIMED)`였습니다. `(TIMED)`는 로그인 실패로 잠겨 `PASSWORD_LOCK_TIME`이 지나면 저절로 풀린다는 뜻이고, DBA가 잠근 경우는 `LOCKED`로 나옵니다. **누가 틀린 암호를 넣었는지**는 통합 감사의 로그인 실패 기록에서 찾습니다([4-5](../part4-security/05-auditing)). 실습에서는 `RETURN_CODE` 1017인 `LOGON` 기록이 `LOGON_FAIL_POL` 정책으로 남았습니다.

**조치**

```sql
alter user hanbit account unlock;
```

원인(옛 암호를 가진 배치 · 애플리케이션 설정)을 먼저 찾지 않고 풀면 곧 다시 잠깁니다.

**재발 방지**

- 애플리케이션 계정의 암호를 바꿀 때 그 암호를 쓰는 모든 접속 설정을 함께 바꿉니다.
- 로그인 실패 감사 정책을 켜 두고, 반복 실패를 일일 점검에서 봅니다.
- 사람 계정과 애플리케이션 계정에 서로 다른 프로파일을 씁니다.

### 사례 9. 롤백했는데 데이터가 바뀌어 있어요: SQL*Plus EXIT 자동 커밋

**현상**

[5-5 읽기 일관성 실습](../part5-objects/05-read-consistency)에서 "COMMIT하지 않은 변경은 다른 세션에 보이지 않는다"를 보여 주려고, 한 세션에서 UPDATE만 하고 COMMIT 없이 스크립트를 끝냈습니다. 그런데 읽는 세션의 두 번째 조회에서 변경이 **보였습니다.**

```text
333 rows updated.
--reader
GRADE        COUNT(*)
---------- ----------
BASIC             333
GOLD              333
SILVER            334

PL/SQL procedure successfully completed.

GRADE        COUNT(*)
---------- ----------
GOLD              666
SILVER            334
```

그 뒤 새 세션에서 `ROLLBACK`을 실행했지만(`Rollback complete.`) 데이터는 그대로였습니다.

**원인 가설**

- UPDATE 세션이 끝날 때 커밋되었다.
- 다른 누군가가 같은 UPDATE를 커밋했다.

**확인 방법**

UPDATE를 실행한 SQL*Plus는 스크립트(입력)가 끝나자 **정상 종료(EXIT)** 했습니다. SQL*Plus는 기본 설정(`EXITCOMMIT ON`)에서 정상 종료할 때 **진행 중인 트랜잭션을 커밋**합니다. 그래서 6초 뒤의 두 번째 조회에 GOLD 666이 보였습니다. 나중에 새 세션에서 한 `ROLLBACK`은 **그 새 세션의** 트랜잭션(아무것도 없음)을 롤백했을 뿐입니다. 롤백은 다른 세션의, 이미 커밋된 변경을 되돌리지 못합니다.

```sql
show exitcommit
```

**조치**

이미 커밋된 변경은 되돌리는 DML을 다시 실행하거나 플래시백으로 되살립니다. 실습에서는 원래 규칙(고객 번호를 3으로 나눈 나머지가 2이면 BASIC)을 알고 있어 아래처럼 복구했습니다.

```sql
update shop.customers set grade = 'BASIC' where mod(cust_id,3) = 2;
commit;
```

규칙을 모르면 UNDO가 남아 있는 동안 플래시백 쿼리로 옛 값을 찾아 되돌립니다([7-6](../part7-backup/06-flashback)).

```sql
-- 예시(이 사례에서는 실행하지 않음)
select cust_id, grade from shop.customers as of timestamp (systimestamp - interval '10' minute);
```

**재발 방지**

- 스크립트 끝에 **반드시 `COMMIT` 또는 `ROLLBACK`을 명시**합니다.
- 실습 · 점검용 SQL*Plus에는 `SET EXITCOMMIT OFF`를 `login.sql` · `glogin.sql`에 넣는 방법이 있습니다. 끄면 정상 종료 때 롤백됩니다.
- 스크립트에 `WHENEVER SQLERROR EXIT ROLLBACK`을 넣어 오류가 나면 롤백하고 끝나게 합니다.
- 운영 데이터를 바꾸는 스크립트는 실행 전 범위 확인 SELECT → 실행 → 확인 → 커밋 순서로, 사람이 확인한 뒤 커밋합니다.

### 사례 10. FRA가 가득 찼어요: ORA-19809 · ORA-19815 · ORA-00257(개념)

이 사례는 실습에서 **재현하지 않았습니다.** 실습 컨테이너의 FRA는 6GB 중 27% 정도만 썼습니다([일일 점검표](./01-daily-check)).

**현상**

아카이브 로그를 FRA에 쓰는 DB에서 FRA가 가득 차면 아카이브가 멈추고, 온라인 리두를 재사용할 수 없어 결국 DML이 멈춥니다. 일반 사용자의 새 접속도 막힐 수 있습니다. 경고 로그 · 화면에 아래와 같은 메시지가 납니다. **예시 메시지(실행하지 않음)** 이며, ORA-00257은 19c까지 알려진 문구입니다. 26ai의 문구와 숫자는 버전 · 환경마다 다를 수 있습니다.

```text
ORA-19815: WARNING: db_recovery_file_dest_size of 6442450944 bytes is 100.00% used, and has 0 remaining bytes available.
ORA-19809: limit exceeded for recovery files
ORA-00257: archiver error. Connect internal only, until freed.
```

**원인 가설**

- 아카이브 로그를 백업 · 삭제하는 작업이 멈췄다(백업 실패, 잡 정지).
- 대량 작업으로 아카이브가 평소보다 많이 생겼다.
- FRA 크기(`DB_RECOVERY_FILE_DEST_SIZE`)가 업무량에 비해 작다.
- 누군가 OS에서 파일을 지워 DB의 기록과 실제가 어긋났다(DB는 여전히 찼다고 봄).

**확인 방법**

```sql
select name, space_limit/1024/1024 lim_mb, space_used/1024/1024 used_mb,
       space_reclaimable/1024/1024 reclaim_mb from v$recovery_file_dest;
select file_type, percent_space_used, percent_space_reclaimable, number_of_files
  from v$recovery_area_usage;
```

**조치**

```sql
-- 1) 급한 불: FRA 크기를 늘림(디스크 여유가 있을 때)
alter system set db_recovery_file_dest_size = 10g scope=both;
```

```text
-- 2) 아카이브를 백업하고 지움(보관 정책 확인 후)
RMAN> backup archivelog all delete input;
-- 3) 보관 정책상 필요 없는 백업 정리
RMAN> delete obsolete;
-- 4) OS에서 지운 파일이 있으면 기록을 맞춤
RMAN> crosscheck archivelog all;
RMAN> delete expired archivelog all;
```

::: danger OS에서 아카이브를 지우지 않습니다
`rm`으로 아카이브를 지우면 DB의 기록(`V$ARCHIVED_LOG`)은 그대로라 FRA가 비지 않을 수 있고, 무엇보다 복구에 필요한 아카이브를 잃습니다. 반드시 RMAN으로 백업한 뒤 RMAN으로 지웁니다. 아카이브를 지우기 전에 그 아카이브가 포함된 백업이 있는지 확인합니다(`LIST BACKUP OF ARCHIVELOG ALL`).
:::

**재발 방지**

- 아카이브 백업 잡의 실패를 일일 점검에 넣습니다.
- FRA 사용률이 경고 수준(예: 80%)을 넘으면 알림을 받습니다. 오라클도 FRA가 일정 비율을 넘으면 경고 로그에 경고를 남깁니다.
- 대량 작업 전에 아카이브 생성량을 예상하고 FRA 여유를 확보합니다([3-6](../part3-storage/06-archivelog), [7-3](../part7-backup/03-retention-catalog)).

### 사례 11. 긴 조회가 실패해요: ORA-01555(개념)

이 사례도 실습에서 **재현하지 않았습니다.** [2-4 실습](../part2-instance/04-alert-log-adr)에서 `oerr`로 메시지와 설명을 확인한 것이 실제 출력입니다.

```text
01555, 00000, "snapshot too old: rollback segment number %s with name \"%s\" too small"
// *Cause: rollback records needed by a reader for consistent read are
//	   overwritten by other writers
// *Action: If in Automatic Undo Management mode, increase undo_retention
//          setting. Otherwise, use larger rollback segments
```

**현상**

몇십 분 걸리는 조회 · 보고서 · 내보내기(expdp)가 중간에 `ORA-01555: snapshot too old`로 실패합니다.

**원인 가설**

- 조회가 시작 시점의 데이터를 보려고 UNDO를 찾는데, 그사이 다른 세션의 변경으로 그 UNDO가 **덮어써졌다**([5-5](../part5-objects/05-read-consistency)).
- UNDO 테이블스페이스가 작거나, `UNDO_RETENTION`이 조회 시간보다 짧다.
- 커서를 연 채 반복문 안에서 COMMIT하는 코드(fetch across commit)가 자기 UNDO를 스스로 덮어쓴다.

**확인 방법**

```sql
show parameter undo
select max(maxquerylen) longest_query_sec, max(tuned_undoretention) tuned_sec from v$undostat;
select tablespace_name, status, round(sum(bytes)/1024/1024) mb
  from dba_undo_extents group by tablespace_name, status;
```

실습 DB에서는 `undo_retention` 900초, `TUNED_UNDORETENTION` 900, `MAXQUERYLEN` 0이었습니다([3-4](../part3-storage/04-undo-temp)). 운영에서 `MAXQUERYLEN`(가장 긴 쿼리 시간)이 `TUNED_UNDORETENTION`보다 길면 ORA-01555 위험이 있습니다.

**조치**

- UNDO 테이블스페이스를 키우거나 자동 확장을 켭니다.
- `UNDO_RETENTION`을 가장 긴 조회 시간보다 길게 잡습니다(공간이 충분해야 효과가 있음).
- 긴 조회를 바쁜 시간대에서 옮기거나 SQL을 빠르게 고칩니다. fetch across commit 코드를 고칩니다.
- 실패한 조회는 다시 실행합니다(데이터가 깨진 것은 아닙니다).

**재발 방지**

- 긴 배치 · 내보내기 시간대를 기록하고 UNDO 크기를 그 기준으로 정합니다.
- `V$UNDOSTAT`의 `MAXQUERYLEN`과 `SSOLDERRCNT`(ORA-01555 발생 횟수)를 정기적으로 봅니다.

## 자주 하는 오해

- **많이 하는 생각:** "접속 오류는 다 리스너 문제다."
  **실제로는:** ORA-12541(리스너 없음)과 ORA-12514(서비스 미등록), ORA-01109(PDB 닫힘), ORA-28000(계정 잠김), ORA-01017(암호 틀림)은 원인과 조치가 모두 다릅니다. 오류 번호가 가장 중요한 단서입니다.
- **많이 하는 생각:** "공간을 늘렸으니 INSERT 오류는 해결된다."
  **실제로는:** 사례 3처럼 ORA-01950은 공간이 아니라 할당량 문제라 공간을 늘려도 그대로입니다.
- **많이 하는 생각:** "ROLLBACK을 실행하면 방금 바뀐 데이터가 돌아온다."
  **실제로는:** ROLLBACK은 **내 세션의 커밋 안 된** 변경만 되돌립니다. 사례 9처럼 다른 세션이 이미 커밋한 변경은 되돌리지 못합니다.
- **많이 하는 생각:** "아카이브가 꽉 차면 OS에서 지우면 된다."
  **실제로는:** 복구에 필요한 파일을 잃고 DB 기록과도 어긋납니다. RMAN으로 백업 후 RMAN으로 지웁니다.
- **많이 하는 생각:** "장애가 나면 빨리 조치하는 것이 최선이다."
  **실제로는:** 확인 없이 조치하면 원인을 지우거나(세션을 끊어 증거가 사라짐) 더 큰 장애를 만듭니다. 오류 원문 · 시각 · 경고 로그를 먼저 남깁니다.

## 직접 해 보기

### 문제 1. 오류 번호로 분류하기 ⭐

다음 오류를 "접속 · 공간 · 잠금 · 파일 손실 · 계정" 중 하나로 분류하세요: ORA-12514, ORA-01950, ORA-00060, ORA-01116, ORA-28000, ORA-00205, ORA-12541, ORA-01653.

::: details 정답 보기
- 접속: ORA-12514, ORA-12541
- 공간: ORA-01950(할당량), ORA-01653(테이블스페이스 확장 불가)
- 잠금: ORA-00060
- 파일 손실: ORA-01116(데이터 파일), ORA-00205(컨트롤 파일)
- 계정: ORA-28000
:::

### 문제 2. 정보 수집 질문 만들기 ⭐

"DB가 안 돼요"라는 메신저 한 줄을 받았습니다. 조치 전에 사용자에게 물을 질문 네 가지를 쓰세요.

::: details 정답 보기
1. 화면에 나온 오류 메시지 전체(ORA 번호 포함)를 그대로 보내 줄 수 있나요?
2. 언제부터 그랬고, 지금도 계속되나요?
3. 본인만 안 되나요, 같은 업무의 다른 사람도 안 되나요?
4. 직전에 바꾼 것(암호 변경 · 배포 · 설정)이 있나요?

답을 받으면 범위(한 사람 → 계정, 전체 → 인스턴스 · 리스너)와 시각으로 경고 로그를 찾습니다.
:::

### 문제 3. 사례 9를 안전하게 재현하기 ⭐⭐

사례 9의 EXIT 자동 커밋을 실습 컨테이너에서 안전하게 재현하고, `SET EXITCOMMIT OFF`일 때 결과가 어떻게 달라지는지 확인하는 절차를 쓰세요.

::: details 정답 보기
```sql
-- SHOP 세션 1: 연습용 테이블에서만
create table exit_test as select 1 id, 'OLD' val from dual;
```
1. 새 SQL*Plus에서 `update exit_test set val='NEW';`만 실행하고 `exit`합니다.
2. 다른 세션에서 `select val from exit_test;` → `NEW`(자동 커밋됨).
3. 원래대로 돌리고(`update exit_test set val='OLD'; commit;`), 새 SQL*Plus에서 `set exitcommit off` 후 같은 UPDATE를 하고 `exit`합니다.
4. 다른 세션에서 조회 → `OLD`(종료 때 롤백됨).
5. `drop table exit_test purge;`로 정리합니다.

`SHOP.CUSTOMERS` 같은 실습 공통 테이블 대신 연습용 테이블을 써야 다른 레슨의 출력이 바뀌지 않습니다.
:::

### 문제 4. 장애 보고서 쓰기 ⭐⭐

사례 5(데이터 파일 손실)를 다섯 단계 형식의 장애 보고서로 써 보세요. 시각 · 영향 범위 · 복구 시간을 칸으로 넣습니다.

::: details 정답 보기
| 항목 | 내용 |
|---|---|
| 발생 시각 · 인지 경로 | 2026-12-18 01:53, 사용자 조회 오류 |
| 현상 | `ORA-01116`, `ORA-01110: data file 23`, OS `No such file or directory` |
| 영향 범위 | 파일 23(OAW_DATA)에 있는 SHOP 테이블 조회 · 변경 불가, 다른 테이블스페이스는 정상 |
| 원인 | 데이터 파일 삭제(실습에서 의도적으로 삭제) |
| 조치 | 파일 23 OFFLINE → RMAN `RESTORE DATAFILE 23` → `RECOVER DATAFILE 23` → ONLINE, 백업 이후 데이터까지 복구 확인 |
| 복구 소요 | RMAN 복원 약 3초 + 복구 약 1초(실습 규모) |
| 재발 방지 | 정리 스크립트 삭제 대상 점검, 정기 `RESTORE VALIDATE`, 아카이브 로그 모드 유지 |

시각과 소요 시간은 [7-4 실습](../part7-backup/04-complete-recovery) 출력을 근거로 적습니다. 외부에 공유할 때는 경로 · 서버 이름을 지웁니다.
:::

### 문제 5. 장애 종류별 첫 조회 ⭐⭐⭐

다음 상황에서 **가장 먼저** 실행할 조회(또는 명령) 하나씩을 고르고 이유를 쓰세요.
1. 전 직원이 동시에 접속 불가
2. 한 사용자만 접속 불가
3. 특정 화면만 응답 없음
4. 야간 배치가 ORA-01555로 실패

::: details 정답 보기
1. `lsnrctl status`와 `select status from v$instance;`(SYSDBA 로컬 접속) — 전체 장애는 인스턴스 · 리스너부터.
2. `select account_status, lock_date from dba_users where username = ...;` — 개인 단위는 계정 상태(잠김 · 만료)부터.
3. `v$session`에서 `blocking_session`과 `event` — 특정 화면 멈춤은 잠금 대기가 가장 흔함.
4. `select max(maxquerylen), max(tuned_undoretention) from v$undostat;` — 배치 시간과 UNDO 보관 시간 비교.
:::

## 확인 퀴즈

1. 장애 대응 다섯 단계를 순서대로 쓰세요.
2. ORA-12541과 ORA-12514의 차이는 무엇인가요?
3. `STARTUP RESTRICT` 뒤 PDB 접속이 ORA-01109로 실패했습니다. 무엇을 확인하고 어떻게 조치하나요?
4. 데이터 파일 하나를 잃었을 때 DB 전체를 내리지 않고 복구하는 순서는 무엇인가요?
5. SQL*Plus로 UPDATE만 하고 `EXIT`하면 그 변경은 어떻게 되나요? 막는 설정은 무엇인가요?

::: details 정답 보기
1. 현상 → 원인 가설 → 확인 방법 → 조치 → 재발 방지입니다.
2. ORA-12541은 그 주소 · 포트에 리스너가 없는 것이고, ORA-12514는 리스너는 있지만 요청한 서비스가 등록되지 않은 것입니다.
3. `show pdbs`로 PDB가 MOUNTED인지 확인하고, `alter pluggable database ... open;`과 `save state`로 엽니다. 제한 모드가 남아 있으면 `alter system disable restricted session;`도 합니다.
4. 파일 OFFLINE → RMAN `RESTORE DATAFILE` → `RECOVER DATAFILE` → 파일 ONLINE입니다(아카이브 로그 모드 + 백업 필요).
5. 기본 설정(`EXITCOMMIT ON`)에서는 정상 종료 때 커밋됩니다. `SET EXITCOMMIT OFF`로 끄면 종료 때 롤백되며, 스크립트 끝에 COMMIT · ROLLBACK을 명시하는 것이 기본입니다.
:::

## 정리

- 장애는 현상 → 원인 가설 → 확인 방법 → 조치 → 재발 방지 순서로 풀고, 조치 전에 오류 원문 · 시각 · 범위 · 경고 로그 · 최근 변경을 모읍니다.
- 같은 "접속 불가"도 ORA-12541 · ORA-12514 · ORA-01109 · ORA-28000마다 조치가 다릅니다. 오류 번호가 첫 단서입니다.
- 파일 손실(데이터 파일 · 컨트롤 파일 · 리두 멤버)은 다중화 · 자동 백업 · 아카이브 로그 모드가 있어야 짧게 끝납니다.
- 커밋된 변경은 ROLLBACK으로 못 되돌립니다. 스크립트는 COMMIT · ROLLBACK을 명시하고, 필요하면 플래시백을 씁니다.
- FRA는 RMAN으로만 비우고, ORA-01555는 UNDO 크기 · 보관 시간과 가장 긴 쿼리 시간을 비교해 풉니다.

## 다음 단계

사례를 하나씩 봤으니, 이제 새 업무 DB를 처음부터 만들고 일부러 망가뜨린 뒤 되살려 봅니다. [종합 실습: 신규 업무 DB 구성부터 복구까지](./03-final-lab)로 넘어갑니다.
