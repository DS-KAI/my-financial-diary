// @ts-nocheck
import React, { useState, useEffect, useCallback, useRef } from "react";
// ... (이하 기존 코드) ...

const STORAGE_KEY = "financial_diary_entries_v3";

// 🔑 지표 목록에서 dow 제외, eur 추가! (각각 딱 4개씩)
const ALL_KEYS = {
  indices: ["kospi", "sp500", "nasdaq", "nikkei"],
  fx: ["usd", "eur", "jpy", "cny"],
  crypto: ["btc", "eth", "xrp"],
};

// 🏷️ 이름표 세팅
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

// 호환성을 위한 스토리지 래퍼 (window.storage 또는 localStorage 모두 지원)
const myStorage = {
  get: async (key: string) => {
    if (typeof window !== "undefined" && "storage" in window) {
      return await (window as any).storage.get(key);
    }
    const val = localStorage.getItem(key);
    return val ? { value: val } : null;
  },
  set: async (key: string, val: string) => {
    if (typeof window !== "undefined" && "storage" in window) {
      return await (window as any).storage.set(key, val);
    }
    localStorage.setItem(key, val);
  },
};

// 내 Supabase 창고에서 가장 최근 데이터를 꺼내오는 진짜 함수!
async function fetchAllData() {
  const SUPABASE_URL =
    "https://urtdiqconxepkzyixrzd.supabase.co/rest/v1/market_data?select=*";
  const SUPABASE_KEY = "sb_publishable_xxEXTG8ueO8VZpRFVbAEXg_EcFKoZNd";

  const res = await fetch(SUPABASE_URL, {
    method: "GET",
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
  });

  if (!res.ok) throw new Error("창고에서 데이터를 불러오지 못했습니다.");
  const data = await res.json();
  if (!data || data.length === 0) throw new Error("창고가 비어있습니다.");

  const latest = data[data.length - 1];

  // 🎨 마법 도구 (퍼센트와 등락 금액 자동 계산)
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

  // 모든 지표를 하나하나 포장합니다.
  const pack = (id, isCoin = false) => {
    const fc = formatChange(
      latest[`${id}_change`],
      latest[`${id}_value`],
      isCoin
    );
    let valStr = latest[`${id}_value`] || "0";

    // 🔥 거추장스러운 소수점 잘라내고 예쁘게 콤마 찍기
    let num = Number(valStr.toString().replace(/,/g, ""));

    // 한국인은 엔화를 '100엔' 기준으로 보는 게 편하니까 100을 곱해줍니다!
    if (id === "jpy") num = num * 100;

    // 코인은 소수점 없이, 나머지는 소수점 최대 2자리까지만 깔끔하게 표시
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

  // 🔥 다우(dow)는 지우고 유로(eur)를 추가한 최종 팩!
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

// ☁️ 통신병 1: 클라우드에서 '모든 날짜'의 일기와 금융 데이터를 싹 쓸어오기
async function loadAllHistoryFromCloud() {
  const url =
    "https://urtdiqconxepkzyixrzd.supabase.co/rest/v1/financial_history?select=*";
  const key = "sb_publishable_xxEXTG8ueO8VZpRFVbAEXg_EcFKoZNd";
  const res = await fetch(url, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  const data = await res.json();

  // 가져온 데이터를 우리 앱이 읽기 편하게(entries 형태) 정리해 줍니다.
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

// ☁️ 통신병 2: 클라우드에 '오늘의 일기 + 금융 데이터' 통째로 영구 저장하기
async function saveHistoryToCloud(targetDate, text, marketData) {
  const url =
    "https://urtdiqconxepkzyixrzd.supabase.co/rest/v1/financial_history";
  const key = "sb_publishable_xxEXTG8ueO8VZpRFVbAEXg_EcFKoZNd";

  // 1. 기존 오늘 데이터 지우기 (덮어쓰기 위해)
  await fetch(url + "?date=eq." + targetDate, {
    method: "DELETE",
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });

  // 2. 새 데이터 통째로 넣기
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

// // 숫자 파싱 유틸리티 (콤마 제거)
const parseVal = (str: any) => parseFloat(String(str || "0").replace(/,/g, ""));

// 🔥 금액이 있으면 "▲ 600,000 (+0.60%)" 형태로 띄워주는 태그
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
  const today = new Date().toISOString().split("T")[0];
  const [entries, setEntries] = useState({});
  const [memo, setMemo] = useState("");
  const [mktData, setMktData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [status, setStatus] = useState("idle");
  const [tab, setTab] = useState("today"); // today, history, analysis
  const [viewDate, setViewDate] = useState(today);

  const [statTarget, setStatTarget] = useState("kospi");
  const fileInputRef = useRef(null);

  // ☁️ [교체할 부분 1] 앱을 켤 때 모든 과거 기록을 클라우드에서 동기화!
  useEffect(() => {
    (async () => {
      try {
        const cloudEntries = await loadAllHistoryFromCloud();
        setEntries(cloudEntries); // 과거 기록 탭과 통계 차트 완벽 복구!

        // 오늘 날짜에 쓴 메모가 있다면 화면에 띄워주기
        if (cloudEntries[today]) {
          setMemo(cloudEntries[today].memo || "");
        }
      } catch (e) {
        console.error("클라우드 데이터 불러오기 실패", e);
      }
    })();
  }, [today]);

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

  // ☁️ [교체할 부분 2] 일지 저장할 때 클라우드로 메모와 숫자 통째로 쏘기
  const save = useCallback(async () => {
    if (!mktData && !memo) return alert("저장할 데이터나 메모가 없습니다.");

    try {
      setStatus("fetching"); // 로딩 효과 시작

      // 1. 당장 내 화면에 보이는 데이터 업데이트
      const currentMktData = mktData || entries[today]?.mktData;
      const entry = {
        date: today,
        memo,
        mktData: currentMktData,
        savedAt: new Date().toISOString(),
      };
      const updated = { ...entries, [today]: entry };
      setEntries(updated);

      // 2. 🔥 클라우드 금고에 [메모 + 숫자 데이터] 한 번에 영구 저장!
      await saveHistoryToCloud(today, memo, currentMktData);

      setStatus("saved");
    } catch (e) {
      alert("클라우드 저장에 실패했습니다.");
      setStatus("error");
    }

    setTimeout(() => setStatus("done"), 2000);
  }, [today, memo, mktData, entries]);

  // 데이터 백업 (Export)
  const exportData = () => {
    const dataStr =
      "data:text/json;charset=utf-8," +
      encodeURIComponent(JSON.stringify(entries));
    const a = document.createElement("a");
    a.href = dataStr;
    a.download = `financial_diary_backup_${today}.json`;
    a.click();
  };

  // 데이터 복원 (Import)
  const importData = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const imported = JSON.parse(event.target?.result as string);
        setEntries(imported);
        await myStorage.set(STORAGE_KEY, JSON.stringify(imported));
        alert("데이터가 성공적으로 복원되었습니다.");
        if (imported[today]) setMemo(imported[today].memo || "");
      } catch (err) {
        alert("파일 형식이 잘못되었습니다.");
      }
    };
    reader.readAsText(file);
    e.target.value = null; // 초기화
  };

  const sortedDates = Object.keys(entries).sort((a, b) => b.localeCompare(a));
  const ve = entries[viewDate];

  // 통계 계산 로직
  const getAnalysisData = () => {
    const dates = Object.keys(entries).sort((a, b) => a.localeCompare(b)); // 오름차순 (과거->현재)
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

    // 차트 좌표 계산 (SVG)
    const range = max - min === 0 ? 1 : max - min;
    const points = validData
      .map((d, i) => {
        const x = (i / (validData.length > 1 ? validData.length - 1 : 1)) * 100;
        const y = 100 - ((d.value - min) / range) * 80 - 10; // 높이 100px 기준, 상하 여백
        return `${x},${y}`;
      })
      .join(" ");

    return { validData, max, min, avg, points };
  };

  const analysis = tab === "analysis" ? getAnalysisData() : null;

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=Noto+Sans+KR:wght@300;400;500;700&display=swap');
        *,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
        :root{
          --bg:#090c11;--sur:#101520;--sur2:#161d2b;
          --b:#1c2738;--b2:#22304a;
          --t:#c5d5e8;--td:#4e6a88;--tm:#324a62;
          --a:#f5c430;--ad:#3a2e00; /* 메인 강조색 (골드) */
          /* 한국 시장 색상 기준 반영: 상승=빨강, 하락=파랑 */
          --up-c:#ff4d4f; --up-bg:#3a1515; --up-bd:#5a1a1a;
          --dn-c:#4191ff; --dn-bg:#102a4a; --dn-bd:#1a3a6a;
          
          --gold:#f5c430;--goldd:#2a2000;
          --mono:'DM Mono',monospace;--sans:'Noto Sans KR',sans-serif;
        }
        body{background:var(--bg);color:var(--t);font-family:var(--sans)}
        .app{min-height:100vh;max-width:920px;margin:0 auto;padding:28px 16px 72px}

        /* HEADER & TABS */
        .hdr{display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:32px;padding-bottom:18px;border-bottom:1px solid var(--b)}
        h1{font-size:23px;font-weight:700;color:#e8f2ff;letter-spacing:-.4px}
        h1 em{color:var(--a);font-style:normal}
        .hdr-date{font-family:var(--mono);font-size:11px;color:var(--td);margin-top:5px}
        .tabs{display:flex;gap:3px;background:var(--sur);border:1px solid var(--b);border-radius:8px;padding:3px}
        .tb{background:none;border:none;color:var(--td);font-family:var(--sans);font-size:13px;padding:6px 14px;border-radius:6px;cursor:pointer;transition:all .15s}
        .tb.on{background:var(--b2);color:#fff;font-weight:500;}

        /* CARDS & COLORS */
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
        .chg.up, .hi-c.up {color:var(--up-c)}
        .chg.down, .hi-c.down {color:var(--dn-c)}
        .chg.flat, .hi-c.flat {color:var(--td)}

        /* CRYPTO */
        .crow{background:var(--sur);border:1px solid var(--b);border-radius:11px;padding:15px 18px;display:flex;align-items:center;gap:15px;margin-bottom:8px;}
        .crow.up{border-color:var(--up-bd);} .crow.down{border-color:var(--dn-bd);}
        .cicon{width:40px;height:40px;border-radius:50%;background:var(--goldd);color:var(--gold);font-family:var(--mono);font-size:16px;font-weight:700;display:flex;align-items:center;justify-content:center;border:1px solid #4a3600}
        .cmeta{flex:1}
        .cname{font-size:14px;font-weight:600;color:#e8f2ff}
        .cpair{font-family:var(--mono);font-size:10px;color:var(--tm);margin-top:2px}
        .cnums{text-align:right}
        .krw{font-size:11px;color:var(--td);margin-left:3px}
        /* 기존 코드에 아래 한 줄을 추가해 주세요! */
        .cnums .chg { justify-content: flex-end; margin-top: 4px; }

        /* BUTTONS & FORMS */
        .fetch-row{display:flex;align-items:center;gap:12px;margin-bottom:28px}
        .fbtn{background:var(--sur2);border:1px solid var(--b2);color:#fff;border-radius:9px;padding:10px 22px;font-family:var(--sans);font-size:13px;font-weight:600;cursor:pointer;display:flex;align-items:center;gap:8px;}
        .fbtn:hover{background:var(--b2)}
        .fbtn:disabled{opacity:.5;cursor:not-allowed}
        textarea{width:100%;background:var(--sur);border:1px solid var(--b);border-radius:10px;color:var(--t);font-family:var(--sans);font-size:14px;line-height:1.75;padding:14px;resize:vertical;min-height:110px;outline:none;}
        textarea:focus{border-color:var(--a)}
        .sbtn{background:var(--a);color:#000;border:none;border-radius:8px;padding:10px 24px;font-size:13px;font-weight:700;cursor:pointer;}
        
        /* DATA MANAGEMENT (Backup/Restore) */
        .data-mgr{display:flex;gap:10px;margin-top:40px;padding-top:20px;border-top:1px dashed var(--b);justify-content:flex-end}
        .btn-outline{background:transparent;border:1px solid var(--td);color:var(--td);padding:6px 14px;border-radius:6px;font-size:12px;cursor:pointer;}
        .btn-outline:hover{color:#fff;border-color:#fff;}

        /* ANALYSIS TAB */
        .stat-select{background:var(--sur2);color:#fff;border:1px solid var(--b);padding:10px;border-radius:8px;font-family:var(--mono);font-size:14px;margin-bottom:20px;width:100%;outline:none;}
        .stat-box{background:var(--sur);border:1px solid var(--b);border-radius:12px;padding:20px;text-align:center;}
        .stat-row{display:flex;justify-content:space-around;margin-bottom:30px;}
        .stat-item-lbl{font-size:11px;color:var(--tm);margin-bottom:6px;}
        .stat-item-val{font-family:var(--mono);font-size:18px;color:#fff;font-weight:500;}
        .chart-area{height:120px;width:100%;border-bottom:1px solid var(--b);position:relative;margin-bottom:10px;}
        .chart-line{fill:none;stroke:var(--a);stroke-width:2.5;stroke-linecap:round;stroke-linejoin:round;}
      `}</style>

      <div className="app">
        {/* HEADER */}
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
            {error && (
              <div
                style={{ color: "var(--up-c)", marginBottom: 20, fontSize: 13 }}
              >
                오류: {error}
              </div>
            )}

            {/* 증권 지수와 환율 모두 grid4로 통일! */}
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
              placeholder="오늘 시장의 주요 이슈나 개인적인 인사이트를 기록하세요..."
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
            <div className="sec">기록된 날짜</div>
            {sortedDates.length === 0 ? (
              <div
                style={{
                  textAlign: "center",
                  padding: "40px",
                  color: "var(--tm)",
                }}
              >
                저장된 기록이 없습니다.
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
                      {d}
                    </button>
                  ))}
                </div>
                {ve && (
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
                        marginBottom: 20,
                        fontSize: 13,
                        color: "var(--td)",
                      }}
                    >
                      {ve.date} 기록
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
                        }}
                      >
                        {ve.memo}
                      </div>
                    )}

                    {/* 과거 데이터 요약 (간단 표시) */}
                    <div className="grid3">
                      {ALL_KEYS.indices.slice(0, 3).map((id) => (
                        <TickerCard key={id} id={id} d={ve.mktData?.[id]} />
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

            {/* 백업/복원 기능 */}
            <div className="data-mgr">
              <input
                type="file"
                accept=".json"
                ref={fileInputRef}
                style={{ display: "none" }}
                onChange={importData}
              />
              <button
                className="btn-outline"
                onClick={() => fileInputRef.current?.click()}
              >
                데이터 불러오기 (Import)
              </button>
              <button className="btn-outline" onClick={exportData}>
                데이터 백업하기 (Export)
              </button>
            </div>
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

                {/* 미니 차트 (SVG) */}
                <div className="chart-area">
                  <svg
                    width="100%"
                    height="100%"
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                  >
                    <polyline className="chart-line" points={analysis.points} />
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
