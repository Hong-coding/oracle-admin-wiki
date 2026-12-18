---
title: 참고 자료
---

# 참고 자료

이 위키를 쓰며 기준으로 삼은 공식 자료와, 과정 이후 공부할 때 볼 곳입니다.

- 주소는 **최상위 페이지**만 적었습니다. 세부 문서의 주소는 자주 바뀌므로, 최상위 페이지에서 버전과 책 이름으로 찾아 들어갑니다.
- 이 위키는 실습 이미지 기준으로 썼습니다. 운영 환경의 판단(지원 기간 · 라이선스 · 패치)은 반드시 공식 문서와 계약, 담당 부서의 확인을 따릅니다.
- 링크는 2026-12-18에 정리했습니다. 이후 주소가 바뀌었을 수 있습니다.

## 오라클 공식 문서

| 자료 | 주소 | 이럴 때 봅니다 |
|---|---|---|
| Oracle Database 문서 첫 페이지 | https://docs.oracle.com/en/database/ | 모든 버전 · 제품 문서의 출발점 |
| Oracle Database 19c 문서 | https://docs.oracle.com/en/database/oracle/oracle-database/19/index.html | 19c 운영 환경의 관리자 가이드 · 참조 문서 |
| Oracle Database 23ai 문서 | https://docs.oracle.com/en/database/oracle/oracle-database/23/index.html | 23ai(26ai의 이전 이름) 기준 기능 설명 |
| 오류 도움말 | https://docs.oracle.com/error-help/db/ora-01950/ | 오류 메시지 끝의 `Help:` 링크와 같은 형식. 번호 부분을 바꿔 찾음 |

19c · 23ai 문서 첫 페이지에서 특히 자주 보는 책은 다음과 같습니다. 책 이름으로 찾아 들어갑니다.

| 책 이름 | 이 위키의 관련 파트 |
|---|---|
| Database Concepts | [Part 1 아키텍처](../part1-architecture/) |
| Database Administrator's Guide | [Part 2 인스턴스](../part2-instance/) · [Part 3 저장 구조](../part3-storage/) |
| Database Reference | [자주 쓰는 뷰 모음](./02-views) · 초기화 파라미터 |
| Database Security Guide | [Part 4 사용자와 보안](../part4-security/) |
| Database Utilities | [Part 6 데이터 이동](../part6-movement/)(Data Pump · SQL*Loader) |
| Database Backup and Recovery User's Guide | [Part 7 백업과 복구](../part7-backup/) |
| Database Performance Tuning Guide · SQL Tuning Guide | [Part 8 모니터링과 운영](../part8-operation/) · [다음 단계의 SQL 튜닝](../part9-completion/05-next-steps) |
| Database Licensing Information User Manual | [AWR · Statspack의 라이선스](../part8-operation/03-awr-statspack) |
| Database Error Messages | [ORA 오류 번호 사전](./03-ora-errors) |
| Database Upgrade Guide | [패치와 업그레이드](../part8-operation/06-patch-upgrade) |

## 실습 환경

| 자료 | 주소 | 이럴 때 봅니다 |
|---|---|---|
| Oracle Database Free 소개 | https://www.oracle.com/database/free/ | Free 에디션의 다운로드 · 제한 · FAQ |
| 실습 컨테이너 이미지(gvenzl/oracle-free) | https://github.com/gvenzl/oci-oracle-free | 이미지 태그 · 환경 변수 · 초기화 스크립트 동작 |
| Docker 문서 | https://docs.docker.com/ | `docker exec` · 볼륨 등 컨테이너 명령 |

실습 이미지는 오라클이 아닌 개인 개발자가 관리하는 공개 이미지입니다. 회사 환경에서 쓰기 전에 이미지 출처와 라이선스를 담당 부서와 확인합니다. 설치 과정은 [실습 환경 만들기](../part0-start/02-lab-setup)에 있습니다.

## 지원 · 자격 · 정책

| 자료 | 주소 | 이럴 때 봅니다 |
|---|---|---|
| My Oracle Support(MOS) | https://support.oracle.com/ | 패치 다운로드 · 지원 문서(유료 지원 계약 필요). 19c 지원 기간은 문서 742060.1 참고 |
| Oracle University | https://education.oracle.com/ | 자격 시험 번호 · 출제 범위 · 교육 과정 |
| Oracle Lifetime Support Policy | https://www.oracle.com/support/lifetime-support/ | 버전별 Premier · Extended Support 기간 |

19c의 지원 기간은 연장 발표가 있었던 것으로 알려져 있지만, 이 위키에 적은 날짜는 참고용입니다. 운영 계획은 MOS 문서와 Lifetime Support Policy의 최신 내용으로 확인합니다([패치와 업그레이드](../part8-operation/06-patch-upgrade)).

## 이 위키 안에서 함께 볼 곳

| 문서 | 내용 |
|---|---|
| [학습 로드맵](../guide/roadmap) | 과정 전체 흐름과 다루지 않는 범위 |
| [학습 체크리스트](../guide/checklist) | 레슨별 진도 확인 |
| [DBA 명령 치트시트](./01-cheatsheet) | 명령 형식 빠르게 찾기 |
| [장애 대응 사례집](../part9-completion/02-incident-cases) | 증상별 대응 절차 |
