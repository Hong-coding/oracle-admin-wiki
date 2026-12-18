---
title: '플래시백: 사용자 실수 되돌리기'
---

# 플래시백: 사용자 실수 되돌리기

<LessonMeta level="고급" :minutes="50" prev="PDB 시점 복구로 PURGE된 테이블을 되살리고, 새 incarnation이 생기는 것을 확인했습니다." />

## 이번에 배울 것

- 플래시백 기술의 종류와 각각이 기대는 데이터: **UNDO · 휴지통 · 플래시백 로그**
- 플래시백 쿼리(`AS OF TIMESTAMP`): 과거 모습 조회
- 플래시백 버전 쿼리(`VERSIONS BETWEEN`): 행이 바뀐 이력 조회
- 플래시백 테이블(`FLASHBACK TABLE ... TO TIMESTAMP`)과 `ROW MOVEMENT`
- 휴지통과 플래시백 드롭(`TO BEFORE DROP`), `BIN$` 이름
- 플래시백 데이터베이스와 **보장 복원 지점**, `FLASHBACK PLUGGABLE DATABASE`
- 각 기술의 한계와 라이선스 주의점

## 먼저 알아 둘 것

- Part 5에서 배운 읽기 일관성: 오라클은 UNDO로 "과거 모습"을 만들어 보여 줍니다. 플래시백 쿼리 · 테이블은 이 원리를 그대로 씁니다.
- 01 레슨에서 확인한 값: `UNDO_RETENTION=900`(초), `RECYCLEBIN=on`, `DB_FLASHBACK_RETENTION_TARGET=1440`(분).
- 출력은 2026-12-18에 실제로 실행한 결과입니다. 시각 · SCN · `BIN$` 이름은 실행할 때마다 다릅니다. 컨테이너의 시간대는 UTC(`+00:00`)입니다.

::: danger 실습 컨테이너에서만
이 레슨은 테이블을 `DROP`하고, PDB를 닫고, 플래시백 데이터베이스로 PDB를 과거로 되돌린 뒤 `OPEN RESETLOGS`합니다. 반드시 실습 컨테이너(`oaw-db`)에서만 합니다. 플래시백 데이터베이스 실습 전에는 7단계의 **사전 확인**을 합니다.
:::

## 비유로 이해하기

실수를 되돌리는 도구를 **집 안의 되돌리기 장치**에 비유해 봅니다.

- **UNDO**는 각 방의 **최근 변경 메모**입니다. "15분 전에 소파를 창가로 옮김"처럼 짧은 기간의 변경 전 모습이 적혀 있습니다. 이 메모로 과거 모습을 들여다보거나(플래시백 쿼리), 방을 그때로 되돌립니다(플래시백 테이블). 메모는 오래되면 새 메모에 덮어쓰입니다.
- **휴지통**은 말 그대로 버린 가구를 잠시 두는 곳입니다. 비우기 전이라면 그대로 꺼내 옵니다(플래시백 드롭).
- **플래시백 로그**는 집 전체를 **주기적으로 찍어 둔 사진첩**입니다. 집 전체(DB · PDB)를 사진 속 모습으로 되돌릴 수 있습니다(플래시백 데이터베이스). 사진을 찍어 두는 데 공간이 들고, 미리 켜 두어야 합니다.

시점 복구(05 레슨)가 "창고에서 옛 가구를 꺼내 와 다시 배치하는 이사"라면, 플래시백은 "되돌리기 버튼"에 가깝습니다. 그래서 훨씬 빠르지만, 메모 · 휴지통 · 사진이 남아 있는 동안만 가능합니다.

## 개념 설명

### 플래시백 기술과 근거 데이터

```mermaid
flowchart LR
  undo["UNDO 데이터"] --> fq["플래시백 쿼리"]
  undo --> fv["플래시백 버전 쿼리"]
  undo --> ft["플래시백 테이블"]
  undo --> ftx["플래시백 트랜잭션 쿼리"]
  rb["휴지통"] --> fd["플래시백 드롭"]
  fl["플래시백 로그<br/>FRA"] --> fdb["플래시백 데이터베이스 · PDB"]
  fda["이력 테이블"] --> arch["플래시백 데이터 아카이브"]
```

플래시백은 하나의 기능이 아니라 **기대는 데이터가 다른 여러 기능**의 묶음입니다. 근거 데이터가 남아 있는 동안만 되돌릴 수 있으므로, 어떤 기능이 무엇에 기대는지가 곧 "언제까지 가능한가"의 답입니다.

| 기술 | 근거 데이터 | 되돌리는 범위 | 대표 문법 | 한계 |
|---|---|---|---|---|
| 플래시백 쿼리 | UNDO | 조회만(행) | `SELECT ... AS OF TIMESTAMP` | UNDO가 덮어쓰이면 ORA-01555 |
| 플래시백 버전 쿼리 | UNDO | 조회만(행의 변경 이력) | `SELECT ... VERSIONS BETWEEN` | 같음 |
| 플래시백 트랜잭션 쿼리 | UNDO + 보조 로깅 | 조회만(되돌리는 SQL 제공) | `FLASHBACK_TRANSACTION_QUERY` | 보조 로깅(supplemental logging) 필요 |
| 플래시백 테이블 | UNDO | 테이블 하나 이상의 내용 | `FLASHBACK TABLE ... TO TIMESTAMP` | `ROW MOVEMENT` 필요, 구조 변경(DDL)을 넘지 못함 |
| 플래시백 드롭 | **휴지통** | DROP한 테이블 | `FLASHBACK TABLE ... TO BEFORE DROP` | `PURGE`했거나 공간 부족으로 비워지면 불가, SYSTEM 테이블스페이스 객체는 휴지통 안 감 |
| 플래시백 데이터베이스 | **플래시백 로그**(FRA) + 리두 | DB 또는 PDB 전체 | `FLASHBACK [PLUGGABLE] DATABASE ... TO` | 미리 켜거나 보장 복원 지점 필요, 데이터 파일 손실은 못 고침 |
| 플래시백 데이터 아카이브 | 이력 테이블 | 조회(장기 이력) | `ALTER TABLE ... FLASHBACK ARCHIVE` | 미리 설정 필요 |

### UNDO 기반 플래시백의 기간

UNDO 기반 기능은 `UNDO_RETENTION`(실습 환경 900초)만큼 **노력할 뿐 보장하지 않습니다.** UNDO 테이블스페이스가 모자라면 더 일찍 덮어쓰입니다. 보장하려면 `ALTER TABLESPACE undotbs1 RETENTION GUARANTEE`를 쓰지만, 이 경우 UNDO가 모자라면 **새 DML이 실패**하므로 신중히 씁니다. 실수를 알아채는 데 몇 시간이 걸리는 업무라면 UNDO 기반 플래시백에 기대지 말고 다른 방법(Data Pump 덤프, 시점 복구, 플래시백 데이터베이스)을 준비합니다.

### 플래시백 테이블과 ROW MOVEMENT

`FLASHBACK TABLE`은 내부적으로 행을 지우고 다시 넣는 방식으로 과거 모습을 만들기 때문에, 행의 ROWID가 바뀔 수 있습니다. 그래서 테이블에 **`ENABLE ROW MOVEMENT`** 가 먼저 설정되어 있어야 합니다. 또 하나의 DDL처럼 동작해 **바로 커밋**되며, 테이블 구조를 바꾼 DDL(컬럼 추가 · TRUNCATE 등) 이전으로는 되돌리지 못합니다.

### 휴지통

`DROP TABLE`을 하면 테이블은 바로 지워지지 않고 이름이 `BIN$...$0`으로 바뀌어 **휴지통**(recycle bin)에 들어갑니다. 공간도 그대로 차지합니다. 테이블스페이스 공간이 모자라면 오라클이 휴지통의 오래된 객체부터 자동으로 비웁니다.

| 명령 | 뜻 |
|---|---|
| `DROP TABLE t` | 휴지통으로 |
| `DROP TABLE t PURGE` | 휴지통을 거치지 않고 영구 삭제 |
| `FLASHBACK TABLE t TO BEFORE DROP` | 휴지통에서 꺼냄 |
| `FLASHBACK TABLE t TO BEFORE DROP RENAME TO t_old` | 같은 이름의 새 테이블이 있을 때 다른 이름으로 꺼냄 |
| `PURGE TABLE t` · `PURGE RECYCLEBIN` · `PURGE DBA_RECYCLEBIN` | 휴지통 비우기(되돌릴 수 없음) |
| `USER_RECYCLEBIN` · `DBA_RECYCLEBIN` | 휴지통 내용 보기 |

함께 지워진 인덱스 · 제약 조건도 휴지통에 들어가 테이블과 함께 돌아오지만, **이름은 `BIN$...`로 남습니다.** 꺼낸 뒤 `ALTER INDEX ... RENAME TO`로 원래 이름을 붙여 줍니다.

### 플래시백 데이터베이스와 보장 복원 지점

```mermaid
flowchart LR
  fbon["FLASHBACK ON<br/>또는 보장 복원 지점"] --> log["RVWR이 변경 전 블록을<br/>플래시백 로그에 기록"]
  log --> fb["FLASHBACK DATABASE TO<br/>블록을 과거로 되돌림"]
  fb --> redo["리두로 정확한 시점까지 맞춤"]
  redo --> rl["OPEN RESETLOGS"]
```

`ALTER DATABASE FLASHBACK ON`이면 RVWR(Recovery Writer) 프로세스가 바뀌기 전 블록 모습을 FRA의 **플래시백 로그**에 기록합니다. `FLASHBACK DATABASE`는 이 로그로 블록을 과거로 되돌리고, 리두로 정확한 시점에 맞춘 뒤 `RESETLOGS`로 엽니다. 백업에서 복원하지 않으므로 시점 복구보다 **훨씬 빠릅니다.**

**복원 지점**(restore point)은 SCN에 붙인 이름입니다. **보장**(`GUARANTEE FLASHBACK DATABASE`) 복원 지점을 만들면, `DB_FLASHBACK_RETENTION_TARGET`과 상관없이 그 지점으로 돌아가는 데 필요한 플래시백 로그를 **지우지 않습니다.** 배포 · 업그레이드 직전에 만들어 두는 용도로 많이 씁니다.

| 비교 | 플래시백 데이터베이스 | 시점 복구(05 레슨) |
|---|---|---|
| 근거 | 플래시백 로그 + 리두 | 백업 + 리두 |
| 속도 | 빠름(바뀐 블록만 되돌림) | 느림(데이터 파일 전체 복원) |
| 준비 | 미리 `FLASHBACK ON` 또는 보장 복원 지점 | 백업만 있으면 됨 |
| 고칠 수 있는 것 | 논리적 실수 | 논리적 실수 + 파일 손실 |
| 결과 | `RESETLOGS`, 이후 변경 손실 | 같음 |

::: warning 라이선스
**플래시백 데이터베이스**와 **플래시백 테이블 · 플래시백 트랜잭션 쿼리**는 Enterprise Edition 기능으로 알려져 있습니다. 플래시백 데이터 아카이브는 버전에 따라 별도 옵션 없이 쓸 수 있는 범위가 달라졌다고 알려져 있습니다. 운영에서 쓰기 전에 **담당 부서 · 라이선스 계약을 확인**하세요. 실습 이미지(Free)에서 동작한다고 해서 운영 에디션에서도 쓸 수 있다는 뜻은 아닙니다.
:::

::: info 19c에서는
플래시백 쿼리 · 버전 쿼리 · 테이블 · 드롭 · 데이터베이스의 문법은 19c와 같습니다. PDB 단위 `FLASHBACK PLUGGABLE DATABASE`도 12.2부터(로컬 언두 사용 시) 가능해 19c에서 쓸 수 있습니다.
:::

## 실습

### 1. 플래시백 쿼리: 과거 모습 조회

**확인할 것:** 커밋한 `UPDATE` 이전 값을 `AS OF TIMESTAMP`로 볼 수 있는지.

지금 시각을 확인합니다.

```sql
ALTER SESSION SET CONTAINER = FREEPDB1;
ALTER SESSION SET nls_timestamp_format = 'YYYY-MM-DD HH24:MI:SS';
SELECT systimestamp FROM dual;
```

```text
Session altered.

Session altered.

SYSTIMESTAMP
---------------------------------------------------------------------------
18-DEC-26 01.54.15.825064 AM +00:00

1 row selected.
```

3초 쉰 뒤 실수를 저지릅니다. 고객 5명의 등급을 모두 `VIP`로 바꾸고 커밋합니다.

```sql
ALTER SESSION SET CONTAINER = FREEPDB1;
UPDATE shop.customers SET grade = 'VIP' WHERE cust_id <= 5;
COMMIT;
```

```text
Session altered.

5 rows updated.

Commit complete.
```

2초 뒤 현재 값과 4초 전 값을 비교합니다.

```sql
ALTER SESSION SET CONTAINER = FREEPDB1;
SELECT cust_id, grade FROM shop.customers WHERE cust_id <= 5;
SELECT cust_id, grade FROM shop.customers
AS OF TIMESTAMP (systimestamp - INTERVAL '4' SECOND)
WHERE  cust_id <= 5;
```

```text
Session altered.

   CUST_ID GRADE
---------- ----------
         1 VIP
         2 VIP
         3 VIP
         4 VIP
         5 VIP

5 rows selected.

   CUST_ID GRADE
---------- ----------
         1 SILVER
         2 BASIC
         3 GOLD
         4 SILVER
         5 BASIC

5 rows selected.
```

`AS OF TIMESTAMP`로 커밋 전 값(`SILVER`, `BASIC`, `GOLD` …)이 보입니다. 이 조회만으로도 `UPDATE ... SET grade = (SELECT ... AS OF ...)`처럼 값을 되돌리는 SQL을 쓸 수 있습니다. `AS OF SCN 숫자`로 SCN을 지정할 수도 있습니다.

### 2. 플래시백 버전 쿼리: 변경 이력 보기

**확인할 것:** 한 행이 언제 어떻게 바뀌었는지.

```sql
COL versions_operation FOR a4
SELECT versions_starttime, versions_operation op, grade
FROM   shop.customers
VERSIONS BETWEEN TIMESTAMP systimestamp - INTERVAL '1' MINUTE AND systimestamp
WHERE  cust_id = 1;
```

```text
VERSIONS_STARTTIME                                                          O GRADE
--------------------------------------------------------------------------- - ----------
18-DEC-26 01.54.13 AM                                                       U VIP
                                                                              SILVER

2 rows selected.
```

- 첫 줄: `U`(UPDATE)로 `VIP`가 된 버전입니다.
- 둘째 줄: 조회 범위 시작 시점에 이미 있던 버전(`SILVER`)이라 시작 시각과 작업 종류가 비어 있습니다.
- `VERSIONS_STARTTIME`이 1단계의 `SYSTIMESTAMP`(01:54:15)보다 앞선 01:54:13으로 나왔습니다. 이 값은 커밋 SCN을 시각으로 **변환한 근삿값**이라 몇 초 차이가 날 수 있습니다. 정확한 기준이 필요하면 `VERSIONS_STARTSCN`을 함께 봅니다.
- `VERSIONS_XID`(트랜잭션 ID)를 함께 조회하면, 플래시백 트랜잭션 쿼리로 그 트랜잭션을 되돌리는 SQL을 찾을 수 있습니다(보조 로깅 필요).

### 3. 플래시백 테이블: 테이블 내용 되돌리기

**확인할 것:** `ROW MOVEMENT`를 켠 뒤 테이블 전체를 4초 전으로 되돌리는지.

```sql
ALTER TABLE shop.customers ENABLE ROW MOVEMENT;
FLASHBACK TABLE shop.customers TO TIMESTAMP systimestamp - INTERVAL '4' SECOND;
SELECT cust_id, grade FROM shop.customers WHERE cust_id <= 5;
```

```text
Table altered.

Flashback complete.

   CUST_ID GRADE
---------- ----------
         1 SILVER
         2 BASIC
         3 GOLD
         4 SILVER
         5 BASIC

5 rows selected.
```

`Flashback complete`와 함께 등급이 원래대로 돌아왔습니다. `ROW MOVEMENT`를 켜지 않고 실행하면 ORA-08189가 납니다. 이 명령은 **테이블 전체**를 그 시점으로 돌리므로, 그 사이 다른 사용자가 이 테이블에 한 정상 변경도 함께 사라진다는 점에 주의합니다.

### 4. 플래시백 드롭: 휴지통에서 꺼내기

**확인할 것:** DROP한 테이블이 `BIN$` 이름으로 휴지통에 있고, 그대로 꺼낼 수 있는지.

```sql
ALTER SESSION SET CONTAINER = FREEPDB1;
CREATE TABLE shop.memo (id NUMBER, txt VARCHAR2(20));
INSERT INTO shop.memo VALUES (1, 'keep me');
COMMIT;
DROP TABLE shop.memo;

COL original_name FOR a10
COL object_name FOR a32
SELECT object_name, original_name, type, droptime
FROM   dba_recyclebin WHERE owner = 'SHOP';
SELECT * FROM shop.memo;
```

```text
Session altered.

Table created.

1 row created.

Commit complete.

Table dropped.

OBJECT_NAME                      ORIGINAL_N TYPE                      DROPTIME
-------------------------------- ---------- ------------------------- -------------------
BIN$Yt/JY9W0AsngYwIAEayBAw==$0   MEMO       TABLE                     2026-12-18:01:54:21

1 row selected.

select * from shop.memo
                   *
ERROR at line 1:
ORA-00942: table or view "SHOP"."MEMO" does not exist
Help: https://docs.oracle.com/error-help/db/ora-00942/
```

- `MEMO`가 `BIN$Yt/JY9W0AsngYwIAEayBAw==$0`이라는 이름으로 휴지통에 있습니다.
- 원래 이름으로는 조회할 수 없습니다(ORA-00942). 휴지통의 테이블은 `SELECT * FROM "BIN$Yt/JY9W0AsngYwIAEayBAw==$0"`처럼 큰따옴표로 감싼 `BIN$` 이름으로 조회할 수 있습니다.

꺼냅니다.

```sql
FLASHBACK TABLE shop.memo TO BEFORE DROP;
SELECT * FROM shop.memo;
```

```text
Flashback complete.

        ID TXT
---------- --------------------
         1 keep me

1 row selected.
```

행까지 그대로 돌아왔습니다. 실습 테이블은 정리합니다(`PURGE`로 휴지통을 거치지 않고 삭제).

```sql
DROP TABLE shop.memo PURGE;
```

```text
Table dropped.
```

### 5. 플래시백 데이터베이스 사전 확인

**확인할 것:** FRA 여유 공간과 현재 플래시백 상태. 이 확인 없이 6단계로 가지 않습니다.

플래시백 로그와 보장 복원 지점은 **FRA 공간**을 씁니다. 03 레슨 8단계에서 FRA 사용률이 약 8.5%였던 것을 확인했습니다. 따라 할 때는 아래로 다시 확인합니다.

```sql
SELECT file_type, percent_space_used FROM v$recovery_area_usage WHERE number_of_files > 0;
SELECT flashback_on FROM v$database;
```

또 이 실습은 FREEPDB1을 **복원 지점 이후의 모든 변경을 버리고** 되돌립니다. 복원 지점을 만든 뒤에는 실습용 테이블만 만들고, 다른 작업은 하지 않습니다.

### 6. 플래시백 데이터베이스 켜고 보장 복원 지점 만들기

**확인할 것:** `FLASHBACK_ON`이 `YES`가 되고, 복원 지점이 SCN과 함께 기록되는지.

```sql
-- CDB 루트
SELECT flashback_on FROM v$database;
SHOW PARAMETER db_flashback_retention_target
ALTER DATABASE FLASHBACK ON;
SELECT flashback_on FROM v$database;
CREATE RESTORE POINT before_release GUARANTEE FLASHBACK DATABASE;
COL name FOR a16
SELECT name, scn, guarantee_flashback_database, storage_size FROM v$restore_point;
```

```text
FLASHBACK_ON
------------------
NO

1 row selected.

NAME                                 TYPE        VALUE
------------------------------------ ----------- ------------------------------
db_flashback_retention_target        integer     1440

Database altered.

FLASHBACK_ON
------------------
YES

1 row selected.

Restore point created.

NAME                    SCN GUA STORAGE_SIZE
---------------- ---------- --- ------------
BEFORE_RELEASE      4277940 YES    209715200

1 row selected.
```

- `ALTER DATABASE FLASHBACK ON`은 DB가 열린 상태에서 바로 됐습니다(ARCHIVELOG 모드 필요).
- 복원 지점 `BEFORE_RELEASE`가 SCN 4277940에 만들어졌고, 보장(`GUA=YES`)입니다.
- `STORAGE_SIZE` 209715200바이트(200MB)는 이 복원 지점을 지키려고 FRA에 잡은 플래시백 로그 공간입니다. 변경이 많을수록 커집니다.

### 7. "배포" 흉내 내고 PDB를 복원 지점으로 되돌리기

**확인할 것:** 복원 지점 뒤에 만든 테이블이 플래시백 후 사라지는지.

배포 작업 대신 테이블 하나를 만듭니다.

```sql
ALTER SESSION SET CONTAINER = FREEPDB1;
CREATE TABLE shop.release_tmp AS SELECT * FROM shop.customers;
SELECT COUNT(*) FROM shop.release_tmp;
```

```text
Session altered.

Table created.

  COUNT(*)
----------
      1001

1 row selected.
```

배포가 실패했다고 가정하고, FREEPDB1을 복원 지점으로 되돌립니다(CDB 루트에서 실행).

```sql
ALTER PLUGGABLE DATABASE freepdb1 CLOSE;
FLASHBACK PLUGGABLE DATABASE freepdb1 TO RESTORE POINT before_release;
ALTER PLUGGABLE DATABASE freepdb1 OPEN RESETLOGS;
```

```text
Pluggable database altered.

Flashback complete.

Pluggable database altered.
```

```sql
ALTER SESSION SET CONTAINER = FREEPDB1;
SELECT COUNT(*) FROM shop.release_tmp;
```

```text
Session altered.

select count(*) from shop.release_tmp
                          *
ERROR at line 1:
ORA-00942: table or view "SHOP"."RELEASE_TMP" does not exist
Help: https://docs.oracle.com/error-help/db/ora-00942/
```

복원 지점 뒤에 만든 `RELEASE_TMP`가 **존재하지 않습니다.** 이 ORA-00942가 바로 기대한 결과입니다. 백업에서 아무것도 복원하지 않았고, 05 레슨의 시점 복구보다 훨씬 빨리 끝났습니다. 05 레슨과 마찬가지로 `OPEN RESETLOGS`로 열었으므로 FREEPDB1에 새 PDB incarnation이 생깁니다.

### 8. 정리: 복원 지점 삭제와 플래시백 끄기

**확인할 것:** FRA 공간을 붙잡는 설정을 남기지 않는지.

```sql
DROP RESTORE POINT before_release;
ALTER DATABASE FLASHBACK OFF;
SELECT flashback_on FROM v$database;
```

```text
Restore point dropped.

Database altered.

FLASHBACK_ON
------------------
NO

1 row selected.
```

::: warning 보장 복원 지점을 잊으면
보장 복원 지점은 지울 때까지 플래시백 로그를 **계속** 붙잡습니다. 배포 후 지우는 것을 잊으면 FRA가 가득 차고, 아카이브 로그를 쓸 곳이 없어 **DB 전체가 멈출 수 있습니다**(ORA-00257 · ORA-19809). 복원 지점을 만들 때 "언제 누가 지울지"를 함께 정하고, `V$RESTORE_POINT`를 일일 점검에 넣습니다.
:::

## 자주 하는 오해

- **많이 하는 생각:** "플래시백 쿼리는 며칠 전 데이터도 볼 수 있다."
  **실제로는:** UNDO가 남아 있는 동안만 됩니다. `UNDO_RETENTION`은 목표일 뿐이라 UNDO가 모자라면 더 일찍 사라지고 ORA-01555가 납니다.
- **많이 하는 생각:** "`DROP TABLE` 하면 테이블과 공간이 바로 사라진다."
  **실제로는:** 휴지통으로 가서 공간도 그대로 차지합니다. 바로 지우려면 `PURGE`를 붙입니다. 반대로 `PURGE`하면 플래시백 드롭으로 되살릴 수 없습니다.
- **많이 하는 생각:** "플래시백 테이블은 실수한 행만 되돌린다."
  **실제로는:** 테이블 **전체**를 그 시점으로 돌립니다. 그 사이 다른 정상 변경도 사라집니다. 일부 행만 고치려면 플래시백 쿼리로 값을 읽어 `UPDATE`합니다.
- **많이 하는 생각:** "플래시백 데이터베이스가 있으면 백업은 필요 없다."
  **실제로는:** 플래시백 로그는 FRA에 있고 데이터 파일 손실 · 손상은 고치지 못합니다. 미디어 장애에는 여전히 RMAN 백업이 필요합니다.
- **많이 하는 생각:** "플래시백 데이터베이스를 쓰려면 미리 `FLASHBACK ON`이 꼭 있어야 한다."
  **실제로는:** 보장 복원 지점만 만들어도 그 지점으로는 되돌릴 수 있습니다. 다만 임의의 과거 시점으로 가려면 `FLASHBACK ON`이 켜져 있어야 합니다.

## 직접 해 보기

### 문제 1. 기술 고르기 ⭐

다음 각각에 맞는 플래시백 기술은? ① 10분 전 잘못 커밋한 `UPDATE` 전 값을 확인만 하고 싶음 ② 방금 `DROP TABLE`(PURGE 없음) ③ 배포 전 상태로 PDB 전체를 되돌리기

::: details 정답 보기
① 플래시백 쿼리(`AS OF TIMESTAMP`) ② 플래시백 드롭(`TO BEFORE DROP`) ③ 보장 복원 지점 + `FLASHBACK PLUGGABLE DATABASE`
:::

### 문제 2. 일부 행만 되돌리기 ⭐⭐

`CUSTOMERS` 전체가 아니라 `cust_id <= 5`인 행의 `GRADE`만 5분 전 값으로 되돌리는 SQL을 씁니다.

::: details 정답 보기
```sql
UPDATE shop.customers c
SET    grade = (SELECT o.grade
                FROM   shop.customers AS OF TIMESTAMP (systimestamp - INTERVAL '5' MINUTE) o
                WHERE  o.cust_id = c.cust_id)
WHERE  c.cust_id <= 5;
COMMIT;
```
실행 전에 같은 조건으로 `SELECT`해 바뀔 값을 먼저 확인합니다.
:::

### 문제 3. 같은 이름이 이미 있을 때 ⭐⭐

`MEMO`를 DROP한 뒤 누군가 새로 `MEMO`를 만들었습니다. 휴지통의 옛 `MEMO`를 꺼내려면 어떻게 하나요?

::: details 정답 보기
```sql
FLASHBACK TABLE shop.memo TO BEFORE DROP RENAME TO memo_old;
```
같은 이름으로 꺼내면 이름이 충돌(ORA-38312)하므로 `RENAME TO`로 다른 이름을 줍니다. 같은 이름이 휴지통에 여러 개면 가장 최근 것이 나오고, 특정 것을 꺼내려면 `BIN$` 이름을 직접 지정합니다.
:::

### 문제 4. 근거 데이터로 판단하기 ⭐⭐

다음 상황에서 플래시백 드롭 · 플래시백 테이블이 가능한지 판단합니다. ① `DROP TABLE ... PURGE` 직후 ② 3시간 전 `DELETE` 후 커밋, UNDO 테이블스페이스가 작고 업무량이 많음 ③ 10분 전 `TRUNCATE TABLE`

::: details 정답 보기
① 휴지통을 거치지 않아 플래시백 드롭 불가 → 시점 복구 · `RECOVER TABLE` · 덤프 ② UNDO가 덮어쓰였을 가능성이 높아 플래시백 테이블 실패(ORA-01555) 가능성 큼 → 시점 복구 등 ③ `TRUNCATE`는 DDL이라 UNDO가 남지 않고 휴지통에도 가지 않아 둘 다 불가 → 플래시백 데이터베이스(켜져 있었다면) · 시점 복구
:::

### 문제 5. 배포 절차에 넣기 ⭐⭐⭐

매달 배포 전에 되돌릴 지점을 만들고, 성공하면 정리하는 절차를 SQL로 씁니다. FRA 점검도 포함합니다.

::: details 정답 보기
```sql
-- 배포 전
SELECT file_type, percent_space_used FROM v$recovery_area_usage;
CREATE RESTORE POINT before_rel_202612 GUARANTEE FLASHBACK DATABASE;
SELECT name, scn, storage_size FROM v$restore_point;
-- (배포 실패 시)
ALTER PLUGGABLE DATABASE freepdb1 CLOSE;
FLASHBACK PLUGGABLE DATABASE freepdb1 TO RESTORE POINT before_rel_202612;
ALTER PLUGGABLE DATABASE freepdb1 OPEN RESETLOGS;
-- 배포 성공 · 확인 후
DROP RESTORE POINT before_rel_202612;
```
되돌린 경우에는 `RESETLOGS` 뒤 새 백업을 받습니다. 라이선스(플래시백 데이터베이스)를 사전에 확인합니다.
:::

## 확인 퀴즈

1. 플래시백 쿼리 · 플래시백 드롭 · 플래시백 데이터베이스는 각각 어떤 데이터에 기대나요?
2. `FLASHBACK TABLE ... TO TIMESTAMP` 전에 테이블에 무엇을 설정해야 하나요?
3. DROP한 테이블이 휴지통에 있을 때의 이름 형식은 무엇이고, 휴지통에 가지 않게 지우려면 어떻게 하나요?
4. 보장 복원 지점을 지우지 않고 두면 어떤 문제가 생길 수 있나요?
5. 플래시백 데이터베이스와 시점 복구의 공통점과 차이점을 하나씩 말해 보세요.

::: details 정답 보기
1. 플래시백 쿼리는 **UNDO**, 플래시백 드롭은 **휴지통**, 플래시백 데이터베이스는 **플래시백 로그**(+ 리두)입니다.
2. `ALTER TABLE ... ENABLE ROW MOVEMENT`입니다.
3. `BIN$...$0` 형식입니다. `DROP TABLE ... PURGE`로 지우면 휴지통에 가지 않습니다.
4. 플래시백 로그가 계속 쌓여 FRA가 가득 차고, 아카이브 로그를 쓰지 못해 DB가 멈출 수 있습니다.
5. 공통점: 둘 다 DB(PDB) 전체를 과거로 돌리고 `OPEN RESETLOGS`가 필요하며 이후 변경을 잃습니다. 차이점: 플래시백은 플래시백 로그로 빠르게 되돌리고 미리 설정이 필요하며 파일 손실은 못 고침, 시점 복구는 백업에서 복원해 느리지만 파일 손실도 고칩니다.
:::

## 정리

- 플래시백은 근거 데이터에 따라 UNDO(쿼리 · 버전 · 테이블), 휴지통(드롭), 플래시백 로그(데이터베이스)로 나뉘며, 그 데이터가 남아 있는 동안만 가능합니다.
- 플래시백 쿼리로 과거 값을 보고, 플래시백 테이블(`ROW MOVEMENT` 필요)로 테이블 전체를 되돌립니다.
- `DROP`한 테이블은 `BIN$` 이름으로 휴지통에 있고 `TO BEFORE DROP`으로 꺼냅니다. `PURGE`하면 불가능합니다.
- 보장 복원 지점 + `FLASHBACK PLUGGABLE DATABASE`로 PDB를 빠르게 배포 전으로 되돌리며, 이후 변경은 사라지고 `RESETLOGS`가 필요합니다.
- 보장 복원 지점은 쓰고 나면 반드시 지우고, 플래시백 데이터베이스 등은 라이선스를 확인합니다.

## 다음 단계

마지막으로, DB가 아예 올라오지 않는 장애를 다룹니다. [컨트롤 파일 · 리두 로그를 잃었을 때](./07-control-redo-loss)로 넘어갑니다.
