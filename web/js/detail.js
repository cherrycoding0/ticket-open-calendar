// 공연 상세: 회차, 일정(구글 캘린더 링크), 예매처 링크
window.DetailView = (() => {
  const WD = ["일", "월", "화", "수", "목", "금", "토"];
  const pad = (n) => String(n).padStart(2, "0");

  // 트위터 공유용 문구: 사이트 없이도 알아볼 수 있게. 사이트 주소·딥링크는 넣지 않는다(예매처 상품 링크만)
  const sd = (dateKey) => { const x = new Date(dateKey + "T00:00:00Z"); return `${x.getUTCMonth() + 1}/${x.getUTCDate()}(${WD[x.getUTCDay()]})`; };
  const shortLabel = (label) => String(label || "").replace(/\s*\(.*\)\s*$/, "").trim(); // "관람 10일 전 (이후 10%)" → "관람 10일 전"
  const RULE_DESC = {
    before_show_10d: "이날까지 취소 수수료 장당 4,000원, 다음날부터 10%",
    before_show_7d: "이날까지 취소 수수료 10%, 다음날부터 20%",
    before_show_3d: "이날까지 취소 수수료 20%, 다음날부터 30%",
    general_open_midnight: "이 시각까지 취소하면 예매수수료까지 환불",
    general_open_plus_7d: "예매 후 7일까지 취소 수수료 없음, 8일째부터 장당 4,000원",
    unpaid_next_day: "미입금 예매가 자동 취소되는 날(취소표가 풀리는 시점)",
  };
  // 일정 1건의 제목/설명. dateOf: show_date_id → 회차 항목(회차 날짜를 제목에 붙이기 위해)
  function describe(it, show, dateOf) {
    const title = String(show.title || "").replace(/^★ /, "");
    const d = it.showDateId && dateOf?.get(it.showDateId);
    const when = d ? ` ${sd(d.dateKey)}` : "";
    let text, desc;
    const fee = Data.feeLabel(it), feeP = fee ? ` (${fee})` : ""; // 수수료 괄호(규칙 값에서). 설명 문구는 그대로
    if (it.kind === "refund_point") { text = `[취소표] ${title}${when} · ${shortLabel(it.label)}${feeP}`; desc = RULE_DESC[it.ruleKey] || "취소 수수료가 바뀌는 날"; }
    else if (it.kind === "cancel_deadline") { text = `[취소 마감] ${title}${when}${feeP}`; desc = "이 시각이 지나면 취소·환불 불가"; }
    else if (it.kind === "show_date") { text = `[공연일] ${title} ${sd(it.dateKey)}${it.dateOnly ? "" : " " + it.time}`; desc = "공연 당일"; }
    else if (it.kind === "presale") { text = `[선예매${it.label ? "·" + it.label : ""}] ${title}`; desc = "선예매 오픈"; }
    else { text = `[일반예매] ${title}`; desc = "일반예매 오픈"; }
    return { text, desc };
  }

  // 구글 캘린더 "일정 만들기" 링크 (로그인 연동 없음). 시간 미정은 종일 일정. 사이트 주소는 넣지 않는다
  function gcalUrl(it, show, dateOf) {
    const { text, desc } = describe(it, show, dateOf);
    let dates;
    if (it.dateOnly) {
      const d = it.dateKey.replace(/-/g, "");
      const next = new Date(it.dateKey + "T00:00:00Z"); next.setUTCDate(next.getUTCDate() + 1);
      dates = `${d}/${next.toISOString().slice(0, 10).replace(/-/g, "")}`;
    } else {
      const z = (d) => d.toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
      const hours = it.kind === "show_date" ? 3 : 1;
      dates = `${z(it.at)}/${z(new Date(it.at.getTime() + hours * 3600e3))}`;
    }
    const link = show.show_links[0]?.product_url || "";
    const p = new URLSearchParams({ action: "TEMPLATE", text, dates, ctz: "Asia/Seoul", details: [desc, it.vendorName ? `${it.vendorName} 기준` : "", link].filter(Boolean).join("\n") });
    if (show.venue) p.set("location", show.venue);
    return "https://calendar.google.com/calendar/render?" + p.toString();
  }

  const fmtDay = (dateKey) => { const d = new Date(dateKey + "T00:00:00Z"); return `${d.getUTCFullYear()}.${pad(d.getUTCMonth() + 1)}.${pad(d.getUTCDate())} (${WD[d.getUTCDay()]})`; };

  // 회차 딥링크 주소(트위터 공유용): SITE_URL + #/show/<id>?date=YYYY-MM-DD
  const siteBase = () => (window.APP_CONFIG || {}).SITE_URL || location.origin + location.pathname;
  const deepLink = (show, dateKey) => `${siteBase()}#/show/${show.id}${dateKey ? `?date=${dateKey}` : ""}`;
  async function copyText(text, btn) {
    try { await navigator.clipboard.writeText(text); } catch { window.prompt("아래 주소를 복사하세요", text); return; }
    const old = btn.textContent; btn.textContent = "복사됨 ✓"; setTimeout(() => (btn.textContent = old), 1500);
  }

  // 수수료 괄호를 칩 옆에 두면 줄이 늘어나는(넘치는) 줄만 괄호를 날짜 아래 작은 줄로 내린다
  function fitFees(root) {
    const top = (e) => e.getBoundingClientRect().top;
    for (const li of root.querySelectorAll(".row.has-fee")) {
      li.classList.remove("fee-down");
      const fee = li.querySelector(".fee-in"), main = li.querySelector(".row-main");
      if (!fee.offsetParent) continue; // 접힌 상자 안: 펼칠 때 다시 잰다
      const ref = li.querySelector(".cc-dt") || li.querySelector(".kind-tag") || li.querySelector(".tags");
      // 칩(또는 날짜)과 괄호가 한 줄에 못 들어가거나, 칩 옆 날짜가 다음 줄로 밀리거나 칸을 넘치면 내린다
      const wrapped = top(fee) > top(ref) + 4 || fee.getClientRects().length > 1 || (!li.querySelector(".cc-dt") && top(main) > top(ref) + 4);
      // 괄호 때문에 구글 캘린더 링크가 다음 줄로 밀리는 경우도(내리면 한 줄에 들어갈 때)
      const g = li.querySelector(".gcal"), gDown = (r) => g && top(g) > top(r) + 4;
      const linkIn = gDown(ref); li.classList.add("fee-down"); const linkOut = gDown(ref); li.classList.remove("fee-down");
      if (wrapped || main.scrollWidth > main.clientWidth + 1 || (linkIn && !linkOut)) li.classList.add("fee-down");
    }
  }

  function render(root, { show, items, vendorName, isPast, isAdmin, onToggleFavorite, admin, focusDate }) {
    if (!show) { root.innerHTML = `<p class="muted">공연을 찾을 수 없습니다.</p>`; return; }
    let refunds = items.filter((i) => i.kind === "refund_point");
    items = items.filter((i) => i.kind !== "refund_point");
    // 회차 딥링크(?date=): 그 날 회차·그 회차의 취소 마감·취소표 지점만. 회차와 무관한 것(예매 오픈 일정, 오픈 기준 지점)은 그대로 둔다
    const allDates = items.filter((i) => i.kind === "show_date").sort((a, b) => a.at - b.at);
    const focusDates = focusDate ? allDates.filter((d) => d.dateKey === focusDate) : [];
    const focusIds = new Set(focusDates.map((d) => d.showDateId));
    const focusOn = focusIds.size > 0;
    if (focusOn) {
      items = items.filter((i) => !i.showDateId || focusIds.has(i.showDateId));
      refunds = refunds.filter((i) => !i.showDateId || focusIds.has(i.showDateId) || !allDates.some((d) => d.showDateId === i.showDateId));
    }
    const genre = show.genre === "fanmeeting" ? "팬미팅" : "콘서트";
    const links = show.show_links || [];
    // 회차별 취소 마감: 예매처마다 따로 (같은 회차에 NOL·티켓링크 둘 다 있을 수 있음)
    const cancelByDate = new Map();
    for (const i of items.filter((i) => i.kind === "cancel_deadline" && i.showDateId)) cancelByDate.set(i.showDateId, [...(cancelByDate.get(i.showDateId) || []), i]);
    const dates = items.filter((i) => i.kind === "show_date").sort((a, b) => a.at - b.at);
    const dateOf = new Map(allDates.map((d) => [d.showDateId, d]));
    const firstLink = links[0]?.product_url;
    // 예매처가 여러 곳일 때만 줄마다 예매처 이름을 작게 붙인다
    const multiVendor = new Set(links.map((l) => l.vendor_id)).size > 1;
    const vTag = (name) => (multiVendor && name ? `<span class="v-name"></span>` : "");
    const setV = (li, name) => { const v = li.querySelector(".v-name"); if (v) v.textContent = "· " + name; };
    // 지난 줄: 흐리게 + "종료", 체크박스·구글 캘린더 비활성(.ics 묶음에서도 빠짐)
    const END = `<span class="end-tag">종료</span>`;
    // 수수료 괄호: 칩(또는 날짜) 옆 .fee-in, 넘치면 날짜 아래 작은 줄 .fee-sub (fitFees가 고름)
    const feeIn = (it) => (Data.feeLabel(it) ? `<span class="fee-in"></span>` : "");
    const feeSub = (it) => (Data.feeLabel(it) ? `<span class="fee-sub"></span>` : "");
    const setFee = (li, it) => { const t = Data.feeLabel(it); if (!t) return; li.querySelector(".fee-in").textContent = ` (${t})`; li.querySelector(".fee-sub").textContent = `(${t})`; li.classList.add("has-fee"); };
    function markPast(li) {
      li.classList.add("is-past");
      const p = li.querySelector(".pick"); if (p) { p.disabled = true; delete p.dataset.id; }
      const g = li.querySelector(".gcal"); if (g) { g.removeAttribute("href"); g.setAttribute("aria-disabled", "true"); g.classList.add("disabled"); }
      li.querySelector(".kind-tag:not(.genre)")?.classList.add("past");
      li.querySelectorAll(".tags").forEach((t) => t.classList.add("past")); // 예매처 뱃지도 회색
    }
    // 지난 일정 정리(오늘·지금 기준, 렌더할 때마다 다시 계산): 일부만 지난 묶음은 지난 줄을 묶음 맨 아래로,
    // 모두 지난 묶음은 화면 맨 아래 "지난 일정" 접힌 상자로 옮긴다
    const pastLast = (list) => [...list.filter((i) => !isPast(i)), ...list.filter((i) => isPast(i))];
    const pastBlocks = []; // { node, count }
    const toPastBox = (node, count) => pastBlocks.push({ node, count });

    root.innerHTML = `
      <button class="btn back" id="detail-back">‹ 뒤로</button>
      <header class="detail-head">
        <span class="kind-tag genre"></span> <span class="pinned muted small"></span>
        <button class="btn small fav-toggle hidden" id="fav-toggle" type="button"></button>
        <h2 class="detail-title"></h2>
        <p class="detail-venue muted"></p>
      </header>
      <div class="focus-bar hidden" id="focus-bar"><strong class="focus-title"></strong> <a class="link" id="focus-all">전체 회차 보기</a> <button class="btn small" id="focus-ics" type="button">이 회차 일정 한 번에 받기(.ics)</button> <button class="btn small" id="focus-copy" type="button">이 회차 링크 복사</button> <button class="btn small" id="focus-gcal-copy" type="button">이 회차 구글 링크 전부 복사</button></div>
      <section class="detail-sec"><h3>회차</h3><ul class="plain" id="detail-dates"></ul></section>
      <section class="detail-sec"><h3>일정</h3><div class="ics-bar"><label class="small"><input type="checkbox" id="pick-all" /> 모두</label><button class="btn small" id="ics-btn" type="button" disabled>체크한 0개 캘린더에 추가(.ics)</button></div><ul class="plain" id="detail-items"></ul></section>
      <section class="detail-sec" id="detail-refunds-sec"><h3>취소표 지점 <span class="muted small">(관심 공연만, 예매처 규칙으로 계산)</span></h3><ul class="plain" id="detail-refunds"></ul></section>
      <section class="detail-sec"><h3>예매처</h3><ul class="plain" id="detail-links"></ul>
        <p class="muted small" id="detail-collected"></p></section>`;
    root.querySelector(".genre").textContent = genre;
    root.querySelector(".detail-title").textContent = (show.is_favorite ? "★ " : "") + show.title;
    // 관심 토글: admin만. 저장은 app.js(onToggleFavorite)
    const fav = root.querySelector("#fav-toggle");
    if (isAdmin && onToggleFavorite) {
      fav.classList.remove("hidden");
      fav.textContent = show.is_favorite ? "★ 관심 공연" : "☆ 관심 공연으로";
      fav.classList.toggle("on", !!show.is_favorite);
      fav.onclick = () => onToggleFavorite(show);
      if (admin) { AdminUI.titleEditor(root.querySelector(".detail-head"), show, admin); AdminUI.hideToggle(root.querySelector(".detail-head"), show, admin); }
    }
    // 취소표 지점 목록
    const pickable = new Map(); // 체크박스 id → item (.ics 내려받기용)
    const shortDay = (d) => { const x = new Date(d.dateKey + "T00:00:00Z"); return `${x.getUTCMonth() + 1}/${x.getUTCDate()} (${WD[x.getUTCDay()]})${d.dateOnly ? "" : " " + d.time}`; };
    const rl = root.querySelector("#detail-refunds");
    if (!show.is_favorite) rl.innerHTML = `<li class="muted small">관심 공연으로 표시하면 예매처 규칙으로 계산한 지점이 보입니다.</li>`;
    else if (!refunds.length) rl.innerHTML = `<li class="muted small">계산할 규칙이나 오픈 일시가 없습니다.</li>`;
    // 회차별로 묶는다(회차 기준 지점은 그 회차 아래, 오픈 기준 지점은 "예매 오픈 기준"). 내용이 같은 회차끼리는 "1/22, 1/23 회차"로 합친다. 날짜만 표시(시간 미정 문구 없음)
    const datesAll = items.filter((i) => i.kind === "show_date").sort((a, b) => a.at - b.at);
    const byDateId = new Map(datesAll.map((d) => [d.showDateId, d]));
    const perDate = new Map();
    for (const it of refunds) { const k = it.showDateId && byDateId.has(it.showDateId) ? it.showDateId : "open"; if (!perDate.has(k)) perDate.set(k, []); perDate.get(k).push(it); }
    const groups = new Map();
    for (const k of [...datesAll.map((d) => d.showDateId).filter((k) => perDate.has(k)), ...(perDate.has("open") ? ["open"] : [])]) {
      const list = perDate.get(k).sort((a, b) => a.at - b.at);
      const s = k === "open" ? "open" : list.map((i) => `${i.label}|${i.dateKey}|${i.time}|${i.vendorName}`).join(";");
      const title = k === "open" ? "예매 오픈 기준" : shortDay(byDateId.get(k));
      if (groups.has(s)) groups.get(s).titles.push(title); else groups.set(s, { titles: [title], items: list });
    }
    for (const { titles, items: list } of groups.values()) {
      const g = document.createElement("li"); g.className = "refund-group";
      g.innerHTML = `<h4></h4><ul class="plain"></ul>`;
      const h = g.querySelector("h4");
      const name = titles[0] === "예매 오픈 기준" ? titles[0] : `${titles.join(", ")} 회차`;
      // 안의 지점이 모두 지났으면: 회색 박스, 제목 "· 종료", 기본 접힘(제목 눌러 펼침)
      // 안의 지점이 모두 지났으면 아래 "지난 일정" 상자로
      const done = list.every(isPast);
      h.textContent = name;
      const gl = g.querySelector("ul");
      for (const it of pastLast(list)) {
        const li = document.createElement("li");
        li.className = "row";
        li.innerHTML = `<input type="checkbox" class="pick" /><span class="kind-tag kind-refund_point"><span class="k-label"></span>${feeIn(it)}</span><span class="row-main"><span class="nw d-date"></span>${isPast(it) ? END : ""}${feeSub(it)}</span><a class="link gcal" target="_blank" rel="noopener">구글 캘린더<span class="d-long">에 추가</span></a>`;
        li.querySelector(".k-label").textContent = it.label;
        li.querySelector(".kind-tag").prepend(Data.tags(it, { kind: false })); // 예매처 테두리 뱃지
        li.querySelector(".d-date").textContent = shortDay(it);
        setFee(li, it);
        if (isPast(it)) markPast(li);
        else { li.querySelector(".pick").dataset.id = it.id; pickable.set(it.id, it); li.querySelector(".gcal").href = gcalUrl(it, show, dateOf); }
        gl.appendChild(li);
      }
      if (done) toPastBox(g, list.length); else rl.appendChild(g);
    }
    root.querySelector(".pinned").textContent = [show.pinned_count != null ? `♥ ${show.pinned_count.toLocaleString()}명 찜` : "", show.melon_views != null ? `멜론 조회 ${show.melon_views.toLocaleString()}회` : ""].filter(Boolean).join(" · ");
    // 회차 딥링크 머리: "1/22 (금) 19:00 회차 · NOL 티켓 기준", 전체 회차 보기, 이 회차 .ics(취소표 지점 + 취소 마감 + 공연일), 링크 복사
    const vendorsOf = [...new Set(links.map((l) => vendorName[l.vendor_id] || l.vendor_id))].join("·");
    if (focusDate && !focusOn) root.querySelector(".detail-head").insertAdjacentHTML("beforeend", `<p class="warn small">${focusDate} 회차가 없어 전체 회차를 보여줍니다.</p>`);
    if (focusOn) {
      const bar = root.querySelector("#focus-bar"); bar.classList.remove("hidden");
      const times = focusDates.filter((d) => !d.dateOnly).map((d) => d.time).join(", ");
      bar.querySelector(".focus-title").textContent = `${shortDay({ dateKey: focusDate, dateOnly: true })}${times ? " " + times : ""} 회차${vendorsOf ? ` · ${vendorsOf} 기준` : ""}`;
      bar.querySelector("#focus-all").href = `#/show/${show.id}`;
      const focusItems = [...refunds, ...items.filter((i) => i.kind === "show_date" || i.kind === "cancel_deadline")].filter((i) => !isPast(i)).sort((a, b) => a.at - b.at); // 지난 일정은 .ics에서 뺀다
      bar.querySelector("#focus-ics").disabled = !focusItems.length;
      bar.querySelector("#focus-ics").onclick = () => ICS.download(focusItems, show, { siteUrl: deepLink(show, focusDate) });
      bar.querySelector("#focus-copy").onclick = (e) => copyText(deepLink(show, focusDate), e.currentTarget);
      // 트윗용: "1/22(금) 공연 기준 · NOL 티켓" + 줄마다 "관람 10일 전 1/12: <구글 링크>" (취소표 지점 + 취소 마감, 날짜순)
      const tweetLines = () => {
        const list = [...refunds, ...items.filter((i) => i.kind === "cancel_deadline")].sort((a, b) => a.at - b.at);
        const head = `${sd(focusDate)} 공연 기준${vendorsOf ? ` · ${vendorsOf}` : ""}`;
        return [head, ...list.map((it) => `${it.kind === "cancel_deadline" ? "취소 마감" : shortLabel(it.label)} ${sd(it.dateKey).replace(/\(.*\)/, "")}${it.dateOnly ? "" : " " + it.time}: ${gcalUrl(it, show, dateOf)}`)].join("\n");
      };
      bar.querySelector("#focus-gcal-copy").onclick = (e) => copyText(tweetLines(), e.currentTarget);
    }
    root.querySelector(".detail-venue").textContent = show.venue || "공연장 미정";
    root.querySelector("#detail-back").onclick = () => (history.length > 1 ? history.back() : (location.hash = ""));

    // 회차 + 취소 마감: 1줄 [공연일] 일시, 2줄 취소 마감 · 링크 복사 · 캘린더(넓으면 한 줄)
    const ul = root.querySelector("#detail-dates");
    if (!dates.length) ul.innerHTML = `<li class="muted">회차 정보 없음</li>`;
    for (const d of pastLast(dates)) {
      const li = document.createElement("li");
      li.className = "row date-row";
      const c = cancelByDate.get(d.showDateId);
      li.innerHTML = `<span class="row-main"><span class="nw d-date"></span> <span class="nw d-time"></span>${isPast(d) ? END : ""}</span><span class="date-line2"><span class="row-sub"></span><button class="btn small copy-link" type="button" title="이 회차 딥링크 복사">이 회차 링크 복사</button><a class="link gcal" target="_blank" rel="noopener">캘린더</a></span>`;
      li.prepend(Data.tags(d)); // 무색 "공연일" 뱃지
      li.querySelector(".d-date").textContent = fmtDay(d.dateKey); li.querySelector(".d-time").textContent = d.time;
      if (isPast(d)) markPast(li); else li.querySelector(".gcal").href = gcalUrl(d, show, dateOf);
      li.querySelector(".copy-link").onclick = (e) => copyText(deepLink(show, d.dateKey), e.currentTarget);
      const sub = li.querySelector(".row-sub");
      if (c) sub.textContent = c.map((x) => `취소 마감 ${fmtDay(x.dateKey)} ${x.time}${multiVendor && x.vendorName ? " · " + x.vendorName : ""}${Data.feeLabel(x) ? ` (${Data.feeLabel(x)})` : ""}`).join("  /  ");
      else { sub.innerHTML = `<span class="warn">취소 마감 확인 필요</span> `; if (firstLink) sub.insertAdjacentHTML("beforeend", `<a class="link" target="_blank" rel="noopener"></a>`), (sub.querySelector("a").href = firstLink, sub.querySelector("a").textContent = "예매 페이지에서 확인"); }
      if (isAdmin && admin) AdminUI.dateRow(li, d, admin);
      ul.appendChild(li);
    }

    // ---- 취소 마감 강조 카드 ----
    // 회차 딥링크면 그 회차의 마감만
    const cancels = items.filter((i) => i.kind === "cancel_deadline" && (!focusOn || focusIds.has(i.showDateId))).sort((a, b) => a.at - b.at);
    const nextCancel = cancels.find((i) => !isPast(i)) || null;
    const todayKey = Data.dateKey(new Date());
    const ddayOf = (it) => { const n = Math.round((new Date(it.dateKey + "T00:00:00Z") - new Date(todayKey + "T00:00:00Z")) / 864e5); return n === 0 ? "D-day" : n > 0 ? `D-${n}` : `D+${-n}`; };
    const isMorning = (it) => !it.dateOnly && /^\d{2}:/.test(it.time) && +it.time.slice(0, 2) < 12;
    const showOf = (it) => (it.showDateId && dateOf.get(it.showDateId)) || null;

    // 일정 목록: 두 묶음(취소 마감 / 예매), 묶음 안은 시간순. 취소 마감은 주황 카드로 강조
    const il = root.querySelector("#detail-items");
    const SECTIONS = [["취소 마감", ["cancel_deadline"]], ["예매", ["presale", "general"]]]; // 공연일은 위 회차 목록에(중복 제거)
    for (const [head, kinds] of SECTIONS) {
      const part = pastLast(items.filter((it) => kinds.includes(it.kind)).sort((a, b) => a.at - b.at));
      if (!part.length) continue;
      const allPast = part.every(isPast);
      if (kinds[0] === "cancel_deadline") {
        const card = document.createElement("li"); card.className = "cancel-card";
        card.innerHTML = `<h4 class="cc-head"><svg class="alarm" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><circle cx="12" cy="13" r="7.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 9v4.2l2.6 1.6M4.5 5.5l3-2.5M19.5 5.5l-3-2.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><span>취소 마감</span></h4><ul class="plain"></ul>`;
        const cl = card.querySelector("ul");
        for (const it of part) {
          const li = document.createElement("li");
          li.className = "row cc-row";
          const past = isPast(it), d = showOf(it);
          li.innerHTML = `<input type="checkbox" class="pick" /><span class="dd-badge${nextCancel && it.id === nextCancel.id ? " next" : ""}"></span><span class="row-main"><span class="cc-when"><span class="nw cc-dt"></span>${feeIn(it)}${isMorning(it) ? `<span class="am-tag">오전 마감</span>` : ""}${past ? END : ""}</span>${feeSub(it)}<span class="cc-sub"><span class="cc-show"></span></span></span><a class="link gcal" target="_blank" rel="noopener">구글 캘린더<span class="d-long">에 추가</span></a>`;
          li.querySelector(".dd-badge").textContent = past ? "종료" : ddayOf(it);
          li.querySelector(".cc-dt").textContent = shortDay(it);
          setFee(li, it);
          li.querySelector(".cc-show").textContent = d ? `${shortDay(d)} 공연` : "회차 미연결";
          li.querySelector(".cc-sub").prepend(Data.tags(it)); // 예매처 뱃지 + 취소 마감 뱃지
          if (past) markPast(li);
          else { li.querySelector(".pick").dataset.id = it.id; pickable.set(it.id, it); li.querySelector(".gcal").href = gcalUrl(it, show, dateOf); }
          if (isAdmin && admin) AdminUI.itemRow(li, it, dates, admin);
          cl.appendChild(li);
        }
        if (allPast) toPastBox(card, part.length); else il.appendChild(card);
        continue;
      }
      // 예매 묶음: 모두 지났으면 소제목+줄을 한 덩어리로 묶어 아래 상자로
      const box = allPast ? document.createElement("li") : null;
      const target = allPast ? document.createElement("ul") : il;
      if (box) { box.className = "past-group"; target.className = "plain"; }
      const h = document.createElement("li"); h.className = "item-head"; h.textContent = head; target.appendChild(h);
      for (const it of part) {
        const li = document.createElement("li");
        li.className = "row";
        li.innerHTML = `<input type="checkbox" class="pick" /><span class="row-main"><span class="nw d-long"></span><span class="nw d-short"></span> <span class="nw d-time"></span>${isPast(it) ? END : ""}</span><a class="link gcal" target="_blank" rel="noopener">구글 캘린더<span class="d-long">에 추가</span></a>`;
        li.querySelector(".pick").after(Data.tags(it)); // 예매처 뱃지 + 종류 테두리 뱃지
        li.querySelector(".d-long").textContent = fmtDay(it.dateKey); li.querySelector(".d-short").textContent = shortDay({ dateKey: it.dateKey, dateOnly: true }); li.querySelector(".d-time").textContent = it.time;
        if (isPast(it)) markPast(li);
        else { li.querySelector(".pick").dataset.id = it.id; pickable.set(it.id, it); li.querySelector(".gcal").href = gcalUrl(it, show, dateOf); }
        if (isAdmin && admin) AdminUI.itemRow(li, it, dates, admin);
        target.appendChild(li);
      }
      if (box) { box.appendChild(target); toPastBox(box, part.length); }
    }
    if (isAdmin && admin) AdminUI.addItemForm(il, show, dates, admin);

    // "지난 일정 · N건" 상자: 회색, 기본 접힘, 제목 눌러 펼침. 화면 맨 아래
    if (pastBlocks.length) {
      const n = pastBlocks.reduce((s, b) => s + b.count, 0);
      const sec = document.createElement("section"); sec.className = "detail-sec past-box collapsed";
      sec.innerHTML = `<h3 class="past-box-head" role="button" tabindex="0" aria-expanded="false"></h3><ul class="plain past-box-body"></ul>`;
      const hd = sec.querySelector("h3"); hd.textContent = `지난 일정 · ${n}건`;
      const tog = () => { const c = sec.classList.toggle("collapsed"); hd.setAttribute("aria-expanded", String(!c)); if (!c) fitFees(sec); };
      hd.onclick = tog; hd.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); tog(); } };
      const body = sec.querySelector("ul");
      for (const b of pastBlocks) body.appendChild(b.node);
      root.appendChild(sec);
      if (!il.querySelector(".row, .cancel-card")) il.insertAdjacentHTML("afterbegin", `<li class="muted small">남은 일정 없음 (지난 일정은 맨 아래)</li>`);
      if (show.is_favorite && refunds.length && !rl.children.length) rl.innerHTML = `<li class="muted small">남은 지점 없음 (지난 지점은 맨 아래)</li>`;
    }

    fitFees(root);
    if (!window.__feeFit) { window.__feeFit = true; let t; addEventListener("resize", () => { clearTimeout(t); t = setTimeout(() => document.querySelectorAll("#detail").forEach(fitFees), 150); }); }

    // 체크한 일정 → .ics (로그인 불필요)
    const icsBtn = root.querySelector("#ics-btn"), pickAll = root.querySelector("#pick-all");
    const picks = () => [...root.querySelectorAll(".pick:checked")].map((c) => pickable.get(c.dataset.id)).filter(Boolean);
    const refresh = () => { const n = picks().length; icsBtn.disabled = !n; icsBtn.textContent = `체크한 ${n}개 캘린더에 추가(.ics)`; };
    root.querySelectorAll(".pick").forEach((c) => (c.onchange = refresh));
    pickAll.onchange = () => { root.querySelectorAll(".pick:not(:disabled)").forEach((c) => (c.checked = pickAll.checked)); refresh(); };
    icsBtn.onclick = () => ICS.download(picks().sort((a, b) => a.at - b.at), show, { siteUrl: deepLink(show, focusOn ? focusDate : null) });

    // 예매처 링크
    const ll = root.querySelector("#detail-links");
    if (!links.length) ll.innerHTML = `<li class="muted">예매처 링크 없음</li>`;
    for (const l of links) {
      const li = document.createElement("li");
      li.className = "row";
      li.innerHTML = `<span class="row-main"></span><a class="btn small" target="_blank" rel="noopener">예매 페이지 열기</a> <a class="link" target="_blank" rel="noopener">원문 공지</a>`;
      li.querySelector(".row-main").textContent = vendorName[l.vendor_id] || l.vendor_id;
      li.querySelector(".btn").href = l.product_url;
      const n = li.querySelector(".link"); if (l.notice_url) n.href = l.notice_url; else n.remove();
      ll.appendChild(li);
    }
    root.querySelector("#detail-collected").textContent = show.last_collected_at
      ? "마지막 수집 " + new Date(show.last_collected_at).toLocaleString("ko-KR", { timeZone: Data.TZ }) : "직접 추가한 공연";
  }

  return { render };
})();
