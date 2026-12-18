---
title: 'Part 2. 인스턴스와 네트워크 관리'
---

# Part 2. 인스턴스와 네트워크 관리

Part 1에서 오라클이 인스턴스(메모리 + 프로세스)와 데이터베이스(파일)로 이루어져 있고, CDB 안에 PDB가 들어 있다는 것을 배웠습니다. 이 파트에서는 그 구조를 **직접 다룹니다.** DBA가 매일 손대는 가장 기본적인 작업, 즉 DB를 만들고, 켜고 끄고, 설정을 바꾸고, 로그를 읽고, 접속 문제를 푸는 일입니다.

먼저 오라클 소프트웨어를 설치하고 DB를 만드는 흐름(OUI → DBCA)을 19c 기준으로 살펴봅니다. 그다음 실습 DB를 실제로 **NOMOUNT → MOUNT → OPEN** 단계별로 올리고, 네 가지 방식으로 내려 봅니다. 이어서 인스턴스의 설정표인 **초기화 파라미터**를 SPFILE과 PFILE로 관리하고 `SCOPE`를 골라 바꾸는 법, 장애의 첫 단서가 남는 **경고 로그와 ADR**을 읽는 법을 익힙니다. 마지막으로 **리스너**를 멈추고 다시 켜 가며 `ORA-12541` · `ORA-12514`가 왜 나는지 직접 확인합니다.

## 이 파트가 왜 필요한가요?

- **수료 평가 실습의 단골 문제입니다.** "인스턴스를 MOUNT 상태까지만 올리고 확인하라", "OPEN_CURSORS를 메모리에만 바꿔라", "경고 로그 위치를 찾아라", "리스너 상태를 확인하라"는 형태가 자주 나옵니다.
- **장애 대응의 첫걸음입니다.** "DB에 접속이 안 돼요"라는 연락을 받으면 인스턴스가 떠 있는지(Part 2-2), 경고 로그에 무엇이 남았는지(Part 2-4), 리스너가 서비스를 알고 있는지(Part 2-5)를 순서대로 봅니다. 이 파트가 그 순서입니다.
- **잘못 바꾸면 DB가 안 뜹니다.** 정적 파라미터를 엉뚱한 값으로 SPFILE에 넣으면 다음 재시작에서 인스턴스가 올라오지 않습니다. 바꾸기 전에 PFILE 사본을 만들고, 되돌리는 방법을 아는 것이 DBA의 기본기입니다.
- **복구(Part 7)를 이해하는 바탕입니다.** 데이터 파일을 잃었을 때 MOUNT 상태에서 복구하고, 컨트롤 파일을 잃었을 때 NOMOUNT 상태에서 복원하는 이유가 모두 2-2의 단계 구분에서 나옵니다.

## 학습 흐름

```mermaid
flowchart TD
  l1["01 설치와 DB 생성<br/>OUI · DBCA · OFA"] --> l2["02 STARTUP · SHUTDOWN<br/>단계별로 읽는 파일"]
  l2 --> l3["03 초기화 파라미터<br/>SPFILE · PFILE · SCOPE"]
  l3 --> l4["04 경고 로그와 ADR<br/>alert log · adrci"]
  l4 --> l5["05 리스너와 접속<br/>listener.ora · tnsnames.ora"]
  l5 --> next["Part 3 저장 구조 관리"]
```

01은 실습 DB가 이미 만들어져 있으므로 개념과 절차를 읽는 레슨입니다. 02는 이 파트의 중심이며 실습 DB를 여러 번 내렸다 올립니다. 03 · 04는 02에서 본 시작 과정이 어떤 설정 파일을 읽고 어떤 로그를 남기는지 파고듭니다. 05는 바깥에서 DB에 들어오는 길(리스너)을 다룹니다.

## 레슨 목록

<PartLessons dir="part2-instance" />

## 이 파트를 마치면 할 수 있는 것

- 19c 기준으로 설치 사전 준비(OS 사용자 · 그룹, 커널 값), OFA 디렉터리 구조, OUI와 DBCA의 역할을 설명할 수 있습니다.
- `STARTUP NOMOUNT` · `ALTER DATABASE MOUNT` · `ALTER DATABASE OPEN`으로 단계별로 올리고, 단계마다 읽는 파일과 조회할 수 있는 뷰를 말할 수 있습니다.
- `SHUTDOWN` NORMAL · TRANSACTIONAL · IMMEDIATE · ABORT의 차이를 표로 설명하고, ABORT 뒤에 인스턴스 복구가 일어나는 이유를 말할 수 있습니다.
- 인스턴스가 파라미터 파일을 찾는 순서(`spfileSID.ora` → `spfile.ora` → `initSID.ora`)를 말하고, `SCOPE=MEMORY` · `SPFILE` · `BOTH`와 동적 · 정적 파라미터를 구분해 안전하게 바꿀 수 있습니다.
- `V$DIAG_INFO`로 ADR 위치를 찾고, 경고 로그와 `adrci`에서 오류와 인시던트를 찾을 수 있습니다.
- 리스너의 정적 등록과 동적 등록을 구분하고, `lsnrctl status` · `services`, `tnsping`, `ALTER SYSTEM REGISTER`로 접속 오류를 진단할 수 있습니다.

## 시작하기 전에

- [Part 1](../part1-architecture/)을 마쳐서 인스턴스 · SGA · 백그라운드 프로세스 · CDB/PDB를 설명할 수 있어야 합니다.
- 이 파트의 실습은 **실습 DB를 여러 번 종료합니다.** 다른 작업(예: 다른 창에서 돌리는 쿼리)이 있다면 먼저 끝냅니다.
- 컨테이너 안에서 실습합니다(`docker exec -it oaw-db bash`). 리눅스의 `cat`, `tail`, `grep`을 조금 씁니다.
- 이 파트의 실습에서 `STARTUP RESTRICT` 뒤 `FREEPDB1`이 열리지 않는 일이 실제로 있었습니다. 02 레슨에 원인 추정과 해결 방법(`ALTER PLUGGABLE DATABASE FREEPDB1 OPEN`, `SAVE STATE`)을 적어 두었습니다.

## 막힐 때 팁

- **`ORA-01034: ... not available`이 나와요.** 인스턴스가 꺼져 있습니다. `sqlplus / as sysdba`로 접속해 `startup` 합니다(02 레슨).
- **`ORA-01081: cannot start already-running ORACLE`이 나와요.** 이미 떠 있는 인스턴스에 다시 `startup`을 친 것입니다. 상태는 `select status from v$instance;`로 봅니다.
- **`ORA-01109: database not open`이 나와요.** CDB는 열렸지만 접속하려는 PDB가 닫혀 있습니다. `show pdbs`로 확인하고 `alter pluggable database ... open`.
- **파라미터를 바꿨더니 DB가 안 떠요.** 바꾸기 전에 만들어 둔 PFILE 사본으로 `startup pfile=...` 한 뒤 SPFILE을 다시 만듭니다(03 레슨).
- **`ORA-12514`가 나와요.** 리스너는 살아 있는데 서비스를 모릅니다. DB가 떠 있는지 보고, 떠 있다면 `alter system register;`(05 레슨).

## 다음 단계

[설치와 데이터베이스 생성: OUI · DBCA 개요](./01-install-dbca)부터 시작합니다.
