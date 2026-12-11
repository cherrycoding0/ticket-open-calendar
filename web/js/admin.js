// admin 전용: 상세 편집(회차 시각, 일정 추가/수정/삭제), 관리 화면(합치기 후보, URL 직접 추가)
// 모든 쓰기는 supabase-js(anon 키 + 로그인 세션)로 가고, RLS(tk_is_admin)가 막는다.
window.AdminUI = (() => {
  const KINDS = [["presale", "선예매"], ["general", "일반예매"], ["cancel_deadline", "취소 마감"]];
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const fail = (e) => alert("저장 실패: " + (e.message || e) + (/locked|url_requests|merge_decisions/.test(e.message || "") ? "\n(7차 SQL 20261211000002_admin_edit.sql 실행이 필요할 수 있습니다)" : /hidden/.test(e.message || "") ? "\n(11차 SQL 20261211000006_hidden.sql 실행이 필요합니다)" : ""));
  const kstDate = (iso) => Data.dateKey(new Date(iso));
  const fmt = (iso, dateOnly) => dateOnly ? kstDate(iso) : Data.kstLocal(new Date(iso)).replace("T", " ");

  // ---------- 상세: 회차 시각 수정 ----------
  function dateRow(li, d, ctx) {
    const b = el("button", "btn small", "수정"); b.type = "button";
    b.onclick = () => {
      const f = el("form", "edit-form");
      f.innerHTML = `<input type="datetime-local" name="at" required /> <button class="btn small" type="submit">저장</button> <button class="btn small" type="button" data-cancel>취소</button> <span class="lock">저장하면 수집기가 덮어쓰지 않습니다</span>`;
      f.at.value = d.dateOnly ? d.dateKey + "T00:00" : Data.kstLocal(d.at);
      f.querySelector("[data-cancel]").onclick = () => f.remove();
      f.onsubmit = async (e) => {
        e.preventDefault();
        const { error } = await ctx.db.from("show_dates").update({ starts_at: Data.fromKstLocal(f.at.value), date_only: false, locked: true, time_source: null }).eq("id", d.showDateId);
        if (error) return fail(error);
        ctx.reload();
      };
      li.appendChild(f);
    };
    li.appendChild(b);
  }

  // ---------- 상세: 제목·공연장 수정 (공지 제목에 공연명이 없어 잘못 들어간 경우 등) ----------
  function titleEditor(head, show, ctx) {
    const b = el("button", "btn small", "제목·공연장 수정"); b.type = "button";
    b.onclick = () => {
      const f = el("form", "edit-form");
      f.innerHTML = `<input name="title" placeholder="공연 제목" required style="flex:1;min-width:200px" /> <input name="venue" placeholder="공연장" style="min-width:160px" /> <button class="btn small" type="submit">저장</button> <button class="btn small" type="button" data-cancel>취소</button> <span class="lock">수집기는 기존 공연의 제목·공연장을 다시 쓰지 않습니다</span>`;
      f.title.value = show.title || ""; f.venue.value = show.venue || "";
      f.querySelector("[data-cancel]").onclick = () => f.remove();
      f.onsubmit = async (e) => {
        e.preventDefault();
        const { error } = await ctx.db.from("shows").update({ title: f.title.value.trim(), venue: f.venue.value.trim() || null }).eq("id", show.id);
        if (error) return fail(error);
        ctx.reload();
      };
      head.appendChild(f);
    };
    head.appendChild(b);
  }

  // ---------- 상세: 숨기기 / 다시 보이기 (shows.hidden) ----------
  function hideToggle(head, show, ctx) {
    const b = el("button", "btn small", show.hidden ? "다시 보이기" : "숨기기"); b.type = "button";
    b.onclick = async () => {
      if (!show.hidden && !confirm("이 공연을 캘린더·리스트·임박한 일정에서 숨길까요? (admin은 '숨긴 공연 보기'로 다시 찾을 수 있음)")) return;
      const { error } = await ctx.db.from("shows").update({ hidden: !show.hidden }).eq("id", show.id);
      if (error) return fail(error);
      ctx.reload();
    };
    head.appendChild(b);
  }

  // ---------- 상세: 일정 수정/삭제 ----------
  function itemForm(values, dates, vendors, { onSave, onDelete, onCancel, submitText }) {
    const f = el("form", "edit-form");
    f.innerHTML = `${vendors ? `<select name="vendor"></select>` : ""}<select name="kind"></select> <input type="datetime-local" name="at" required /> <input name="label" placeholder="라벨(팬클럽, 카드…)" /> <select name="date"><option value="">회차 연결 없음</option></select>
      <button class="btn small" type="submit"></button> ${onDelete ? `<button class="btn small" type="button" data-del>삭제</button>` : ""} <button class="btn small" type="button" data-cancel>취소</button> <span class="lock">저장하면 locked 처리되어 수집기가 덮어쓰지 않습니다</span>`;
    if (vendors) for (const [id, name] of vendors) f.vendor.appendChild(new Option(name, id));
    for (const [k, name] of KINDS) f.kind.appendChild(new Option(name, k));
    for (const d of dates) f.date.appendChild(new Option(`${d.dateKey} ${d.time}`, d.showDateId));
    f.kind.value = values.kind || "general"; f.at.value = values.at || ""; f.label.value = values.label || ""; f.date.value = values.showDateId || "";
    if (vendors && values.vendorId) f.vendor.value = values.vendorId;
    f.querySelector("[type=submit]").textContent = submitText;
    f.querySelector("[data-cancel]").onclick = onCancel;
    if (onDelete) f.querySelector("[data-del]").onclick = onDelete;
    f.onsubmit = (e) => { e.preventDefault(); onSave({ kind: f.kind.value, starts_at: Data.fromKstLocal(f.at.value), label: f.label.value.trim() || null, show_date_id: f.date.value || null, vendor_id: vendors ? f.vendor.value : undefined }); };
    return f;
  }
  function itemRow(li, it, dates, ctx) {
    const b = el("button", "btn small", "수정"); b.type = "button";
    b.onclick = () => {
      const f = itemForm({ kind: it.kind, at: it.dateOnly ? it.dateKey + "T00:00" : Data.kstLocal(it.at), label: it.label, showDateId: it.showDateId }, dates, null, {
        submitText: "저장", onCancel: () => f.remove(),
        onSave: async (v) => { const { error } = await ctx.db.from("schedules").update({ ...v, date_only: false, locked: true }).eq("id", it.id); if (error) return fail(error); ctx.reload(); },
        onDelete: async () => { if (!confirm("이 일정을 삭제할까요?")) return; const { error } = await ctx.db.from("schedules").delete().eq("id", it.id); if (error) return fail(error); ctx.reload(); },
      });
      li.appendChild(f);
    };
    li.appendChild(b);
  }
  function addItemForm(ul, show, dates, ctx) {
    const li = el("li", "row");
    const b = el("button", "btn small", "+ 일정 추가"); b.type = "button";
    const vendors = [...new Set((show.show_links || []).map((l) => l.vendor_id))].map((v) => [v, ctx.vendorName[v] || v]);
    b.onclick = () => {
      const f = itemForm({ kind: "general", vendorId: vendors[0]?.[0] }, dates, vendors.length ? vendors : [["nol", "NOL 티켓"], ["ticketlink", "티켓링크"], ["melon", "멜론티켓"]], {
        submitText: "추가", onCancel: () => f.remove(),
        onSave: async (v) => { const { error } = await ctx.db.from("schedules").insert({ ...v, show_id: show.id, source: "manual", locked: true }); if (error) return fail(error); ctx.reload(); },
      });
      li.appendChild(f);
    };
    li.appendChild(b); ul.appendChild(li);
  }

  // ---------- 관리 화면 ----------
  const NOL_RE = /^https?:\/\/(?:www\.)?nol\.yanolja\.com\/ticket\/products\/(\d+)/i;
  const TL_RE = /^https?:\/\/(?:www\.)?ticketlink\.co\.kr\/product\/(\d+)/i;
  const MELON_RE = /^https?:\/\/ticket\.melon\.com\/performance\/index\.htm\?(?:.*&)?prodId=(\d+)/i;
  function classify(url) {
    let m;
    if ((m = url.match(NOL_RE))) return { vendor_id: "nol", url: `https://nol.yanolja.com/ticket/products/${m[1]}`, status: "pending" };
    if ((m = url.match(TL_RE))) return { vendor_id: "ticketlink", url: `https://www.ticketlink.co.kr/product/${m[1]}`, status: "pending" };
    if ((m = url.match(MELON_RE))) return { vendor_id: "melon", url: `https://ticket.melon.com/performance/index.htm?prodId=${m[1]}`, status: "pending" }; // 개인 PC의 melon.js 실행 때 처리
    return { vendor_id: null, url, status: "unsupported", result: "지원 안 함: NOL(nol.yanolja.com/ticket/products/…), 티켓링크(ticketlink.co.kr/product/…), 멜론(ticket.melon.com/performance/index.htm?prodId=…) 상품 URL만 처리합니다" };
  }

  // 합치기: 기존 행을 지우지 않고 source → target에 merged_into_id로 연결, 링크·일정·공지를 옮기고 시간 미정 회차는 채운다(변진섭 천안 방식)
  async function mergeShows(db, source, target) {
    const vendorOfSource = source.show_links?.[0]?.vendor_id || null;
    const q = async (p) => { const { error } = await p; if (error) throw error; };
    const { data: sDates, error: e1 } = await db.from("show_dates").select("id,starts_at,date_only").eq("show_id", source.id); if (e1) throw e1;
    const { data: tDates, error: e2 } = await db.from("show_dates").select("id,starts_at,date_only").eq("show_id", target.id); if (e2) throw e2;
    for (const sd of sDates) {
      const same = tDates.find((td) => kstDate(td.starts_at) === kstDate(sd.starts_at));
      if (!same) { await q(db.from("show_dates").update({ show_id: target.id }).eq("id", sd.id)); continue; }
      if (same.date_only && !sd.date_only) await q(db.from("show_dates").update({ starts_at: sd.starts_at, date_only: false, time_source: vendorOfSource }).eq("id", same.id));
      await q(db.from("schedules").update({ show_date_id: same.id }).eq("show_date_id", sd.id));
    }
    await q(db.from("show_links").update({ show_id: target.id }).eq("show_id", source.id));
    await q(db.from("schedules").update({ show_id: target.id }).eq("show_id", source.id));
    await q(db.from("vendor_notices").update({ show_id: target.id, parse_status: "ok", parse_error: null }).eq("show_id", source.id));
    await q(db.from("shows").update({ merged_into_id: target.id }).eq("id", source.id));
  }

  function showCard(s, vendorName) {
    const d = el("div");
    if (!s) { d.innerHTML = `<p class="muted">공연을 찾을 수 없음(이미 합쳐졌거나 삭제됨)</p>`; return d; }
    const dates = (s.show_dates || []).slice().sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at));
    const general = (s.schedules || []).filter((x) => x.kind === "general").map((x) => `${vendorName[x.vendor_id] || x.vendor_id || ""} ${fmt(x.starts_at, x.date_only)}`);
    d.innerHTML = `<div class="row-main"></div><div class="small muted venue"></div><div class="small vendors"></div><div class="small dates"></div><div class="small open"></div>`;
    d.querySelector(".row-main").textContent = s.title;
    d.querySelector(".venue").textContent = s.venue || "공연장 미정";
    d.querySelector(".vendors").textContent = "예매처: " + ((s.show_links || []).map((l) => vendorName[l.vendor_id] || l.vendor_id).join(", ") || "-");
    d.querySelector(".dates").textContent = "회차: " + (dates.slice(0, 4).map((x) => fmt(x.starts_at, x.date_only)).join(" / ") || "-") + (dates.length > 4 ? ` 외 ${dates.length - 4}` : "");
    d.querySelector(".open").textContent = "일반예매: " + (general.join(" / ") || "-");
    return d;
  }

  async function renderPage(root, ctx) {
    root.innerHTML = `<button class="btn back" id="admin-back">‹ 뒤로</button><h2>관리</h2>
      <section class="detail-sec"><h3>합치기 후보</h3><div id="adm-cands"><p class="muted small">불러오는 중…</p></div></section>
      <section class="detail-sec"><h3>URL로 직접 추가</h3>
        <form id="adm-url" class="edit-form"><input name="url" type="url" placeholder="https://nol.yanolja.com/ticket/products/… 또는 https://www.ticketlink.co.kr/product/…" style="flex:1;min-width:260px" required /> <button class="btn small" type="submit">대기 목록에 넣기</button>
          <span class="lock">다음 collect 실행(매일 09:00·21:00, 또는 Actions에서 수동) 때 수집기가 처리합니다</span></form>
        <div id="adm-reqs"><p class="muted small">불러오는 중…</p></div></section>`;
    root.querySelector("#admin-back").onclick = () => (location.hash = "");
    const { db, vendorName, shows } = ctx;
    const byId = new Map(shows.map((s) => [s.id, s]));

    // 합치기 후보: vendor_notices.parse_error "합치기 후보: 제목 (uuid)"
    const cbox = root.querySelector("#adm-cands");
    const { data: notices, error } = await db.from("vendor_notices").select("id,vendor_id,title,show_id,parse_error").eq("parse_status", "needs_review").ilike("parse_error", "%합치기 후보%").order("created_at", { ascending: false });
    if (error) cbox.innerHTML = `<p class="warn small">${error.message}</p>`;
    else {
      cbox.replaceChildren();
      const list = (notices || []).map((n) => ({ n, targetId: (n.parse_error.match(/합치기 후보: .*?\(([0-9a-f-]{36})\)/) || [])[1] })).filter((x) => x.targetId);
      if (!list.length) cbox.innerHTML = `<p class="muted small">후보 없음</p>`;
      for (const { n, targetId } of list) {
        const source = byId.get(n.show_id), target = byId.get(targetId);
        const box = el("div", "cand");
        box.innerHTML = `<div class="small muted"></div><div class="pair"></div><div class="ics-bar"><button class="btn small" data-merge>합치기 (왼쪽 → 오른쪽에 연결)</button><button class="btn small" data-diff>다른 공연</button></div>`;
        box.querySelector(".small").textContent = `${vendorName[n.vendor_id] || n.vendor_id} 공지: ${n.title}`;
        box.querySelector(".pair").append(showCard(source, vendorName), showCard(target, vendorName));
        const [bm, bd] = [box.querySelector("[data-merge]"), box.querySelector("[data-diff]")];
        if (!source || !target) { bm.disabled = true; }
        bm.onclick = async () => {
          if (!confirm(`"${source.title}"을(를) "${target.title}"에 합칠까요? (기존 행은 지우지 않고 연결)`)) return;
          try { await mergeShows(db, source, target); } catch (e) { return fail(e); }
          ctx.reload();
        };
        bd.onclick = async () => {
          const { error: e1 } = await db.from("merge_decisions").insert({ show_id: n.show_id, other_show_id: targetId, created_by: ctx.userId });
          if (e1 && !/duplicate|unique/i.test(e1.message)) return fail(e1);
          const { error: e2 } = await db.from("vendor_notices").update({ parse_status: "ok", parse_error: n.parse_error.replace(/합치기 후보: .*?\([0-9a-f-]{36}\)/, "다른 공연으로 확정(admin)") }).eq("id", n.id);
          if (e2) return fail(e2);
          ctx.reload();
        };
        cbox.appendChild(box);
      }
    }

    // URL 대기 목록
    const form = root.querySelector("#adm-url");
    form.onsubmit = async (e) => {
      e.preventDefault();
      const row = classify(form.url.value.trim());
      const { error: e1 } = await db.from("url_requests").insert({ ...row, created_by: ctx.userId });
      if (e1) return fail(e1);
      form.url.value = ""; renderPage(root, ctx);
    };
    const rbox = root.querySelector("#adm-reqs");
    const { data: reqs, error: e3 } = await db.from("url_requests").select("id,url,vendor_id,status,result,show_id,created_at,processed_at").order("created_at", { ascending: false }).limit(50);
    if (e3) { rbox.innerHTML = `<p class="warn small">${e3.message}</p>`; return; }
    rbox.replaceChildren();
    if (!reqs.length) rbox.innerHTML = `<p class="muted small">대기 중인 URL 없음</p>`;
    const ST = { pending: "대기", done: "완료", failed: "실패", unsupported: "지원 안 함" };
    for (const r of reqs) {
      const box = el("div", "req");
      box.innerHTML = `<span class="kind-tag"></span> <a class="link" target="_blank" rel="noopener"></a> <span class="small muted when"></span><div class="small result"></div>`;
      const st = box.querySelector(".kind-tag"); st.textContent = ST[r.status] || r.status; st.classList.add("st-" + r.status);
      const a = box.querySelector("a"); a.href = r.url; a.textContent = r.url;
      box.querySelector(".when").textContent = new Date(r.created_at).toLocaleString("ko-KR", { timeZone: Data.TZ }) + (r.processed_at ? " → 처리 " + new Date(r.processed_at).toLocaleString("ko-KR", { timeZone: Data.TZ }) : "");
      const res = box.querySelector(".result"); res.textContent = r.result || "";
      if (r.show_id) { const l = el("a", "link", " 공연 보기"); l.href = `#/show/${r.show_id}`; res.appendChild(l); }
      if (r.status !== "done") { const del = el("button", "btn small", "삭제"); del.type = "button"; del.style.marginLeft = "8px"; del.onclick = async () => { const { error } = await db.from("url_requests").delete().eq("id", r.id); if (error) return fail(error); renderPage(root, ctx); }; res.appendChild(del); }
      rbox.appendChild(box);
    }
  }

  return { titleEditor, hideToggle, dateRow, itemRow, addItemForm, renderPage, classify };
})();
