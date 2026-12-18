---
title: '불완전 복구: 특정 시점으로 되돌리기'
---

# 불완전 복구: 특정 시점으로 되돌리기

<LessonMeta level="고급" :minutes="50" prev="데이터 파일을 잃었을 때 OFFLINE → RESTORE → RECOVER → ONLINE으로 완전 복구했습니다." />

## 이번에 배울 것

- 시점 복구(PITR, Point-In-Time Recovery)가 필요한 상황
- 되돌릴 시점을 정하는 네 가지 방법: SCN · 시각 · 로그 순번 · 복원 지점
- 사고 직전의 SCN을 찾는 방법
- **PDB 시점 복구**: 다른 PDB와 CDB는 그대로 두고 PDB 하나만 과거로
- 로컬 언두가 PDB 시점 복구를 쉽게 만드는 이유
- `OPEN RESETLOGS`와 **incarnation**(`V$PDB_INCARNATION`)
- DB 전체 시점 복구와 테이블 단위 복구(`RECOVER TABLE`)의 모양

## 먼저 알아 둘 것

- 01 레슨의 완전 복구 · 불완전 복구 표를 다시 봅니다. 불완전 복구는 **지정 시점 이후의 모든 변경을 잃습니다.**
- 03 레슨의 FREEPDB1 백업(`PDB_LV0`)과 그 이후의 아카이브 로그가 FRA에 있어야 합니다.
- 이 레슨은 `DROP TABLE ... PURGE`로 휴지통을 거치지 않고 테이블을 지웁니다. 휴지통에 남아 있다면 06 레슨의 플래시백 드롭이 훨씬 가볍습니다.
- 출력은 2026-12-18에 실제로 실행한 결과입니다. SCN과 시각은 실행할 때마다 다릅니다.

::: danger 실습 컨테이너에서만
이 레슨은 테이블을 **영구 삭제**하고, PDB를 닫고, `OPEN RESETLOGS`로 PDB의 리두 흐름을 끊습니다. 반드시 실습 컨테이너(`oaw-db`)에서만 하고, 시작 전에 1단계 **사전 백업 확인**을 합니다.
:::

## 비유로 이해하기

문서 편집기의 **버전 기록**을 떠올려 봅니다. 오후 3시 5분에 누군가 문서의 2장을 통째로 지웠습니다. 되돌리는 방법은 "오후 3시 4분 버전으로 복원"입니다. 그런데 그러면 3시 5분 이후에 다른 사람이 3장 · 4장에 쓴 내용도 함께 사라집니다. 문서 **전체**가 3시 4분으로 돌아가기 때문입니다.

PDB 시점 복구는 회사의 여러 문서(PDB) 가운데 **이 문서 하나만** 과거 버전으로 돌리는 것입니다. 다른 문서(다른 PDB)는 영향을 받지 않습니다. 하지만 이 문서 안에서는 지운 2장뿐 아니라 그 뒤의 모든 수정이 사라집니다. 그리고 복원한 순간부터 버전 기록은 **새 갈래**로 이어집니다(새 incarnation).

## 개념 설명

### 언제 불완전 복구를 하나

| 상황 | 완전 복구가 안 되는 이유 |
|---|---|
| 사용자 실수(`DROP ... PURGE`, 대량 잘못된 `UPDATE` · `DELETE` 후 커밋), 플래시백으로 안 될 때 | 리두를 끝까지 적용하면 실수까지 다시 적용됨 |
| 필요한 아카이브 로그 하나가 없음 | 그 지점 이후로 리두를 이어 붙일 수 없음 |
| CURRENT 리두 그룹 전체 손실 | 마지막 변경의 리두가 없음(07 레슨) |
| 백업 컨트롤 파일로 복구 | 리두 흐름을 새로 시작해야 함(07 레슨) |

### 되돌릴 시점 지정하기

| 방법 | RMAN 문법 | 쓰는 때 |
|---|---|---|
| SCN | `SET UNTIL SCN 4276091;` | 가장 정확. 사고 직전 SCN을 알 때 |
| 시각 | `SET UNTIL TIME "TO_DATE('2026-12-18 01:53:40','YYYY-MM-DD HH24:MI:SS')";` | "몇 시 몇 분 전으로" 요청 |
| 로그 순번 | `SET UNTIL SEQUENCE 22 THREAD 1;` | 아카이브 로그 22번이 없을 때(**22 직전까지**) |
| 복원 지점 | `SET UNTIL RESTORE POINT before_release;` | 미리 만들어 둔 이름 있는 지점(06 레슨) |

`UNTIL`은 "그 지점 **직전까지**" 적용한다는 뜻입니다. `UNTIL SCN 100`이면 SCN 99까지의 변경이 반영되고 100부터는 반영되지 않습니다.

### 사고 직전 SCN 찾기

실습에서는 사고 전에 SCN을 적어 두지만, 실제 사고에서는 나중에 찾아야 합니다.

| 방법 | 예 |
|---|---|
| 시각을 SCN으로 | `SELECT TIMESTAMP_TO_SCN(TIMESTAMP '2026-12-18 01:53:40') FROM dual;` |
| 경고 로그 · 애플리케이션 로그 | 사고 시각을 찾은 뒤 위 방법으로 SCN 변환 |
| 통합 감사 기록 | `UNIFIED_AUDIT_TRAIL`의 `EVENT_TIMESTAMP`, `SCN` 컬럼(DROP을 감사하고 있었다면, Part 4) |
| LogMiner | 아카이브 로그에서 `DROP TABLE` 문장과 그 SCN을 찾음(`DBMS_LOGMNR`) |

시각으로 지정할 때는 여유를 두어 "사고 시각보다 조금 앞"을 고릅니다. 너무 앞이면 정상 변경을 더 많이 잃고, 너무 뒤면 사고가 다시 적용됩니다.

### PDB 시점 복구와 로컬 언두

```mermaid
flowchart TD
  close["PDB CLOSE"] --> setu["SET UNTIL SCN"]
  setu --> rest["RESTORE PLUGGABLE DATABASE<br/>그 SCN 이전 백업"]
  rest --> reco["RECOVER PLUGGABLE DATABASE<br/>SCN 직전까지 리두 적용"]
  reco --> open["OPEN RESETLOGS<br/>새 PDB incarnation"]
```

PDB를 닫고, 그 PDB의 데이터 파일만 과거 백업에서 복원한 뒤, 지정 SCN 직전까지만 리두를 적용하고, `RESETLOGS`로 엽니다. CDB 루트와 다른 PDB는 **계속 열려 있습니다.**

리두를 중간에서 멈추면 그 시점에 **진행 중이던(커밋 안 된) 트랜잭션**의 변경이 데이터 파일에 남아 있을 수 있어서, 언두로 그것을 취소해야 합니다.

| 언두 모드 | PDB 시점 복구 방법 |
|---|---|
| **로컬 언두**(PDB마다 자기 UNDO 테이블스페이스) | PDB의 언두가 PDB 안에 있으므로 **그 자리에서** 바로 복구 |
| 공유 언두(CDB 전체가 언두 하나) | 루트의 언두를 그 시점으로 맞춘 **보조 인스턴스**(auxiliary)를 따로 띄워야 함(`AUXILIARY DESTINATION`) |

실습 환경은 로컬 언두입니다.

```sql
SELECT property_name, property_value FROM database_properties
WHERE  property_name = 'LOCAL_UNDO_ENABLED';
```

```text
PROPERTY_NAME        PROPERTY_V
-------------------- ----------
LOCAL_UNDO_ENABLED   TRUE

1 row selected.
```

(2026-12-18에 조회한 결과입니다.) 02 레슨의 `REPORT SCHEMA`에서 `FREEPDB1:UNDOTBS1`의 `RB segs`가 `YES`였던 것도 같은 뜻입니다.

### RESETLOGS와 incarnation

시점 복구 뒤에는 그 SCN 이후의 리두가 **존재하지 않았던 것**이 되어야 합니다. 그래서 `OPEN RESETLOGS`로 리두 흐름을 끊고 새 **incarnation**을 시작합니다. DB 전체를 복구하면 `V$DATABASE_INCARNATION`에, PDB만 복구하면 `V$PDB_INCARNATION`에 새 줄이 생깁니다. RMAN은 이 기록을 보고 "어느 갈래의 백업 · 리두를 써야 하는지"를 판단합니다.

::: info 19c에서는
19c(12.2 이상)도 로컬 언두가 기본이고, `RESTORE`/`RECOVER PLUGGABLE DATABASE`와 `ALTER PLUGGABLE DATABASE ... OPEN RESETLOGS`로 하는 PDB 시점 복구 절차가 같습니다. 12.1처럼 공유 언두만 있던 버전에서는 보조 인스턴스가 필요했습니다.
:::

## 실습

### 1. 사전 백업 확인

**확인할 것:** FREEPDB1 백업과 그 이후 아카이브 로그가 있는지. **확인되지 않으면 다음 단계로 가지 않습니다.**

```text
RMAN> list backup of pluggable database freepdb1 summary;
RMAN> restore pluggable database freepdb1 validate;
```

이번 실습에서는 03 레슨의 `LIST BACKUP SUMMARY`(키 8 `PDB_LV0`)와 `RESTORE DATABASE VALIDATE` 결과, 그리고 04 레슨에서 같은 백업으로 복원에 성공한 것으로 확인을 갈음했습니다. 직접 따라 할 때는 위 명령으로 확인합니다.

### 2. 사고 전 SCN 기록

**확인할 것:** 되돌아갈 지점.

```sql
ALTER SESSION SET CONTAINER = FREEPDB1;
SELECT current_scn FROM v$database;
```

```text
Session altered.

CURRENT_SCN
-----------
    4276090

1 row selected.
```

실습 스크립트는 이 조회 직후 한 번 더 SCN을 읽어 변수에 담았고, 그 값은 **4276091**이었습니다. 두 값 모두 사고 전이므로 아래에서는 4276091을 씁니다.

### 3. 사고 만들기: 테이블 영구 삭제

**확인할 것:** `PURGE`로 지워 휴지통에도 없다는 것.

```sql
ALTER SESSION SET CONTAINER = FREEPDB1;
DROP TABLE shop.orders PURGE;
SELECT COUNT(*) FROM dba_tables WHERE owner = 'SHOP' AND table_name = 'ORDERS';
```

```text
Session altered.

Table dropped.

  COUNT(*)
----------
         0

1 row selected.
```

200,000행짜리 `ORDERS`가 사라졌고, `PURGE`를 붙여 휴지통에도 남지 않았습니다. 플래시백 드롭(06 레슨)으로는 되살릴 수 없는 상황입니다.

### 4. PDB 시점 복구

**확인할 것:** PDB만 닫고, 지정 SCN 직전까지 복구한 뒤 `RESETLOGS`로 여는지.

```bash
$ rman target /
```

```text
RMAN> alter pluggable database freepdb1 close;
Statement processed


RMAN> run {
2>  set until scn 4276091;
3>  restore pluggable database freepdb1;
4>  recover pluggable database freepdb1;
5> }
executing command: SET until clause (SCN)

Starting restore at 18-DEC-26
using target database control file instead of recovery catalog
List of Pluggable Database Incarnations
DB Key  PDB Key PDBInc Key DBInc Key   PDB Name   Status     Inc SCN           Inc Time           Begin Reset SCN   Begin Reset Time
------- ------- --------   ---------   -------    --------  ---------------   ------------------  ---------------  ------------------
2       3        0          2          FREEPDB1   CURRENT    2081653          17-NOV-26            2081653          17-NOV-26
End Reset SCN:2081653          End Reset Time:17-NOV-26        Guid:607EBA1B6BE10E8AE0636402000A9BD7
1       3        0          1          FREEPDB1   PARENT     1                17-OCT-26            1                17-OCT-26
End Reset SCN:1                End Reset Time:17-OCT-26        Guid:607EBA1B6BE10E8AE0636402000A9BD7
allocated channel: ORA_DISK_1
channel ORA_DISK_1: SID=176 device type=DISK

channel ORA_DISK_1: starting datafile backup set restore
channel ORA_DISK_1: specifying datafile(s) to restore from backup set
channel ORA_DISK_1: restoring datafile 00016 to /opt/oracle/oradata/FREE/FREEPDB1/system01.dbf
channel ORA_DISK_1: restoring datafile 00017 to /opt/oracle/oradata/FREE/FREEPDB1/sysaux01.dbf
channel ORA_DISK_1: restoring datafile 00018 to /opt/oracle/oradata/FREE/FREEPDB1/undotbs01.dbf
channel ORA_DISK_1: restoring datafile 00019 to /opt/oracle/oradata/FREE/FREEPDB1/users01.dbf
channel ORA_DISK_1: restoring datafile 00023 to /opt/oracle/oradata/FREE/FREEPDB1/oaw_data01.dbf
channel ORA_DISK_1: reading from backup piece /opt/oracle/oradata/fra/FREE/607EBA1B6BE10E8AE0636402000A9BD7/backupset/2026_12_18/o1_mf_nnndf_PDB_LV0_ol941dtd_.bkp
channel ORA_DISK_1: piece handle=/opt/oracle/oradata/fra/FREE/607EBA1B6BE10E8AE0636402000A9BD7/backupset/2026_12_18/o1_mf_nnndf_PDB_LV0_ol941dtd_.bkp tag=PDB_LV0
channel ORA_DISK_1: restored backup piece 1
channel ORA_DISK_1: restore complete, elapsed time: 00:00:25
Finished restore at 18-DEC-26

Starting recover at 18-DEC-26
List of Pluggable Database Incarnations
...(위와 같은 incarnation 목록이라 줄임)...
current log archived
using channel ORA_DISK_1


starting media recovery
media recovery complete, elapsed time: 00:00:01

Finished recover at 18-DEC-26


RMAN> alter pluggable database freepdb1 open resetlogs;
Statement processed
```

출력을 단계별로 읽어 봅니다.

| 출력 | 뜻 |
|---|---|
| `alter pluggable database freepdb1 close` | FREEPDB1만 닫음. CDB 루트는 열린 채 |
| `executing command: SET until clause (SCN)` | 이 `RUN` 블록 안의 복원 · 복구가 SCN 4276091 **직전**까지로 제한됨 |
| `List of Pluggable Database Incarnations` | RMAN이 FREEPDB1의 갈래를 확인. 지금은 PDB incarnation 0 하나(`CURRENT`) |
| `restoring datafile 00016 ... 00023` | FREEPDB1의 **모든** 데이터 파일(16 ~ 19, 23)을 `PDB_LV0` 백업에서 복원. 테이블 하나가 아니라 PDB 전체 |
| `current log archived` | 필요한 리두를 아카이브 로그로 확보 |
| `media recovery complete` | SCN 4276091 직전까지 리두 적용. 그 뒤의 `DROP`은 적용되지 않음 |
| `open resetlogs` | 리두 흐름을 끊고 PDB를 엶 |

### 5. 결과 확인

**확인할 것:** `ORDERS`가 돌아왔는지, 사고 전에 넣은 행은 그대로인지.

```sql
ALTER SESSION SET CONTAINER = FREEPDB1;
SELECT COUNT(*) FROM shop.orders;
SELECT COUNT(*) FROM shop.customers;
```

```text
Session altered.

  COUNT(*)
----------
    200000

1 row selected.

  COUNT(*)
----------
      1001

1 row selected.
```

- `ORDERS` 200,000행이 돌아왔습니다.
- `CUSTOMERS`가 1,001행인 것은 04 레슨에서 넣은 `AFTER_BACKUP` 행이 SCN 4276091 **이전**의 변경이라 함께 되살아났기 때문입니다. 반대로, 만약 사고 뒤 복구 전까지 누군가 FREEPDB1에서 다른 테이블을 고쳤다면 그 변경은 **사라졌을 것**입니다.

### 6. PDB 상태와 incarnation 확인

**확인할 것:** PDB가 열렸고, 새 PDB incarnation이 생겼는지.

```sql
-- CDB 루트
COL name FOR a10
SELECT name, open_mode FROM v$pdbs;
SELECT db_incarnation#, pdb_incarnation#, status, incarnation_scn
FROM   v$pdb_incarnation WHERE con_id = 3 ORDER BY 2;
```

```text
NAME       OPEN_MODE
---------- ----------
PDB$SEED   READ ONLY
FREEPDB1   READ WRITE

2 rows selected.

DB_INCARNATION# PDB_INCARNATION# STATUS  INCARNATION_SCN
--------------- ---------------- ------- ---------------
              2                0 PARENT          2081653
              2                1 CURRENT         4276091

2 rows selected.
```

- FREEPDB1이 `READ WRITE`로 열렸습니다.
- **PDB incarnation 1**이 SCN **4276091**에서 시작했고(`CURRENT`), 이전 갈래 0은 `PARENT`가 됐습니다. `RESETLOGS`를 한 SCN이 곧 우리가 지정한 SCN입니다.
- `DB_INCARNATION#`은 2 그대로입니다. CDB 전체는 시점 복구하지 않았기 때문입니다.

### 7. 복구 후 할 일

**확인할 것:** 새 갈래를 위한 백업.

`RESETLOGS` 뒤에는 FREEPDB1의 **새 백업**을 받습니다. 이전 백업도 RMAN이 incarnation 기록을 보고 쓸 수는 있지만, 새 갈래의 기준 백업이 있어야 이후 장애 때 복구가 단순하고 빠릅니다.

```text
RMAN> backup as compressed backupset pluggable database freepdb1 plus archivelog;
```

(이번 실습에서는 07 레슨 시작 때 DB 전체 백업을 새로 받는 것으로 대신했습니다.)

### 8. 다른 방식의 시점 복구(예시)

**확인할 것:** DB 전체 시점 복구와 테이블 단위 복구의 모양.

이번 실습에서는 실행하지 않았습니다.

**DB 전체 시점 복구** — CDB의 모든 PDB가 함께 과거로 갑니다.

```text
RMAN> shutdown immediate;
RMAN> startup mount;
RMAN> run {
  set until time "to_date('2026-12-18 01:53:40','YYYY-MM-DD HH24:MI:SS')";
  restore database;
  recover database;
}
RMAN> alter database open resetlogs;
```

**테이블 하나만 시점 복구(`RECOVER TABLE`)** — RMAN이 임시 보조 인스턴스에 필요한 부분만 복원해 그 시점의 테이블을 꺼낸 뒤, Data Pump로 대상 DB에 들여옵니다. PDB 전체를 되돌리지 않아도 되지만 보조 인스턴스용 공간과 시간이 듭니다.

```text
RMAN> recover table shop.orders of pluggable database freepdb1
        until scn 4276091
        auxiliary destination '/opt/oracle/oradata/aux'
        remap table shop.orders:orders_recovered;
```

::: warning 라이선스
`RECOVER TABLE`(테이블 단위 시점 복구)은 Enterprise Edition 기능으로 알려져 있습니다. 운영에서 쓰기 전에 담당 부서 · 라이선스 계약을 확인하세요.
:::

방법을 고르는 기준을 정리하면 이렇습니다.

| 방법 | 되돌아가는 범위 | 다른 데이터 손실 | 준비물 |
|---|---|---|---|
| 플래시백 드롭 · 테이블(06) | 테이블 하나 | 없음 | 휴지통 · UNDO가 남아 있어야 함 |
| `RECOVER TABLE` | 테이블 하나 | 없음(새 이름으로 꺼낼 수 있음) | 백업 · 아카이브 로그 · 보조 공간 |
| Data Pump 덤프에서 들여오기 | 테이블 하나 | 없음(덤프 시점 이후 변경은 없음) | 사고 전 덤프 |
| **PDB 시점 복구**(이 레슨) | PDB 전체 | 그 PDB의 이후 변경 전부 | 백업 · 아카이브 로그 |
| DB 시점 복구 | CDB 전체 | 모든 PDB의 이후 변경 전부 | 백업 · 아카이브 로그 |
| 플래시백 데이터베이스(06) | PDB · DB 전체 | 이후 변경 전부 | 플래시백 로그 · 복원 지점 |

## 자주 하는 오해

- **많이 하는 생각:** "PDB 시점 복구를 하면 지운 테이블만 돌아온다."
  **실제로는:** PDB **전체**가 그 시점으로 돌아갑니다. 실습에서도 FREEPDB1의 모든 데이터 파일(16 ~ 19, 23)을 복원했습니다.
- **많이 하는 생각:** "PDB 하나를 시점 복구하려면 CDB 전체를 내려야 한다."
  **실제로는:** 그 PDB만 닫으면 됩니다. CDB 루트와 다른 PDB는 계속 서비스합니다.
- **많이 하는 생각:** "`UNTIL SCN 100`이면 SCN 100의 변경까지 반영된다."
  **실제로는:** 100 **직전**까지 반영됩니다. 사고 SCN을 그대로 주면 사고는 적용되지 않습니다.
- **많이 하는 생각:** "`RESETLOGS` 뒤에도 이전 백업 전략을 그대로 이어가면 된다."
  **실제로는:** 새 incarnation이 시작되므로 **바로 새 백업**을 받는 것이 원칙입니다.
- **많이 하는 생각:** "보조 인스턴스가 있어야 PDB 시점 복구를 할 수 있다."
  **실제로는:** 로컬 언두(12.2 이상 기본)면 필요 없습니다. 공유 언두일 때만 필요합니다.

## 직접 해 보기

### 문제 1. 시점 지정 고르기 ⭐

다음 각 상황에 맞는 `SET UNTIL` 방식을 고릅니다. ① 아카이브 로그 35번이 손상됨 ② "오전 10시 정각 상태로 돌려 주세요" ③ 배포 전에 `before_release`라는 복원 지점을 만들어 둠

::: details 정답 보기
① `SET UNTIL SEQUENCE 35 THREAD 1`(35 직전까지) ② `SET UNTIL TIME "TO_DATE('... 10:00:00', ...)"` ③ `SET UNTIL RESTORE POINT before_release`
:::

### 문제 2. 시각을 SCN으로 ⭐⭐

사고가 2026-12-18 01:53:42에 났다는 것을 감사 기록으로 알았습니다. 되돌릴 SCN을 구하는 SQL과, 그 SCN을 그대로 써도 되는지 설명합니다.

::: details 정답 보기
```sql
SELECT TIMESTAMP_TO_SCN(TIMESTAMP '2026-12-18 01:53:40') FROM dual;
```
SCN과 시각의 대응은 몇 초 단위로 대략적이므로, 사고 시각보다 몇 초 **앞선** 시각으로 변환해 여유를 둡니다. `UNTIL`은 직전까지 적용하므로 정확한 사고 SCN을 알면 그 값을 그대로 써도 됩니다.
:::

### 문제 3. 손실 범위 설명하기 ⭐⭐

10:00에 `SHOP.ORDERS`를 `PURGE`로 지웠고, 10:30에 알아챘습니다. 그 사이 10:10 ~ 10:25에 같은 PDB의 `SHOP.CUSTOMERS`에 신규 고객 50명이 들어왔습니다. PDB 시점 복구를 하면 어떻게 되는지, 피할 방법이 있는지 설명합니다.

::: details 정답 보기
09:59 무렵으로 PDB 전체가 돌아가므로 `ORDERS`는 돌아오지만 **신규 고객 50명은 사라집니다.** 피하려면 `RECOVER TABLE ... REMAP TABLE`로 `ORDERS`만 다른 이름으로 꺼내 옮기거나(라이선스 확인), 사고 전 Data Pump 덤프가 있으면 그것으로 `ORDERS`만 들여옵니다. 시점 복구를 하더라도 복구 전에 `CUSTOMERS`의 10:00 이후 행을 `expdp`로 받아 두었다가 복구 뒤 다시 넣는 방법도 있습니다.
:::

### 문제 4. incarnation 읽기 ⭐⭐

`V$PDB_INCARNATION`에 FREEPDB1의 줄이 세 개(0 · 1 · 2) 있고 2가 `CURRENT`입니다. 무슨 일이 있었다고 볼 수 있나요?

::: details 정답 보기
FREEPDB1에서 `OPEN RESETLOGS`를 동반한 시점 복구(또는 플래시백 PDB)가 **두 번** 있었다는 뜻입니다. 각 줄의 `INCARNATION_SCN`이 그때 되돌아간 SCN입니다.
:::

### 문제 5. 절차 쓰기 ⭐⭐⭐

FREEPDB1을 2026-12-18 09:00:00 상태로 되돌리는 RMAN 명령을, 전후 확인 단계까지 포함해 씁니다.

::: details 정답 보기
```text
RMAN> list backup of pluggable database freepdb1 summary;
RMAN> restore pluggable database freepdb1 validate;
RMAN> alter pluggable database freepdb1 close;
RMAN> run {
  set until time "to_date('2026-12-18 09:00:00','YYYY-MM-DD HH24:MI:SS')";
  restore pluggable database freepdb1;
  recover pluggable database freepdb1;
}
RMAN> alter pluggable database freepdb1 open resetlogs;
RMAN> backup pluggable database freepdb1 plus archivelog;
```
복구 전에는 백업이 그 시각 **이전**의 것인지 확인하고, 복구 후에는 `V$PDB_INCARNATION`과 업무 데이터를 확인한 뒤 새 백업을 받습니다.
:::

## 확인 퀴즈

1. 불완전 복구에서 되돌릴 지점을 지정하는 네 가지 방법은 무엇인가요?
2. PDB 시점 복구를 할 때 CDB 루트와 다른 PDB는 어떤 상태인가요?
3. 로컬 언두가 PDB 시점 복구에서 중요한 이유는 무엇인가요?
4. 시점 복구 뒤 `OPEN RESETLOGS`를 하면 어떤 뷰에 무엇이 생기나요?
5. 실습에서 `ORDERS`와 함께 `CUSTOMERS`의 1,001번째 행도 남아 있었던 이유는 무엇인가요?

::: details 정답 보기
1. SCN(`UNTIL SCN`), 시각(`UNTIL TIME`), 로그 순번(`UNTIL SEQUENCE`), 복원 지점(`UNTIL RESTORE POINT`).
2. **열린 채로** 계속 서비스합니다. 대상 PDB만 닫습니다.
3. 리두를 중간에서 멈추면 미커밋 변경을 언두로 취소해야 하는데, 로컬 언두면 그 언두가 PDB 안에 있어 **보조 인스턴스 없이** 바로 복구할 수 있기 때문입니다.
4. PDB 시점 복구면 `V$PDB_INCARNATION`에 새 PDB incarnation(시작 SCN = 되돌린 SCN)이 `CURRENT`로 생깁니다. DB 전체면 `V$DATABASE_INCARNATION`에 생깁니다.
5. 그 행은 지정 SCN(4276091) **이전**에 커밋된 변경이라 리두 적용 범위에 들어갔기 때문입니다.
:::

## 정리

- 불완전 복구는 지정 시점(SCN · 시각 · 순번 · 복원 지점) **직전**까지만 리두를 적용하며, 그 이후 변경은 모두 잃습니다.
- PDB 시점 복구는 그 PDB만 닫고 `SET UNTIL` → `RESTORE`/`RECOVER PLUGGABLE DATABASE` → `OPEN RESETLOGS`로 합니다.
- 로컬 언두 덕분에 보조 인스턴스 없이 PDB를 그 자리에서 되돌릴 수 있습니다.
- `RESETLOGS` 뒤에는 새 incarnation이 생기고, 바로 새 백업을 받습니다.
- 테이블 하나가 목적이라면 플래시백 · `RECOVER TABLE` · Data Pump처럼 범위가 좁은 방법을 먼저 검토합니다.

## 다음 단계

시점 복구는 강력하지만 무겁습니다. 휴지통에 테이블이 남아 있거나 UNDO가 남아 있다면 몇 초 만에 되돌릴 수 있습니다. [플래시백: 사용자 실수 되돌리기](./06-flashback)로 넘어갑니다.
