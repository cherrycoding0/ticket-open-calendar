// 데이터 로드와 정규화. 모든 시각은 KST로 표시한다.
window.Data = (() => {
  const KIND_LABEL = { presale: "선예매", general: "일반예매", cancel_deadline: "취소 마감", show_date: "공연일", refund_point: "취소표" };
  // 취소표 지점(refund_point)은 관심 공연 기능이 생기기 전까지 화면에 내지 않는다
  const KIND_ORDER = ["presale", "general", "cancel_deadline", "show_date"];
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

  async function load() {
    const db = sb();
    const [{ data: shows, error: e1 }, { data: vendors, error: e2 }] = await Promise.all([
      db.from("shows").select("id,title,venue,genre,is_favorite,last_collected_at,merged_into_id,pinned_count,pinned_count_at," +
        "show_dates(id,starts_at,date_only,label)," +
        "schedules(id,kind,starts_at,date_only,label,source,vendor_id,show_date_id)," +
        "show_links(vendor_id,product_url,notice_url)").is("merged_into_id", null),
      db.from("vendors").select("id,name"),
    ]);
    if (e1) throw e1; if (e2) throw e2;
    const vendorName = Object.fromEntries(vendors.map((v) => [v.id, v.name]));

    // 캘린더 항목: 일정 + 공연일(회차)
    const items = [];
    for (const s of shows) {
      const vendorIds = [...new Set(s.show_links.map((l) => l.vendor_id))];
      for (const d of s.show_dates) {
        items.push(mk(s, { id: "d:" + d.id, kind: "show_date", starts_at: d.starts_at, date_only: d.date_only, label: d.label, vendor_id: vendorIds[0] || null, show_date_id: d.id }, vendorName));
      }
      for (const x of s.schedules) {
        if (!KIND_ORDER.includes(x.kind)) continue;
        items.push(mk(s, { ...x, vendor_id: x.vendor_id || vendorIds[0] || null }, vendorName));
      }
    }
    items.sort((a, b) => a.at - b.at || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
    return { shows, items, vendors, vendorName };
  }

  function mk(show, x, vendorName) {
    const at = new Date(x.starts_at);
    return {
      id: x.id, showId: show.id, showDateId: x.show_date_id || null, title: show.title, venue: show.venue, pinned: show.pinned_count ?? null, kind: x.kind, label: x.label || null,
      at, dateKey: dateKey(at), time: x.date_only ? "시간 미정" : timeStr(at), dateOnly: !!x.date_only,
      vendorId: x.vendor_id, vendorName: vendorName[x.vendor_id] || x.vendor_id || "",
      kindLabel: KIND_LABEL[x.kind] || x.kind,
      // 칩 1줄째: "시각 + 종류" (선예매는 라벨로 구분)
      // 취소 마감은 예매처마다 따로 풀리므로 라벨에 예매처 이름을 붙인다
      line1: (x.date_only ? "시간 미정" : timeStr(at)) + " " + (x.kind === "presale" && x.label ? x.label : KIND_LABEL[x.kind]) + (x.kind === "cancel_deadline" && x.vendor_id ? ` · ${vendorName[x.vendor_id] || x.vendor_id}` : ""),
    };
  }

  return { load, KIND_LABEL, KIND_ORDER, dateKey, timeStr, TZ };
})();
