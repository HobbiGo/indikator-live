(() => {
  const root = document.querySelector("main.wrap");
  if (!root) return;
  const base = location.hostname.endsWith(".vercel.app") ? location.origin : "https://indikator-live.vercel.app";
  const section = document.createElement("section");
  section.className = "panel";
  section.style.marginTop = "16px";
  section.innerHTML = `
    <div class="charthead"><div><div class="chart-title">Spot market directory</div><div class="chart-sub">Instrumen referensi · harga hanya ditampilkan setelah provider mengonfirmasi</div></div><span class="pill" id="catalogStatus">MEMUAT KATALOG</span></div>
    <div id="catalogGrid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin-top:13px"></div>
    <div class="charthead" style="margin-top:20px"><div><div class="chart-title">Historical market flow</div><div class="chart-sub">Volume candle naik/turun · proxy arah candle, bukan aggressor buy/sell</div></div><span class="pill" id="flowStatus">MENUNGGU DATA</span></div>
    <div id="flowSummary" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin-top:12px"></div>
    <div id="flowNote" class="foot">Menunggu snapshot provider.</div>
    <div class="charthead" style="margin-top:20px"><div><div class="chart-title">Order book & liquidity depth</div><div class="chart-sub">Bid/Ask hanya tampil jika feed bursa tersedia</div></div><span class="pill" id="depthStatus">BELUM TERHUBUNG</span></div>
    <div id="depthNote" class="notice" style="margin-top:12px">Order book tidak akan diisi angka simulasi. Diperlukan feed depth spesifik bursa untuk crypto atau penyedia likuiditas yang disebutkan untuk Gold OTC.</div>
  `;
  const anchor = root.querySelector(".section-head");
  root.insertBefore(section, anchor || null);
  const $ = id => document.getElementById(id);
  const fmt = value => Number.isFinite(Number(value)) ? Number(value).toLocaleString("en-US",{maximumFractionDigits:4}) : "—";
  const card = (label,value) => {
    const el=document.createElement("div");
    el.style.cssText="padding:11px;border:1px solid #293c55;background:#15263c;border-radius:10px;min-width:0";
    const small=document.createElement("small");small.style.cssText="display:block;color:#91a5bd;font-size:10px";small.textContent=label;
    const strong=document.createElement("b");strong.style.cssText="display:block;margin-top:6px;font-size:15px;overflow-wrap:anywhere";strong.textContent=value;
    el.append(small,strong);return el;
  };
  async function json(url) {
    const response=await fetch(url,{headers:{Accept:"application/json"}});
    const data=await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(data.error || "Provider tidak tersedia");
    return data;
  }
  async function loadCatalog() {
    try {
      const data=await json(base+"/api/market-catalog?market=ALL");
      $("catalogGrid").replaceChildren();
      data.data.forEach(item => {
        const el=card(item.name,item.symbol+" · "+item.providerSymbol);
        const sub=document.createElement("small");sub.style.cssText="display:block;color:#91a5bd;font-size:9px;margin-top:5px";sub.textContent=item.category+" · "+item.quoteCurrency;
        el.append(sub);$("catalogGrid").append(el);
      });
      $("catalogStatus").textContent=data.count+" INSTRUMEN REFERENSI";
    } catch(error) {
      $("catalogStatus").textContent="KATALOG TIDAK TERSEDIA";
      $("catalogGrid").replaceChildren(card("Status",error.message));
    }
  }
  async function loadFlow() {
    const selected=document.getElementById("asset");
    const [market,symbol]=(selected?.value || "METAL|XAU").split("|");
    const timeframe=document.querySelector("#timeframes button.active")?.dataset.tf || "1m";
    $("flowStatus").textContent="MENGAMBIL SNAPSHOT";
    try {
      const query=new URLSearchParams({market,symbol,interval:timeframe});
      const data=await json(base+"/api/market-flow?"+query.toString());
      $("flowSummary").replaceChildren(
        card("Reported candle volume",fmt(data.totals.reportedVolume)),
        card("Up-candle volume proxy",fmt(data.totals.upCandleVolume)),
        card("Down-candle volume proxy",fmt(data.totals.downCandleVolume)),
        card("Valid candles",String(data.quality.candleCount))
      );
      $("flowStatus").textContent=data.dataStatus;
      $("flowNote").textContent=data.methodology+" · "+data.provider+" · "+new Date(data.fetchedAt).toLocaleString("id-ID");
    } catch(error) {
      $("flowStatus").textContent="DATA TIDAK TERSEDIA";
      $("flowSummary").replaceChildren(card("Status",error.message));
      $("flowNote").textContent="Tidak ada angka pengganti atau data sintetis yang ditampilkan.";
    }
  }
  async function loadDepth() {
    const selected=document.getElementById("asset");
    const [market,symbol]=(selected?.value || "METAL|XAU").split("|");
    try {
      const query=new URLSearchParams({market,symbol});
      const data=await json(base+"/api/market-orderbook?"+query.toString());
      $("depthStatus").textContent=data.available?"FEED TERSEDIA":"BELUM TERHUBUNG";
      $("depthNote").textContent=data.message+" "+data.requiredIntegration;
    } catch(error) {
      $("depthStatus").textContent="STATUS TIDAK TERSEDIA";
      $("depthNote").textContent=error.message;
    }
  }
  function refresh() { loadFlow(); loadDepth(); }
  loadCatalog(); refresh();
  document.getElementById("asset")?.addEventListener("change",refresh);
  document.getElementById("timeframes")?.addEventListener("click",event => {
    if(event.target.closest("button[data-tf]")) setTimeout(loadFlow,0);
  });
  document.getElementById("refresh")?.addEventListener("click",refresh);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh();});
})();