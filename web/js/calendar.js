// 월간 캘린더 렌더링 (일~토 7열, 6행)
window.Calendar = (() => {
  const MAX_CHIPS = 4;
  const expanded = new Set(); // "+N" 눌러 펼친 날짜

  const pad = (n) => String(n).padStart(2, "0");
  const key = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

  function render(root, { year, month, items, todayKey, onOpenShow }) {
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
      cell.className = "day" + (m !== month ? " other" : "") + (k === todayKey ? " today" : "");
      cell.dataset.date = k;
      const date = document.createElement("span");
      date.className = "date" + (d.getUTCDay() === 0 ? " sun" : d.getUTCDay() === 6 ? " sat" : "");
      date.textContent = dd;
      cell.appendChild(date);

      const list = byDay.get(k) || [];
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
  }

  function chip(it, now, onOpenShow) {
    const b = document.createElement("button");
    const past = it.at < now && !(it.dateOnly && it.dateKey >= Data.dateKey(now));
    b.className = "chip kind-" + it.kind + (past ? " past" : "");
    b.title = `${it.title}\n${it.line1}${it.vendorName ? " · " + it.vendorName : ""}`;
    b.innerHTML = `<div class="l1"></div><div class="l2"></div>`;
    b.querySelector(".l1").textContent = it.line1;
    b.querySelector(".l2").textContent = it.title;
    b.onclick = () => onOpenShow(it.showId);
    return b;
  }

  return { render };
})();
