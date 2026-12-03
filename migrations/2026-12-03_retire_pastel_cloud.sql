-- =============================================================================
-- 2026-12-03  '솜사탕 구름 표면'(sf_pastel_cloud) 판매 종료
-- Supabase → SQL Editor 에 붙여넣고 Run. 여러 번 실행해도 안전하다.
--
-- 아이템을 지우지 않고 판매만 끈다(is_active = false).
--   · 이미 산 사람의 보유 개수(user_items)·적용한 행성(planet_surfaces)·코인·코인 기록은 그대로다.
--     (items 를 delete 하면 FK 의 on delete cascade 로 구매·적용 기록까지 지워지므로 쓰지 않는다.)
--   · 서버 구매 함수는 판매 중이 아닌 아이템을 팔지 않는다.
--   · 앱(웹)은 이 SQL 과 별개로 상점·행성 꾸미기 목록에서 이 표면을 숨긴다(frontend/src/lib/shop-catalog.ts).
-- =============================================================================

-- 실행 전 대상 확인
select id, name, is_active from public.items
where id = 'sf_pastel_cloud' or (slot = 'planet_surface' and effect->>'surface' = 'pastel_cloud');

update public.items set is_active = false
where id = 'sf_pastel_cloud' or (slot = 'planet_surface' and effect->>'surface' = 'pastel_cloud');
