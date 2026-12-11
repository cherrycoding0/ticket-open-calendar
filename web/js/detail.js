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
    if (it.kind === "refund_point") { text = `[취소표] ${title}${when} · ${shortLabel(it.label)}`; desc = RULE_DESC[it.ruleKey] || "취소 수수료가 바뀌는 날"; }
    else if (it.kind === "cancel_deadline") { text = `[취소 마감] ${title}${when}`; desc = "이 시각이 지나면 취소·환불 불가"; }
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
      g.querySelector("h4").textContent = titles[0] === "예매 오픈 기준" ? titles[0] : `${titles.join(", ")} 회차`;
      const gl = g.querySelector("ul");
      for (const it of list) {
        const li = document.createElement("li");
        li.className = "row" + (isPast(it) ? " past-text" : "");
        li.innerHTML = `<input type="checkbox" class="pick" /><span class="kind-tag kind-refund_point"></span><span class="row-main"></span><span class="row-sub"></span><a class="link gcal" target="_blank" rel="noopener">구글 캘린더<span class="d-long">에 추가</span></a>`;
        li.querySelector(".pick").dataset.id = it.id; pickable.set(it.id, it);
        li.querySelector(".kind-tag").textContent = it.label;
        li.querySelector(".row-main").textContent = shortDay(it);
        li.querySelector(".row-sub").textContent = it.vendorName;
        li.querySelector(".gcal").href = gcalUrl(it, show, dateOf);
        gl.appendChild(li);
      }
      rl.appendChild(g);
    }
    root.querySelector(".pinned").textContent = show.pinned_count != null ? `♥ ${show.pinned_count.toLocaleString()}명 찜` : "";
    // 회차 딥링크 머리: "1/22 (금) 19:00 회차 · NOL 티켓 기준", 전체 회차 보기, 이 회차 .ics(취소표 지점 + 취소 마감 + 공연일), 링크 복사
    const vendorsOf = [...new Set(links.map((l) => vendorName[l.vendor_id] || l.vendor_id))].join("·");
    if (focusDate && !focusOn) root.querySelector(".detail-head").insertAdjacentHTML("beforeend", `<p class="warn small">${focusDate} 회차가 없어 전체 회차를 보여줍니다.</p>`);
    if (focusOn) {
      const bar = root.querySelector("#focus-bar"); bar.classList.remove("hidden");
      const times = focusDates.filter((d) => !d.dateOnly).map((d) => d.time).join(", ");
      bar.querySelector(".focus-title").textContent = `${shortDay({ dateKey: focusDate, dateOnly: true })}${times ? " " + times : ""} 회차${vendorsOf ? ` · ${vendorsOf} 기준` : ""}`;
      bar.querySelector("#focus-all").href = `#/show/${show.id}`;
      const focusItems = [...refunds, ...items.filter((i) => i.kind === "show_date" || i.kind === "cancel_deadline")].sort((a, b) => a.at - b.at);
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

    // 회차 + 취소 마감
    const ul = root.querySelector("#detail-dates");
    if (!dates.length) ul.innerHTML = `<li class="muted">회차 정보 없음</li>`;
    for (const d of dates) {
      const li = document.createElement("li");
      li.className = "row" + (isPast(d) ? " past-text" : "");
      const c = cancelByDate.get(d.showDateId);
      li.innerHTML = `<span class="row-main"></span><span class="row-sub"></span><button class="btn small copy-link" type="button" title="이 회차 딥링크 복사">이 회차 링크 복사</button>`;
      li.querySelector(".row-main").textContent = `${fmtDay(d.dateKey)} ${d.time}`;
      li.querySelector(".copy-link").onclick = (e) => copyText(deepLink(show, d.dateKey), e.currentTarget);
      const sub = li.querySelector(".row-sub");
      if (c) sub.textContent = c.map((x) => `취소 마감 ${fmtDay(x.dateKey)} ${x.time} · ${x.vendorName || ""}`.trim()).join("  /  ");
      else { sub.innerHTML = `<span class="warn">취소 마감 확인 필요</span> `; if (firstLink) sub.insertAdjacentHTML("beforeend", `<a class="link" target="_blank" rel="noopener"></a>`), (sub.querySelector("a").href = firstLink, sub.querySelector("a").textContent = "예매 페이지에서 확인"); }
      if (isAdmin && admin) AdminUI.dateRow(li, d, admin);
      ul.appendChild(li);
    }

    // 일정 목록
    const il = root.querySelector("#detail-items");
    for (const it of items) {
      const li = document.createElement("li");
      li.className = "row" + (isPast(it) ? " past-text" : "");
      li.innerHTML = `<input type="checkbox" class="pick" /><span class="kind-tag kind-${it.kind}${isPast(it) ? " past" : ""}"></span><span class="row-main"><span class="d-long"></span><span class="d-short"></span> <span class="d-time"></span></span><a class="link gcal" target="_blank" rel="noopener">구글 캘린더<span class="d-long">에 추가</span></a>`;
      li.querySelector(".pick").dataset.id = it.id; pickable.set(it.id, it);
      li.querySelector(".d-long").textContent = fmtDay(it.dateKey); li.querySelector(".d-short").textContent = shortDay({ dateKey: it.dateKey, dateOnly: true }); li.querySelector(".d-time").textContent = it.time;
      li.querySelector(".kind-tag").textContent = it.kind === "presale" && it.label ? `선예매·${it.label}` : it.kind === "cancel_deadline" && it.vendorName ? `취소 마감 · ${it.vendorName}` : it.kindLabel;

      li.querySelector(".gcal").href = gcalUrl(it, show, dateOf);
      if (isAdmin && admin) AdminUI.itemRow(li, it, dates, admin);
      il.appendChild(li);
    }
    if (isAdmin && admin) AdminUI.addItemForm(il, show, dates, admin);

    // 체크한 일정 → .ics (로그인 불필요)
    const icsBtn = root.querySelector("#ics-btn"), pickAll = root.querySelector("#pick-all");
    const picks = () => [...root.querySelectorAll(".pick:checked")].map((c) => pickable.get(c.dataset.id)).filter(Boolean);
    const refresh = () => { const n = picks().length; icsBtn.disabled = !n; icsBtn.textContent = `체크한 ${n}개 캘린더에 추가(.ics)`; };
    root.querySelectorAll(".pick").forEach((c) => (c.onchange = refresh));
    pickAll.onchange = () => { root.querySelectorAll(".pick").forEach((c) => (c.checked = pickAll.checked)); refresh(); };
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
