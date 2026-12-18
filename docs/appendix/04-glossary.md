---
title: 용어 사전
---

# 용어 사전

이 위키에 나오는 용어를 **한글 이름(가나다순)** 과 **영문 약어 · 이름(ABC순)** 으로 나눠 정리했습니다. 한글로 찾지 못하면 영문 쪽에서 찾아봅니다. 자세한 설명은 "레슨" 열의 링크에 있습니다.

## 한글 용어 (가나다순)

| 용어 | 영문 | 뜻 | 레슨 |
|---|---|---|---|
| 감사 | Auditing | 누가 언제 무엇을 했는지 기록하는 기능. 이 위키는 통합 감사(Unified Auditing)를 씀 | [4-5](../part4-security/05-auditing) |
| 객체 권한 | Object Privilege | 특정 객체(테이블 등)에 대한 권한(SELECT · UPDATE 등). `WITH GRANT OPTION`으로 받은 권한은 연쇄 회수됨 | [4-2](../part4-security/02-privileges) |
| 경고 로그 | Alert Log | 기동 · 종료 · 구조 변경 · 오류가 시간순으로 기록되는 파일 | [2-4](../part2-instance/04-alert-log-adr) |
| 공유 풀 | Shared Pool | SQL 실행 계획 · 딕셔너리 정보를 캐시하는 SGA 영역 | [1-2](../part1-architecture/02-sga-pga) |
| 공통 사용자 | Common User | CDB 루트에서 만들어 모든 컨테이너에 존재하는 사용자. 보통 `C##` 접두사(실습 이미지는 접두사 없음) | [1-5](../part1-architecture/05-multitenant) |
| 논리 백업 | Logical Backup | Data Pump처럼 객체 · 행 단위로 내보내는 백업. 물리 복구를 대신하지 못함 | [7-1](../part7-backup/01-backup-concepts) |
| 다중화 | Multiplexing | 컨트롤 파일 · 리두 로그를 여러 위치에 똑같이 두는 것 | [3-5](../part3-storage/05-controlfile-redo) |
| 대기 이벤트 | Wait Event | 세션이 CPU 밖에서 기다리는 이유(디스크 읽기 · 잠금 등) | [8-1](../part8-operation/01-sessions-waits) |
| 데드락 | Deadlock | 두 세션이 서로 상대의 잠금을 기다리는 상태. 오라클이 한쪽 문장을 롤백(ORA-00060) | [5-4](../part5-objects/04-locks) |
| 데이터 딕셔너리 | Data Dictionary | DB의 객체 · 사용자 · 권한 정보를 담은 내부 테이블과 뷰(`DBA_` 등) | [0-4](../part0-start/04-dictionary-views) |
| 데이터 파일 | Data File | 테이블스페이스의 데이터를 실제로 담는 OS 파일 | [3-1](../part3-storage/01-logical-physical) |
| 동적 성능 뷰 | Dynamic Performance View | 인스턴스의 메모리 · 상태를 보여 주는 `V$` 뷰 | [0-4](../part0-start/04-dictionary-views) |
| 롤 | Role | 권한의 묶음. 사용자에게 롤을 주면 묶인 권한을 한꺼번에 받음 | [4-3](../part4-security/03-roles) |
| 롤백 | Rollback | 커밋하지 않은 변경을 UNDO로 되돌리는 것 | [1-4](../part1-architecture/04-sql-commit-flow) |
| 리두 로그 | Redo Log | 모든 변경을 기록하는 로그. 복구 때 다시 적용(롤 포워드)함 | [3-5](../part3-storage/05-controlfile-redo) |
| 리스너 | Listener | 클라이언트 접속 요청을 받아 서버 프로세스에 연결해 주는 프로세스 | [2-5](../part2-instance/05-listener-tns) |
| 물리 백업 | Physical Backup | 데이터 파일 · 컨트롤 파일 등을 블록 단위로 복사하는 백업(RMAN) | [7-1](../part7-backup/01-backup-concepts) |
| 버퍼 캐시 | Database Buffer Cache | 데이터 블록을 메모리에 캐시하는 SGA 영역 | [1-2](../part1-architecture/02-sga-pga) |
| 보관 정책 | Retention Policy | RMAN이 백업을 얼마나 남길지 정한 규칙(REDUNDANCY · RECOVERY WINDOW) | [7-3](../part7-backup/03-retention-catalog) |
| 복구 | Recover | 복원한 파일에 리두 · 아카이브를 적용해 최신(또는 지정 시점)으로 맞추는 것 | [7-4](../part7-backup/04-complete-recovery) |
| 복원 | Restore | 백업에서 파일을 다시 가져다 놓는 것. 그다음 복구(Recover)가 필요 | [7-4](../part7-backup/04-complete-recovery) |
| 복원 지점 | Restore Point | 이름을 붙인 SCN. 보장 복원 지점은 플래시백 DB 로그를 지우지 않고 보존 | [7-6](../part7-backup/06-flashback) |
| 불완전 복구 | Incomplete Recovery | 지정 시점까지만 되살리는 복구(PITR). 열 때 RESETLOGS 필요 | [7-5](../part7-backup/05-pitr) |
| 비CDB | Non-CDB | 멀티테넌트가 아닌 예전 구조의 DB. 21c부터 지원 안 됨 | [1-5](../part1-architecture/05-multitenant) |
| 서버 프로세스 | Server Process | 사용자 세션의 SQL을 대신 실행하는 프로세스 | [1-3](../part1-architecture/03-processes) |
| 세그먼트 | Segment | 테이블 · 인덱스 하나가 차지하는 공간(익스텐트의 모음) | [3-1](../part3-storage/01-logical-physical) |
| 세션 | Session | 사용자가 DB에 접속해 끊을 때까지의 연결 단위 | [8-1](../part8-operation/01-sessions-waits) |
| 스냅샷 | Snapshot | AWR · Statspack이 일정 시점에 저장한 성능 통계 | [8-3](../part8-operation/03-awr-statspack) |
| 스케줄러 | Scheduler | DB 안에서 작업을 정해진 시각에 실행하는 기능(`DBMS_SCHEDULER`) | [8-5](../part8-operation/05-scheduler) |
| 시스템 권한 | System Privilege | DB 전체에 대한 작업 권한(CREATE TABLE 등). 연쇄 회수되지 않음 | [4-2](../part4-security/02-privileges) |
| 아카이브 로그 | Archived Redo Log | 가득 찬 온라인 리두 로그를 복사해 보관한 파일 | [3-6](../part3-storage/06-archivelog) |
| 옵티마이저 | Optimizer | SQL의 실행 계획을 정하는 구성 요소. 통계 정보를 근거로 씀 | [8-2](../part8-operation/02-statistics) |
| 완전 복구 | Complete Recovery | 마지막 커밋까지 모두 되살리는 복구 | [7-4](../part7-backup/04-complete-recovery) |
| 익스텐트 | Extent | 연속된 블록의 묶음. 세그먼트가 공간을 받는 단위 | [3-1](../part3-storage/01-logical-physical) |
| 인스턴스 | Instance | SGA와 백그라운드 프로세스. 데이터베이스(파일)를 열어 씀 | [1-1](../part1-architecture/01-instance-database) |
| 인스턴스 복구 | Instance Recovery | 비정상 종료 뒤 기동할 때 SMON이 자동으로 하는 복구 | [1-3](../part1-architecture/03-processes) |
| 인카네이션 | Incarnation | RESETLOGS로 열 때마다 새로 시작되는 DB의 "생애" 번호 | [7-7](../part7-backup/07-control-redo-loss) |
| 읽기 일관성 | Read Consistency | 조회가 시작된 시점의 데이터를 보여 주는 성질. UNDO로 구현 | [5-5](../part5-objects/05-read-consistency) |
| 잠금 | Lock | 같은 데이터를 동시에 바꾸지 못하게 막는 장치 | [5-4](../part5-objects/04-locks) |
| 제약 조건 | Constraint | 데이터 규칙(기본 키 · 외래 키 · 고유 · CHECK · NOT NULL) | [5-1](../part5-objects/01-table-constraint-index) |
| 체크포인트 | Checkpoint | 메모리의 변경 블록을 데이터 파일에 쓰고 그 위치를 기록하는 사건 | [1-3](../part1-architecture/03-processes) |
| 초기화 파라미터 | Initialization Parameter | 인스턴스 동작을 정하는 설정값. SPFILE · PFILE에 저장 | [2-3](../part2-instance/03-parameters) |
| 커밋 | Commit | 트랜잭션의 변경을 확정하는 것. 리두가 디스크에 쓰이면 완료 | [1-4](../part1-architecture/04-sql-commit-flow) |
| 컨트롤 파일 | Control File | DB의 구조(파일 위치 · SCN · 백업 기록)를 담은 작은 이진 파일 | [3-5](../part3-storage/05-controlfile-redo) |
| 테이블스페이스 | Tablespace | 세그먼트를 담는 논리적 저장 단위. 하나 이상의 데이터 파일로 구성 | [3-2](../part3-storage/02-tablespace) |
| 통계 정보 | Optimizer Statistics | 행 수 · 블록 수 · 열 값 분포 등 옵티마이저가 쓰는 정보 | [8-2](../part8-operation/02-statistics) |
| 트랜잭션 | Transaction | 커밋 · 롤백으로 함께 확정 · 취소되는 작업 단위 | [1-4](../part1-architecture/04-sql-commit-flow) |
| 파티션 | Partition | 큰 테이블을 값 범위 등으로 나눠 저장하는 것 | [5-3](../part5-objects/03-partition) |
| 패치 | Patch | 버그 · 보안 수정. 19c는 분기별 RU로 제공 | [8-6](../part8-operation/06-patch-upgrade) |
| 프로파일 | Profile | 암호 정책 · 자원 한도를 묶은 설정 | [4-4](../part4-security/04-profiles-password) |
| 플래시백 | Flashback | UNDO · 휴지통 · 플래시백 로그로 과거 상태를 보거나 되돌리는 기능 모음 | [7-6](../part7-backup/06-flashback) |
| 할당량 | Quota | 사용자가 테이블스페이스에 쓸 수 있는 공간 한도 | [4-1](../part4-security/01-users) |
| 휴지통 | Recycle Bin | PURGE 없이 DROP한 테이블이 잠시 남는 곳 | [7-6](../part7-backup/06-flashback) |

## 영문 약어 · 용어 (ABC순)

| 용어 | 풀이 | 뜻 | 레슨 |
|---|---|---|---|
| ADDM | Automatic Database Diagnostic Monitor | AWR 스냅샷을 분석해 문제와 권고를 내는 기능(라이선스 필요) | [8-3](../part8-operation/03-awr-statspack) |
| ADR | Automatic Diagnostic Repository | 경고 로그 · 트레이스 · 사고 기록을 모은 진단 저장소. 도구는 `adrci` | [2-4](../part2-instance/04-alert-log-adr) |
| ARCHIVELOG | – | 리두 로그를 아카이브하는 모드. 온라인 백업 · 시점 복구의 전제 | [3-6](../part3-storage/06-archivelog) |
| ARCn | Archiver Process | 온라인 리두 로그를 아카이브 로그로 복사하는 프로세스 | [3-6](../part3-storage/06-archivelog) |
| ASH | Active Session History | 활성 세션을 1초마다 표본으로 남기는 기능(라이선스 필요) | [8-3](../part8-operation/03-awr-statspack) |
| ASM | Automatic Storage Management | 오라클 전용 디스크 관리 기능(이 위키에서는 소개만) | [9-5](../part9-completion/05-next-steps) |
| ASMM | Automatic Shared Memory Management | `SGA_TARGET` 안에서 SGA 구성 요소 크기를 자동 조정 | [8-4](../part8-operation/04-memory-tuning) |
| AutoUpgrade | – | 업그레이드 사전 점검 · 실행을 자동화하는 오라클 도구 | [8-6](../part8-operation/06-patch-upgrade) |
| AWR | Automatic Workload Repository | 성능 통계를 주기적으로 저장하는 저장소(EE + Diagnostics Pack) | [8-3](../part8-operation/03-awr-statspack) |
| BIGFILE | – | 데이터 파일 하나로 이루어진 테이블스페이스. 26ai의 기본 형식 | [3-2](../part3-storage/02-tablespace) |
| CDB | Container Database | PDB들을 담는 멀티테넌트 DB. 루트(`CDB$ROOT`)와 시드(`PDB$SEED`)를 가짐 | [1-5](../part1-architecture/05-multitenant) |
| CKPT | Checkpoint Process | 체크포인트 정보를 컨트롤 파일 · 데이터 파일 헤더에 기록 | [1-3](../part1-architecture/03-processes) |
| Data Pump | – | `expdp` · `impdp`로 논리 내보내기 · 들여오기를 하는 도구 | [6-1](../part6-movement/01-expdp) |
| datapatch | – | 패치의 SQL 부분을 DB 딕셔너리에 적용하는 도구 | [8-6](../part8-operation/06-patch-upgrade) |
| DB 링크 | Database Link | 다른 DB의 객체를 SQL로 조회하게 해 주는 객체 | [6-4](../part6-movement/04-dblink) |
| DBA | Database Administrator | DB를 설치 · 운영 · 백업 · 복구 · 보안 관리하는 역할 | [0-1](../part0-start/01-what-is-dba) |
| DBCA | Database Configuration Assistant | DB를 만들고 구성하는 도구 | [2-1](../part2-instance/01-install-dbca) |
| DBWn | Database Writer | 버퍼 캐시의 변경 블록을 데이터 파일에 쓰는 프로세스 | [1-3](../part1-architecture/03-processes) |
| DDL · DML | Data Definition · Manipulation Language | 구조 정의(CREATE · ALTER · DROP · TRUNCATE) · 데이터 변경(INSERT · UPDATE · DELETE) | [1-4](../part1-architecture/04-sql-commit-flow) |
| Easy Connect | – | `//호스트:포트/서비스` 형식으로 `tnsnames.ora` 없이 접속하는 방법 | [2-5](../part2-instance/05-listener-tns) |
| EE · SE2 | Enterprise Edition · Standard Edition 2 | 오라클 상용 에디션. 옵션 · 팩은 EE 기준인 경우가 많음 | [8-3](../part8-operation/03-awr-statspack) |
| FRA | Fast Recovery Area | 아카이브 로그 · 백업 · 플래시백 로그를 두는 영역 | [3-6](../part3-storage/06-archivelog) |
| HWM | High Water Mark | 세그먼트에서 한 번이라도 쓰인 가장 높은 블록 위치 | [5-2](../part5-objects/02-hwm-shrink) |
| LGWR | Log Writer | 리두 로그 버퍼를 온라인 리두 로그 파일에 쓰는 프로세스 | [1-3](../part1-architecture/03-processes) |
| MMON | Manageability Monitor | AWR 스냅샷 · 서버 경고 등을 처리하는 프로세스 | [8-3](../part8-operation/03-awr-statspack) |
| MOS | My Oracle Support | 오라클 지원 포털. 패치 · 지원 문서(유료 지원 계약 필요) | [8-6](../part8-operation/06-patch-upgrade) |
| MOUNT · NOMOUNT · OPEN | – | 인스턴스 기동 단계 | [2-2](../part2-instance/02-startup-shutdown) |
| OPatch | – | Oracle Home에 바이너리 패치를 적용 · 조회하는 도구 | [8-6](../part8-operation/06-patch-upgrade) |
| PDB | Pluggable Database | CDB 안에 꽂히는 독립된 업무 DB | [1-5](../part1-architecture/05-multitenant) |
| PFILE · SPFILE | Parameter File · Server Parameter File | 초기화 파라미터 파일(텍스트 · 이진) | [2-3](../part2-instance/03-parameters) |
| PGA | Program Global Area | 서버 프로세스마다 따로 쓰는 메모리(정렬 · 해시) | [1-2](../part1-architecture/02-sga-pga) |
| PITR | Point-In-Time Recovery | 특정 시점으로 되돌리는 불완전 복구 | [7-5](../part7-backup/05-pitr) |
| PMON | Process Monitor | 실패한 사용자 프로세스를 정리하는 프로세스 | [1-3](../part1-architecture/03-processes) |
| RAC | Real Application Clusters | 여러 서버의 인스턴스가 한 DB를 함께 여는 구성(소개만) | [9-5](../part9-completion/05-next-steps) |
| RESETLOGS | – | 불완전 복구 · 백업 컨트롤 파일 복구 뒤 리두 순번을 새로 시작하며 여는 옵션 | [7-5](../part7-backup/05-pitr) |
| RMAN | Recovery Manager | 오라클의 물리 백업 · 복구 도구 | [7-2](../part7-backup/02-rman-backup) |
| ROWID | – | 행의 물리적 주소. 테이블 이동 시 바뀌어 인덱스가 UNUSABLE이 됨 | [5-1](../part5-objects/01-table-constraint-index) |
| RU | Release Update | 19c 등에 분기마다 나오는 묶음 패치 | [8-6](../part8-operation/06-patch-upgrade) |
| SCN | System Change Number | DB 변경의 순서를 나타내는 번호. 복구 · 플래시백의 기준 | [1-4](../part1-architecture/04-sql-commit-flow) |
| SGA | System Global Area | 인스턴스가 공유하는 메모리(버퍼 캐시 · 공유 풀 등) | [1-2](../part1-architecture/02-sga-pga) |
| SMALLFILE | – | 데이터 파일을 여러 개 가질 수 있는 테이블스페이스. 19c의 기본 형식 | [3-2](../part3-storage/02-tablespace) |
| SMON | System Monitor | 인스턴스 복구 · 임시 세그먼트 정리를 맡는 프로세스 | [1-3](../part1-architecture/03-processes) |
| SQL*Loader | – | 텍스트 파일을 테이블에 적재하는 도구(`sqlldr`) | [6-3](../part6-movement/03-sqlldr-external) |
| SQL*Plus | – | 오라클 기본 명령줄 SQL 도구 | [0-3](../part0-start/03-sqlplus) |
| Statspack | – | AWR 대신 쓸 수 있는 무료 성능 보고서 도구 | [8-3](../part8-operation/03-awr-statspack) |
| SYSAUX · SYSTEM | – | 딕셔너리(SYSTEM)와 부가 구성 요소 · AWR(SYSAUX)을 담는 테이블스페이스 | [3-1](../part3-storage/01-logical-physical) |
| SYSDBA | – | 기동 · 종료 · 복구까지 할 수 있는 최고 관리 권한 | [0-3](../part0-start/03-sqlplus) |
| TEMP | Temporary Tablespace | 정렬 · 해시가 PGA를 넘칠 때 쓰는 임시 공간 | [3-4](../part3-storage/04-undo-temp) |
| TNS | Transparent Network Substrate | 오라클 네트워크 계층. `tnsnames.ora`의 별칭으로 접속 정보 정의 | [2-5](../part2-instance/05-listener-tns) |
| UNDO | – | 변경 전 값. 롤백 · 읽기 일관성 · 플래시백에 쓰임 | [3-4](../part3-storage/04-undo-temp) |
