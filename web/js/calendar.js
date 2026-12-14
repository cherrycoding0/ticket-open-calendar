// 월간 캘린더 렌더링 (일~토 7열, 6행)
window.Calendar = (() => {
  const MAX_CHIPS = 4;
  const expanded = new Set(); // "+N" 눌러 펼친 날짜

  const pad = (n) => String(n).padStart(2, "0");
  const key = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

  const MAX_DOTS = 4;
  // compact(모바일): 칩 대신 종류별 색 점(최대 4개, 넘으면 +N). 날짜를 누르면 dayListRoot에 그날 일정 목록
  function render(root, { year, month, items, todayKey, onOpenShow, compact, selectedDay, onSelectDay, dayListRoot, isPast }) {
    const byDay = new Map();
    for (const it of items) { if (!byDay.has(it.dateKey)) byDay.set(it.dateKey, []); byDay.get(it.dateKey).push(it); }

    const first = new Date(Date.UTC(year, month - 1, 1));
    const startOffset = first.getUTCDay(); // 0=일
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const cells = 42;
    const now = new Date();
    const frag = document.createDocumentFragment();

    for (let i = 0; i < cells; i++) {
      const dayNum = i - startOffset + 1;
      const d = new Date(Date.UTC(year, month - 1, dayNum));
      const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1, dd = d.getUTCDate();
      const k = key(y, m, dd);
      const cell = document.createElement("div");
      cell.className = "day" + (m !== month ? " other" : "") + (k === todayKey ? " today" : "") + (k < todayKey ? " past-day" : "");
      cell.dataset.date = k;
      const date = document.createElement("span");
      date.className = "date" + (d.getUTCDay() === 0 ? " sun" : d.getUTCDay() === 6 ? " sat" : "");
      date.textContent = dd;
      cell.appendChild(date);

      const list = byDay.get(k) || [];
      if (compact) {
        cell.classList.toggle("selected", k === selectedDay);
        cell.setAttribute("role", "button"); cell.tabIndex = 0;
        const dots = document.createElement("div"); dots.className = "dots";
        const kinds = [...new Set(list.map((it) => it.kind))];
        // 그 종류의 일정이 모두 지났으면 회색 점
        kinds.slice(0, MAX_DOTS).forEach((kind) => { const i = document.createElement("i"); const allPast = isPast && list.filter((it) => it.kind === kind).every(isPast); i.className = "dot kind-" + kind + (allPast ? " past-dot" : ""); dots.appendChild(i); });
        if (list.length > MAX_DOTS) { const n = document.createElement("span"); n.className = "dot-more"; n.textContent = `+${list.length - MAX_DOTS}`; dots.appendChild(n); }
        else if (list.length > kinds.length) { const n = document.createElement("span"); n.className = "dot-more"; n.textContent = `${list.length}`; dots.appendChild(n); }
        cell.appendChild(dots);
        cell.onclick = () => onSelectDay && onSelectDay(k);
        frag.appendChild(cell);
        continue;
      }
      const showAll = expanded.has(k);
      list.slice(0, showAll ? list.length : MAX_CHIPS).forEach((it) => cell.appendChild(chip(it, now, onOpenShow)));
      if (!showAll && list.length > MAX_CHIPS) {
        const more = document.createElement("button");
        more.className = "more"; more.textContent = `+${list.length - MAX_CHIPS}개 더보기`;
        more.onclick = () => { expanded.add(k); render(root, { year, month, items, todayKey, onOpenShow }); };
        cell.appendChild(more);
      }
      frag.appendChild(cell);
    }
    root.replaceChildren(frag);
    if (dayListRoot) {
      dayListRoot.classList.toggle("hidden", !compact);
      if (compact) renderDayList(dayListRoot, byDay.get(selectedDay) || [], selectedDay, todayKey, isPast, onOpenShow);
    }
  }

  const WD = ["일", "월", "화", "수", "목", "금", "토"];
  function renderDayList(root, list, dayKey, todayKey, isPast, onOpenShow) {
    const d = new Date(dayKey + "T00:00:00Z");
    const days = Math.round((d - new Date(todayKey + "T00:00:00Z")) / 864e5);
    const h = document.createElement("h3"); h.className = "day-list-head";
    h.textContent = `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${WD[d.getUTCDay()]}) ${days === 0 ? "오늘" : days > 0 ? `D-${days}` : `D+${-days}`}`;
    const box = document.createElement("div"); box.className = "cards";
    if (!list.length) { const p = document.createElement("p"); p.className = "muted small"; p.textContent = "이 날 일정 없음"; box.appendChild(p); }
    for (const it of list) box.appendChild(ListView.card(it, isPast ? isPast(it) : false, onOpenShow));
    root.replaceChildren(h, box);
  }

  function chip(it, now, onOpenShow) {
    const b = document.createElement("button");
    const past = it.at < now && !(it.dateOnly && it.dateKey >= Data.dateKey(now));
    b.className = "chip kind-" + it.kind + Data.vendorClass(it) + (past ? " past" : "");
    b.title = `${it.title}\n${it.line1}${it.vendorName ? " · " + it.vendorName : ""}`;
    b.innerHTML = `<div class="l1"><span class="l1-text"></span></div><div class="l2"></div>`;
    const l1 = b.querySelector(".l1");
    l1.prepend(Data.tags(it, { kind: it.kind !== "refund_point" })); // 취소표 지점은 종류 뱃지 대신 규칙 라벨
    l1.querySelector(".l1-text").textContent = it.kind === "refund_point" ? [it.time, it.label].filter(Boolean).join(" ") : it.time;
    b.querySelector(".l2").textContent = it.title;
    b.onclick = () => onOpenShow(it.showId);
    return b;
  }

  return { render };
})();
