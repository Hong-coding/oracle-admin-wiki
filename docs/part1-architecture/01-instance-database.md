---
title: 인스턴스와 데이터베이스
---

# 인스턴스와 데이터베이스

<LessonMeta level="초급" :minutes="30" prev="USER_ · ALL_ · DBA_ · CDB_ 뷰와 V$ 동적 성능 뷰의 차이를 배웠습니다." />

## 이번에 배울 것

- 오라클 서버 = **인스턴스** + **데이터베이스**
- 인스턴스를 이루는 두 가지: 메모리(SGA)와 백그라운드 프로세스
- 데이터베이스를 이루는 세 종류의 파일: 데이터 파일 · 컨트롤 파일 · 온라인 리두 로그 파일
- 데이터베이스에 속하지 않는 중요한 파일: 파라미터 파일 · 암호 파일 · 경고 로그 · 아카이브 로그 · 백업
- 인스턴스와 데이터베이스의 관계: 단일 인스턴스와 RAC
- `V$` 뷰로 실습 DB의 파일 위치 확인하기

## 먼저 알아 둘 것

- `V$` 뷰는 메모리와 컨트롤 파일에서 정보를 가져온다는 것을 [데이터 딕셔너리와 동적 성능 뷰](../part0-start/04-dictionary-views)에서 배웠습니다.
- 이 레슨의 SQL은 `sqlplus / as sysdba`로 접속한 `CDB$ROOT`에서 실행합니다.

## 비유로 이해하기

**도서관 건물과 도서관 운영팀**을 떠올려 봅니다.

- **데이터베이스**는 **건물과 서가에 꽂힌 책들**입니다. 운영팀이 퇴근해도(인스턴스 종료) 책은 그대로 서가에 남아 있습니다. 디스크의 파일이 그렇습니다.
- **인스턴스**는 **운영팀과 그들이 쓰는 작업대**입니다. 작업대(SGA)에는 자주 찾는 책을 펼쳐 두고, 직원들(백그라운드 프로세스)은 각자 맡은 일(책 정리, 대출 기록 쓰기, 순찰)을 합니다. 운영팀이 출근해야(인스턴스 시작) 이용자가 책을 볼 수 있습니다.
- 운영팀은 출근하면 먼저 **운영 지침서**(파라미터 파일)를 읽어 작업대 크기를 정하고, **건물 도면**(컨트롤 파일)을 보고 책이 어느 서가에 있는지 확인한 뒤, **문을 엽니다**(데이터 파일 · 리두 로그 열기). 이 순서가 Part 2에서 배울 STARTUP의 NOMOUNT → MOUNT → OPEN입니다.

## 개념 설명

### 오라클 서버의 큰 그림

```mermaid
flowchart TD
  user["사용자 프로세스<br/>SQL*Plus · 애플리케이션"] --> sp["서버 프로세스<br/>PGA"]
  sp --> sga["SGA<br/>공유 풀 · 버퍼 캐시 · 리두 로그 버퍼"]
  bg["백그라운드 프로세스<br/>DBWn · LGWR · CKPT · SMON · PMON"] --> sga
  bg --> df["데이터 파일"]
  bg --> cf["컨트롤 파일"]
  bg --> rl["온라인 리두 로그 파일"]
  sp --> df
```

위쪽의 사용자 프로세스 · 서버 프로세스 · SGA · 백그라운드 프로세스가 메모리 위에서 돌아가는 부분이고, 아래쪽의 세 종류 파일이 디스크에 있는 부분입니다. 오라클은 이 둘을 엄격히 나눠 부릅니다.

| 구분 | 인스턴스(Instance) | 데이터베이스(Database) |
|---|---|---|
| 무엇인가 | **메모리 구조 + 백그라운드 프로세스** | **디스크의 파일 모음** |
| 구성 | SGA, 백그라운드 프로세스(그리고 각 프로세스의 PGA) | 데이터 파일, 컨트롤 파일, 온라인 리두 로그 파일 |
| 수명 | `STARTUP` 때 생기고 `SHUTDOWN` 때 사라짐 | 인스턴스가 꺼져도 남음 |
| 이름 | 인스턴스 이름 = `ORACLE_SID`, `INSTANCE_NAME` 파라미터 | DB 이름 = `DB_NAME` 파라미터 |
| 실습 DB의 값 | `FREE` | `FREE` |
| 확인하는 뷰 | `V$INSTANCE`, `V$SGA`, `V$BGPROCESS` | `V$DATABASE`, `V$DATAFILE`, `V$CONTROLFILE`, `V$LOGFILE` |

실습 DB는 인스턴스 이름과 DB 이름이 둘 다 `FREE`라서 헷갈리기 쉽지만, 하나는 "지금 돌고 있는 프로그램"이고 다른 하나는 "디스크의 파일"입니다. 이 레슨을 쓰면서 확인한 파라미터 값입니다(출력 일부만 옮겼습니다).

```sql
select name, value from v$parameter where name in ('db_name','instance_name','db_unique_name');
```

```text
NAME                             VALUE
-------------------------------- ----------------------------------------
db_name                          FREE
db_unique_name                   FREE
instance_name                    FREE
```

### 인스턴스와 데이터베이스의 관계

| 구성 | 인스턴스 : 데이터베이스 | 설명 |
|---|---|---|
| 단일 인스턴스 | 1 : 1 | 가장 흔한 구성. 실습 DB도 이것입니다 |
| RAC(Real Application Clusters) | 여러 개 : 1 | 서버 여러 대의 인스턴스가 공유 디스크의 DB 하나를 함께 엽니다 |

**인스턴스 하나는 언제나 데이터베이스 하나만 엽니다.** 반대로 데이터베이스 하나는 RAC에서 여러 인스턴스가 함께 열 수 있습니다. 멀티테넌트(Part 1-5)에서는 하나의 데이터베이스(CDB) 안에 여러 PDB가 들어가지만, 여전히 인스턴스 하나가 CDB 하나를 엽니다.

::: warning 라이선스
RAC는 별도 옵션이며 에디션과 계약 조건에 따라 쓸 수 있는지가 다릅니다. 26ai Free에서는 쓸 수 없습니다. 운영에 도입할 때는 담당 부서 · 라이선스 계약을 확인합니다.
:::

### 데이터베이스를 이루는 세 종류의 파일

| 파일 | 담는 것 | 없으면 | 실습 DB에서 |
|---|---|---|---|
| **데이터 파일**(`.dbf`) | 테이블 · 인덱스 등 실제 데이터와 데이터 딕셔너리 | 그 파일의 데이터를 못 읽음. `SYSTEM` 파일이면 DB를 열 수 없음 | CDB 4개 + PDB$SEED 3개 + FREEPDB1 4개 |
| **컨트롤 파일**(`.ctl`) | DB 이름, 데이터 파일 · 리두 로그 파일의 위치와 상태, 체크포인트 정보, 백업 기록 | MOUNT 불가 | 2개(다중화) |
| **온라인 리두 로그 파일**(`.log`) | 모든 변경 내역(리두). 장애 시 변경을 다시 적용하는 데 씀 | 커밋된 변경을 잃을 수 있음 | 3그룹 × 1멤버 |

세 파일 모두 **매우 중요**하지만 성격이 다릅니다. 데이터 파일은 "현재 데이터", 리두 로그는 "변경 기록", 컨트롤 파일은 "이 둘이 어디 있고 어떤 상태인지 적은 목차"입니다. 컨트롤 파일과 리두 로그는 하나만 잃어도 위험하므로 보통 **여러 디스크에 사본을 두는 다중화**를 합니다(Part 3-5).

### 데이터베이스에 속하지 않지만 중요한 파일

| 파일 | 역할 | 실습 DB 위치 |
|---|---|---|
| 파라미터 파일(SPFILE · PFILE) | 인스턴스 시작 설정(메모리 크기, 컨트롤 파일 위치 등). NOMOUNT 때 읽음 | `$ORACLE_HOME/dbs/spfileFREE.ora` |
| 암호 파일 | 원격 SYSDBA 접속 인증 | `$ORACLE_HOME/dbs/orapwFREE` |
| 경고 로그 · 트레이스 파일 | 시작 · 종료 · 오류 기록 | `/opt/oracle/diag/rdbms/free/FREE/trace` (Part 2-4) |
| 아카이브 로그 파일 | 다 쓴 온라인 리두 로그의 사본(ARCHIVELOG 모드일 때) | 실습 DB는 처음에 NOARCHIVELOG (Part 3-6) |
| 백업 파일 | RMAN 백업 조각 등 | Part 7 |

수료 평가에서는 "다음 중 데이터베이스를 구성하는 파일이 **아닌** 것은?"처럼 묻습니다. 파라미터 파일 · 암호 파일 · 경고 로그 · 아카이브 로그는 **데이터베이스의 구성 파일이 아닙니다.** 인스턴스를 띄우거나 운영 · 복구하는 데 필요한 파일입니다.

### 임시 파일

`TEMP` 테이블스페이스의 **임시 파일**(tempfile)은 정렬 · 해시 조인 같은 작업의 중간 결과를 잠시 담습니다. 데이터 파일과 비슷하게 생겼지만 `V$DATAFILE`이 아니라 `V$TEMPFILE`에 나오고, 리두를 거의 만들지 않으며, 잃어도 다시 만들면 됩니다. 그래서 RMAN 백업 대상에서도 빠집니다(Part 3-4, Part 7).

## 실습

### 1단계. 컨트롤 파일 위치

**무엇을 확인하나:** 컨트롤 파일이 몇 개, 어디에 있는지

```sql
col name for a60
select name from v$controlfile;
```

```text
NAME
------------------------------------------------------------
/opt/oracle/oradata/FREE/control01.ctl
/opt/oracle/oradata/FREE/control02.ctl

2 rows selected.
```

컨트롤 파일 두 개가 같은 내용으로 유지됩니다(다중화). 다만 둘 다 같은 폴더에 있으므로, 디스크 하나가 고장 나면 둘 다 잃습니다. 운영에서는 서로 다른 디스크에 둡니다. 컨트롤 파일 위치는 `CONTROL_FILES` 파라미터에 적혀 있고, 인스턴스는 MOUNT 단계에서 이 값을 보고 파일을 엽니다.

### 2단계. 데이터 파일과 소속 컨테이너

**무엇을 확인하나:** 데이터 파일 목록과 `CON_ID`

```sql
select file#, con_id, name, bytes/1024/1024 mb from v$datafile order by 1;
```

```text
     FILE#     CON_ID NAME                                                                 MB
---------- ---------- ------------------------------------------------------------ ----------
         1          1 /opt/oracle/oradata/FREE/system01.dbf                              1080
         2          2 /opt/oracle/oradata/FREE/pdbseed/system01.dbf                       290
         3          1 /opt/oracle/oradata/FREE/sysaux01.dbf                               680
         4          2 /opt/oracle/oradata/FREE/pdbseed/sysaux01.dbf                       400
         7          1 /opt/oracle/oradata/FREE/users01.dbf                                  7
         9          2 /opt/oracle/oradata/FREE/pdbseed/undotbs01.dbf                      100
        11          1 /opt/oracle/oradata/FREE/undotbs01.dbf                               35
        16          3 /opt/oracle/oradata/FREE/FREEPDB1/system01.dbf                      300
        17          3 /opt/oracle/oradata/FREE/FREEPDB1/sysaux01.dbf                      410
        18          3 /opt/oracle/oradata/FREE/FREEPDB1/undotbs01.dbf                     100
        19          3 /opt/oracle/oradata/FREE/FREEPDB1/users01.dbf                         1

11 rows selected.
```

- `CON_ID` 1은 `CDB$ROOT`, 2는 `PDB$SEED`, 3은 `FREEPDB1`입니다. 하나의 데이터베이스(CDB) 안에 컨테이너별 데이터 파일이 섞여 있습니다.
- 컨테이너마다 `SYSTEM`(딕셔너리) · `SYSAUX`(보조 딕셔너리) · `UNDOTBS1`(언두) 파일이 있고, `USERS`는 사용자 데이터용입니다.
- `FILE#`에 빈 번호(5, 6, 8 ...)가 있는 것은 이미지를 만드는 과정에서 지워진 파일이 있었기 때문으로 보입니다. 번호는 다시 쓰이지 않습니다.

이 출력은 Part 1-4에서 실습 테이블스페이스 `OAW_DATA`를 만들기 전의 것입니다. 만든 뒤에는 `FREEPDB1`에 파일이 하나 늘어납니다.

### 3단계. 임시 파일

**무엇을 확인하나:** 임시 파일은 데이터 파일과 다른 뷰에 나옴

```sql
select file#, con_id, name from v$tempfile order by 1;
```

```text
     FILE#     CON_ID NAME
---------- ---------- ------------------------------------------------------------
         1          1 /opt/oracle/oradata/FREE/temp01.dbf
         2          2 /opt/oracle/oradata/FREE/pdbseed/temp01.dbf
         3          3 /opt/oracle/oradata/FREE/FREEPDB1/temp01.dbf

3 rows selected.
```

임시 파일도 컨테이너마다 하나씩 있습니다. `V$DATAFILE`의 11개에는 들어 있지 않았습니다.

### 4단계. 온라인 리두 로그 파일

**무엇을 확인하나:** 리두 로그 그룹과 멤버

```sql
col member for a50
select group#, member from v$logfile order by 1;
```

```text
    GROUP# MEMBER
---------- --------------------------------------------------
         1 /opt/oracle/oradata/FREE/redo01.log
         2 /opt/oracle/oradata/FREE/redo02.log
         3 /opt/oracle/oradata/FREE/redo03.log

3 rows selected.
```

리두 로그는 **그룹** 단위로 돌아가며 쓰입니다(그룹 1이 차면 2, 2가 차면 3, 다시 1). 각 그룹에 사본(**멤버**)을 둘 이상 두는 것이 다중화인데, 실습 DB는 그룹마다 멤버가 하나뿐입니다. 리두 로그는 PDB별로 나뉘지 않고 **CDB 전체가 함께 씁니다**(`CON_ID` 열이 없는 이유). Part 0-2에서 본 대로 파일 하나가 200MB입니다.

### 5단계. 파라미터 파일 위치

**무엇을 확인하나:** 인스턴스가 어떤 파라미터 파일로 시작했는지

```sql
show parameter spfile
```

```text
NAME                                 TYPE        VALUE
------------------------------------ ----------- ------------------------------
spfile                               string      /opt/oracle/product/26ai/dbhom
                                                 eFree/dbs/spfileFREE.ora
```

`SPFILE` 파라미터에 값이 있으면 인스턴스가 SPFILE로 시작한 것입니다. 이 파일은 데이터베이스 파일이 아니라 `$ORACLE_HOME/dbs` 아래(이 이미지에서는 볼륨으로 가는 링크)에 있습니다. 파라미터 파일은 [초기화 파라미터: SPFILE과 PFILE](../part2-instance/03-parameters)에서 자세히 다룹니다.

### 6단계. 한 장으로 정리하기

**무엇을 확인하나:** 지금까지 본 파일을 인스턴스 · 데이터베이스로 나누기

```mermaid
flowchart LR
  subgraph inst["인스턴스 FREE (메모리)"]
    sga["SGA 1.5GB"]
    bgp["백그라운드 프로세스 약 90개"]
  end
  subgraph db["데이터베이스 FREE (디스크)"]
    cf2["컨트롤 파일 2개"]
    df2["데이터 파일 11개"]
    rl2["리두 로그 3그룹"]
  end
  pf["SPFILE"] -->|"NOMOUNT에서 읽음"| inst
  inst -->|"MOUNT에서 엶"| cf2
  inst -->|"OPEN에서 엶"| df2
  inst -->|"OPEN에서 엶"| rl2
```

인스턴스는 SPFILE을 읽어 만들어지고(NOMOUNT), 컨트롤 파일을 열고(MOUNT), 데이터 파일과 리두 로그 파일을 엽니다(OPEN). SGA 크기와 프로세스 수는 다음 두 레슨에서 확인합니다.

## 자주 하는 오해

- **많이 하는 생각:** "오라클 데이터베이스를 켠다/끈다."
  **실제로는:** 켜고 끄는 것은 **인스턴스**입니다. 데이터베이스(파일)는 인스턴스가 꺼져도 디스크에 그대로 있고, 인스턴스가 그 파일을 "마운트"하고 "오픈"할 뿐입니다.
- **많이 하는 생각:** "파라미터 파일과 암호 파일도 데이터베이스의 일부다."
  **실제로는:** 데이터베이스를 이루는 파일은 데이터 파일 · 컨트롤 파일 · 온라인 리두 로그 파일 세 가지입니다. 파라미터 파일은 인스턴스를 위한 파일이고, 암호 파일은 인증용입니다.
- **많이 하는 생각:** "PDB마다 리두 로그가 따로 있다."
  **실제로는:** 리두 로그와 컨트롤 파일은 CDB 전체가 하나를 함께 씁니다. PDB마다 따로 있는 것은 데이터 파일(`SYSTEM`, `SYSAUX`, `UNDO`, 사용자 테이블스페이스)과 임시 파일입니다.
- **많이 하는 생각:** "인스턴스 하나로 여러 데이터베이스를 열 수 있다."
  **실제로는:** 인스턴스 하나는 데이터베이스 하나만 엽니다. 여러 업무 DB를 하나의 인스턴스로 운영하고 싶다면 CDB 하나에 PDB를 여러 개 두는 방식(멀티테넌트)을 씁니다.

## 직접 해 보기

### 문제 1. 분류하기 ⭐

다음을 인스턴스 · 데이터베이스 · 둘 다 아님으로 나눕니다: SGA, `system01.dbf`, `control01.ctl`, LGWR, `spfileFREE.ora`, `redo01.log`, `orapwFREE`, `alert_FREE.log`

::: details 정답 보기
- 인스턴스: SGA, LGWR
- 데이터베이스: `system01.dbf`, `control01.ctl`, `redo01.log`
- 둘 다 아님(인스턴스 · 운영을 돕는 파일): `spfileFREE.ora`(파라미터 파일), `orapwFREE`(암호 파일), `alert_FREE.log`(경고 로그)
:::

### 문제 2. 데이터 파일 합계 ⭐

`V$DATAFILE`에서 컨테이너별 데이터 파일 개수와 크기 합계(MB)를 구하는 SQL을 씁니다.

::: details 정답 보기
```sql
select con_id, count(*) cnt, round(sum(bytes)/1024/1024) mb
  from v$datafile group by con_id order by 1;
```

실습 2단계 출력으로 계산하면 `CON_ID` 1은 4개, 2는 3개, 3은 4개입니다. 실습 스키마를 만든 뒤라면 3이 5개가 됩니다.
:::

### 문제 3. 파라미터로 파일 위치 찾기 ⭐⭐

컨트롤 파일 위치를 `V$CONTROLFILE`이 아니라 파라미터로 확인하는 명령을 씁니다. 그리고 이 정보가 NOMOUNT 단계에서도 보이는 이유를 설명합니다.

::: details 정답 보기
```sql
show parameter control_files
```

`CONTROL_FILES`는 파라미터 파일에 적힌 값이라, 인스턴스가 NOMOUNT 단계에서 파라미터 파일을 읽은 순간부터 메모리에 있습니다. 반면 `V$CONTROLFILE`은 컨트롤 파일을 연 MOUNT 단계부터 의미 있는 정보를 보여 줍니다.
:::

### 문제 4. 컨트롤 파일 다중화가 부족한 이유 ⭐⭐⭐

실습 DB의 컨트롤 파일은 두 개입니다. 그런데도 "다중화가 제대로 되어 있지 않다"고 말할 수 있는 이유를 1단계 출력에서 찾아봅니다.

::: details 정답 보기
두 파일이 모두 `/opt/oracle/oradata/FREE/` 같은 폴더(같은 디스크)에 있습니다. 다중화의 목적은 디스크 하나가 고장 나도 다른 사본이 살아남는 것이므로, 운영에서는 서로 다른 디스크(마운트 지점)에 둡니다. 리두 로그도 그룹마다 멤버가 하나뿐이라 같은 문제가 있습니다. 다중화 방법은 [Part 3-5](../part3-storage/05-controlfile-redo)에서 배웁니다.
:::

## 확인 퀴즈

1. 인스턴스를 이루는 두 가지는 무엇인가요?
2. 데이터베이스를 이루는 세 종류의 파일은 무엇인가요?
3. 컨트롤 파일에 기록되는 정보 두 가지를 말해 보세요.
4. RAC 구성에서 인스턴스와 데이터베이스의 관계는 어떻게 되나요?
5. 다음 중 데이터베이스의 구성 파일이 **아닌** 것을 모두 고르세요: 데이터 파일, 파라미터 파일, 온라인 리두 로그 파일, 암호 파일, 컨트롤 파일, 아카이브 로그 파일

::: details 정답 보기
1. 메모리 구조(SGA)와 백그라운드 프로세스입니다.
2. 데이터 파일, 컨트롤 파일, 온라인 리두 로그 파일입니다.
3. DB 이름, 데이터 파일과 리두 로그 파일의 위치 · 상태, 체크포인트 정보(SCN), RMAN 백업 기록 등입니다.
4. 여러 인스턴스가 하나의 데이터베이스를 함께 엽니다(N : 1). 단일 인스턴스는 1 : 1입니다.
5. 파라미터 파일, 암호 파일, 아카이브 로그 파일입니다.
:::

## 정리

- 오라클 서버는 **인스턴스**(SGA + 백그라운드 프로세스, 메모리)와 **데이터베이스**(파일, 디스크)로 이루어집니다.
- 데이터베이스 파일은 데이터 파일 · 컨트롤 파일 · 온라인 리두 로그 파일 세 종류이고, 파라미터 파일 · 암호 파일 · 경고 로그 · 아카이브 로그는 여기에 속하지 않습니다.
- 인스턴스 하나는 데이터베이스 하나를 열고, RAC에서는 여러 인스턴스가 DB 하나를 엽니다.
- CDB에서 데이터 파일 · 임시 파일은 컨테이너별로 있지만, 컨트롤 파일과 리두 로그는 CDB 전체가 함께 씁니다.
- 파일 위치는 `V$CONTROLFILE`, `V$DATAFILE`, `V$TEMPFILE`, `V$LOGFILE`, `SHOW PARAMETER SPFILE`로 확인합니다.

## 다음 단계

인스턴스의 첫 번째 구성 요소인 메모리를 확대해 봅니다. [메모리 구조: SGA와 PGA](./02-sga-pga)로 넘어갑니다.
