// 화면 상태, 상단 바, 임박한 일정. 리스트/상세는 다음 단계에서 붙인다.
(() => {
  const $ = (s) => document.querySelector(s);
  const now = new Date();
  const todayKey = Data.dateKey(now);
  const state = {
    year: +todayKey.slice(0, 4), month: +todayKey.slice(5, 7),
    view: window.innerWidth < 768 ? "list" : "calendar",
    q: "", kinds: new Set(Data.KIND_ORDER), vendors: null, pinnedOnly: false, favOnly: false, showHidden: false, // 2026-12-14: 두 필터 모두 기본 꺼짐(저장값 없음 — 상태는 메모리뿐)
    data: null, selectedDay: todayKey, // 모바일 점 캘린더에서 고른 날짜(기본 오늘)
  };
  const compact = () => window.matchMedia("(max-width: 767px)").matches;

  // ---- 필터 ----
  const PINNED_MIN = 1000; // "찜·조회 N 이상" 필터 기준: NOL 찜 수 또는 멜론 공지 조회수 중 하나라도 이 값 이상
  function filtered() {
    const q = state.q.trim().toLowerCase();
    return state.data.items.filter((it) =>
      state.kinds.has(it.kind) && vendorOn(it) && (!q || it.title.toLowerCase().includes(q))
      && (!state.pinnedOnly || (it.pinned ?? 0) >= PINNED_MIN || (it.views ?? 0) >= PINNED_MIN) && (!state.favOnly || it.fav));
  }

  // 예매처 버튼(켜고 끄기). 예매처가 없는 항목은 항상 보인다. 취소표 지점은 예매처가 여럿이면 하나라도 켜져 있으면 보인다
  const vendorOn = (it) => { const vs = it.vendorIds || (it.vendorId ? [it.vendorId] : []); return !vs.length || !state.vendors || vs.some((v) => state.vendors.has(v)); };
  function renderKindFilters() {
    const box = $("#kind-filters");
    box.replaceChildren(...Data.KIND_ORDER.map((k) => {
      const b = document.createElement("button");
      b.className = `chip-toggle kind-${k} on`; b.textContent = Data.KIND_LABEL[k]; b.dataset.kind = k;
      b.onclick = () => { state.kinds.has(k) ? state.kinds.delete(k) : state.kinds.add(k); b.classList.toggle("on"); render(); };
      return b;
    }));
    // 예매처: 색 버튼(NOL 파랑·멜론 초록·티링 빨강), 비활성 예매처(YES24)는 "준비 중" 회색 비활성
    const vbox = $("#vendor-filters"); vbox.replaceChildren();
    if (!state.vendors) state.vendors = new Set(state.data.vendors.filter((v) => v.active).map((v) => v.id));
    for (const v of state.data.vendors) {
      const b = document.createElement("button"); b.type = "button";
      const short = Data.VENDOR_SHORT[v.id] || v.name;
      b.className = `chip-toggle vendor-toggle v-${v.id}` + (v.active && state.vendors.has(v.id) ? " on" : "");
      b.textContent = v.active ? short : `${short} 준비 중`; b.title = v.name; b.disabled = !v.active;
      b.setAttribute("aria-pressed", String(v.active && state.vendors.has(v.id)));
      b.onclick = () => { state.vendors.has(v.id) ? state.vendors.delete(v.id) : state.vendors.add(v.id); const on = state.vendors.has(v.id); b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); render(); };
      vbox.appendChild(b);
    }
    const pin = $("#pinned-filter");
    pin.textContent = `찜·조회 ${PINNED_MIN.toLocaleString()} 이상`;
    pin.title = `NOL 찜 ${PINNED_MIN.toLocaleString()}명 이상 또는 멜론 공지 조회 ${PINNED_MIN.toLocaleString()}회 이상`;
    pin.classList.toggle("on", state.pinnedOnly);
    pin.onclick = () => { state.pinnedOnly = !state.pinnedOnly; pin.classList.toggle("on", state.pinnedOnly); render(); };
    const fav = $("#fav-filter");
    fav.classList.toggle("on", state.favOnly);
    fav.onclick = () => { state.favOnly = !state.favOnly; fav.classList.toggle("on", state.favOnly); render(); };
    const hid = $("#hidden-filter"); // admin만 보임: 숨긴 공연을 "(숨김)" 표시로 포함
    hid.onclick = () => { state.showHidden = !state.showHidden; hid.classList.toggle("on", state.showHidden); state.data = Data.rebuild(state.data, { showHidden: state.showHidden }); render(); };
  }

  // ---- 관심 공연 토글(admin만, RLS가 tk_is_admin()으로 막는다) ----
  async function toggleFavorite(show) {
    const next = !show.is_favorite;
    const { error } = await Data.client().from("shows").update({ is_favorite: next }).eq("id", show.id);
    if (error) { alert("저장 실패: " + error.message); return; }
    show.is_favorite = next;
    state.data = Data.rebuild(state.data);
    render();
  }

  // ---- admin 로그인 UI(하단 작은 링크) ----
  function bindLogin() {
    const box = $("#login-box"), msg = $("#login-msg");
    $("#login-link").onclick = (e) => { e.preventDefault(); box.classList.toggle("hidden"); refreshLogin(); };
    const email = () => $("#login-email").value.trim();
    $("#login-pw-btn").onclick = async () => { msg.textContent = "…"; const err = await Auth.signIn(email(), $("#login-pw").value); msg.textContent = err ? "실패: " + err : ""; };
    $("#login-otp-btn").onclick = async () => { msg.textContent = "…"; const err = await Auth.signInOtp(email()); msg.textContent = err ? "실패: " + err : "메일의 링크를 열면 로그인됩니다."; };
    $("#logout-btn").onclick = async () => { await Auth.signOut(); msg.textContent = ""; };
    Auth.onChange(() => { refreshLogin(); if (state.data) render(); });
  }
  function refreshLogin() {
    const u = Auth.user();
    $("#login-form").classList.toggle("hidden", !!u);
    $("#login-state").classList.toggle("hidden", !u);
    $("#login-who").textContent = u ? `${u.email}${Auth.isAdmin() ? " (admin)" : " (admin 아님: 관심 표시 불가)"}` : "";
    $("#admin-link").classList.toggle("hidden", !Auth.isAdmin());
    $("#hidden-filter").classList.toggle("hidden", !Auth.isAdmin());
    $("#login-link").textContent = u ? (Auth.isAdmin() ? "admin" : "로그인됨") : "관리자";
  }

  // 지난 일정 판정: 시각이 지났으면 과거. 시간 미정(날짜만)은 그 날이 지나야 과거
  const isPast = (it) => it.dateOnly ? it.dateKey < todayKey : it.at < now;

  // ---- 임박한 일정: 공연 단위로 묶어 가장 가까운 일정 1개 + "외 N건" (D-day순, 지난 일정 제외) ----
  // 처음 3개만, "더보기 (N개)"로 전부 펼치고 "접기"로 되돌림. PC·모바일 같음. 펼친 상태는 저장하지 않는다(새로 열면 3개)
  const UPCOMING_FOLD = 3;
  let upcomingOpen = false;
  function renderUpcoming(items) {
    const byShow = new Map();
    for (const it of items) {
      if (isPast(it)) continue;
      if (!byShow.has(it.showId)) byShow.set(it.showId, { first: it, rest: 0 });
      else byShow.get(it.showId).rest++; // items는 시각순이므로 첫 항목이 가장 가깝다
    }
    const all = [...byShow.values()].sort((a, b) => a.first.at - b.first.at);
    const list = upcomingOpen ? all : all.slice(0, UPCOMING_FOLD);
    const ol = $("#upcoming-list");
    ol.replaceChildren(...list.map(({ first: it, rest }) => {
      const li = document.createElement("li");
      const days = Math.round((new Date(it.dateKey) - new Date(todayKey)) / 864e5);
      li.innerHTML = `<span class="dday ${days <= 1 ? "soon" : ""}"></span><div><div class="u-title"></div><div class="u-sub"><span class="when"></span><span class="rest muted"></span></div></div>`;
      li.querySelector(".dday").textContent = days === 0 ? "D-day" : `D-${days}`;
      li.querySelector(".u-title").textContent = it.title;
      li.querySelector(".u-sub").prepend(Data.tags(it)); // 예매처 뱃지 + 종류 뱃지
      li.querySelector(".when").textContent = `${it.dateKey.slice(5).replace("-", "/")}${it.time ? " " + it.time : ""}`;
      li.querySelector(".rest").textContent = rest ? ` 외 ${rest}건` : "";
      li.onclick = () => openShow(it.showId);
      return li;
    }));
    if (!list.length) ol.innerHTML = `<li class="muted">예정된 일정이 없습니다.</li>`;
    const more = $("#upcoming-more");
    more.classList.toggle("hidden", all.length <= UPCOMING_FOLD);
    more.textContent = upcomingOpen ? "접기" : `더보기 (${all.length - UPCOMING_FOLD}개)`;
    more.onclick = () => { upcomingOpen = !upcomingOpen; renderUpcoming(items); };
  }

  // 상세는 해시 라우팅(#/show/{id})이라 브라우저 뒤로 가기가 동작한다. #/admin은 관리 화면
  function openShow(showId) { location.hash = `#/show/${showId}`; }
  const detailId = () => (location.hash.match(/^#\/show\/([^/?]+)/) || [])[1] || null;
  const detailDate = () => (location.hash.match(/^#\/show\/[^?]+\?(?:.*&)?date=(\d{4}-\d{2}-\d{2})/) || [])[1] || null; // 회차 딥링크 #/show/<id>?date=YYYY-MM-DD
  const isAdminRoute = () => location.hash.startsWith("#/admin");
  async function reload() { state.data = await Data.load(); if (state.showHidden) state.data = Data.rebuild(state.data, { showHidden: true }); render(); }
  // admin 편집용 컨텍스트(쓰기는 RLS tk_is_admin이 막는다)
  const adminCtx = () => ({ db: Data.client(), reload, vendorName: state.data.vendorName, shows: state.data.shows, userId: Auth.user()?.id || null });

  // ---- 렌더 ----
  function render() {
    $("#month-title").textContent = `${state.year}년 ${state.month}월`;
    const items = filtered();
    const showId = detailId();
    const view = isAdminRoute() ? "admin" : showId ? "detail" : state.view;
    document.querySelectorAll("[data-view]").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
    $("#calendar").classList.toggle("hidden", view !== "calendar");
    $("#list").classList.toggle("hidden", view !== "list");
    $("#detail").classList.toggle("hidden", view !== "detail");
    $("#admin").classList.toggle("hidden", view !== "admin");
    document.querySelector(".upcoming").classList.toggle("hidden", view === "detail" || view === "admin");
    document.querySelector(".filters").classList.toggle("hidden", view === "detail" || view === "admin");
    $("#vendor-note").classList.toggle("hidden", view === "detail" || view === "admin");
    document.body.classList.toggle("view-detail", view === "detail"); // 상세는 카드·하단을 같은 폭(760px)으로 가운데 정렬
    document.querySelector(".month-nav").classList.toggle("hidden", view !== "calendar");
    $("#day-list").classList.toggle("hidden", view !== "calendar" || !compact());
    if (view === "calendar") Calendar.render($("#grid"), { year: state.year, month: state.month, items, todayKey, onOpenShow: openShow, compact: compact(), selectedDay: state.selectedDay, onSelectDay: (k) => { state.selectedDay = k; render(); }, dayListRoot: $("#day-list"), isPast });
    else if (view === "list") ListView.render($("#list"), { items, todayKey, isPast, onOpenShow: openShow });
    else if (view === "admin") {
      if (Auth.isAdmin()) AdminUI.renderPage($("#admin"), adminCtx());
      else $("#admin").innerHTML = `<button class="btn back" onclick="location.hash=''">‹ 뒤로</button><p class="muted">관리 화면은 admin 로그인 뒤에 보입니다(하단 "관리자").</p>`;
      window.scrollTo(0, 0);
    } else {
      const show = state.data.shows.find((s) => s.id === showId);
      // 상세는 필터와 무관하게 그 공연의 전체 일정을 보여준다
      DetailView.render($("#detail"), { show, items: state.data.items.filter((i) => i.showId === showId), vendorName: state.data.vendorName, isPast, isAdmin: Auth.isAdmin(), onToggleFavorite: toggleFavorite, admin: Auth.isAdmin() ? adminCtx() : null, focusDate: detailDate() });
      window.scrollTo(0, 0);
    }
    if (view !== "detail" && view !== "admin") renderUpcoming(items);
  }

  function moveMonth(delta) {
    const d = new Date(Date.UTC(state.year, state.month - 1 + delta, 1));
    state.year = d.getUTCFullYear(); state.month = d.getUTCMonth() + 1;
    // 모바일: 달을 옮기면 그 달의 오늘 또는 1일을 고른다
    state.selectedDay = state.selectedDay.startsWith(`${state.year}-${String(state.month).padStart(2, "0")}`) ? state.selectedDay : (todayKey.startsWith(`${state.year}-${String(state.month).padStart(2, "0")}`) ? todayKey : `${state.year}-${String(state.month).padStart(2, "0")}-01`);
    render();
  }
  // 고정 헤더 높이를 CSS 변수로(리스트 날짜 머리글·임박한 일정의 sticky 위치)
  function trackTopbar() {
    const bar = document.querySelector(".topbar");
    const set = () => document.documentElement.style.setProperty("--topbar-h", bar.offsetHeight + "px");
    new ResizeObserver(set).observe(bar); set();
  }

  // ---- 시작 ----
  async function main() {
    $("#prev-month").onclick = () => moveMonth(-1);
    $("#next-month").onclick = () => moveMonth(1);
    $("#today").onclick = () => { state.year = +todayKey.slice(0, 4); state.month = +todayKey.slice(5, 7); state.selectedDay = todayKey; render(); };
    trackTopbar();
    let wasCompact = compact();
    window.addEventListener("resize", () => { if (compact() !== wasCompact) { wasCompact = compact(); if (state.data) render(); } });
    $("#search").oninput = (e) => { state.q = e.target.value; render(); };
    document.querySelectorAll("[data-view]").forEach((b) => (b.onclick = () => { state.view = b.dataset.view; if (detailId() || isAdminRoute()) location.hash = ""; else render(); }));
    window.addEventListener("hashchange", () => { if (state.data) render(); });
    $("#status").textContent = "불러오는 중…";
    try {
      bindLogin();
      await Auth.init(Data.client());
      refreshLogin();
      Visits.run(Data.client(), Auth.isAdmin()); // 방문 수: 기다리지 않음, 실패하면 조용히 숨김
      state.data = await Data.load();
      const last = state.data.shows.map((s) => s.last_collected_at).filter(Boolean).sort().pop();
      $("#status").textContent = `공연 ${state.data.shows.length}개 · 일정 ${state.data.items.length}건` + (last ? ` · 마지막 수집 ${new Date(last).toLocaleString("ko-KR", { timeZone: Data.TZ })}` : "");
      // 멜론은 개인 PC에서 수집 → 마지막 수집 시각(vendors.last_collected_at), 3일 넘게 없으면 지연 표시
      const melon = (state.data.raw.vendors || []).find((v) => v.id === "melon");
      if (melon?.active) {
        const at = melon.last_collected_at ? new Date(melon.last_collected_at) : null;
        const late = !at || Date.now() - at.getTime() > 3 * 864e5;
        const el = document.createElement("span"); el.className = "melon-status" + (late ? " late" : "");
        el.textContent = late ? ` · 멜론 수집 지연${at ? ` (마지막 ${at.toLocaleString("ko-KR", { timeZone: Data.TZ, month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })})` : ""}` : ` · 멜론 수집 ${at.toLocaleString("ko-KR", { timeZone: Data.TZ, month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}`;
        $("#status").appendChild(el);
      }
      renderKindFilters();
      render();
    } catch (e) {
      $("#status").textContent = "오류: " + (e.message || e);
      console.error(e);
    }
  }
  main();
})();
