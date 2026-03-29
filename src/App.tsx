// @ts-nocheck
import React, { useState, useEffect, useCallback, useRef } from "react";

const STORAGE_KEY = "financial_diary_entries_v3";

const ALL_KEYS = {
  indices: ["kospi", "sp500", "nasdaq", "nikkei"],
  fx: ["usd", "eur", "jpy", "cny"],
  crypto: ["btc", "eth", "xrp"],
};

const LABELS = {
  kospi: "EWY (KOSPI ETF)",
  sp500: "SPY (S&P 500 ETF)",
  nasdaq: "QQQ (NASDAQ ETF)",
  nikkei: "EWJ (NIKKEI ETF)",
  usd: "USD/KRW (달러)",
  eur: "EUR/KRW (유로)",
  jpy: "JPY/KRW (엔화)",
  cny: "CNY/KRW (위안)",
  btc: "Bitcoin",
  eth: "Ethereum",
  xrp: "XRP (리플)",
};

const CRYPTO_SUB = { btc: "BTC/KRW", eth: "ETH/KRW", xrp: "XRP/KRW" };
const CRYPTO_ICON = { btc: "₿", eth: "Ξ", xrp: "✕" };

// ☁️ 통신병: 최신 시장 데이터 가져오기
async function fetchAllData() {
  const SUPABASE_URL =
    "https://urtdiqconxepkzyixrzd.supabase.co/rest/v1/market_data?select=*";
  const SUPABASE_KEY = "sb_publishable_xxEXTG8ueO8VZpRFVbAEXg_EcFKoZNd";
  const res = await fetch(SUPABASE_URL, {
    method: "GET",
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
  });
  if (!res.ok) throw new Error("데이터를 불러오지 못했습니다.");
  const data = await res.json();
  if (!data || data.length === 0) throw new Error("데이터가 비어있습니다.");

  const latest = data[data.length - 1];

  const formatChange = (rateStr, valueStr, isCoin = false) => {
    if (!rateStr) return { percent: "-", dir: "flat", amount: null };
    const rate = isCoin ? Number(rateStr) : Number(rateStr) / 100;
    let amountStr = null;
    if (valueStr) {
      const currentPrice = Number(valueStr.toString().replace(/,/g, ""));
      const prevPrice = currentPrice / (1 + rate);
      const diff = Math.round(currentPrice - prevPrice);
      amountStr = Math.abs(diff).toLocaleString();
    }
    const p = (rate * 100).toFixed(2);
    if (rate > 0) return { percent: `+${p}%`, dir: "up", amount: amountStr };
    if (rate < 0) return { percent: `${p}%`, dir: "down", amount: amountStr };
    return { percent: "0.00%", dir: "flat", amount: "0" };
  };

  const pack = (id, isCoin = false) => {
    const fc = formatChange(
      latest[`${id}_change`],
      latest[`${id}_value`],
      isCoin
    );
    let valStr = latest[`${id}_value`] || "0";
    let num = Number(valStr.toString().replace(/,/g, ""));
    if (id === "jpy") num = num * 100;
    let displayVal = isCoin
      ? num.toLocaleString()
      : num.toLocaleString(undefined, { maximumFractionDigits: 2 });
    return {
      value: displayVal,
      changePercent: fc.percent,
      direction: fc.dir,
      amount: fc.amount,
    };
  };

  return {
    kospi: pack("kospi"),
    sp500: pack("sp500"),
    nasdaq: pack("nasdaq"),
    nikkei: pack("nikkei"),
    usd: pack("usd"),
    eur: pack("eur"),
    jpy: pack("jpy"),
    cny: pack("cny"),
    btc: pack("btc", true),
    eth: pack("eth", true),
    xrp: pack("xrp", true),
  };
}

// ☁️ 통신병: 클라우드 전체 데이터 로드
async function loadAllHistoryFromCloud() {
  const url =
    "https://urtdiqconxepkzyixrzd.supabase.co/rest/v1/financial_history?select=*";
  const key = "sb_publishable_xxEXTG8ueO8VZpRFVbAEXg_EcFKoZNd";
  const res = await fetch(url, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  const data = await res.json();
  const historyObj = {};
  data.forEach((item) => {
    historyObj[item.date] = {
      date: item.date,
      memo: item.memo || "",
      mktData: item.mkt_data,
      savedAt: item.created_at,
    };
  });
  return historyObj;
}

// ☁️ 통신병: 클라우드 저장
async function saveHistoryToCloud(targetDate, text, marketData) {
  const url =
    "https://urtdiqconxepkzyixrzd.supabase.co/rest/v1/financial_history";
  const key = "sb_publishable_xxEXTG8ueO8VZpRFVbAEXg_EcFKoZNd";
  await fetch(url + "?date=eq." + targetDate, {
    method: "DELETE",
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  await fetch(url, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      date: targetDate,
      memo: text,
      mkt_data: marketData,
    }),
  });
}

// ☁️ 통신병: 클라우드 삭제 (NEW)
async function deleteHistoryFromCloud(targetDate) {
  const url =
    "https://urtdiqconxepkzyixrzd.supabase.co/rest/v1/financial_history?date=eq." +
    targetDate;
  const key = "sb_publishable_xxEXTG8ueO8VZpRFVbAEXg_EcFKoZNd";
  await fetch(url, {
    method: "DELETE",
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
}

// 영국시간(UTC) 오류를 잡고 내 기기의 한국시간을 정확히 뽑는 함수 (NEW)
const getLocalToday = () => {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const parseVal = (str: any) => parseFloat(String(str || "0").replace(/,/g, ""));

function ChangeTag({ d }) {
  if (!d) return null;
  const arrow = d.direction === "up" ? "▲" : d.direction === "down" ? "▼" : "─";
  return (
    <div className={"chg " + (d.direction || "flat")}>
      {arrow} {d.amount ? `${d.amount} (${d.changePercent})` : d.changePercent}
    </div>
  );
}

function TickerCard({ id, d, loading }) {
  return (
    <div className={"card " + (d?.direction || "")}>
      <div className="card-lbl">{LABELS[id]}</div>
      {loading ? (
        <>
          <div className="sk-v" />
          <div className="sk-c" />
        </>
      ) : d ? (
        <>
          <div className="card-val">{d.value}</div>
          <ChangeTag d={d} />
        </>
      ) : (
        <div className="card-val muted">—</div>
      )}
    </div>
  );
}

function CryptoCard({ id, d, loading }) {
  return (
    <div className={"crow " + (d?.direction || "")}>
      <div className="cicon">{CRYPTO_ICON[id]}</div>
      <div className="cmeta">
        <div className="cname">{LABELS[id]}</div>
        <div className="cpair">{CRYPTO_SUB[id]}</div>
      </div>
      <div className="cnums">
        {loading ? (
          <>
            <div className="sk-v" style={{ width: 100 }} />
            <div className="sk-c" style={{ width: 60, marginTop: 6 }} />
          </>
        ) : d ? (
          <>
            <div className="card-val">
              {d.value}
              <span className="krw"> KRW</span>
            </div>
            <ChangeTag d={d} />
          </>
        ) : (
          <div className="card-val muted">—</div>
        )}
      </div>
    </div>
  );
}

export default function FinancialDiary() {
  const today = getLocalToday(); // 타임존 버그 해결된 오늘 날짜

  const [editDate, setEditDate] = useState(today);
  const [entries, setEntries] = useState({});
  const [memo, setMemo] = useState("");
  const [mktData, setMktData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [status, setStatus] = useState("idle");
  const [tab, setTab] = useState("today");
  const [viewDate, setViewDate] = useState(today);
  const [statTarget, setStatTarget] = useState("kospi");

  // 📂 년/월 필터링을 위한 새로운 상태 (NEW)
  const [selectedMonth, setSelectedMonth] = useState(today.substring(0, 7));

  useEffect(() => {
    (async () => {
      try {
        const cloudEntries = await loadAllHistoryFromCloud();
        setEntries(cloudEntries);
        if (cloudEntries[editDate]) {
          setMemo(cloudEntries[editDate].memo || "");
          setMktData(cloudEntries[editDate].mktData || null);
        } else {
          setMemo("");
          setMktData(null);
        }
      } catch (e) {
        console.error("데이터 불러오기 실패", e);
      }
    })();
  }, [editDate]);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    setStatus("fetching");
    try {
      const d = await fetchAllData();
      setMktData(d);
      setStatus("done");
    } catch (e) {
      setError(e.message);
      setStatus("error");
    } finally {
      setLoading(false);
    }
  }, []);

  const save = useCallback(async () => {
    if (!mktData && !memo) return alert("저장할 데이터나 메모가 없습니다.");
    try {
      setStatus("fetching");
      const currentMktData = mktData || entries[editDate]?.mktData;
      const entry = {
        date: editDate,
        memo,
        mktData: currentMktData,
        savedAt: new Date().toISOString(),
      };
      const updated = { ...entries, [editDate]: entry };
      setEntries(updated);
      await saveHistoryToCloud(editDate, memo, currentMktData);
      setStatus("saved");
      alert(`${editDate} 기록이 저장되었습니다!`);
    } catch (e) {
      alert("저장에 실패했습니다.");
      setStatus("error");
    }
    setTimeout(() => setStatus("done"), 2000);
  }, [editDate, memo, mktData, entries]);

  // 🗑️ 기록 삭제 함수 (NEW)
  const deleteRecord = async (dateToDelete) => {
    if (
      !window.confirm(
        `${dateToDelete} 기록을 완전히 삭제하시겠습니까?\n(삭제 후에는 복구할 수 없습니다)`
      )
    )
      return;
    try {
      setStatus("fetching");
      await deleteHistoryFromCloud(dateToDelete);
      const updated = { ...entries };
      delete updated[dateToDelete];
      setEntries(updated);
      if (editDate === dateToDelete) setEditDate(today); // 삭제한 걸 편집 중이었다면 오늘로 초기화
      alert("삭제가 완료되었습니다.");
      setStatus("done");
    } catch (e) {
      alert("삭제에 실패했습니다.");
      setStatus("error");
    }
  };

  // 📂 드롭다운용 년월 리스트 추출 (NEW)
  const availableMonths = [
    ...new Set(Object.keys(entries).map((d) => d.substring(0, 7))),
  ].sort((a, b) => b.localeCompare(a));
  if (availableMonths.length === 0) availableMonths.push(today.substring(0, 7)); // 기록이 아예 없을 때 에러 방지

  const sortedDates = Object.keys(entries)
    .filter((d) => d.startsWith(selectedMonth))
    .sort((a, b) => b.localeCompare(a));
  const ve = entries[viewDate];

  // 🧠 스마트 분석 (NEW)
  const getAnalysisData = () => {
    const dates = Object.keys(entries).sort((a, b) => a.localeCompare(b));
    const validData = dates
      .map((d) => ({
        date: d,
        value: parseVal(entries[d].mktData?.[statTarget]?.value),
      }))
      .filter((d) => d.value > 0);
    if (validData.length === 0) return null;

    const values = validData.map((d) => d.value);
    const max = Math.max(...values);
    const min = Math.min(...values);
    const avg = values.reduce((a, b) => a + b, 0) / values.length;

    const range = max - min === 0 ? 1 : max - min;
    const points = validData
      .map((d, i) => {
        const x = (i / (validData.length > 1 ? validData.length - 1 : 1)) * 100;
        const y = 100 - ((d.value - min) / range) * 80 - 10;
        return `${x},${y}`;
      })
      .join(" ");

    // 스마트 필터용: 최고/최저 기록 데이터 찾기
    const maxData = validData.find((d) => d.value === max);
    const minData = validData.find((d) => d.value === min);
    const maxMemo = maxData ? entries[maxData.date]?.memo : "";
    const minMemo = minData ? entries[minData.date]?.memo : "";

    return {
      validData,
      max,
      min,
      avg,
      points,
      maxData,
      minData,
      maxMemo,
      minMemo,
    };
  };

  const analysis = tab === "analysis" ? getAnalysisData() : null;

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=Noto+Sans+KR:wght@300;400;500;700&display=swap');
        *,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
        :root{
          --bg:#090c11;--sur:#101520;--sur2:#161d2b;
          --b:#1c2738;--b2:#22304a;--t:#c5d5e8;--td:#4e6a88;--tm:#324a62;
          --a:#f5c430;--ad:#3a2e00; 
          --up-c:#ff4d4f; --up-bg:#3a1515; --up-bd:#5a1a1a;
          --dn-c:#4191ff; --dn-bg:#102a4a; --dn-bd:#1a3a6a;
          --gold:#f5c430;--goldd:#2a2000;
          --mono:'DM Mono',monospace;--sans:'Noto Sans KR',sans-serif;
        }
        body{background:var(--bg);color:var(--t);font-family:var(--sans)}
        .app{min-height:100vh;max-width:920px;margin:0 auto;padding:28px 16px 72px}
        .hdr{display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:32px;padding-bottom:18px;border-bottom:1px solid var(--b)}
        h1{font-size:23px;font-weight:700;color:#e8f2ff;letter-spacing:-.4px}
        h1 em{color:var(--a);font-style:normal}
        .hdr-date{font-family:var(--mono);font-size:11px;color:var(--td);margin-top:5px}
        .tabs{display:flex;gap:3px;background:var(--sur);border:1px solid var(--b);border-radius:8px;padding:3px}
        .tb{background:none;border:none;color:var(--td);font-family:var(--sans);font-size:13px;padding:6px 14px;border-radius:6px;cursor:pointer;transition:all .15s}
        .tb.on{background:var(--b2);color:#fff;font-weight:500;}
        .sec{font-size:11px;font-weight:600;letter-spacing:2px;color:var(--td);text-transform:uppercase;margin-bottom:12px;display:flex;align-items:center;gap:8px}
        .sec::after{content:'';flex:1;height:1px;background:var(--b)}
        .grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:24px}
        .grid4{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:28px}
        @media(max-width:600px){.grid3,.grid4{grid-template-columns:repeat(2,1fr)}}
        .card{background:var(--sur);border:1px solid var(--b);border-radius:11px;padding:13px 15px;transition:border-color .2s}
        .card.up{border-color:var(--up-bd); background:linear-gradient(180deg, var(--sur) 0%, rgba(255,77,79,0.03) 100%);}
        .card.down{border-color:var(--dn-bd); background:linear-gradient(180deg, var(--sur) 0%, rgba(65,145,255,0.03) 100%);}
        .card-lbl{font-family:var(--mono);font-size:9.5px;color:var(--tm);letter-spacing:1px;margin-bottom:8px;}
        .card-val{font-family:var(--mono);font-size:17px;font-weight:500;color:#e8f2ff;margin-bottom:5px}
        .card-val.muted{color:var(--tm);font-size:20px}
        .chg{font-family:var(--mono);font-size:11px;display:flex;align-items:center;gap:3px;font-weight:500;}
        .chg.up{color:var(--up-c)} .chg.down{color:var(--dn-c)} .chg.flat{color:var(--td)}
        .crow{background:var(--sur);border:1px solid var(--b);border-radius:11px;padding:15px 18px;display:flex;align-items:center;gap:15px;margin-bottom:8px;}
        .crow.up{border-color:var(--up-bd);} .crow.down{border-color:var(--dn-bd);}
        .cicon{width:40px;height:40px;border-radius:50%;background:var(--goldd);color:var(--gold);font-family:var(--mono);font-size:16px;font-weight:700;display:flex;align-items:center;justify-content:center;border:1px solid #4a3600}
        .cmeta{flex:1} .cname{font-size:14px;font-weight:600;color:#e8f2ff}
        .cpair{font-family:var(--mono);font-size:10px;color:var(--tm);margin-top:2px}
        .cnums{text-align:right} .krw{font-size:11px;color:var(--td);margin-left:3px}
        .cnums .chg { justify-content: flex-end; margin-top: 4px; }
        .fetch-row{display:flex;align-items:center;gap:12px;margin-bottom:28px}
        .fbtn{background:var(--sur2);border:1px solid var(--b2);color:#fff;border-radius:9px;padding:10px 22px;font-family:var(--sans);font-size:13px;font-weight:600;cursor:pointer;display:flex;align-items:center;gap:8px;}
        .fbtn:hover{background:var(--b2)} .fbtn:disabled{opacity:.5;cursor:not-allowed}
        textarea{width:100%;background:var(--sur);border:1px solid var(--b);border-radius:10px;color:var(--t);font-family:var(--sans);font-size:14px;line-height:1.75;padding:14px;resize:vertical;min-height:110px;outline:none;}
        textarea:focus{border-color:var(--a)}
        .sbtn{background:var(--a);color:#000;border:none;border-radius:8px;padding:10px 24px;font-size:13px;font-weight:700;cursor:pointer;}
        .btn-del{background:transparent; color:var(--up-c); border:1px solid var(--up-c); border-radius:6px; padding:6px 12px; font-size:11px; cursor:pointer;}
        .btn-del:hover{background:var(--up-c); color:#fff;}
        .stat-select{background:var(--sur2);color:#fff;border:1px solid var(--b);padding:10px;border-radius:8px;font-family:var(--mono);font-size:14px;margin-bottom:20px;width:100%;outline:none;}
        .stat-box{background:var(--sur);border:1px solid var(--b);border-radius:12px;padding:20px;text-align:center;}
        .stat-row{display:flex;justify-content:space-around;margin-bottom:30px;}
        .stat-item-lbl{font-size:11px;color:var(--tm);margin-bottom:6px;}
        .stat-item-val{font-family:var(--mono);font-size:18px;color:#fff;font-weight:500;}
        .chart-area{height:120px;width:100%;border-bottom:1px solid var(--b);position:relative;margin-bottom:10px;}
        .chart-line{fill:none;stroke:var(--a);stroke-width:2.5;stroke-linecap:round;stroke-linejoin:round;}
      `}</style>

      <div className="app">
        <div className="hdr">
          <div>
            <h1>
              금융 <em>일지</em>
            </h1>
            <div className="hdr-date">
              {new Date().toLocaleDateString("ko-KR", {
                year: "numeric",
                month: "long",
                day: "numeric",
                weekday: "long",
              })}
            </div>
          </div>
          <div className="tabs">
            <button
              className={"tb " + (tab === "today" ? "on" : "")}
              onClick={() => setTab("today")}
            >
              오늘 기록
            </button>
            <button
              className={"tb " + (tab === "history" ? "on" : "")}
              onClick={() => setTab("history")}
            >
              과거 기록
            </button>
            <button
              className={"tb " + (tab === "analysis" ? "on" : "")}
              onClick={() => setTab("analysis")}
            >
              통계 분석
            </button>
          </div>
        </div>

        {/* TAB 1: TODAY */}
        {tab === "today" && (
          <>
            {editDate !== today && (
              <div
                style={{
                  background: "rgba(245, 196, 48, 0.15)",
                  border: "1px solid var(--a)",
                  color: "var(--a)",
                  padding: "12px 16px",
                  borderRadius: "10px",
                  marginBottom: "25px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span style={{ fontSize: "13px", fontWeight: "500" }}>
                  ⚠️ <strong>{editDate}</strong> 기록을 수정하고 있습니다.
                </span>
                <button
                  onClick={() => setEditDate(today)}
                  style={{
                    background: "var(--a)",
                    border: "none",
                    borderRadius: "6px",
                    padding: "5px 10px",
                    fontSize: "11px",
                    fontWeight: "700",
                    cursor: "pointer",
                  }}
                >
                  오늘로 돌아가기
                </button>
              </div>
            )}
            <div className="fetch-row">
              <button className="fbtn" onClick={fetchAll} disabled={loading}>
                {loading ? "데이터 불러오는 중..." : "⟳ 데이터 불러오기"}
              </button>
              {status === "done" && (
                <span style={{ color: "var(--up-c)", fontSize: 12 }}>
                  ✓ 수집 완료
                </span>
              )}
              {status === "saved" && (
                <span style={{ color: "var(--a)", fontSize: 12 }}>
                  ✓ 저장 완료
                </span>
              )}
            </div>
            <div className="sec">증권 지수</div>
            <div className="grid4">
              {ALL_KEYS.indices.map((id) => (
                <TickerCard
                  key={id}
                  id={id}
                  d={mktData?.[id]}
                  loading={loading}
                />
              ))}
            </div>
            <div className="sec">환율</div>
            <div className="grid4">
              {ALL_KEYS.fx.map((id) => (
                <TickerCard
                  key={id}
                  id={id}
                  d={mktData?.[id]}
                  loading={loading}
                />
              ))}
            </div>
            <div className="sec">가상자산</div>
            {ALL_KEYS.crypto.map((id) => (
              <CryptoCard
                key={id}
                id={id}
                d={mktData?.[id]}
                loading={loading}
              />
            ))}
            <div className="sec">메모</div>
            <textarea
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              placeholder="시장의 주요 이슈나 인사이트를 기록하세요..."
            />
            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                marginTop: 12,
              }}
            >
              <button className="sbtn" onClick={save}>
                일지 저장하기
              </button>
            </div>
          </>
        )}

        {/* TAB 2: HISTORY */}
        {tab === "history" && (
          <>
            <div className="sec">기록 조회</div>

            {/* 📂 드롭다운 필터 */}
            <div
              style={{
                marginBottom: "20px",
                display: "flex",
                gap: "10px",
                alignItems: "center",
              }}
            >
              <select
                className="stat-select"
                style={{ width: "auto", marginBottom: 0, padding: "8px 15px" }}
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
              >
                {availableMonths.map((m) => (
                  <option key={m} value={m}>
                    {m.replace("-", "년 ")}월
                  </option>
                ))}
              </select>
              <span style={{ fontSize: "12px", color: "var(--tm)" }}>
                기록을 선택하세요
              </span>
            </div>

            {sortedDates.length === 0 ? (
              <div
                style={{
                  textAlign: "center",
                  padding: "40px",
                  color: "var(--tm)",
                }}
              >
                해당 월에 저장된 기록이 없습니다.
              </div>
            ) : (
              <>
                <div
                  style={{
                    display: "flex",
                    gap: 6,
                    flexWrap: "wrap",
                    marginBottom: 20,
                  }}
                >
                  {sortedDates.map((d) => (
                    <button
                      key={d}
                      className={"tb " + (viewDate === d ? "on" : "")}
                      onClick={() => setViewDate(d)}
                      style={{ border: "1px solid var(--b)" }}
                    >
                      {d.substring(8, 10)}일
                    </button>
                  ))}
                </div>
                {ve && ve.date.startsWith(selectedMonth) && (
                  <div
                    style={{
                      background: "var(--sur)",
                      padding: 20,
                      borderRadius: 12,
                      border: "1px solid var(--b)",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        marginBottom: 20,
                      }}
                    >
                      <div style={{ fontSize: 13, color: "var(--td)" }}>
                        <strong style={{ fontSize: 15, color: "#fff" }}>
                          {ve.date}
                        </strong>
                        <span style={{ marginLeft: "10px", fontSize: "11px" }}>
                          (최종 저장:{" "}
                          {ve.savedAt
                            ? new Date(ve.savedAt).toLocaleTimeString("ko-KR")
                            : "-"}
                          )
                        </span>
                      </div>
                      <div style={{ display: "flex", gap: "8px" }}>
                        <button
                          className="sbtn"
                          style={{ padding: "6px 12px", fontSize: "11px" }}
                          onClick={() => {
                            setEditDate(ve.date);
                            setTab("today");
                            window.scrollTo(0, 0);
                          }}
                        >
                          ✎ 수정
                        </button>
                        <button
                          className="btn-del"
                          onClick={() => deleteRecord(ve.date)}
                        >
                          🗑️ 삭제
                        </button>
                      </div>
                    </div>
                    {ve.memo && (
                      <div
                        style={{
                          background: "var(--bg)",
                          padding: 15,
                          borderRadius: 8,
                          marginBottom: 20,
                          fontSize: 14,
                          whiteSpace: "pre-wrap",
                          lineHeight: 1.6,
                        }}
                      >
                        {ve.memo}
                      </div>
                    )}
                    <div className="grid3">
                      {ALL_KEYS.indices.slice(0, 3).map((id) => (
                        <TickerCard
                          key={id}
                          id={id}
                          d={ve.mktData?.[id]}
                          loading={false}
                        />
                      ))}
                    </div>
                    <div
                      style={{
                        fontSize: 11,
                        color: "var(--tm)",
                        textAlign: "center",
                      }}
                    >
                      나머지 지표는 통계 탭에서 확인하세요.
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {/* TAB 3: ANALYSIS */}
        {tab === "analysis" && (
          <>
            <div className="sec">지표 선택</div>
            <select
              className="stat-select"
              value={statTarget}
              onChange={(e) => setStatTarget(e.target.value)}
            >
              <optgroup label="증권 지수">
                {ALL_KEYS.indices.map((k) => (
                  <option key={k} value={k}>
                    {LABELS[k]}
                  </option>
                ))}
              </optgroup>
              <optgroup label="환율">
                {ALL_KEYS.fx.map((k) => (
                  <option key={k} value={k}>
                    {LABELS[k]}
                  </option>
                ))}
              </optgroup>
              <optgroup label="가상자산">
                {ALL_KEYS.crypto.map((k) => (
                  <option key={k} value={k}>
                    {LABELS[k]}
                  </option>
                ))}
              </optgroup>
            </select>

            {analysis ? (
              <>
                <div className="stat-box">
                  <div className="stat-row">
                    <div>
                      <div className="stat-item-lbl">최고점</div>
                      <div
                        className="stat-item-val"
                        style={{ color: "var(--up-c)" }}
                      >
                        {analysis.max.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="stat-item-lbl">평균 (기록 기준)</div>
                      <div className="stat-item-val">
                        {Math.round(analysis.avg).toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="stat-item-lbl">최저점</div>
                      <div
                        className="stat-item-val"
                        style={{ color: "var(--dn-c)" }}
                      >
                        {analysis.min.toLocaleString()}
                      </div>
                    </div>
                  </div>
                  <div className="chart-area">
                    <svg
                      width="100%"
                      height="100%"
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                    >
                      <polyline
                        className="chart-line"
                        points={analysis.points}
                      />
                    </svg>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: 10,
                      color: "var(--tm)",
                    }}
                  >
                    <span>{analysis.validData[0].date}</span>
                    <span>
                      {analysis.validData[analysis.validData.length - 1].date}
                    </span>
                  </div>
                </div>

                {/* 🧠 스마트 필터: 인사이트 모아보기 */}
                <div className="sec" style={{ marginTop: 40 }}>
                  스마트 필터: 변동성 인사이트
                </div>
                <div
                  style={{ display: "flex", flexDirection: "column", gap: 12 }}
                >
                  <div
                    style={{
                      background: "var(--sur)",
                      padding: 16,
                      borderRadius: 10,
                      borderLeft: "3px solid var(--up-c)",
                    }}
                  >
                    <div
                      style={{
                        fontSize: 11,
                        color: "var(--td)",
                        marginBottom: 6,
                      }}
                    >
                      🚀 최고점 달성일 ({analysis.maxData?.date})
                    </div>
                    <div style={{ fontSize: 13, lineHeight: 1.6 }}>
                      {analysis.maxMemo || "기록된 메모가 없습니다."}
                    </div>
                  </div>
                  <div
                    style={{
                      background: "var(--sur)",
                      padding: 16,
                      borderRadius: 10,
                      borderLeft: "3px solid var(--dn-c)",
                    }}
                  >
                    <div
                      style={{
                        fontSize: 11,
                        color: "var(--td)",
                        marginBottom: 6,
                      }}
                    >
                      📉 최저점 기록일 ({analysis.minData?.date})
                    </div>
                    <div style={{ fontSize: 13, lineHeight: 1.6 }}>
                      {analysis.minMemo || "기록된 메모가 없습니다."}
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div
                style={{
                  textAlign: "center",
                  padding: "40px",
                  color: "var(--tm)",
                }}
              >
                해당 지표에 대한 충분한 데이터가 없습니다.
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
