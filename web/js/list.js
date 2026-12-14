// 날짜순 리스트 (모바일 기본). 오늘부터 앞으로의 일정을 날짜별로 묶고, 지난 일정은 접어서 회색으로 둔다.
window.ListView = (() => {
  const WD = ["일", "월", "화", "수", "목", "금", "토"];
  let showPast = false;

  function dayTitle(dateKey, todayKey) {
    const d = new Date(dateKey + "T00:00:00Z");
    const days = Math.round((d - new Date(todayKey + "T00:00:00Z")) / 864e5);
    const dday = days === 0 ? "오늘" : days > 0 ? `D-${days}` : `D+${-days}`;
    return { label: `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${WD[d.getUTCDay()]})`, dday, wd: d.getUTCDay() };
  }

  function render(root, { items, todayKey, isPast, onOpenShow }) {
    const upcoming = items.filter((it) => !isPast(it));
    const past = items.filter(isPast);
    const frag = document.createDocumentFragment();

    if (past.length) {
      const btn = document.createElement("button");
      btn.className = "btn past-toggle";
      btn.textContent = showPast ? `지난 일정 ${past.length}건 접기` : `지난 일정 ${past.length}건 보기`;
      btn.onclick = () => { showPast = !showPast; render(root, { items, todayKey, isPast, onOpenShow }); };
      frag.appendChild(btn);
      if (showPast) frag.appendChild(groups(past, todayKey, isPast, onOpenShow));
    }
    if (!upcoming.length) { const p = document.createElement("p"); p.className = "muted"; p.textContent = "예정된 일정이 없습니다."; frag.appendChild(p); }
    else frag.appendChild(groups(upcoming, todayKey, isPast, onOpenShow));
    root.replaceChildren(frag);
  }

  function groups(items, todayKey, isPast, onOpenShow) {
    const frag = document.createDocumentFragment();
    let cur = null, box = null;
    for (const it of items) {
      if (it.dateKey !== cur) {
        cur = it.dateKey;
        const { label, dday, wd } = dayTitle(cur, todayKey);
        const h = document.createElement("h3");
        h.className = "day-head" + (wd === 0 ? " sun" : wd === 6 ? " sat" : "");
        h.innerHTML = `<span class="day-label"></span><span class="day-dday"></span>`;
        h.querySelector(".day-label").textContent = label;
        h.querySelector(".day-dday").textContent = dday;
        frag.appendChild(h);
        box = document.createElement("div"); box.className = "cards"; frag.appendChild(box);
      }
      box.appendChild(card(it, isPast(it), onOpenShow));
    }
    return frag;
  }

  function card(it, past, onOpenShow) {
    const b = document.createElement("button");
    b.className = "card kind-" + it.kind + Data.vendorClass(it) + (past ? " past" : "");
    b.innerHTML = `<span class="card-time"></span><span class="card-main"><span class="card-title"></span><span class="card-sub"><span class="card-label"></span></span></span>`;
    b.querySelector(".card-time").textContent = it.time || "";
    b.querySelector(".card-title").textContent = it.title;
    b.querySelector(".card-sub").prepend(Data.tags(it)); // 예매처 뱃지 + 종류 뱃지(예매처 이름 글자는 뱃지로 대신)
    b.querySelector(".card-label").textContent = it.kind === "refund_point" && it.label ? it.label : "";
    b.onclick = () => onOpenShow(it.showId);
    return b;
  }

  return { render, card };
})();
