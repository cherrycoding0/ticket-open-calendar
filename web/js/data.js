// 데이터 로드와 정규화. 모든 시각은 KST로 표시한다.
window.Data = (() => {
  const KIND_LABEL = { presale: "선예매", general: "일반예매", cancel_deadline: "취소 마감", show_date: "공연일", refund_point: "취소표 지점" };
  // 취소표 지점(refund_point)은 DB에 없고, 관심 공연에 한해 화면에서 refund_rules로 계산한다(refundPoints)
  const KIND_ORDER = ["presale", "general", "cancel_deadline", "show_date", "refund_point"];
  // 2026-12-14 칩 색 기준은 예매처(NOL 파랑·멜론 초록·티링 빨강), 종류는 테두리 뱃지. 색만으로 구분하지 않도록 예매처 글자 뱃지를 항상 붙인다
  const VENDOR_SHORT = { nol: "NOL", melon: "멜론", ticketlink: "티링", yes24: "YES24" };
  const ALARM = `<svg class="alarm" viewBox="0 0 24 24" width="10" height="10" aria-hidden="true"><circle cx="12" cy="13" r="7.5" fill="none" stroke="currentColor" stroke-width="2.5"/><path d="M12 9v4.2l2.6 1.6M4.5 5.5l3-2.5M19.5 5.5l-3-2.5" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>`;
  // 뱃지 묶음 <span class="tags">: [예매처 뱃지…][종류 뱃지]. 공연일은 예매처 없이 회색 "공연일", 취소표 지점은 예매처 테두리 뱃지, 취소 마감은 진한 뱃지+알람
  function tags(it, { kind = true } = {}) {
    const box = document.createElement("span"); box.className = "tags";
    if (it.kind !== "show_date") for (const v of it.vendorIds || (it.vendorId ? [it.vendorId] : [])) {
      const b = document.createElement("b"); b.className = `vb v-${v}` + (it.kind === "refund_point" ? " outline" : ""); b.textContent = VENDOR_SHORT[v] || v; b.title = it.vendorName || ""; box.appendChild(b);
    }
    if (kind) {
      const k = document.createElement("span"); k.className = `kb kb-${it.kind}`;
      if (it.kind === "cancel_deadline") { k.innerHTML = ALARM; k.appendChild(document.createTextNode("취소 마감")); }
      else k.textContent = it.kind === "presale" && it.label ? `선예매·${it.label}` : KIND_LABEL[it.kind] || it.kind;
      box.appendChild(k);
    }
    return box;
  }
  // 칩·카드에 붙일 예매처 색 클래스(취소표 지점·공연일은 예매처 색을 쓰지 않는다)
  const vendorClass = (it) => (it.vendorId && it.kind !== "show_date" && it.kind !== "refund_point" ? ` v-${it.vendorId}` : "");
  const TZ = "Asia/Seoul";

  let client = null;
  function sb() {
    if (!client) {
      const c = window.APP_CONFIG || {};
      if (!c.SUPABASE_URL || c.SUPABASE_URL.includes("YOUR-PROJECT")) throw new Error("web/config.js에 SUPABASE_URL과 SUPABASE_ANON_KEY를 넣어 주세요.");
      client = window.supabase.createClient(c.SUPABASE_URL, c.SUPABASE_ANON_KEY);
    }
    return client;
  }

  // KST 기준 날짜 키 'YYYY-MM-DD'와 시각 'HH:MM'
  const fmtDate = new Intl.DateTimeFormat("sv-SE", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
  const fmtTime = new Intl.DateTimeFormat("ko-KR", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });
  const dateKey = (d) => fmtDate.format(d);
  const timeStr = (d) => fmtTime.format(d).replace(/^24/, "00");
  // datetime-local 입력용 KST 문자열 'YYYY-MM-DDTHH:MM' ↔ ISO(+09:00)
  const kstLocal = (d) => `${dateKey(d)}T${timeStr(d)}`;
  const fromKstLocal = (v) => (v ? `${v.length === 10 ? v + "T00:00" : v}:00+09:00` : null);

  const RULE_COLS = "vendor_id,show_id,rule_key,enabled,base,offset_days,time_of_day,date_only,label,sort_order";
  // 수수료 문구: 규칙 값(fee_flat 원 / fee_pct %)에서 만든다. 값이 없으면 null
  const feeText = (r) => (r && r.fee_flat != null ? `장당 ${Number(r.fee_flat).toLocaleString("ko-KR")}원` : r && r.fee_pct != null ? `티켓금액의 ${Number(r.fee_pct)}%` : null);
  // 예매처 v·공연 s의 rule_key 수수료: 공연별 덮어쓰기(값 있는 것) 우선, 없으면 예매처 기본값
  function feeOf(rules, v, showId, key) {
    const mine = rules.filter((r) => r.vendor_id === v && r.rule_key === key && feeText(r));
    return feeText(mine.find((r) => r.show_id === showId) || mine.find((r) => !r.show_id));
  }

  async function load() {
    const db = sb();
    let [{ data: shows, error: e1 }, { data: vendors, error: e2 }, { data: rules, error: e3 }] = await Promise.all([
      db.from("shows").select("id,title,venue,genre,is_favorite,last_collected_at,merged_into_id,pinned_count,pinned_count_at," +
        "show_dates(id,starts_at,date_only,label)," +
        "schedules(id,kind,starts_at,date_only,label,source,vendor_id,show_date_id)," +
        "show_links(vendor_id,product_url,notice_url)").is("merged_into_id", null),
      db.from("vendors").select("id,name,active,last_collected_at"),
      db.from("refund_rules").select(RULE_COLS + ",fee_flat,fee_pct").eq("enabled", true),
    ]);
    if (e1) throw e1;
    if (e3) { const r = await db.from("refund_rules").select(RULE_COLS).eq("enabled", true); if (r.error) throw r.error; rules = r.data; } // 14차 SQL 전(fee_* 없음) → 수수료 괄호 없이
    let vendorsRows = vendors;
    if (e2) { const r = await db.from("vendors").select("id,name,active"); if (r.error) throw r.error; vendorsRows = r.data; } // 13차 SQL 전(last_collected_at 없음)
    // 숨긴 공연(shows.hidden, 11차 SQL). 컬럼이 아직 없으면 조회가 실패하므로 숨김 없음으로 본다
    const { data: hid } = await db.from("shows").select("id").eq("hidden", true);
    const hiddenIds = new Set((hid || []).map((h) => h.id));
    for (const s of shows) s.hidden = hiddenIds.has(s.id);
    // 멜론 공지 조회수(shows.melon_views, 16차 SQL). 컬럼이 없으면 조회 실패 → 없음으로 본다
    const { data: mv } = await db.from("shows").select("id,melon_views").not("melon_views", "is", null);
    const views = new Map((mv || []).map((r) => [r.id, r.melon_views]));
    for (const s of shows) s.melon_views = views.get(s.id) ?? null;
    return build({ shows, vendors: vendorsRows, rules: rules || [], showHidden: false });
  }

  // 원본 → 화면용 데이터. 관심 토글 뒤에는 rebuild(data)로 다시 만든다
  function build(raw) {
    const { shows, vendors, rules, showHidden } = raw;
    const vendorName = Object.fromEntries(vendors.map((v) => [v.id, v.name]));
    const vendorActive = Object.fromEntries(vendors.map((v) => [v.id, v.active !== false]));

    // 캘린더 항목: 일정 + 공연일(회차) + (관심 공연만) 취소표 지점
    const items = [];
    for (const s of shows) {
      if (s.hidden && !showHidden) continue; // 숨긴 공연은 항목을 만들지 않는다(상세는 shows로 열 수 있음)
      const vendorIds = [...new Set(s.show_links.map((l) => l.vendor_id))];
      for (const d of s.show_dates) {
        items.push(mk(s, { id: "d:" + d.id, kind: "show_date", starts_at: d.starts_at, date_only: d.date_only, label: d.label, vendor_id: vendorIds[0] || null, show_date_id: d.id }, vendorName));
      }
      for (const x of s.schedules) {
        if (!KIND_ORDER.includes(x.kind) || x.kind === "refund_point") continue;
        const it = mk(s, { ...x, vendor_id: x.vendor_id || vendorIds[0] || null }, vendorName);
        if (x.kind === "cancel_deadline") it.fees = [{ vendor: it.vendorName, fee: feeOf(rules, it.vendorId, s.id, "cancel_deadline") }];
        items.push(it);
      }
      if (s.is_favorite) items.push(...refundPoints(s, rules, vendorName, vendorActive));
    }
    items.sort((a, b) => a.at - b.at || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
    return { raw, shows, items, vendors, vendorName };
  }
  const rebuild = (data, opts = {}) => build({ ...data.raw, ...opts });

  // KST 날짜 키에 일수 더하기 → 'YYYY-MM-DD'
  function addDays(key, n) { const d = new Date(key + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  const kstIso = (key, hhmm) => `${key}T${hhmm || "00:00"}:00+09:00`;

  // 취소표 지점: 공연에 링크된 예매처마다 그 예매처 규칙(공연별 덮어쓰기 우선)을 회차/오픈 일시에 적용.
  //  - base show_date: 회차마다 날짜만(수수료 구간 경계).  base general_open: 그 예매처 일반예매 오픈 기준(시각 규칙 있으면 그 시각, date_only면 날짜만, 아니면 오픈 시각 유지)
  //  - general_open_plus_7d는 (오픈+7일) < (가장 이른 회차 10일 전)일 때만.  비활성 예매처(멜론)는 계산하지 않는다.
  //  - 같은 날 같은 종류(rule_key, 시각) 지점이 여러 예매처에서 나오면 한 칩으로 합치고 예매처 이름을 나열한다.
  function refundPoints(s, rules, vendorName, vendorActive) {
    const out = new Map();
    const vendorIds = [...new Set(s.show_links.map((l) => l.vendor_id))].filter((v) => vendorActive[v]);
    const dates = s.show_dates.map((d) => ({ ...d, key: dateKey(new Date(d.starts_at)) })).sort((a, b) => a.key.localeCompare(b.key));
    const earliest = dates[0]?.key || null;
    for (const v of vendorIds) {
      const mine = rules.filter((r) => r.vendor_id === v && r.base !== "cancel_deadline" && r.rule_key !== "cancel_deadline");
      const byKey = new Map();
      for (const r of mine) { if (r.show_id === s.id) byKey.set(r.rule_key, r); else if (!r.show_id && !byKey.has(r.rule_key)) byKey.set(r.rule_key, r); }
      const general = s.schedules.find((x) => x.kind === "general" && x.vendor_id === v) || s.schedules.find((x) => x.kind === "general");
      for (const r of byKey.values()) {
        const points = [];
        if (r.base === "show_date") {
          for (const d of dates) points.push({ key: addDays(d.key, r.offset_days), dateOnly: true, showDateId: d.id });
        } else if (r.base === "general_open" && general?.starts_at) {
          const openAt = new Date(general.starts_at);
          const key = addDays(dateKey(openAt), r.offset_days);
          if (r.rule_key === "general_open_plus_7d" && (!earliest || key >= addDays(earliest, -10))) continue; // 관람 10일 전 이내면 관람일 기준 수수료가 우선
          if (r.time_of_day) points.push({ key, hhmm: r.time_of_day.slice(0, 5), dateOnly: false });
          else if (r.date_only) points.push({ key, dateOnly: true });
          else points.push({ key, hhmm: timeStr(openAt), dateOnly: false });
        }
        for (const p of points) {
          const k = `${r.rule_key}|${p.key}|${p.dateOnly ? "" : p.hhmm}|${p.showDateId || ""}`;
          if (out.has(k)) { out.get(k).vendors.push(v); out.get(k).rules.push(r); continue; }
          out.set(k, { rule: r, p, vendors: [v], rules: [r] });
        }
      }
    }
    return [...out.entries()].map(([k, { rule, p, vendors, rules: vr }]) => {
      const it = mk(s, { id: "r:" + s.id + ":" + k, kind: "refund_point", starts_at: p.dateOnly ? kstIso(p.key) : kstIso(p.key, p.hhmm), date_only: p.dateOnly, label: rule.label, vendor_id: vendors[0], show_date_id: p.showDateId || null }, vendorName);
      it.vendorName = vendors.map((v) => vendorName[v] || v).join(", ");
      it.vendorIds = vendors; // 예매처 뱃지·예매처 필터용
      it.time = p.dateOnly ? "" : p.hhmm; // 수수료 구간 지점은 날짜만 ("시간 미정" 문구 없음)
      it.line1 = (p.dateOnly ? "" : p.hhmm + " ") + rule.label;
      it.ruleKey = rule.rule_key; // 구글 캘린더 설명 문구용
      it.fees = vendors.map((v, i) => ({ vendor: vendorName[v] || v, fee: feeText(vr[i]) || feeOf(rules, v, s.id, vr[i].rule_key) })); // 예매처별 수수료(공연별 덮어쓰기 반영)
      return it;
    });
  }

  function mk(show, x, vendorName) {
    const at = new Date(x.starts_at);
    return {
      id: x.id, showId: show.id, showDateId: x.show_date_id || null, title: (show.hidden ? "(숨김) " : "") + (show.is_favorite ? "★ " : "") + (show.title || `(제목 없음) ${show.venue || ""}`.trim()), fav: !!show.is_favorite, venue: show.venue, pinned: show.pinned_count ?? null, views: show.melon_views ?? null, kind: x.kind, label: x.label || null,
      at, dateKey: dateKey(at), time: x.date_only ? "" : timeStr(at), dateOnly: !!x.date_only, // 시간 미정은 시각 자리를 비운다
      vendorId: x.vendor_id, vendorName: vendorName[x.vendor_id] || x.vendor_id || "",
      kindLabel: KIND_LABEL[x.kind] || x.kind,
      // 칩 1줄째: "시각 + 종류" (선예매는 라벨로 구분)
      // 취소 마감은 예매처마다 따로 풀리므로 라벨에 예매처 이름을 붙인다
      line1: (x.date_only ? "" : timeStr(at) + " ") + (x.kind === "presale" && x.label ? x.label : KIND_LABEL[x.kind]) + (x.kind === "cancel_deadline" && x.vendor_id ? ` · ${vendorName[x.vendor_id] || x.vendor_id}` : ""),
    };
  }

  // "(수수료 …)" 괄호 안 문구. 예매처마다 다르면 "NOL 티켓 수수료 A · 티켓링크 수수료 B". 값이 없으면 ""
  function feeLabel(it) {
    const f = (it.fees || []).filter((x) => x.fee);
    if (!f.length) return "";
    const same = new Set(f.map((x) => x.fee)).size === 1 && f.length === (it.fees || []).length;
    return same ? `수수료 ${f[0].fee}` : f.map((x) => `${x.vendor} 수수료 ${x.fee}`).join(" · ");
  }

  return { load, rebuild, feeLabel, build, refundPoints, tags, vendorClass, VENDOR_SHORT, client: sb, KIND_LABEL, KIND_ORDER, dateKey, timeStr, kstLocal, fromKstLocal, TZ };
})();
