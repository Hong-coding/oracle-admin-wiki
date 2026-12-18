// 학습 커리큘럼 단일 정의 파일
// 사이드바·목차·파트 소개 표·진도 체크리스트가 모두 이 파일을 기준으로 만들어지므로, 문서를 추가·이동할 때는 여기만 고칩니다.

export interface Lesson {
  /** 파일 이름(확장자 제외). 예: '01-what-is-dba' */
  slug: string
  title: string
  /** 예상 학습 시간(분) */
  minutes: number
}

export interface Part {
  /** 폴더 이름. 예: 'part0-start' */
  dir: string
  no: number
  title: string
  /** 이 파트를 마치면 할 수 있게 되는 것 */
  goal: string
  level: '입문' | '초급' | '중급' | '고급' | '실전' | '마스터'
  lessons: Lesson[]
}

export const curriculum: Part[] = [
  {
    dir: 'part0-start',
    no: 0,
    title: '시작하기',
    goal: 'DBA가 하는 일을 설명하고, Docker로 실습 DB를 띄워 SQL*Plus로 접속하며, 데이터 딕셔너리와 동적 성능 뷰에서 필요한 정보를 찾는다.',
    level: '입문',
    lessons: [
      { slug: '01-what-is-dba', title: 'DBA가 하는 일과 과정 지도', minutes: 20 },
      { slug: '02-lab-setup', title: '실습 환경 만들기: Docker로 Oracle Database Free 띄우기', minutes: 40 },
      { slug: '03-sqlplus', title: 'SQL*Plus로 접속하기: SYS · SYSTEM · SYSDBA', minutes: 35 },
      { slug: '04-dictionary-views', title: '데이터 딕셔너리와 동적 성능 뷰', minutes: 35 },
    ],
  },
  {
    dir: 'part1-architecture',
    no: 1,
    title: '오라클 아키텍처',
    goal: '인스턴스와 데이터베이스를 구분하고, SGA · PGA · 백그라운드 프로세스의 역할과 COMMIT 한 번에 일어나는 일을 그림으로 설명하며, CDB와 PDB 사이를 오간다.',
    level: '초급',
    lessons: [
      { slug: '01-instance-database', title: '인스턴스와 데이터베이스', minutes: 30 },
      { slug: '02-sga-pga', title: '메모리 구조: SGA와 PGA', minutes: 40 },
      { slug: '03-processes', title: '프로세스 구조: 서버 프로세스와 백그라운드 프로세스', minutes: 40 },
      { slug: '04-sql-commit-flow', title: 'SELECT · UPDATE · COMMIT이 처리되는 과정', minutes: 45 },
      { slug: '05-multitenant', title: '멀티테넌트: CDB와 PDB', minutes: 40 },
    ],
  },
  {
    dir: 'part2-instance',
    no: 2,
    title: '인스턴스와 네트워크 관리',
    goal: '인스턴스를 단계별로 켜고 끄며, 초기화 파라미터를 안전하게 바꾸고, 경고 로그에서 오류를 찾으며, 리스너 접속 오류를 진단한다.',
    level: '초급',
    lessons: [
      { slug: '01-install-dbca', title: '설치와 데이터베이스 생성: OUI · DBCA 개요', minutes: 35 },
      { slug: '02-startup-shutdown', title: 'STARTUP과 SHUTDOWN 단계', minutes: 45 },
      { slug: '03-parameters', title: '초기화 파라미터: SPFILE과 PFILE', minutes: 40 },
      { slug: '04-alert-log-adr', title: '경고 로그와 ADR', minutes: 35 },
      { slug: '05-listener-tns', title: '리스너와 접속: listener.ora · tnsnames.ora', minutes: 45 },
    ],
  },
  {
    dir: 'part3-storage',
    no: 3,
    title: '저장 구조 관리',
    goal: '블록 · 익스텐트 · 세그먼트 · 테이블스페이스의 관계를 설명하고, 테이블스페이스를 만들고 늘리며, UNDO · TEMP · 컨트롤 파일 · 리두 로그를 점검하고, 아카이브 로그 모드로 바꾼다.',
    level: '중급',
    lessons: [
      { slug: '01-logical-physical', title: '논리 구조와 물리 구조: 블록에서 테이블스페이스까지', minutes: 35 },
      { slug: '02-tablespace', title: '테이블스페이스 생성 · 확장 · 삭제', minutes: 50 },
      { slug: '03-space-monitoring', title: '공간 사용률 점검과 부족 대응', minutes: 40 },
      { slug: '04-undo-temp', title: 'UNDO와 TEMP 테이블스페이스', minutes: 45 },
      { slug: '05-controlfile-redo', title: '컨트롤 파일과 온라인 리두 로그 다중화', minutes: 50 },
      { slug: '06-archivelog', title: '아카이브 로그 모드와 FRA', minutes: 45 },
    ],
  },
  {
    dir: 'part4-security',
    no: 4,
    title: '사용자와 보안',
    goal: '사용자를 만들고 할당량을 주며, 시스템 권한 · 객체 권한 · 롤을 최소 권한 원칙으로 부여하고, 프로파일로 암호 정책을 적용하며, 통합 감사로 접근 기록을 남긴다.',
    level: '중급',
    lessons: [
      { slug: '01-users', title: '사용자 생성과 관리: 계정 · 할당량 · 잠금', minutes: 40 },
      { slug: '02-privileges', title: '시스템 권한과 객체 권한', minutes: 45 },
      { slug: '03-roles', title: '롤로 권한 묶기', minutes: 35 },
      { slug: '04-profiles-password', title: '프로파일과 암호 정책', minutes: 40 },
      { slug: '05-auditing', title: '감사: 누가 무엇을 했는지 남기기', minutes: 40 },
    ],
  },
  {
    dir: 'part5-objects',
    no: 5,
    title: '객체와 동시성 관리',
    goal: '제약 조건과 인덱스의 상태를 관리하고, 세그먼트의 빈 공간을 회수하며, 파티션의 쓰임을 설명하고, 잠금 대기와 데드락을 찾아 풀고, ORA-01555의 원인을 설명한다.',
    level: '중급',
    lessons: [
      { slug: '01-table-constraint-index', title: '테이블 · 제약 조건 · 인덱스 관리', minutes: 45 },
      { slug: '02-hwm-shrink', title: 'HWM과 세그먼트 공간 회수', minutes: 40 },
      { slug: '03-partition', title: '파티션 테이블 기초', minutes: 40 },
      { slug: '04-locks', title: '잠금 대기와 데드락 해결', minutes: 45 },
      { slug: '05-read-consistency', title: '읽기 일관성과 ORA-01555', minutes: 40 },
    ],
  },
  {
    dir: 'part6-movement',
    no: 6,
    title: '데이터 이동',
    goal: 'Data Pump로 스키마를 내보내고 다른 이름으로 들여오며, SQL*Loader와 외부 테이블로 파일을 적재하고, DB 링크로 다른 DB를 조회한다.',
    level: '중급',
    lessons: [
      { slug: '01-expdp', title: 'Data Pump로 내보내기: expdp', minutes: 45 },
      { slug: '02-impdp', title: 'Data Pump로 들여오기: impdp와 REMAP', minutes: 45 },
      { slug: '03-sqlldr-external', title: 'SQL*Loader와 외부 테이블', minutes: 45 },
      { slug: '04-dblink', title: '데이터베이스 링크', minutes: 35 },
    ],
  },
  {
    dir: 'part7-backup',
    no: 7,
    title: '백업과 복구',
    goal: '장애 종류에 맞는 복구 방법을 고르고, RMAN으로 백업 · 검증 · 보관 주기를 관리하며, 데이터 파일 손실을 완전 복구하고, 시점 복구와 플래시백으로 사용자 실수를 되돌린다.',
    level: '고급',
    lessons: [
      { slug: '01-backup-concepts', title: '백업 · 복구 개념: 장애 종류 · SCN · 체크포인트', minutes: 45 },
      { slug: '02-rman-backup', title: 'RMAN 백업 시작하기', minutes: 50 },
      { slug: '03-retention-catalog', title: '보관 정책 · 백업 검증 · 복구 카탈로그', minutes: 45 },
      { slug: '04-complete-recovery', title: '완전 복구: 데이터 파일을 잃었을 때', minutes: 50 },
      { slug: '05-pitr', title: '불완전 복구: 특정 시점으로 되돌리기', minutes: 50 },
      { slug: '06-flashback', title: '플래시백: 사용자 실수 되돌리기', minutes: 50 },
      { slug: '07-control-redo-loss', title: '컨트롤 파일 · 리두 로그를 잃었을 때', minutes: 45 },
    ],
  },
  {
    dir: 'part8-operation',
    no: 8,
    title: '모니터링과 운영',
    goal: '세션과 대기 이벤트로 느린 원인을 좁히고, 통계 정보와 메모리를 관리하며, AWR · ASH · Statspack의 차이와 라이선스 주의점을 알고, 스케줄러 작업과 패치 절차를 운영한다.',
    level: '고급',
    lessons: [
      { slug: '01-sessions-waits', title: '세션과 대기 이벤트로 원인 좁히기', minutes: 45 },
      { slug: '02-statistics', title: '옵티마이저 통계 정보 관리', minutes: 40 },
      { slug: '03-awr-statspack', title: 'AWR · ASH · ADDM과 Statspack', minutes: 40 },
      { slug: '04-memory-tuning', title: '메모리 크기 점검과 조정', minutes: 40 },
      { slug: '05-scheduler', title: 'DBMS_SCHEDULER로 작업 자동화', minutes: 40 },
      { slug: '06-patch-upgrade', title: '패치와 업그레이드', minutes: 35 },
    ],
  },
  {
    dir: 'part9-completion',
    no: 9,
    title: '실전과 수료 점검',
    goal: '매일 할 점검을 스크립트로 실행하고, 장애를 현상 → 원인 → 확인 → 조치 → 재발 방지 순서로 풀며, 종합 실습과 모의시험으로 과정 수료를 준비한다.',
    level: '마스터',
    lessons: [
      { slug: '01-daily-check', title: '일일 점검표와 점검 스크립트', minutes: 40 },
      { slug: '02-incident-cases', title: '장애 대응 사례집', minutes: 60 },
      { slug: '03-final-lab', title: '종합 실습: 신규 업무 DB 구성부터 복구까지', minutes: 90 },
      { slug: '04-mock-exam', title: '수료 점검 모의시험', minutes: 60 },
      { slug: '05-next-steps', title: '수료 직전 요약과 다음 단계', minutes: 25 },
    ],
  },
  {
    dir: 'appendix',
    no: 10,
    title: '부록',
    goal: '명령 · 뷰 · 오류 번호 · 용어를 빠르게 찾아보고, 참고 자료로 더 공부한다.',
    level: '입문',
    lessons: [
      { slug: '01-cheatsheet', title: 'DBA 명령 치트시트', minutes: 0 },
      { slug: '02-views', title: '자주 쓰는 뷰 모음', minutes: 0 },
      { slug: '03-ora-errors', title: 'ORA 오류 번호 사전', minutes: 0 },
      { slug: '04-glossary', title: '용어 사전', minutes: 0 },
      { slug: '05-references', title: '참고 자료', minutes: 0 },
    ],
  },
]
