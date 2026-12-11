-- 13차: 예매처별 마지막 수집 시각(사이트 "멜론 수집 지연" 표시용). vendors는 anon 조회·admin 쓰기 RLS와 GRANT가 테이블 단위로 이미 있어 추가 설정 없음.
alter table vendors add column if not exists last_collected_at timestamptz;
