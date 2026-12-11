// 프론트 설정. publishable(anon) 키만 넣는다. service 키는 절대 넣지 않는다.
// Supabase 대시보드 → Project Settings → API 에서 복사.
window.APP_CONFIG = {
  SUPABASE_URL: "https://kkcusxudjipsfdxyejcq.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_6X9gxbqgE62fG7YvRCkK-w_t-WNznWa",
  // 로그인 메일 링크가 돌아올 주소. Site URL은 방명록이 쓰므로 바꾸지 않고, 호출마다 이 값을 redirectTo로 명시한다.
  SITE_URL: "https://cherrycoding0.github.io/ticket-open-calendar/",
};
