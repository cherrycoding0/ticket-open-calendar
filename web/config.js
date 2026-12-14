// 프론트 설정. publishable(anon) 키만 넣는다. service 키는 절대 넣지 않는다.
// Supabase 대시보드 → Project Settings → API 에서 복사.
window.APP_CONFIG = {
  SUPABASE_URL: "https://kkcusxudjipsfdxyejcq.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_6X9gxbqgE62fG7YvRCkK-w_t-WNznWa",
  // 사이트 주소(Cloudflare Pages, 2026-12-14). 로그인 메일 링크 redirectTo와 회차 딥링크·.ics 설명에 쓴다. Supabase Site URL은 방명록이 쓰므로 바꾸지 않는다.
  SITE_URL: "https://ticket-please.pages.dev/",
};
