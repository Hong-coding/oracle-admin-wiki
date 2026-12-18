---
title: '종합 실습: 신규 업무 DB 구성부터 복구까지'
---

# 종합 실습: 신규 업무 DB 구성부터 복구까지

<LessonMeta level="마스터" :minutes="90" prev="장애를 현상 → 원인 가설 → 확인 방법 → 조치 → 재발 방지 순서로 풀어 보는 사례집을 봤습니다." />

## 이번에 배울 것

- 가상의 "도서 대여" 서비스 DB를 **PDB 하나로** 처음부터 끝까지 구성하기
- PDB 생성 → 테이블스페이스 → 사용자 · 롤 · 프로파일 → 테이블 · 제약 조건 · 적재 → 통계 → 백업 → 자동화 작업
- 일부러 장애를 일으키고 되살리기: 사용자 실수(DELETE · DROP), 데이터 파일 손실, 시점 복구
- 일일 점검 스크립트로 새 PDB까지 점검하고, 실습 뒤 깨끗이 정리하기

## 먼저 알아 둘 것

- 이 레슨은 **과제와 정답**만 있고 새 실행 출력을 싣지 않습니다. 같은 명령의 실제 출력은 각 과제에 링크한 앞 레슨에 있습니다. 직접 실행해 내 출력과 앞 레슨의 출력을 비교해 봅니다.
- 정답은 모두 `정답 보기`로 접어 두었습니다. **먼저 혼자 써 보고** 펼칩니다. 막히면 링크한 레슨을 다시 봅니다.
- 모든 과제는 **실습 컨테이너에서만** 합니다. 특히 과제 10(데이터 파일 삭제)은 운영 · 개발 서버에서 절대 하지 않습니다.
- 암호 `Oaw_Lab_2026` · `Lib#App2026`은 실습용 예시입니다.
- Oracle Database Free는 사용자 데이터 크기와 PDB 개수에 제한이 있다고 알려져 있습니다(공식 문서 확인). 이 실습의 데이터는 수 MB 수준이라 영향이 없습니다.

## 비유로 이해하기

운전면허 기능시험은 코스 하나를 처음부터 끝까지 달리게 합니다. 출발 · 경사로 · 주차 · 돌발 상황을 따로따로 연습했어도, 한 번에 이어서 하면 "다음에 무엇을 할지" 스스로 정해야 해서 어렵습니다.

이 실습도 같습니다. 각 단계는 이미 앞 레슨에서 해 봤지만, 순서와 이름을 스스로 정하고 앞 단계의 결과를 다음 단계에서 써야 합니다. 그리고 마지막에 "돌발 상황"(장애)을 만나도 당황하지 않고 복구하는 것까지가 이 코스입니다.

## 개념 설명

### 시나리오

작은 도서관이 **도서 대여 서비스**를 새로 엽니다. DBA인 여러분은 아래 요구사항으로 업무 DB를 만들어야 합니다.

| 항목 | 요구사항 |
|---|---|
| 격리 | 다른 업무와 섞이지 않게 별도 PDB `LIBPDB` |
| 저장 공간 | 업무 데이터용 테이블스페이스 `LIB_DATA`(50MB에서 시작, 10MB씩 자동 확장, 최대 500MB) |
| 계정 | 스키마 소유자 `LIB_OWNER`(직접 로그인은 관리 작업 때만), 애플리케이션 계정 `LIB_APP` |
| 권한 | 애플리케이션은 롤로만 권한을 받음: 읽기 롤 `LIB_RO`, 읽기 · 쓰기 롤 `LIB_RW` |
| 암호 정책 | 애플리케이션 계정은 로그인 5회 실패 시 1시간 잠금 |
| 테이블 | `BOOKS`(도서), `MEMBERS`(회원), `LOANS`(대여) |
| 백업 | PDB 단위 RMAN 백업 + 스키마 Data Pump 내보내기 |
| 자동화 | 매일 09:00(한국 시각) 연체 건수를 기록하는 잡 |
| 감사 | 대여 기록(`LOANS`) 삭제는 감사 기록을 남김 |

### 전체 흐름

```mermaid
flowchart TD
  t1["1 PDB 만들기"] --> t2["2 테이블스페이스"]
  t2 --> t3["3 사용자 · 프로파일"]
  t3 --> t4["4 테이블 · 제약 · 적재"]
  t4 --> t5["5 롤 · 권한 · 감사"]
  t5 --> t6["6 통계 · 점검"]
  t6 --> t7["7 백업"]
  t7 --> t8["8 자동화 잡"]
  t8 --> t9["9 장애 A 사용자 실수"]
  t9 --> t10["10 장애 B 데이터 파일 손실"]
  t10 --> t11["11 장애 C 시점 복구"]
  t11 --> t12["12 점검과 정리"]
```

1~6은 구성, 7~8은 운영 준비, 9~11은 장애와 복구, 12는 마무리입니다. **7번 백업을 마치기 전에는 9~11을 하지 않습니다.** 백업 없이 장애를 만들면 되살릴 방법이 없습니다.

### 스스로 채점하기

과제마다 "확인 기준"이 있습니다. 기준을 모두 만족하면 그 과제를 통과한 것으로 봅니다. 12개 중 10개 이상을 정답을 보지 않고 통과하면 과정의 실기 범위를 충분히 익힌 것입니다.

## 실습

모든 SQL은 SYSDBA로 접속해서 실행하고, PDB 안의 작업은 `alter session set container=LIBPDB;` 뒤에 합니다. RMAN은 `rman target /`(CDB 루트)로 접속합니다.

### 과제 1. PDB 만들기

시드(`PDB$SEED`)에서 `LIBPDB`를 만들고, 열고, 재기동 때 자동으로 열리게 하세요. 데이터 파일은 `/opt/oracle/oradata/FREE/libpdb/` 아래에 둡니다. 관리자 계정 이름은 `LIBADM`입니다.

확인 기준: `show pdbs`에 `LIBPDB`가 `READ WRITE`, `lsnrctl services`에 `libpdb` 서비스가 보임.

::: details 정답 보기
```sql
create pluggable database libpdb admin user libadm identified by Oaw_Lab_2026
  file_name_convert = ('/opt/oracle/oradata/FREE/pdbseed/', '/opt/oracle/oradata/FREE/libpdb/');
alter pluggable database libpdb open;
alter pluggable database libpdb save state;
show pdbs
```
```bash
$ lsnrctl services | grep -i libpdb
```
같은 방식으로 `LABPDB`를 만든 실제 출력은 [멀티테넌트: CDB와 PDB](../part1-architecture/05-multitenant)에 있습니다. `SAVE STATE`를 빠뜨리면 재기동 뒤 `MOUNTED`로 남아 [사례집 2번](./02-incident-cases)의 장애가 됩니다.
:::

### 과제 2. 테이블스페이스 만들기

`LIBPDB` 안에 `LIB_DATA`를 요구사항대로 만들고, 이 PDB의 기본 영구 테이블스페이스로 지정하세요. BIGFILE인지도 확인합니다.

확인 기준: `DBA_DATA_FILES`에서 50MB · `AUTOEXTENSIBLE=YES` · 최대 500MB, `DATABASE_PROPERTIES`의 `DEFAULT_PERMANENT_TABLESPACE`가 `LIB_DATA`.

::: details 정답 보기
```sql
alter session set container = LIBPDB;
create tablespace lib_data
  datafile '/opt/oracle/oradata/FREE/libpdb/lib_data01.dbf' size 50m
  autoextend on next 10m maxsize 500m;
alter database default tablespace lib_data;

select tablespace_name, bigfile from dba_tablespaces where tablespace_name = 'LIB_DATA';
select file_id, file_name, round(bytes/1024/1024) mb, autoextensible, round(maxbytes/1024/1024) max_mb
  from dba_data_files where tablespace_name = 'LIB_DATA';
select property_value from database_properties where property_name = 'DEFAULT_PERMANENT_TABLESPACE';
```
26ai는 기본이 BIGFILE이라 `BIGFILE=YES`가 나올 것입니다. 나중에 공간을 늘릴 때는 파일 추가가 아니라 `RESIZE` · 자동 확장을 씁니다([테이블스페이스 생성 · 확장 · 삭제](../part3-storage/02-tablespace)). 과제 10에서 쓸 `FILE_ID`를 적어 둡니다.
:::

### 과제 3. 사용자와 프로파일

`LIB_OWNER`와 `LIB_APP`를 만드세요. `LIB_OWNER`는 `LIB_DATA`에 할당량 무제한과 테이블 · 시퀀스 · 뷰 · 프로시저 생성 권한을, `LIB_APP`는 접속 권한만 받습니다. 프로파일 `LIB_APP_PROF`(로그인 5회 실패 시 1시간 잠금)를 만들어 `LIB_APP`에 붙이세요.

확인 기준: `DBA_USERS`에서 두 계정 `OPEN`, `LIB_APP`의 `PROFILE=LIB_APP_PROF`, `DBA_TS_QUOTAS`에서 `LIB_OWNER`의 `MAX_BYTES=-1`(무제한).

::: details 정답 보기
```sql
alter session set container = LIBPDB;
create user lib_owner identified by "Oaw_Lab_2026"
  default tablespace lib_data quota unlimited on lib_data;
grant create session, create table, create sequence, create view, create procedure to lib_owner;

create profile lib_app_prof limit
  failed_login_attempts 5
  password_lock_time 1/24;
create user lib_app identified by "Lib#App2026" profile lib_app_prof;
grant create session to lib_app;

select username, account_status, default_tablespace, profile
  from dba_users where username like 'LIB%';
select username, tablespace_name, max_bytes from dba_ts_quotas where username like 'LIB%';
```
`LIB_APP`에는 할당량을 주지 않습니다. 애플리케이션 계정은 자기 테이블을 만들지 않고 `LIB_OWNER`의 테이블을 쓰기 때문입니다. 출력 예는 [사용자 생성과 관리](../part4-security/01-users)와 [프로파일과 암호 정책](../part4-security/04-profiles-password)에 있습니다.
:::

### 과제 4. 테이블 · 제약 조건 · 데이터 적재

`LIB_OWNER` 스키마에 세 테이블을 만들고 데이터를 넣으세요.

- `BOOKS`: `BOOK_ID`(기본 키), `TITLE`(필수), `AUTHOR`, `ISBN`(고유), `STOCK`(0 이상)
- `MEMBERS`: `MEMBER_ID`(기본 키), `NAME`(필수), `GRADE`, `JOIN_DT`
- `LOANS`: `LOAN_ID`(기본 키), `BOOK_ID`(BOOKS 참조), `MEMBER_ID`(MEMBERS 참조), `LOAN_DT`, `DUE_DT`(대여일 이후), `RETURN_DT`
- 외래 키 열에 인덱스를 만듭니다.
- 도서 500권, 회원 200명, 대여 5,000건을 `CONNECT BY`로 넣습니다. 대여 중 일부는 반납하지 않은(`RETURN_DT`가 NULL) 상태로 만듭니다.

확인 기준: 행 수 500 · 200 · 5,000, `DBA_CONSTRAINTS`에서 세 테이블의 제약이 모두 `ENABLED` · `VALIDATED`.

::: details 정답 보기
```sql
alter session set container = LIBPDB;
create table lib_owner.books (
  book_id number constraint books_pk primary key,
  title   varchar2(100) not null,
  author  varchar2(50),
  isbn    varchar2(20) constraint books_isbn_uk unique,
  stock   number(3) default 1 constraint books_stock_ck check (stock >= 0));

create table lib_owner.members (
  member_id number constraint members_pk primary key,
  name      varchar2(50) not null,
  grade     varchar2(10),
  join_dt   date default sysdate);

create table lib_owner.loans (
  loan_id   number constraint loans_pk primary key,
  book_id   number constraint loans_book_fk references lib_owner.books,
  member_id number constraint loans_member_fk references lib_owner.members,
  loan_dt   date not null,
  due_dt    date not null,
  return_dt date,
  constraint loans_due_ck check (due_dt >= loan_dt));

create index lib_owner.loans_book_ix   on lib_owner.loans(book_id);
create index lib_owner.loans_member_ix on lib_owner.loans(member_id);

insert into lib_owner.books
  select level, 'BOOK_'||level, 'AUTHOR_'||mod(level,80), 'ISBN-'||lpad(level,6,'0'), mod(level,3)+1
    from dual connect by level <= 500;
insert into lib_owner.members
  select level, 'MEMBER_'||level, decode(mod(level,4),0,'VIP','NORMAL'), date '2026-01-01' + mod(level,300)
    from dual connect by level <= 200;
insert into lib_owner.loans
  select level, mod(level,500)+1, mod(level,200)+1,
         date '2026-11-01' + mod(level,45),
         date '2026-11-01' + mod(level,45) + 14,
         case when mod(level,10) < 8 then date '2026-11-01' + mod(level,45) + mod(level,14) end
    from dual connect by level <= 5000;
commit;

select (select count(*) from lib_owner.books) books,
       (select count(*) from lib_owner.members) members,
       (select count(*) from lib_owner.loans) loans from dual;
select table_name, constraint_name, constraint_type, status, validated
  from dba_constraints where owner = 'LIB_OWNER' order by 1, 2;
```
대여의 80%는 반납, 20%(1,000건)는 미반납입니다. 외래 키 열의 인덱스는 부모 행을 지울 때의 잠금과 조인 성능을 위해 만듭니다. 제약 조건 상태 읽기는 [테이블 · 제약 조건 · 인덱스 관리](../part5-objects/01-table-constraint-index)에서 다뤘습니다. 파일에서 적재하고 싶으면 [SQL*Loader와 외부 테이블](../part6-movement/03-sqlldr-external)의 방법으로 `MEMBERS`를 CSV에서 넣어 봅니다.
:::

### 과제 5. 롤 · 권한 · 감사

`LIB_RO`(세 테이블 SELECT)와 `LIB_RW`(SELECT · INSERT · UPDATE, `LOANS`만 DELETE)를 만들어 `LIB_APP`에 주세요. `LIB_APP`로 접속해 조회는 되고 `BOOKS` 삭제는 거부되는지 확인합니다. 마지막으로 `LOANS` 삭제를 기록하는 통합 감사 정책 `LIB_LOAN_DEL_POL`을 만들어 켜세요.

확인 기준: `LIB_APP`의 `SESSION_ROLES`에 두 롤, `BOOKS` DELETE는 권한 오류, `AUDIT_UNIFIED_ENABLED_POLICIES`에 정책이 보임.

::: details 정답 보기
```sql
alter session set container = LIBPDB;
create role lib_ro;
grant select on lib_owner.books to lib_ro;
grant select on lib_owner.members to lib_ro;
grant select on lib_owner.loans to lib_ro;

create role lib_rw;
grant lib_ro to lib_rw;
grant insert, update on lib_owner.books to lib_rw;
grant insert, update on lib_owner.members to lib_rw;
grant insert, update, delete on lib_owner.loans to lib_rw;

grant lib_ro, lib_rw to lib_app;

create audit policy lib_loan_del_pol actions delete on lib_owner.loans;
audit policy lib_loan_del_pol;
select policy_name, enabled_option, entity_name from audit_unified_enabled_policies
 where policy_name = 'LIB_LOAN_DEL_POL';
```
```sql
-- LIB_APP로 접속: sqlplus "lib_app/Lib#App2026"@//localhost:1521/libpdb
select * from session_roles;
select count(*) from lib_owner.books;
delete from lib_owner.books where book_id = -1;
```
마지막 DELETE는 권한 오류가 납니다(26ai에서는 `ORA-41900: missing DELETE privilege on "LIB_OWNER"."BOOKS"` 형태). 같은 오류의 실제 출력은 [롤로 권한 묶기](../part4-security/03-roles)에, 감사 정책은 [감사](../part4-security/05-auditing)에 있습니다. 애플리케이션 계정에 롤을 주는 이유는 권한을 묶어 관리하고 회수하기 쉽게 하기 위해서입니다.
:::

### 과제 6. 통계 수집과 첫 점검

`LIB_OWNER` 스키마 통계를 모으고, 세 테이블의 `NUM_ROWS`를 확인하세요. 그다음 [일일 점검 스크립트](./01-daily-check)를 실행해 `LIBPDB`가 PDB 목록과 테이블스페이스 사용률에 나오는지 확인합니다.

확인 기준: `NUM_ROWS`가 500 · 200 · 5,000, 점검 결과에 `LIBPDB`의 `LIB_DATA`가 보임.

::: details 정답 보기
```sql
alter session set container = LIBPDB;
exec dbms_stats.gather_schema_stats('LIB_OWNER')
select table_name, num_rows, last_analyzed, stale_stats
  from dba_tab_statistics where owner = 'LIB_OWNER' and object_type = 'TABLE';
```
```sql
-- CDB 루트로 돌아가 점검
alter session set container = CDB$ROOT;
@daily_check.sql
```
통계 수집의 실제 출력은 [옵티마이저 통계 정보 관리](../part8-operation/02-statistics)에 있습니다. 대량 적재 직후에는 자동 수집을 기다리지 말고 이렇게 직접 모읍니다.
:::

### 과제 7. 백업

다음 세 가지 백업을 받으세요.
1. RMAN으로 `LIBPDB` 전체 백업(태그 `LIB_LV0`)과 아카이브 로그 백업
2. 백업이 복원 가능한지 검증
3. Data Pump로 `LIB_OWNER` 스키마 내보내기(디렉터리는 `/opt/oracle/oradata/dpump`)

확인 기준: `LIST BACKUP OF PLUGGABLE DATABASE LIBPDB`에 `LIB_LV0`, `RESTORE ... VALIDATE` 성공, 덤프 파일과 로그가 생김.

::: details 정답 보기
```text
RMAN> backup as compressed backupset pluggable database libpdb tag 'LIB_LV0';
RMAN> backup archivelog all not backed up;
RMAN> list backup of pluggable database libpdb summary;
RMAN> restore pluggable database libpdb validate;
```
```sql
alter session set container = LIBPDB;
create or replace directory lib_dp as '/opt/oracle/oradata/dpump';
grant read, write on directory lib_dp to system;
```
```bash
$ expdp system/Oaw_Lab_2026@//localhost:1521/libpdb schemas=LIB_OWNER directory=LIB_DP dumpfile=lib_owner_%U.dmp logfile=lib_owner_exp.log
```
RMAN의 PDB 백업 출력은 [보관 정책 · 백업 검증 · 복구 카탈로그](../part7-backup/03-retention-catalog), Data Pump 출력은 [Data Pump로 내보내기](../part6-movement/01-expdp)에 있습니다. RMAN 백업은 물리 복구(파일 손실 · 시점 복구)용, Data Pump는 논리 복구(테이블 하나 되살리기 · 다른 DB로 옮기기)용이라 둘 다 받습니다. 이 시점의 SCN을 적어 두면 과제 11에서 씁니다.

```sql
select current_scn from v$database;
```
:::

### 과제 8. 자동화 잡

`LIB_OWNER`에 연체 기록 테이블 `OVERDUE_LOG(CHK_DT DATE, CNT NUMBER)`를 만들고, 매일 09:00:00(한국 시각)에 "반납 예정일이 지났는데 반납하지 않은 대여 건수"를 기록하는 잡 `DAILY_OVERDUE`를 만드세요. 만든 직후 한 번 실행해 성공을 확인합니다.

확인 기준: `DBA_SCHEDULER_JOBS`에서 `ENABLED=TRUE` · `STATE=SCHEDULED` · `NEXT_RUN_DATE`가 09:00:00 한국 시각, 실행 이력 `SUCCEEDED`, `OVERDUE_LOG`에 1행.

::: details 정답 보기
```sql
alter session set container = LIBPDB;
grant create job to lib_owner;
create table lib_owner.overdue_log (chk_dt date, cnt number);

begin
  dbms_scheduler.create_job(
    job_name        => 'LIB_OWNER.DAILY_OVERDUE',
    job_type        => 'PLSQL_BLOCK',
    job_action      => 'begin insert into lib_owner.overdue_log
                          select sysdate, count(*) from lib_owner.loans
                           where return_dt is null and due_dt < trunc(sysdate);
                        commit; end;',
    start_date      => to_timestamp_tz('2026-12-19 09:00:00 Asia/Seoul','YYYY-MM-DD HH24:MI:SS TZR'),
    repeat_interval => 'FREQ=DAILY;BYHOUR=9;BYMINUTE=0;BYSECOND=0',
    enabled         => true,
    comments        => '매일 연체 건수 기록');
end;
/
exec dbms_scheduler.run_job('LIB_OWNER.DAILY_OVERDUE', use_current_session => false)

select job_name, enabled, state, next_run_date from dba_scheduler_jobs where owner = 'LIB_OWNER';
select job_name, status, error# from dba_scheduler_job_run_details where owner = 'LIB_OWNER';
select * from lib_owner.overdue_log;
```
`BYSECOND=0`과 시간대를 명시한 `start_date`가 없으면 [DBMS_SCHEDULER 실습](../part8-operation/05-scheduler)처럼 초 값과 시간대가 어긋납니다. `start_date`는 실습하는 날 이후의 날짜로 바꿉니다. 이 실습 이미지는 `job_queue_processes=1`이라 다른 잡이 돌고 있으면 잠시 기다릴 수 있습니다.
:::

### 과제 9. 장애 A: 사용자 실수 되살리기

두 가지 실수를 만들고 되살리세요.
1. 누군가 미반납 대여를 모두 지우고 커밋했습니다: `delete from lib_owner.loans where return_dt is null; commit;`
2. 누군가 `OVERDUE_LOG` 테이블을 DROP했습니다.

확인 기준: `LOANS`가 다시 5,000건, `OVERDUE_LOG`가 다시 조회됨, 감사 기록에 1번의 DELETE가 남아 있음.

::: details 정답 보기
실수 전 시각을 기록해 둡니다.

```sql
alter session set container = LIBPDB;
alter session set nls_timestamp_format = 'YYYY-MM-DD HH24:MI:SS';
select systimestamp from dual;          -- 이 시각을 적어 둠
delete from lib_owner.loans where return_dt is null;
commit;
```

1) 플래시백 테이블로 되돌립니다(행 이동 허용 필요).

```sql
select count(*) from lib_owner.loans as of timestamp (systimestamp - interval '2' minute);
alter table lib_owner.loans enable row movement;
flashback table lib_owner.loans to timestamp (systimestamp - interval '2' minute);
select count(*) from lib_owner.loans;
```

2) 휴지통에서 되살립니다.

```sql
drop table lib_owner.overdue_log;
select object_name, original_name, droptime from dba_recyclebin where owner = 'LIB_OWNER';
flashback table lib_owner.overdue_log to before drop;
select * from lib_owner.overdue_log;
```

3) 감사 기록으로 누가 지웠는지 확인합니다.

```sql
select event_timestamp, dbusername, action_name, object_name, unified_audit_policies
  from unified_audit_trail
 where unified_audit_policies like '%LIB_LOAN_DEL_POL%'
 order by event_timestamp;
```
`interval '2' minute`은 실수한 시각에 맞게 바꿉니다. 플래시백 쿼리 · 테이블 · DROP의 실제 출력은 [플래시백: 사용자 실수 되돌리기](../part7-backup/06-flashback)에 있습니다. UNDO가 이미 덮어써졌으면 플래시백이 실패하므로, 그때는 과제 7의 Data Pump 덤프에서 테이블만 들여오거나(과제 11 참고) 시점 복구를 씁니다.
:::

### 과제 10. 장애 B: 데이터 파일 손실 복구

::: danger 실습 컨테이너에서만
이 과제는 데이터 파일을 OS에서 지웁니다. **반드시 실습 컨테이너에서만** 하고, 과제 7의 백업이 성공한 것을 확인한 뒤에 합니다.
:::

`LIB_DATA`의 데이터 파일을 지운 뒤, 다른 PDB에 영향 없이 그 파일만 복구하세요. 복구 뒤 과제 9 이후의 데이터까지 살아 있는지 확인합니다.

확인 기준: 파일 삭제 뒤 조회에서 `ORA-01116`, 복구 뒤 `V$DATAFILE` 상태 `ONLINE`, `LOANS` 5,000건, `FREEPDB1`은 그동안 계속 조회됨.

::: details 정답 보기
```sql
-- 복구 확인용으로 백업 이후의 데이터 하나 추가
alter session set container = LIBPDB;
insert into lib_owner.members values (9999, 'AFTER_BACKUP', 'NORMAL', sysdate);
commit;
alter system archive log current;    -- CDB 루트에서 실행해도 됨
```
```bash
$ rm -v /opt/oracle/oradata/FREE/libpdb/lib_data01.dbf
```
```sql
alter system flush buffer_cache;     -- CDB 루트
-- LIBPDB에서 조회하면 ORA-01116 · ORA-01110이 남
alter session set container = LIBPDB;
select count(*) from lib_owner.members;
alter database datafile '/opt/oracle/oradata/FREE/libpdb/lib_data01.dbf' offline;
```
```text
RMAN> restore datafile '/opt/oracle/oradata/FREE/libpdb/lib_data01.dbf';
RMAN> recover datafile '/opt/oracle/oradata/FREE/libpdb/lib_data01.dbf';
```
```sql
alter session set container = LIBPDB;
alter database datafile '/opt/oracle/oradata/FREE/libpdb/lib_data01.dbf' online;
select name, status from v$datafile where name like '%lib_data01%';
select name from lib_owner.members where member_id = 9999;
select count(*) from lib_owner.loans;
```
파일 번호(과제 2에서 적어 둔 `FILE_ID`)로 `restore datafile N`처럼 써도 됩니다. 같은 절차의 실제 출력은 [완전 복구: 데이터 파일을 잃었을 때](../part7-backup/04-complete-recovery)와 [사례집 5번](./02-incident-cases)에 있습니다. 복구하는 동안 `FREEPDB1`에서 `select count(*) from shop.orders;`를 실행해 다른 PDB는 영향이 없는지 확인해 봅니다.
:::

### 과제 11. 장애 C: PDB를 특정 시점으로 되돌리기

누군가 `truncate table lib_owner.loans;`를 실행했습니다. TRUNCATE는 플래시백 테이블로 되돌릴 수 없습니다. 두 가지 방법 중 하나로 되살리세요.
- 방법 1(물리): 과제 7에서 적어 둔 SCN으로 `LIBPDB`를 시점 복구
- 방법 2(논리): 과제 7의 Data Pump 덤프에서 `LOANS`만 다시 들여오기

확인 기준: `LOANS`가 다시 5,000건. 방법 1이면 `V$PDB_INCARNATION`에 새 인카네이션이 생김.

::: details 정답 보기
**방법 1: PDB 시점 복구**(`NNNNNNN`은 과제 7에서 적은 SCN)

```text
RMAN> alter pluggable database libpdb close;
RMAN> run {
  set until scn NNNNNNN;
  restore pluggable database libpdb;
  recover pluggable database libpdb;
}
RMAN> alter pluggable database libpdb open resetlogs;
```
과제 7 이후에 한 일(과제 8의 잡 · `OVERDUE_LOG`, 과제 9 · 10의 변경)도 함께 그 시점으로 돌아간다는 점에 주의합니다. 실제 출력은 [불완전 복구: 특정 시점으로 되돌리기](../part7-backup/05-pitr)에 있습니다.

**방법 2: Data Pump로 테이블만**

```bash
$ impdp system/Oaw_Lab_2026@//localhost:1521/libpdb directory=LIB_DP dumpfile=lib_owner_%U.dmp tables=LIB_OWNER.LOANS table_exists_action=truncate content=data_only nologfile=yes
```
테이블 구조는 남아 있으므로 데이터만 넣습니다(`content=data_only`). PDB 전체를 되돌리지 않아 다른 테이블의 최신 변경이 유지되지만, 내보낸 시점 이후의 `LOANS` 변경은 잃습니다. `TABLE_EXISTS_ACTION`의 동작은 [Data Pump로 들여오기](../part6-movement/02-impdp)에서 다뤘습니다.

**어느 쪽을 고를까:** 피해가 테이블 하나이고 덤프가 최신이면 방법 2가 영향 범위가 작습니다. 여러 테이블이 얽혀 있거나 덤프가 없으면 방법 1을 씁니다.
:::

### 과제 12. 점검과 정리

일일 점검 스크립트를 다시 실행해 이상이 없는지 확인한 뒤, 실습 흔적을 모두 지우세요: 잡 → 감사 정책 → `LIBPDB`의 RMAN 백업 → PDB 자체 → 덤프 파일.

확인 기준: `show pdbs`에 `LIBPDB` 없음, `LIST BACKUP OF PLUGGABLE DATABASE LIBPDB`에 결과 없음, 덤프 디렉터리에 `lib_owner_*` 없음.

::: danger 지우기 전에 확인
`DROP PLUGGABLE DATABASE ... INCLUDING DATAFILES`는 되돌릴 수 없습니다. `show pdbs`로 이름을 다시 확인하고(`LIBPDB`이지 `FREEPDB1`이 아닌지), 실습 컨테이너인지 확인한 뒤 실행합니다.
:::

::: details 정답 보기
```sql
alter session set container = LIBPDB;
exec dbms_scheduler.drop_job('LIB_OWNER.DAILY_OVERDUE')
noaudit policy lib_loan_del_pol;
drop audit policy lib_loan_del_pol;
```
```text
RMAN> delete noprompt backup of pluggable database libpdb;
```
```sql
alter session set container = CDB$ROOT;
alter pluggable database libpdb close immediate;
drop pluggable database libpdb including datafiles;
show pdbs
```
```bash
$ rm -v /opt/oracle/oradata/dpump/lib_owner_*
```
백업을 PDB보다 먼저 지우는 이유는, PDB를 지운 뒤에는 RMAN에서 그 이름으로 백업을 찾기 번거로워지기 때문입니다. 남은 백업이 있으면 `crosscheck backup;`과 `delete obsolete;`로 정리합니다.
:::

## 자주 하는 오해

- **많이 하는 생각:** "구성부터 장애까지 한 번에 쭉 하면 된다."
  **실제로는:** 백업(과제 7)과 검증을 마치기 전에 장애를 만들면 되살릴 수 없습니다. 실무에서도 "백업 확인 전에는 위험 작업 금지"가 원칙입니다.
- **많이 하는 생각:** "TRUNCATE도 플래시백 테이블로 되돌릴 수 있다."
  **실제로는:** TRUNCATE는 UNDO를 남기지 않는 DDL이라 플래시백 테이블로 되돌릴 수 없습니다. Data Pump 덤프나 시점 복구가 필요합니다(과제 11).
- **많이 하는 생각:** "PDB 시점 복구는 그 테이블만 되돌린다."
  **실제로는:** PDB 전체가 그 시점으로 돌아가므로, 그 뒤에 한 다른 변경도 모두 사라집니다. 영향 범위를 확인하고 고릅니다.
- **많이 하는 생각:** "애플리케이션 계정에도 스키마 소유자 권한을 주면 편하다."
  **실제로는:** 애플리케이션 계정이 테이블을 DROP할 수 있게 됩니다. 소유자와 사용 계정을 나누고, 사용 계정에는 롤로 필요한 권한만 줍니다(과제 3 · 5).

## 직접 해 보기

### 문제 1. 대여 현황 뷰 ⭐

`LIB_OWNER`에 회원별 미반납 건수를 보여 주는 뷰 `V_MEMBER_OPEN_LOANS`를 만들고, `LIB_RO` 롤에 조회 권한을 주세요.

::: details 정답 보기
```sql
alter session set container = LIBPDB;
create view lib_owner.v_member_open_loans as
  select m.member_id, m.name, count(l.loan_id) open_loans
    from lib_owner.members m
    left join lib_owner.loans l on l.member_id = m.member_id and l.return_dt is null
   group by m.member_id, m.name;
grant select on lib_owner.v_member_open_loans to lib_ro;
```
`LIB_APP`는 `LIB_RO`를 받았으므로 다시 접속하면 뷰를 조회할 수 있습니다.
:::

### 문제 2. 공간 늘리기 ⭐⭐

`LIB_DATA`가 최대 500MB에 가까워졌다고 가정하고, 최대 크기를 1GB로 늘리는 명령과 확인 SQL을 쓰세요.

::: details 정답 보기
```sql
alter session set container = LIBPDB;
alter database datafile '/opt/oracle/oradata/FREE/libpdb/lib_data01.dbf' autoextend on next 10m maxsize 1g;
select file_name, round(maxbytes/1024/1024) max_mb, autoextensible
  from dba_data_files where tablespace_name = 'LIB_DATA';
```
BIGFILE이라 파일을 추가하지 않고 최대 크기를 늘립니다. 늘리기 전에 OS 디스크 여유를 확인합니다.
:::

### 문제 3. 접속 장애 재현과 해결 ⭐⭐

`LIBPDB`를 닫은 상태에서 `LIB_APP`로 접속하면 어떤 오류가 나는지 예상하고, 확인 · 조치하세요.

::: details 정답 보기
```sql
alter pluggable database libpdb close immediate;
```
PDB가 닫히면 리스너에서 `libpdb` 서비스가 빠지므로 ORA-12514(서비스 미등록)가 날 가능성이 큽니다. 서비스가 남아 있는 시점이라면 ORA-01109(데이터베이스가 열려 있지 않음)가 날 수도 있습니다. 어느 쪽이든 `show pdbs`로 확인하고 `alter pluggable database libpdb open;`으로 엽니다. 원인별 풀이는 [사례집 1 · 2번](./02-incident-cases)에 있습니다.
:::

### 문제 4. 운영 인수인계서 ⭐⭐⭐

이 PDB를 다른 DBA에게 넘긴다고 가정하고, 인수인계서에 들어갈 항목을 쓰세요.

::: details 정답 보기
| 항목 | 내용 |
|---|---|
| 구성 | PDB `LIBPDB`, 테이블스페이스 `LIB_DATA`(자동 확장 최대 500MB), 데이터 파일 경로 |
| 계정 | `LIB_OWNER`(소유자, 관리 작업 전용), `LIB_APP`(애플리케이션, 프로파일 `LIB_APP_PROF`) |
| 권한 | 롤 `LIB_RO` · `LIB_RW`의 권한 목록 |
| 백업 | RMAN PDB 백업 태그 · 주기 · 보관 정책, Data Pump 덤프 위치 · 주기 |
| 자동화 | 잡 `DAILY_OVERDUE`(매일 09:00 KST), 실패 시 확인 방법 |
| 감사 | 정책 `LIB_LOAN_DEL_POL`과 조회 SQL |
| 점검 | 일일 점검 스크립트에서 이 PDB에 대해 볼 항목 |
| 복구 절차 | 사용자 실수(플래시백) · 파일 손실(데이터 파일 복구) · 시점 복구의 절차와 마지막 검증 날짜 |

암호는 인수인계서에 적지 않고, 조직의 암호 관리 방법으로 따로 넘깁니다.
:::

## 확인 퀴즈

1. PDB를 만든 뒤 `SAVE STATE`를 하지 않으면 어떤 문제가 생기나요?
2. 애플리케이션 계정 `LIB_APP`에 테이블스페이스 할당량을 주지 않은 이유는 무엇인가요?
3. 장애 과제(9~11)를 백업 과제(7)보다 먼저 하면 안 되는 이유는 무엇인가요?
4. TRUNCATE된 테이블을 되살리는 두 가지 방법과 각각의 영향 범위는 무엇인가요?
5. 데이터 파일 하나를 잃었을 때 다른 PDB는 계속 쓸 수 있나요?

::: details 정답 보기
1. CDB를 재기동한 뒤 PDB가 `MOUNTED`로 남아 접속이 실패합니다(ORA-01109 등).
2. 애플리케이션 계정은 자기 테이블을 만들지 않고 `LIB_OWNER`의 테이블을 쓰기 때문입니다. 할당량은 세그먼트를 소유하는 계정에 줍니다.
3. 장애에서 되살릴 백업이 없기 때문입니다.
4. PDB 시점 복구(PDB 전체가 그 시점으로 돌아감)와 Data Pump로 테이블만 들여오기(그 테이블만, 덤프 시점 이후의 그 테이블 변경은 잃음)입니다.
5. 네. 그 파일만 OFFLINE하고 복구하는 동안 다른 테이블스페이스 · 다른 PDB는 계속 쓸 수 있습니다.
:::

## 정리

- 새 업무 DB는 PDB → 테이블스페이스 → 계정 · 프로파일 → 테이블 · 제약 → 롤 · 감사 → 통계 → 백업 → 자동화 순서로 구성합니다.
- 소유자 계정과 애플리케이션 계정을 나누고, 애플리케이션은 롤로 필요한 권한만 받습니다.
- 위험 작업(장애 재현 포함)은 백업과 검증을 마친 뒤에 합니다.
- 사용자 실수는 플래시백, 파일 손실은 데이터 파일 복구, TRUNCATE처럼 플래시백이 안 되는 실수는 Data Pump나 시점 복구로 되살립니다.
- 실습이 끝나면 잡 · 감사 정책 · 백업 · PDB · 덤프를 순서대로 정리합니다.

## 다음 단계

혼자서 업무 DB 하나를 만들고 되살렸습니다. 이제 시험 형식으로 파트별 실력을 확인합니다. [수료 점검 모의시험](./04-mock-exam)으로 넘어갑니다.
