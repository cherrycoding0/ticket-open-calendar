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
    db.auth.onAuthStateChange(async (_event, s) => { session = s; await checkAdmin(); listeners.forEach((f) => f()); });
  }
  // 비밀번호 로그인. 실패하면 메시지를 돌려준다
  async function signIn(email, password) {
    const { error } = await db.auth.signInWithPassword({ email, password });
    return error ? error.message : null;
  }
  // 메일 링크 로그인(비밀번호 없을 때). Supabase URL Configuration에 이 사이트 주소가 등록돼 있어야 돌아온다
  async function signInOtp(email) {
    const { error } = await db.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname, shouldCreateUser: false } });
    return error ? error.message : null;
  }
  async function signOut() { await db.auth.signOut(); }

  return { init, signIn, signInOtp, signOut, isAdmin: () => admin, user: () => session?.user || null, onChange: (f) => listeners.push(f) };
})();
