---
title: '읽기 일관성과 ORA-01555'
---

# 읽기 일관성과 ORA-01555

<LessonMeta level="중급" :minutes="40" prev="잠금 대기와 데드락을 재현하고 V$LOCK으로 막는 세션을 찾아 정리했습니다." />

## 이번에 배울 것

- 읽기 일관성: "읽는 쪽은 쓰는 쪽을 기다리지 않고, 쓰는 쪽은 읽는 쪽을 막지 않는다"
- 문장 수준 읽기 일관성(조회가 시작된 시점 기준)과 트랜잭션 수준 읽기 일관성(READ ONLY · SERIALIZABLE)
- UNDO의 세 가지 역할: 롤백 · 읽기 일관성 · 복구
- 실습 사례: 두 번째 조회가 바뀐 값을 보여 준 이유(SQL*Plus의 EXITCOMMIT)
- ORA-01555 snapshot too old의 원리와 대책
- `undo_retention`, `V$UNDOSTAT`의 TUNED_UNDORETENTION · MAXQUERYLEN 읽기

## 먼저 알아 둘 것

- **UNDO**는 데이터를 바꾸기 전의 값(이전 이미지)을 담아 두는 곳입니다. [UNDO와 TEMP 테이블스페이스](../part3-storage/04-undo-temp)에서 UNDO 테이블스페이스와 EXPIRED · UNEXPIRED 익스텐트를 배웠습니다.
- **SCN**(System Change Number)은 DB가 커밋할 때마다 늘어나는 시계 번호입니다. "어느 시점의 데이터"는 SCN으로 표시됩니다.
- 앞 레슨에서 "쓰는 세션끼리는 같은 행에서 기다린다"를 봤습니다. 이 레슨은 "읽는 세션은 기다리지 않는다"입니다.

## 비유로 이해하기

도서관의 **열람실 복사본**을 생각해 봅니다.

- 편집자(쓰는 세션)가 원본 책을 고치는 중이어도, 열람자(읽는 세션)는 기다리지 않습니다. 사서가 **고치기 전 페이지의 복사본**(UNDO)을 보관해 두었다가, 열람을 시작한 시점의 내용으로 맞춰 보여 주기 때문입니다.
- 문제는 복사본 보관함이 작을 때입니다. 열람자가 아주 두꺼운 책을 몇 시간째 읽고 있는데, 그 사이 편집이 많이 일어나 사서가 오래된 복사본을 버려 버리면, 열람자는 "그 시점의 페이지"를 더 이상 볼 수 없습니다. 이것이 **ORA-01555 snapshot too old**(스냅숏이 너무 오래됨)입니다.

## 개념 설명

### UNDO의 세 가지 역할

| 역할 | 무엇을 위해 | 언제 쓰이나 |
|---|---|---|
| 롤백(rollback) | 트랜잭션을 취소할 때 바뀌기 전 값으로 되돌림 | `ROLLBACK`, 문장 실패, 세션 KILL, 데드락 문장 롤백 |
| 읽기 일관성(read consistency) | 다른 세션이 바꾸는 중이거나 조회 시작 뒤 바꾼 블록을, 조회 시작 시점의 모습으로 재구성 | 모든 SELECT |
| 복구(recovery) | 인스턴스 장애 뒤 커밋되지 않은 트랜잭션을 되돌림 | 인스턴스 복구의 롤백 단계 |

UNDO는 이 밖에 플래시백 쿼리(`AS OF TIMESTAMP`)에도 쓰입니다. 수료 평가에서는 위 세 가지를 묻는 경우가 많습니다.

### 문장 수준 읽기 일관성

```mermaid
sequenceDiagram
  participant R as 읽는 세션
  participant DB as 버퍼 캐시와 UNDO
  participant W as 쓰는 세션
  R->>DB: SELECT 시작 - SCN 100 기준
  W->>DB: UPDATE 후 COMMIT - SCN 105
  R->>DB: 바뀐 블록을 만남
  DB->>R: UNDO로 SCN 100 시점 모습을 만들어 줌
  R->>DB: 두 번째 SELECT 시작 - SCN 110 기준
  DB->>R: 커밋된 새 값을 보여 줌
```

오라클의 기본 격리 수준은 **READ COMMITTED**이고, 읽기 일관성은 **문장 단위**입니다.

- SELECT 한 문장은 **그 문장이 시작된 시점(SCN)에 커밋되어 있던 데이터**만 봅니다. 조회 도중 다른 세션이 바꾸고 커밋해도, 그 조회 안에서는 바뀌기 전 값을 봅니다. 블록이 더 최신이면 UNDO를 적용해 옛 모습(CR 블록, consistent read 블록)을 만들어 읽습니다.
- **다음 문장**은 새 시작 시점을 가집니다. 그 사이에 커밋된 변경은 다음 문장에서 보입니다.
- 커밋되지 않은 변경은 어느 문장에서도 다른 세션에 보이지 않습니다(dirty read 없음).

### 트랜잭션 수준 읽기 일관성

여러 문장이 **같은 시점**을 보게 하고 싶으면 트랜잭션 시작 때 지정합니다.

| 명령 | 효과 | 주의 |
|---|---|---|
| `SET TRANSACTION READ ONLY` | 트랜잭션 안의 모든 조회가 트랜잭션 시작 시점 데이터를 봄. DML 불가 | 보고서 여러 개를 같은 기준 시점으로 뽑을 때 |
| `SET TRANSACTION ISOLATION LEVEL SERIALIZABLE` | 위와 같은 시점 기준 + DML 가능. 시작 뒤 다른 세션이 바꾼 행을 고치려 하면 ORA-08177 | 충돌 시 재시도 로직 필요 |

두 명령 모두 트랜잭션의 **첫 문장**이어야 하고, COMMIT · ROLLBACK으로 끝납니다. 이 레슨의 실습에서는 실행하지 않았으므로 출력은 싣지 않습니다.

### ORA-01555가 나는 원리

```mermaid
flowchart TD
  q["긴 조회 시작<br/>SCN 100 기준"] --> blk["블록을 읽는데<br/>SCN 100 뒤에 바뀌어 있음"]
  blk --> need["SCN 100 시점 모습이 필요<br/>UNDO를 찾음"]
  need --> ok{"그 UNDO가<br/>아직 남아 있나?"}
  ok -->|"예"| cr["옛 모습 재구성 후 계속"]
  ok -->|"아니오, 덮어써짐"| err["ORA-01555<br/>snapshot too old"]
```

커밋된 트랜잭션의 UNDO는 더 이상 롤백에는 필요 없으므로, UNDO 공간이 모자라면 **덮어써질 수 있습니다**. 그런데 그 UNDO가 오래 걸리는 조회의 읽기 일관성에 아직 필요할 수 있습니다. 조회가 블록을 읽다가 필요한 UNDO가 이미 덮어써졌음을 알면 ORA-01555를 내고 실패합니다.

오류가 나기 쉬운 조건은 세 가지가 겹칠 때입니다.

1. **오래 걸리는 조회**(야간 보고서, 대량 export, 커서를 열어 둔 채 천천히 FETCH하는 배치)
2. 그동안 **같은 테이블을 많이 바꾸고 커밋하는** 다른 작업
3. **UNDO 보관 시간 · 공간이 부족**함

대책은 다음과 같습니다.

| 대책 | 설명 |
|---|---|
| `undo_retention` 늘리기 | 커밋된 UNDO를 최소 몇 초 보관하려고 시도할지 정하는 목표값(초). 기본 900 |
| UNDO 테이블스페이스 키우기 | 공간이 모자라면 보관 시간 목표를 지키지 못함. 자동 확장(AUTOEXTEND) 설정 확인 |
| `RETENTION GUARANTEE` | 보관 시간을 **보장**. 대신 UNDO가 모자라면 DML이 실패할 수 있어 신중히 |
| 조회 줄이기 · 나누기 | 긴 조회를 범위로 나누거나 튜닝해서 실행 시간 자체를 줄임 |
| 루프 안 잦은 커밋 피하기 | 커서를 연 채 같은 테이블을 바꾸고 자주 커밋하면 자기 자신이 ORA-01555를 부를 수 있음 |

`undo_retention`은 **목표값**입니다. UNDO 테이블스페이스가 자동 확장되면 오라클이 최근 가장 긴 조회 시간(MAXQUERYLEN)을 보고 실제 보관 시간을 자동으로 조정하며, 그 값이 `V$UNDOSTAT.TUNED_UNDORETENTION`에 보입니다.

## 실습

출력은 2026-12-17 실습 컨테이너(26ai Free 23.26.4)에서 실행한 결과이며, SID · SERIAL# · 파티션 이름(SYS_Pnnn) · 블록 수는 실행마다 다를 수 있습니다. 2단계의 두 세션은 `SHOP` 사용자로 `FREEPDB1`에 접속한 세션이고, 나머지 조회는 SYSDBA로 접속해 실행했습니다(PDB 조회 앞에는 `alter session set container=FREEPDB1;`).

### 1단계. UNDO 설정 확인

확인할 것: UNDO 관리 방식, 보관 목표 시간, 실제 조정된 보관 시간.

```sql
show parameter undo
```

```text
NAME                                 TYPE        VALUE
------------------------------------ ----------- ------------------------------
temp_undo_enabled                    boolean     FALSE
undo_management                      string      AUTO
undo_retention                       integer     900
undo_tablespace                      string      UNDOTBS1
```

- `undo_management = AUTO`: 자동 UNDO 관리(AUM). 요즘 DB는 모두 이 방식입니다.
- `undo_retention = 900`: 커밋된 UNDO를 최소 900초(15분) 보관하려고 시도합니다.

```sql
alter session set container=FREEPDB1;
col tablespace_name for a10
select tablespace_name, status, round(sum(bytes)/1024/1024,1) mb
from dba_undo_extents group by tablespace_name, status;
select begin_time, end_time, undoblks, maxquerylen, tuned_undoretention
from v$undostat where rownum<=3;
```

```text
Session altered.


TABLESPACE STATUS            MB
---------- --------- ----------
UNDOTBS1   EXPIRED         20.7
UNDOTBS1   UNEXPIRED        3.4

2 rows selected.


BEGIN_TIME         END_TIME             UNDOBLKS MAXQUERYLEN TUNED_UNDORETENTION
------------------ ------------------ ---------- ----------- -------------------
17-DEC-26          17-DEC-26                   0           0                 900

1 row selected.
```

- UNEXPIRED(3.4MB): 아직 보관 시간 안에 있는 커밋된 UNDO. 읽기 일관성에 쓰일 수 있어 가능한 한 덮어쓰지 않습니다.
- EXPIRED(20.7MB): 보관 시간이 지나 재사용해도 되는 UNDO.
- `V$UNDOSTAT`은 10분 간격으로 한 줄씩 쌓입니다. 실습 DB는 막 재시작해 한가했으므로 MAXQUERYLEN이 0이고, TUNED_UNDORETENTION이 목표값과 같은 900입니다. 운영 DB에서는 MAXQUERYLEN(그 구간의 가장 긴 조회 초)이 크면 TUNED_UNDORETENTION도 그만큼 커집니다. 날짜 형식은 세션의 NLS 설정에 따라 다르게 보입니다.

### 2단계. 두 세션으로 읽기 일관성 보기 (실습 사례)

확인할 것: 쓰는 세션의 변경이 읽는 세션에 언제 보이는가.

실습 스크립트는 두 세션을 동시에 돌렸습니다. 시간 순서로 다시 배치하면 다음과 같습니다.

| 시각 | 읽는 세션 R | 쓰는 세션 W |
|---|---|---|
| 0초 | 첫 번째 조회, 이어서 6초 대기 | |
| 2초 | | `update customers set grade='GOLD' where grade='BASIC';` |
| 2초 직후 | | 입력이 끝나 SQL*Plus가 **종료됨** |
| 6초 | 두 번째 조회 | |

읽는 세션 R에 입력한 것과 출력입니다.

```sql
-- 세션 R
select grade, count(*) from customers group by grade order by 1;
exec dbms_session.sleep(6)
select grade, count(*) from customers group by grade order by 1;
```

```text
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

(이 세션은 `set tab off` 없이 실행해 원래 출력의 열 사이가 탭이었습니다. 읽기 쉽게 공백으로 바꿔 실었습니다.)

쓰는 세션 W에 입력한 것과 출력입니다. W에는 COMMIT을 입력하지 않았습니다.

```sql
-- 세션 W
update customers set grade='GOLD' where grade='BASIC';
```

```text
333 rows updated.
```

**두 번째 조회가 바뀐 값(GOLD 666)을 보여 줬습니다.** 실습을 설계할 때는 W가 커밋하지 않았으니 R은 계속 BASIC 333을 볼 것이라고 기대했습니다. 그런데 결과는 달랐습니다.

### 3단계. 원인: SQL*Plus는 종료할 때 커밋한다

확인할 것: SQL*Plus의 `EXITCOMMIT` 설정.

실습 스크립트는 W의 SQL*Plus에 UPDATE 한 줄만 넘겼습니다. 입력이 끝나자 SQL*Plus가 종료됐고, **SQL*Plus는 기본으로 종료할 때 COMMIT합니다**(`EXITCOMMIT ON`). 따라서 R의 두 번째 조회가 시작되기 전에 W의 변경은 이미 커밋된 상태였고, 문장 수준 읽기 일관성에 따라 두 번째 조회가 커밋된 새 값을 본 것은 **정상 동작**입니다.

설정은 이렇게 확인합니다(이 출력은 레슨을 쓰면서 2026-12-18에 같은 컨테이너에서 실행했습니다).

```sql
show exitcommit
show autocommit
```

```text
exitcommit ON
autocommit OFF
```

`AUTOCOMMIT OFF`라서 문장마다 커밋하지는 않지만, `EXITCOMMIT ON`이라서 **정상 종료 때는 커밋**합니다. 실습 스크립트는 그 뒤 새 세션을 열어 `rollback;`을 실행했고 `Rollback complete.`가 나왔지만, 새 세션에는 되돌릴 트랜잭션이 없으므로 **아무것도 되돌리지 못했습니다**. ROLLBACK은 자기 세션의 트랜잭션에만 작용합니다. 바뀐 데이터는 다음 실습 전에 아래 UPDATE로 원래대로 돌렸습니다(원래 데이터는 `mod(cust_id,3)=2`인 고객이 BASIC).

```sql
update shop.customers set grade='BASIC' where mod(cust_id,3)=2;
commit;
select grade, count(*) from shop.customers group by grade order by 1;
```

```text
333 rows updated.


Commit complete.


GRADE        COUNT(*)
---------- ----------
BASIC             333
GOLD              333
SILVER            334

3 rows selected.
```

::: warning 운영에서도 같은 일이 생깁니다
SQL*Plus에서 UPDATE · DELETE를 한 뒤 확인 없이 `exit`하거나, 스크립트 끝에 COMMIT · ROLLBACK을 쓰지 않으면 **의도하지 않게 커밋**됩니다. 운영 작업 스크립트는 끝에 COMMIT 또는 ROLLBACK을 명시하고, 실수를 막고 싶으면 `set exitcommit off`를 스크립트 앞에 둡니다. 이 경우 정상 종료 때 롤백되는 것으로 알려져 있습니다. 실행 전 범위 확인용 SELECT와, 잘못 커밋했을 때 되돌릴 방법(바꾸기 전 값을 백업 테이블로 떠 두기 또는 플래시백 쿼리)을 준비합니다.
:::

### 4단계. ORA-01555 오류 설명 보기

확인할 것: 오류 번호의 원인과 조치 설명. `oerr`는 오라클 홈에 들어 있는 오류 설명 조회 도구입니다.

```bash
$ oerr ora 1555
```

```text
01555, 00000, "snapshot too old: rollback segment number %s with name \"%s\" too small"
// *Cause: rollback records needed by a reader for consistent read are
//         overwritten by other writers
// *Action: If in Automatic Undo Management mode, increase undo_retention
//          setting. Otherwise, use larger rollback segments
```

원인은 "읽는 쪽이 읽기 일관성에 필요한 롤백 기록(UNDO)을 다른 쓰기 작업이 덮어썼다", 조치는 "자동 UNDO 관리라면 undo_retention을 늘려라"입니다. 메시지의 "rollback segment"는 UNDO의 옛 이름입니다. (원래 출력의 둘째 줄 들여쓰기는 탭이라 공백으로 바꿔 실었습니다.)

ORA-01555 자체는 이 실습 환경에서 재현하지 않았습니다. UNDO가 넉넉하고 부하가 작아 재현하려면 UNDO를 일부러 작게 만드는 등 공용 DB 설정을 바꿔야 하기 때문입니다. 따라서 오류 발생 출력은 싣지 않습니다.

### 5단계. ORA-01555가 났을 때 확인 순서

확인할 것: 경고 로그와 `V$UNDOSTAT`으로 원인을 좁히는 SQL(운영 점검용, 출력은 환경마다 다르므로 싣지 않습니다).

```sql
-- 1) 최근 구간의 가장 긴 조회 시간, 조정된 보관 시간, 01555 발생 수
select begin_time, end_time, maxquerylen, tuned_undoretention, ssolderrcnt, nospaceerrcnt
from v$undostat order by begin_time desc fetch first 12 rows only;

-- 2) UNDO 테이블스페이스 파일의 자동 확장 여부
select file_name, round(bytes/1024/1024) mb, autoextensible, round(maxbytes/1024/1024) max_mb
from dba_data_files where tablespace_name = 'UNDOTBS1';
```

- `SSOLDERRCNT`: 그 구간에 난 ORA-01555 수
- `NOSPACEERRCNT`: UNDO 공간 부족으로 실패한 수
- MAXQUERYLEN이 TUNED_UNDORETENTION보다 크게 자주 나오면, 보관 시간 또는 UNDO 크기를 늘리거나 그 조회를 줄여야 합니다.

경고 로그에는 ORA-01555가 난 SQL의 SQL_ID와 조회 실행 시간(Query Duration)이 함께 기록되는 것으로 알려져 있습니다([경고 로그와 ADR](../part2-instance/04-alert-log-adr)).

## 자주 하는 오해

- **많이 하는 생각:** "다른 세션이 행을 바꾸는 중이면 SELECT도 기다린다."
  **실제로는:** 오라클에서 읽기는 잠금을 기다리지 않습니다. UNDO로 조회 시작 시점의 모습을 만들어 읽습니다. 기다리는 것은 같은 행을 **바꾸려는** 세션뿐입니다([앞 레슨](./04-locks)).
- **많이 하는 생각:** "한 트랜잭션 안의 SELECT 두 번은 항상 같은 결과를 준다."
  **실제로는:** 기본(READ COMMITTED)에서는 문장마다 시작 시점이 새로 정해지므로, 그 사이 다른 세션이 커밋하면 결과가 달라집니다. 같은 결과가 필요하면 `SET TRANSACTION READ ONLY`나 SERIALIZABLE을 씁니다.
- **많이 하는 생각:** "COMMIT을 안 쳤으니 SQL*Plus를 닫으면 취소된다."
  **실제로는:** `EXITCOMMIT ON`이 기본이라 정상 종료 때 커밋됩니다. 이 레슨의 실습이 바로 그 사례였습니다. 반대로 비정상 종료(세션 KILL, 네트워크 끊김)는 롤백됩니다.
- **많이 하는 생각:** "undo_retention을 900으로 두면 15분은 무조건 보관된다."
  **실제로는:** 목표값입니다. UNDO 공간이 모자라면 새 트랜잭션을 위해 UNEXPIRED UNDO도 덮어쓸 수 있습니다. 보장하려면 `RETENTION GUARANTEE`가 필요하고, 그 대가로 DML이 실패할 수 있습니다.
- **많이 하는 생각:** "ORA-01555는 UNDO 테이블스페이스가 꽉 찼다는 뜻이다."
  **실제로는:** 공간 부족이 원인 중 하나일 수는 있지만, 오류의 직접 의미는 "읽기 일관성에 필요한 옛 UNDO가 이미 덮어써졌다"입니다. 긴 조회 시간이 더 흔한 원인입니다.

## 직접 해 보기

### 문제 1. UNDO 역할 ⭐

다음 상황에서 쓰이는 UNDO의 역할을 고릅니다. (1) 사용자가 ROLLBACK을 입력함 (2) 정전 뒤 재시작하면서 커밋 안 된 변경을 되돌림 (3) 다른 세션이 바꾸는 중인 행을 SELECT함

::: details 정답 보기
(1) 롤백 (2) 복구(인스턴스 복구) (3) 읽기 일관성
:::

### 문제 2. 올바른 읽기 일관성 실습 ⭐⭐

실습 사례의 실수를 고쳐, "커밋되지 않은 변경은 다른 세션에 보이지 않는다"를 직접 확인합니다. 터미널 두 개를 SHOP으로 엽니다. 실습 DB에서만 합니다.

1. 세션 W: `update customers set grade='GOLD' where grade='BASIC';` (커밋하지 않고 창을 열어 둠)
2. 세션 R: `select grade, count(*) from customers group by grade order by 1;`
3. 세션 W: `rollback;`
4. 세션 R: 같은 조회를 다시 실행

::: details 정답 보기
2단계에서 R은 W의 변경이 커밋되지 않았으므로 원래 분포(BASIC 333 · GOLD 333 · SILVER 334)를 봐야 합니다. W가 ROLLBACK했으므로 4단계도 같은 분포입니다. 이 실습은 이 레슨을 쓰면서 실행하지 않았으므로 출력은 직접 확인합니다. 핵심은 **W 창을 닫거나 exit하지 않는 것**입니다. 닫으면 EXITCOMMIT 때문에 커밋됩니다. 혹시 커밋돼 버렸다면 3단계의 복구 UPDATE로 원래대로 돌립니다.
:::

### 문제 3. 트랜잭션 수준 일관성 ⭐⭐

문제 2의 순서에서 2단계 전에 세션 R이 `set transaction read only;`를 실행하고, 세션 W는 3단계에서 ROLLBACK 대신 COMMIT했다고 합시다. 4단계에서 R이 보는 값은 무엇일까요? 확인한 뒤 데이터를 어떻게 되돌리나요?

::: details 정답 보기
R의 트랜잭션은 시작 시점 데이터를 계속 보므로 4단계에서도 BASIC 333이 보이는 것이 READ ONLY 트랜잭션의 동작입니다. R이 `commit;`(또는 `rollback;`)으로 트랜잭션을 끝낸 뒤 다시 조회하면 GOLD 666이 보입니다. 데이터는 `update shop.customers set grade='BASIC' where mod(cust_id,3)=2; commit;`으로 되돌립니다. 이 문제의 출력도 직접 확인합니다.
:::

### 문제 4. V$UNDOSTAT 해석 ⭐⭐

어느 구간에 MAXQUERYLEN = 5400, TUNED_UNDORETENTION = 1800, SSOLDERRCNT = 2가 보였습니다. 무슨 일이 있었고, 무엇을 검토하나요?

::: details 정답 보기
그 구간에 1시간 30분(5,400초) 걸린 조회가 있었는데 UNDO는 약 30분(1,800초)만 보관할 수 있었고, ORA-01555가 2번 났습니다. UNDO 테이블스페이스 크기 · 자동 확장 설정, `undo_retention`, 그리고 그 긴 조회(경고 로그의 SQL_ID)를 줄이거나 나누는 방법을 검토합니다.
:::

### 문제 5. 배치 설계 ⭐⭐⭐

배치가 `ORDERS` 전체를 커서로 열고, 한 행씩 읽으며 같은 `ORDERS`를 UPDATE하고 100행마다 COMMIT합니다. 몇 시간 뒤 ORA-01555로 실패했습니다. 왜 그럴까요?

::: details 정답 보기
커서는 열린 시점(SCN) 기준으로 읽어야 하므로 그 뒤 바뀐 블록은 UNDO로 옛 모습을 만들어야 합니다. 그런데 배치 자신이 자주 커밋하므로 그 UNDO가 "커밋된 UNDO"가 되어 덮어써질 수 있습니다. 결국 자기가 만든 UNDO가 사라져 자기 커서가 ORA-01555를 냅니다. 루프 안의 잦은 커밋을 줄이거나, 한 번의 UPDATE 문으로 바꾸거나, 범위를 나눠 커서를 짧게 여는 방식으로 고칩니다.
:::

## 확인 퀴즈

1. UNDO의 세 가지 역할을 말해 보세요.
2. 오라클의 기본 읽기 일관성은 어느 시점 기준인가요?
3. 실습에서 쓰는 세션이 COMMIT을 입력하지 않았는데도 읽는 세션의 두 번째 조회가 바뀐 값을 보인 이유는?
4. ORA-01555의 원인을 한 문장으로 설명하고, 대책을 두 가지 말해 보세요.
5. `undo_retention`과 `V$UNDOSTAT.TUNED_UNDORETENTION`의 차이는?

::: details 정답 보기
1. 롤백(트랜잭션 취소), 읽기 일관성(조회 시작 시점 모습 재구성), 복구(인스턴스 복구 때 커밋 안 된 변경 되돌리기)입니다.
2. 문장 단위로, 그 SQL 문장이 **시작된 시점**(SCN)에 커밋된 데이터를 기준으로 합니다.
3. SQL*Plus가 종료할 때 기본으로 커밋하기(`EXITCOMMIT ON`) 때문입니다. 두 번째 조회가 시작되기 전에 변경이 이미 커밋되어 있었습니다.
4. 긴 조회가 읽기 일관성에 필요한 옛 UNDO를 찾았지만 다른 트랜잭션이 이미 덮어써서 생깁니다. 대책: `undo_retention` 늘리기, UNDO 테이블스페이스 키우기(자동 확장), 조회 시간 줄이기 · 나누기, 루프 안 잦은 커밋 피하기, 필요하면 RETENTION GUARANTEE.
5. `undo_retention`은 DBA가 정한 보관 목표(초)이고, TUNED_UNDORETENTION은 오라클이 공간과 최근 가장 긴 조회 시간을 보고 실제로 조정한 보관 시간입니다.
:::

## 정리

- 오라클은 UNDO로 조회 시작 시점의 모습을 만들어, 읽는 쪽과 쓰는 쪽이 서로 기다리지 않게 합니다.
- 기본은 문장 수준 읽기 일관성(READ COMMITTED)이고, 여러 문장을 같은 시점으로 보려면 READ ONLY · SERIALIZABLE 트랜잭션을 씁니다.
- UNDO의 역할은 롤백 · 읽기 일관성 · 복구 세 가지입니다.
- 실습의 "바뀐 값이 보인" 결과는 SQL*Plus의 `EXITCOMMIT ON` 때문이었습니다. 스크립트 끝에는 COMMIT · ROLLBACK을 명시합니다.
- ORA-01555는 긴 조회에 필요한 UNDO가 덮어써져서 납니다. `V$UNDOSTAT`의 MAXQUERYLEN · TUNED_UNDORETENTION · SSOLDERRCNT로 원인을 좁힙니다.

## 다음 단계

Part 5를 마쳤습니다. 이제 데이터를 DB 밖으로 내보내고 다른 DB로 옮기는 방법을 배웁니다. [Part 6. 데이터 이동](../part6-movement/)으로 넘어갑니다.
