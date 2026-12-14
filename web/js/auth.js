// admin 로그인 (Supabase Auth 이메일). 권한 판단은 DB의 tk_is_admin()에 맡긴다.
window.Auth = (() => {
  let db = null, session = null, admin = false;
  const listeners = [];

  async function checkAdmin() {
    admin = false;
    if (!session) return;
    const { data, error } = await db.rpc("tk_is_admin");
    admin = !error && data === true;
  }
  async function init(client) {
    db = client;
    const { data } = await db.auth.getSession();
    session = data.session;
    await checkAdmin();
    // 콜백 안에서 다른 Supabase 호출(rpc)을 await하면 auth 잠금과 맞물려 멈춘다(토큰 갱신 때 "불러오는 중…"에서 정지) → setTimeout으로 잠금 밖에서 실행
    db.auth.onAuthStateChange((_event, s) => { session = s; setTimeout(async () => { await checkAdmin(); listeners.forEach((f) => f()); }, 0); });
  }
  // 비밀번호 로그인. 실패하면 메시지를 돌려준다
  async function signIn(email, password) {
    const { error } = await db.auth.signInWithPassword({ email, password });
    return error ? error.message : null;
  }
  // 메일 링크 로그인(비밀번호 없을 때). Site URL(방명록용)은 건드리지 않고 redirectTo를 config.js SITE_URL(Cloudflare Pages 주소)로 명시한다.
  // Supabase는 redirectTo가 Redirect URLs 허용 목록에 있으면 그 주소로 돌려보낸다(없으면 Site URL로 떨어진다).
  const siteUrl = () => (window.APP_CONFIG || {}).SITE_URL || location.origin + location.pathname;
  async function signInOtp(email) {
    const { error } = await db.auth.signInWithOtp({ email, options: { emailRedirectTo: siteUrl(), shouldCreateUser: false } });
    return error ? error.message : null;
  }
  async function signOut() { await db.auth.signOut(); }

  return { init, signIn, signInOtp, signOut, isAdmin: () => admin, user: () => session?.user || null, onChange: (f) => listeners.push(f) };
})();
