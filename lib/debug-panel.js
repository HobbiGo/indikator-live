// lib/debug-panel.js — PANEL DEBUG DI LAYAR (TANPA F12 / TANPA CONSOLE)
// Cara pasang: tambah 1 baris ini di index.html, sebelum </body> :
//   <script src="./lib/debug-panel.js"></script>
//
// Yang tampil di layar:
// - WebSocket: CONNECTED / DISCONNECTED / BELUM ADA STREAM
// - Tick masuk: berapa banyak
// - Latency: avgMs (kalau >60000 = provider delay, kalau 0 = tidak ada tick)
// - Idle: berapa detik tidak ada tick
// - News: OK / GAGAL + jam terakhir
// - Error merah: kalau ada error JS, langsung tampil di panel
// - Hari: SABTU/MINGGU = market spot tutup, wajar NO TICK
(function () {
  if (window.__DEBUG_PANEL_ON) return;
  window.__DEBUG_PANEL_ON = true;

  var errors = [];
  window.addEventListener("error", function (e) {
    errors.unshift("ERR: " + (e.message || "unknown") + " @ " + (e.filename || "").split("/").pop());
    if (errors.length > 3) errors.length = 3;
  });
  window.addEventListener("unhandledrejection", function (e) {
    errors.unshift("ERR: " + (e.reason && e.reason.message ? e.reason.message : e.reason));
    if (errors.length > 3) errors.length = 3;
  });

  var box = document.createElement("div");
  box.id = "debug-panel";
  box.style.cssText = "position:fixed;left:10px;bottom:10px;z-index:99999;background:#0b1220;color:#e5e7eb;font-family:monospace;font-size:12px;line-height:1.5;padding:12px 14px;border:1px solid #22c55e;border-radius:10px;max-width:340px;box-shadow:0 10px 30px rgba(0,0,0,.6)";
  box.innerHTML = "DEBUG PANEL — loading...";
  document.addEventListener("DOMContentLoaded", function () { document.body.appendChild(box); });
  if (document.body) document.body.appendChild(box);

  var newsState = "BELUM CEK";
  var newsAt = "-";
  var startedAt = Date.now();

  function checkNews() {
    fetch("/api/news?limit=1").then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(function (j) {
      newsState = "OK (" + (j.itemCount || 0) + " berita)";
      newsAt = new Date().toLocaleTimeString("id-ID");
    }).catch(function (e) {
      newsState = "GAGAL: " + e.message;
      newsAt = new Date().toLocaleTimeString("id-ID");
    });
  }
  checkNews();
  setInterval(checkNews, 60000);

  function render() {
    var now = Date.now();
    var day = new Date().getDay(); // 0=Minggu, 6=Sabtu
    var dayName = ["MINGGU", "SENIN", "SELASA", "RABU", "KAMIS", "JUMAT", "SABTU"][day];
    var marketNote = (day === 0 || day === 6)
      ? "HARI INI " + dayName + " — Spot XAU/USD TUTUP, wajar NO TICK kalau dari spot."
      : "Hari kerja — harusnya ada tick.";

    var stream = window.stream || window.priceStream || window.marketStream || null;
    var audit = null;
    try { if (stream && stream.audit) audit = stream.audit(); } catch (e) {}

    var quality = null;
    try { if (window.quality && window.quality.getSummary) quality = window.quality.getSummary("XAUUSD"); } catch (e) {}

    var lines = [];
    lines.push("<b style='color:#22c55e'>● DEBUG PANEL (tanpa F12)</b>");
    lines.push(marketNote);
    lines.push("<hr style='border-color:#334155;margin:6px 0'>");

    if (!stream) {
      lines.push("WebSocket: <b style='color:#f87171'>BELUM ADA STREAM</b>");
      lines.push("Artinya: market-data.js belum jalan / belum di-load di index.html");
      lines.push("Tick masuk: 0");
    } else if (audit) {
      var conn = audit.connected ? "<b style='color:#22c55e'>CONNECTED</b>" : "<b style='color:#f87171'>DISCONNECTED</b>";
      lines.push("WebSocket: " + conn + " (" + (audit.provider || "-") + ")");
      lines.push("Tick masuk: <b>" + audit.tickCount + "</b>");
      lines.push("Latency avg: <b>" + (audit.latency ? audit.latency.avgMs : 0) + " ms</b>");
      lines.push("Idle (tidak ada tick): <b>" + (audit.idleMs == null ? "-" : Math.round(audit.idleMs / 1000) + " detik") + "</b>");
      if (audit.diagnose) lines.push("Diagnosis: " + audit.diagnose.cause);
    } else {
      lines.push("WebSocket: stream ada, tapi audit() tidak ketemu");
    }

    lines.push("<hr style='border-color:#334155;margin:6px 0'>");
    lines.push("News API: <b>" + newsState + "</b> — cek terakhir " + newsAt);
    if (quality) lines.push("Quality XAUUSD: " + quality.quality + " | score " + quality.score + " | totalTick " + quality.totalTicks);
    if (errors.length) {
      lines.push("<hr style='border-color:#334155;margin:6px 0'>");
      lines.push("<b style='color:#f87171'>ERROR:</b>");
      errors.forEach(function (e) { lines.push("- " + e); });
    }
    lines.push("<div style='opacity:.6;margin-top:6px'>Jalan " + Math.round((now - startedAt) / 1000) + " detik di halaman ini</div>");
    box.innerHTML = lines.join("<br>");
  }
  setInterval(render, 1000);
  render();
})();
