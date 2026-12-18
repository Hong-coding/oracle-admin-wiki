---
title: '테이블스페이스 생성 · 확장 · 삭제'
---

# 테이블스페이스 생성 · 확장 · 삭제

<LessonMeta level="중급" :minutes="50" prev="블록 · 익스텐트 · 세그먼트 · 테이블스페이스의 관계와 LMT · ASSM을 배웠습니다." />

## 이번에 배울 것

- `CREATE TABLESPACE`의 주요 절: 데이터 파일 · 크기 · 자동 확장 · 최대 크기
- **BIGFILE과 SMALLFILE**의 차이, 그리고 26ai와 19c의 기본값 차이
- 테이블스페이스를 늘리는 세 가지 방법: 파일 크기 변경 · 자동 확장 · 파일 추가
- 공간은 있는데 쓸 수 없는 경우: **할당량(quota)** 오류 ORA-01950
- 읽기 전용(READ ONLY)과 온라인 · 오프라인
- 테이블스페이스를 안전하게 지우는 순서와 `INCLUDING CONTENTS AND DATAFILES`
- 실습 중 실제로 만난 오류: ORA-03214, ORA-01950, ORA-32771, ORA-01647, ORA-01549

## 먼저 알아 둘 것

- 테이블스페이스는 세그먼트를 담는 논리적인 그릇이고, 데이터 파일 하나 이상으로 이루어집니다. [논리 구조와 물리 구조](./01-logical-physical)에서 다뤘습니다.
- 이 레슨의 SQL은 SYSDBA로 접속해 `alter session set container=FREEPDB1;` 후 실행합니다. 테이블스페이스를 만들려면 `CREATE TABLESPACE` 시스템 권한이 필요합니다.
- 데이터 파일 경로 `/opt/oracle/oradata/FREE/FREEPDB1/`은 실습 컨테이너의 경로입니다. 운영 서버는 경로 규칙이 다르고, ASM(오라클 전용 디스크 관리)을 쓰면 `+DATA` 같은 디스크 그룹 이름을 씁니다.

## 비유로 이해하기

이삿짐 보관 창고를 빌린다고 생각해 봅니다.

- **테이블스페이스 생성**은 창고 한 칸을 계약하는 일입니다. 처음 크기(`SIZE`)를 정합니다.
- 짐이 늘면 세 가지 방법이 있습니다. 칸을 **넓히거나**(파일 크기 변경), "넘치면 알아서 넓혀 주세요"라고 **자동 연장 계약**을 하거나(자동 확장), **옆 칸을 하나 더** 빌립니다(파일 추가).
- 그런데 26ai의 기본 창고(BIGFILE)는 **한 칸짜리 대형 창고**라서 옆 칸을 더 빌릴 수 없습니다. 대신 칸 하나를 아주 크게(최대 수십 TB) 넓힐 수 있습니다.
- 창고가 비어 있어도 **출입 허가(할당량)** 가 없는 사람은 짐을 넣을 수 없습니다.
- **읽기 전용**은 "열람만 가능, 반입 금지" 표지를 붙이는 것이고, **삭제**는 계약을 끝내고 짐까지 버리는 것입니다.

## 개념 설명

### CREATE TABLESPACE의 뼈대

```sql
create [bigfile | smallfile] tablespace 이름
  datafile '파일 경로' size 처음크기
  autoextend on next 늘릴단위 maxsize 최대크기
  [extent management local autoallocate | uniform size 1m]
  [segment space management auto];
```

| 절 | 뜻 | 생략하면 |
|---|---|---|
| `BIGFILE` / `SMALLFILE` | 파일 하나짜리 대형 / 파일 여러 개 가능 | DB 속성 `DEFAULT_TBS_TYPE`을 따름(26ai는 BIGFILE) |
| `SIZE` | 데이터 파일의 처음 크기 | OMF(자동 파일 관리)를 쓰지 않으면 지정해야 함 |
| `AUTOEXTEND ON NEXT ... MAXSIZE ...` | 가득 차면 `NEXT`만큼 자동으로 늘리고 `MAXSIZE`에서 멈춤 | 자동 확장 안 함 |
| `EXTENT MANAGEMENT LOCAL` | LMT | LOCAL AUTOALLOCATE |
| `SEGMENT SPACE MANAGEMENT AUTO` | ASSM | AUTO |

::: tip MAXSIZE는 꼭 정합니다
`MAXSIZE UNLIMITED`로 두면 테이블스페이스 하나가 디스크를 다 채울 수 있습니다. 디스크가 차면 그 디스크를 쓰는 다른 테이블스페이스와 아카이브 로그까지 함께 멈춥니다. 업무 테이블스페이스는 디스크 여유에 맞춰 `MAXSIZE`를 정해 두고 사용률을 감시합니다(다음 레슨).
:::

### BIGFILE과 SMALLFILE

```mermaid
flowchart LR
  subgraph small["SMALLFILE 테이블스페이스"]
    sf1["파일 1<br/>최대 32GB"]
    sf2["파일 2<br/>최대 32GB"]
    sf3["... 파일 여러 개"]
  end
  subgraph big["BIGFILE 테이블스페이스"]
    bf1["파일 1개<br/>최대 32TB"]
  end
```

SMALLFILE은 데이터 파일을 여러 개 가질 수 있지만 파일 하나의 크기가 작고(8KB 블록에서 약 32GB), BIGFILE은 파일을 **딱 하나**만 갖는 대신 그 파일이 아주 큽니다(8KB 블록에서 약 32TB). 숫자는 블록 크기에 따라 달라집니다.

| 항목 | SMALLFILE | BIGFILE |
|---|---|---|
| 데이터 파일 수 | 여러 개 | 1개 |
| 파일 하나 최대 크기(8KB 블록) | 약 32GB | 약 32TB |
| 늘리는 방법 | 파일 크기 변경 · 자동 확장 · **파일 추가** | 파일 크기 변경 · 자동 확장(파일 추가 불가) |
| 크기 변경 명령 | `ALTER DATABASE DATAFILE '경로' RESIZE` | `ALTER TABLESPACE 이름 RESIZE`도 가능 |
| `ADD DATAFILE` | 됨 | **ORA-32771** |
| 26ai 기본 | | 기본값 |
| 19c 기본 | 기본값 | |

::: info 19c에서는
19c는 `DEFAULT_TBS_TYPE`이 SMALLFILE이라 `CREATE TABLESPACE`로 만든 테이블스페이스에 `ALTER TABLESPACE ... ADD DATAFILE`로 파일을 추가하는 것이 일반적인 확장 방법입니다. 19c에서 익힌 운영 절차("파일이 32GB에 가까워지면 파일을 하나 더 추가")를 26ai에 그대로 쓰면 ORA-32771을 만납니다. 26ai에서 파일 여러 개짜리 테이블스페이스가 필요하면 `CREATE SMALLFILE TABLESPACE`로 명시합니다(이 실습에서는 실행하지 않았습니다). 19c 동작은 이 위키에서 실행해 보지 않았습니다.
:::

### 테이블스페이스를 늘리는 세 가지 방법

| 방법 | 명령 | 장점 | 주의 |
|---|---|---|---|
| 파일 크기 변경 | `alter database datafile '경로' resize 2g;` | 즉시 확보, 파일 수가 늘지 않음 | 줄일 때는 HWM(마지막으로 쓴 블록) 아래로 못 줄임 |
| 자동 확장 | `alter database datafile '경로' autoextend on next 100m maxsize 10g;` | 사람이 없어도 늘어남 | `MAXSIZE`와 디스크 여유를 함께 감시해야 함 |
| 파일 추가(SMALLFILE만) | `alter tablespace 이름 add datafile '경로' size 1g;` | 다른 디스크에 공간을 더할 수 있음 | BIGFILE은 불가(ORA-32771) |

### 할당량: 공간이 있어도 못 쓰는 이유

사용자가 테이블스페이스에 세그먼트를 만들거나 키우려면 그 테이블스페이스의 **할당량**이 있어야 합니다. 할당량이 없으면 테이블스페이스가 텅 비어 있어도 ORA-01950이 납니다. `UNLIMITED TABLESPACE` 시스템 권한이 있으면 모든 테이블스페이스를 제한 없이 쓸 수 있지만, 최소 권한 원칙에 어긋나 업무 계정에는 주지 않습니다. 자세한 내용은 [사용자 생성과 관리](../part4-security/01-users)에서 다룹니다.

### 테이블스페이스의 상태

| 상태 | 명령 | 뜻 |
|---|---|---|
| ONLINE · READ WRITE | 기본 | 읽기 · 쓰기 모두 가능 |
| READ ONLY | `alter tablespace 이름 read only;` | 읽기만 가능. 지난 연도 자료처럼 바뀌지 않는 데이터에 씀. 백업을 한 번만 받으면 됨 |
| OFFLINE | `alter tablespace 이름 offline;` | 접근 불가. 파일 이동 · 복구 때 씀. `SYSTEM`, 기본 UNDO · TEMP는 오프라인 불가 |

읽기 전용이어도 `DROP TABLE`은 됩니다. `DROP`은 데이터 딕셔너리만 바꾸고 테이블스페이스의 블록을 쓰지 않기 때문입니다.

## 실습

출력은 2026-12-17에 실습 컨테이너(26ai Free 23.26.4)에서 실행한 결과입니다. 이 실습은 한 번에 성공하지 않았습니다. 처음 시도에서 만난 오류와 다시 시도한 과정을 그대로 싣습니다. 운영에서도 이렇게 오류 메시지를 읽고 한 단계씩 고쳐 나갑니다.

### 1단계: 너무 작은 파일로 만들기 → ORA-03214

2MB짜리 테이블스페이스를 만들어 봅니다. 무엇을 확인하는지: 데이터 파일의 최소 크기.

```sql
create tablespace oaw_small datafile '/opt/oracle/oradata/FREE/FREEPDB1/oaw_small01.dbf'
  size 2m autoextend off;
```

```text
create tablespace oaw_small datafile '/opt/oracle/oradata/FREE/FREEPDB1/oaw_small01.dbf' size 2m autoextend off
*
ERROR at line 1:
ORA-03214: The specified file size is smaller than the minimum blocks 784.
Help: https://docs.oracle.com/error-help/db/ora-03214/
```

최소 784블록, 8KB 블록 기준 약 6.1MB(784 × 8KB = 6,272KB)보다 작게는 만들 수 없습니다. BIGFILE 테이블스페이스의 최소 크기로 보이며, 이 값은 버전 · 블록 크기에 따라 다를 수 있습니다. 첫 시도에서는 이 오류 때문에 뒤의 명령이 모두 ORA-00959(`tablespace 'OAW_SMALL' does not exist`)로 실패했습니다. **첫 오류를 고치지 않으면 뒤의 오류는 의미가 없습니다.**

### 2단계: 7MB로 다시 만들고 테이블 만들기

무엇을 확인하는지: 생성 성공과, 할당량이 없을 때의 동작.

```sql
create tablespace oaw_small datafile '/opt/oracle/oradata/FREE/FREEPDB1/oaw_small01.dbf'
  size 7m autoextend off;
create table shop.big_fill (id number, pad char(1000)) tablespace oaw_small;
insert into shop.big_fill select level, 'x' from dual connect by level<=8000;
rollback;
```

```text
Tablespace created.

Table created.

insert into shop.big_fill select level, 'x' from dual connect by level<=8000
                 *
ERROR at line 1:
ORA-01950: The user SHOP has insufficient quota on tablespace OAW_SMALL.
Help: https://docs.oracle.com/error-help/db/ora-01950/

Rollback complete.
```

원래 의도는 7MB를 1,000바이트 × 8,000행(약 8MB 이상)으로 채워 공간 부족 오류를 보는 것이었습니다. 그런데 그보다 먼저 **할당량** 오류가 났습니다. `SHOP`은 이전 레슨에서 `OAW_DATA`에만 `QUOTA UNLIMITED`를 받았고 `OAW_SMALL`에는 할당량이 없습니다.

- `CREATE TABLE`이 성공한 이유: 지연 세그먼트 생성 때문에 테이블을 만들 때는 공간을 쓰지 않습니다. 첫 행을 넣을 때 세그먼트를 만들려다 할당량 검사에 걸렸습니다.
- 고치는 방법은 `alter user shop quota 20m on oaw_small;`입니다. 이 실습에서는 할당량을 주지 않고 다음 단계로 넘어갔습니다(실행하지 않음).

### 3단계: BIGFILE에 파일 추가하기 → ORA-32771

무엇을 확인하는지: 26ai 기본 테이블스페이스 형식.

```sql
alter tablespace oaw_small add datafile '/opt/oracle/oradata/FREE/FREEPDB1/oaw_small02.dbf' size 10m;
```

```text
alter tablespace oaw_small add datafile '/opt/oracle/oradata/FREE/FREEPDB1/oaw_small02.dbf' size 10m
*
ERROR at line 1:
ORA-32771: cannot add file to bigfile tablespace
Help: https://docs.oracle.com/error-help/db/ora-32771/
```

`BIGFILE`이라고 쓰지 않았는데 BIGFILE이 됐습니다. DB의 기본값을 확인합니다.

```sql
select property_value from database_properties where property_name='DEFAULT_TBS_TYPE';
```

```text
PROPERTY_VALUE
--------------------------------------------------------------------------------
BIGFILE

1 row selected.
```

출력의 구분선은 원래 더 길어 줄였습니다. 이 DB에서 새로 만드는 테이블스페이스는 `SMALLFILE`을 명시하지 않는 한 BIGFILE입니다.

### 4단계: 자동 확장 켜기

BIGFILE은 파일을 키우는 방법으로 늘립니다. 무엇을 확인하는지: `AUTOEXTENSIBLE`과 `MAXBYTES`.

```sql
alter database datafile '/opt/oracle/oradata/FREE/FREEPDB1/oaw_small01.dbf'
  autoextend on next 5m maxsize 100m;
col file_name for a52
select file_name, round(bytes/1024/1024) mb, autoextensible, round(maxbytes/1024/1024) max_mb
  from dba_data_files where tablespace_name='OAW_SMALL';
```

```text
Database altered.

FILE_NAME                                                    MB AUT     MAX_MB
---------------------------------------------------- ---------- --- ----------
/opt/oracle/oradata/FREE/FREEPDB1/oaw_small01.dbf             7 YES        100

1 row selected.
```

지금은 7MB이고, 가득 차면 5MB씩 늘어나 100MB에서 멈춥니다. 이 사이에 한 번 더 `INSERT`를 시도했지만 할당량이 여전히 없어 같은 ORA-01950이 났습니다(출력 생략).

BIGFILE은 테이블스페이스 이름으로 크기를 바꿀 수도 있습니다. 별도로 만든 BIGFILE 테이블스페이스로 확인했습니다.

```sql
create bigfile tablespace oaw_big datafile '/opt/oracle/oradata/FREE/FREEPDB1/oaw_big01.dbf'
  size 20m autoextend on;
alter tablespace oaw_big resize 30m;
drop tablespace oaw_big including contents and datafiles;
```

```text
Tablespace created.

Tablespace altered.

Tablespace dropped.
```

SMALLFILE에서는 `ALTER TABLESPACE ... RESIZE`를 쓸 수 없고 `ALTER DATABASE DATAFILE '경로' RESIZE`를 씁니다.

### 5단계: 읽기 전용으로 바꾸기 → ORA-01647

무엇을 확인하는지: 읽기 전용 테이블스페이스에 쓰기를 하면 나는 오류.

```sql
alter tablespace oaw_small read only;
insert into shop.big_fill values (1,'y');
alter tablespace oaw_small read write;
```

```text
Tablespace altered.

insert into shop.big_fill values (1,'y')
                 *
ERROR at line 1:
ORA-01647: tablespace 'OAW_SMALL' is read-only, cannot allocate space in it
Help: https://docs.oracle.com/error-help/db/ora-01647/

Tablespace altered.
```

읽기 전용 상태에서는 공간을 할당할 수 없다는 오류가 납니다. `READ WRITE`로 되돌리면 다시 쓸 수 있습니다. 읽기 전용은 되돌리기 쉬운 변경입니다.

### 6단계: 테이블스페이스 지우기 → ORA-01549

::: danger 테이블스페이스 삭제는 되돌릴 수 없습니다
`DROP TABLESPACE ... INCLUDING CONTENTS AND DATAFILES`는 안의 모든 세그먼트와 OS 파일까지 지웁니다. 휴지통(RECYCLEBIN)에도 남지 않습니다. 되돌리려면 백업에서 복구해야 합니다(테이블스페이스 시점 복구 등, Part 7). 이 실습은 **실습 컨테이너에서만** 합니다. 운영에서는 아래 순서를 지킵니다.

1. **범위 확인**: 안에 무엇이 있는지, 누가 쓰는지 봅니다.
2. **백업**: RMAN 백업 또는 Data Pump로 필요한 객체를 내보냅니다.
3. **실행**: 먼저 `INCLUDING CONTENTS` 없이 시도해 비어 있는지 확인합니다.
4. **확인**: 딕셔너리와 OS에서 파일이 사라졌는지 봅니다.
:::

먼저 범위를 확인합니다(이 확인 SQL은 이 실습에서 실행하지 않았으므로 출력을 싣지 않습니다).

```sql
-- 안에 있는 세그먼트
select owner, segment_name, segment_type, round(bytes/1024/1024,1) mb
  from dba_segments where tablespace_name='OAW_SMALL';
-- 세그먼트가 없어도 이 테이블스페이스에 속한 테이블
select owner, table_name, segment_created from dba_tables where tablespace_name='OAW_SMALL';
-- 이 테이블스페이스를 기본으로 쓰는 사용자
select username from dba_users where default_tablespace='OAW_SMALL';
-- 지워질 파일
select file_name from dba_data_files where tablespace_name='OAW_SMALL';
```

그다음 `INCLUDING CONTENTS` 없이 지워 봅니다.

```sql
drop tablespace oaw_small;
```

```text
drop tablespace oaw_small
*
ERROR at line 1:
ORA-01549: tablespace not empty, use INCLUDING CONTENTS option
Help: https://docs.oracle.com/error-help/db/ora-01549/
```

`BIG_FILL`은 행이 하나도 들어가지 못해 세그먼트가 없는데도 "비어 있지 않다"고 나옵니다. 테이블 정의가 이 테이블스페이스에 속해 있기 때문입니다. 안의 객체를 버려도 된다고 확인했으므로 함께 지웁니다.

```sql
drop tablespace oaw_small including contents and datafiles;
```

```text
Tablespace dropped.
```

`AND DATAFILES`를 빼면 딕셔너리에서만 지워지고 OS 파일은 남습니다(OMF로 만든 파일은 함께 지워집니다). 남은 파일은 OS에서 따로 지워야 하므로, 지울 파일 경로를 미리 적어 둡니다.

## 자주 하는 오해

- **많이 하는 생각:** "ORA-01950은 테이블스페이스가 꽉 찼다는 뜻이다."
  **실제로는:** 할당량 문제입니다. 공간 부족은 ORA-01653(테이블), ORA-01654(인덱스) 같은 `unable to extend` 오류로 나옵니다. 해결 방법이 다르므로 오류 번호를 정확히 읽습니다.
- **많이 하는 생각:** "테이블스페이스를 늘리려면 데이터 파일을 추가하면 된다."
  **실제로는:** SMALLFILE에서만 됩니다. 26ai의 기본인 BIGFILE은 ORA-32771이 나므로 `RESIZE`나 자동 확장으로 늘립니다.
- **많이 하는 생각:** "행이 없는 테이블만 있으면 `DROP TABLESPACE`가 된다."
  **실제로는:** 세그먼트가 없어도 테이블이 속해 있으면 ORA-01549가 납니다. `DBA_SEGMENTS`만 보지 말고 `DBA_TABLES` · `DBA_INDEXES`의 `TABLESPACE_NAME`도 봅니다.
- **많이 하는 생각:** "`AUTOEXTEND ON`이면 공간 걱정이 없다."
  **실제로는:** `MAXSIZE`에 닿거나 디스크가 차면 멈춥니다. 자동 확장은 감시를 대신해 주지 않습니다.

## 직접 해 보기

아래 정답 SQL은 이 레슨에서 실행하지 않았습니다. 실습 컨테이너에서 직접 실행해 보고, 끝나면 만든 테이블스페이스를 지웁니다.

### 문제 1. 기본 형식 확인 ⭐

지금 DB에서 새 테이블스페이스가 BIGFILE로 만들어지는지 SMALLFILE로 만들어지는지 확인하는 SQL을 씁니다.

::: details 정답 보기
```sql
select property_value from database_properties where property_name='DEFAULT_TBS_TYPE';
```

이 실습 DB는 `BIGFILE`입니다.
:::

### 문제 2. SMALLFILE 테이블스페이스 만들고 파일 추가 ⭐⭐

`OAW_SF`라는 SMALLFILE 테이블스페이스를 10MB로 만들고, 10MB짜리 파일을 하나 더 추가한 뒤, 파일이 두 개인지 확인하고 지웁니다.

::: details 정답 보기
```sql
create smallfile tablespace oaw_sf datafile '/opt/oracle/oradata/FREE/FREEPDB1/oaw_sf01.dbf' size 10m;
alter tablespace oaw_sf add datafile '/opt/oracle/oradata/FREE/FREEPDB1/oaw_sf02.dbf' size 10m;
select file_name, bytes/1024/1024 mb from dba_data_files where tablespace_name='OAW_SF';
select bigfile from dba_tablespaces where tablespace_name='OAW_SF';
-- 확인 후 정리
drop tablespace oaw_sf including contents and datafiles;
```

`BIGFILE` 열이 `NO`이고 파일이 두 개 보이면 성공입니다.
:::

### 문제 3. 할당량 주고 다시 넣기 ⭐⭐

2단계에서 ORA-01950이 난 상황을 할당량으로 해결하는 순서를 씁니다. 테이블스페이스와 테이블을 다시 만든다고 가정합니다.

::: details 정답 보기
```sql
alter user shop quota 20m on oaw_small;
select tablespace_name, bytes, max_bytes from dba_ts_quotas where username='SHOP';
-- 이제 INSERT가 진행되고, 7MB를 넘으면 자동 확장 여부에 따라 늘거나 ORA-01653이 납니다.
```

되돌릴 때는 `alter user shop quota 0 on oaw_small;`로 할당량을 없앱니다. 할당량을 0으로 줄여도 이미 쓴 공간은 그대로이며, 더 늘리지만 못합니다.
:::

### 문제 4. 오류 번호로 원인 고르기 ⭐⭐

다음 오류를 원인과 짝지읍니다. ORA-03214 · ORA-01950 · ORA-32771 · ORA-01647 · ORA-01549
(가) 읽기 전용 테이블스페이스에 쓰기 (나) 할당량 없음 (다) BIGFILE에 파일 추가 (라) 비어 있지 않은 테이블스페이스 삭제 (마) 최소 크기보다 작은 파일

::: details 정답 보기
ORA-03214 → (마), ORA-01950 → (나), ORA-32771 → (다), ORA-01647 → (가), ORA-01549 → (라)
:::

### 문제 5. 운영 절차 쓰기 ⭐⭐⭐

26ai 운영 DB의 BIGFILE 업무 테이블스페이스 `APP_DATA`가 `MAXSIZE` 100GB에 거의 닿았습니다. 디스크 여유는 300GB입니다. 확인 → 조치 → 확인 순서로 SQL을 씁니다.

::: details 정답 보기
```sql
-- 확인: 현재 크기와 최대 크기, 사용률
select file_name, round(bytes/1024/1024/1024,1) gb, autoextensible, round(maxbytes/1024/1024/1024) max_gb
  from dba_data_files where tablespace_name='APP_DATA';
select round(used_percent,1) pct from dba_tablespace_usage_metrics where tablespace_name='APP_DATA';
-- 조치: 최대 크기를 늘림(디스크 여유의 일부만)
alter database datafile '파일 경로' autoextend on next 1g maxsize 200g;
-- 확인
select round(maxbytes/1024/1024/1024) max_gb from dba_data_files where tablespace_name='APP_DATA';
```

BIGFILE이므로 파일 추가는 할 수 없습니다. 디스크 전체를 주지 않고 일부만 늘린 뒤, 늘어나는 속도를 보고 다음 증설 시점을 정합니다. 되돌리려면 `MAXSIZE`를 다시 줄이면 되지만, 이미 그보다 커진 파일은 줄어들지 않습니다.
:::

## 확인 퀴즈

1. BIGFILE과 SMALLFILE의 차이를 파일 수와 최대 크기로 설명하세요.
2. 26ai와 19c에서 `CREATE TABLESPACE`(형식 미지정)로 만든 테이블스페이스에 `ADD DATAFILE`을 하면 각각 어떻게 되나요?
3. 테이블스페이스가 텅 비어 있는데 ORA-01950이 났습니다. 원인과 해결 방법은?
4. `DROP TABLESPACE oaw_small;`이 ORA-01549로 실패했습니다. 무슨 뜻이고, 다음에 할 일은?
5. 테이블스페이스를 늘리는 세 가지 방법은 무엇이고, BIGFILE에서 쓸 수 없는 방법은?

::: details 정답 보기
1. SMALLFILE은 파일 여러 개, 파일당 최대 약 32GB(8KB 블록). BIGFILE은 파일 1개, 최대 약 32TB(8KB 블록).
2. 26ai는 기본이 BIGFILE이라 ORA-32771로 실패합니다. 19c는 기본이 SMALLFILE이라 파일이 추가됩니다.
3. 그 사용자에게 해당 테이블스페이스의 할당량이 없습니다. `ALTER USER ... QUOTA 크기 ON 테이블스페이스`로 할당량을 줍니다.
4. 테이블스페이스 안에 객체(세그먼트가 없는 테이블 포함)가 있다는 뜻입니다. 안의 객체를 확인하고 백업한 뒤, 버려도 되면 `INCLUDING CONTENTS AND DATAFILES`로 지우고, 필요하면 다른 테이블스페이스로 옮깁니다.
5. 파일 크기 변경(RESIZE), 자동 확장(AUTOEXTEND), 파일 추가(ADD DATAFILE). BIGFILE은 파일 추가를 쓸 수 없습니다.
:::

## 정리

- `CREATE TABLESPACE`는 파일 경로 · 처음 크기 · 자동 확장 · 최대 크기를 정합니다. `MAXSIZE`는 꼭 정합니다.
- 26ai는 새 테이블스페이스가 기본 BIGFILE이라 `ADD DATAFILE`이 ORA-32771로 실패합니다. 19c는 SMALLFILE이 기본입니다.
- 공간이 있어도 할당량이 없으면 ORA-01950이 납니다.
- 읽기 전용은 `READ WRITE`로 쉽게 되돌릴 수 있지만, `DROP ... INCLUDING CONTENTS AND DATAFILES`는 되돌릴 수 없습니다.
- 지우기 전에는 세그먼트 · 테이블 · 사용자 · 파일을 확인하고 백업합니다.

## 다음 단계

테이블스페이스를 만들었으면 이제 가득 차기 전에 알아채야 합니다. [공간 사용률 점검과 부족 대응](./03-space-monitoring)으로 넘어갑니다.
