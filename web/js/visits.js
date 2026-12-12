// 방문자 수: 같은 브라우저는 하루(KST) 1번만 센다. admin 로그인 상태는 세지 않는다.
// 숫자를 못 불러오면 하단 표시를 숨긴 채 둔다(15차 SQL 전에도 조용히 실패).
window.Visits = (() => {
  const KEY = "tk_visit_day";

  async function run(db, isAdmin) {
    const el = document.getElementById("visit-count");
    if (!el) return;
    const today = Data.dateKey(new Date());
    let counted = false;
    try { counted = localStorage.getItem(KEY) === today; } catch (_) { counted = false; }
    const fn = isAdmin || counted ? "tk_visit_stats" : "tk_visit_hit";
    try {
      const { data, error } = await db.rpc(fn);
      const row = Array.isArray(data) ? data[0] : data;
      if (error || !row) return;
      if (fn === "tk_visit_hit") { try { localStorage.setItem(KEY, today); } catch (_) {} }
      const n = (v) => Number(v || 0).toLocaleString("ko-KR");
      el.textContent = `오늘 ${n(row.today)} · 전체 ${n(row.total)}`;
      el.classList.remove("hidden");
    } catch (_) { /* 숨김 유지 */ }
  }
  return { run };
})();
