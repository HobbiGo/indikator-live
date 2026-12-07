# indikator-live

AI Trading Analyzer Pro Terminal — data pasar publik, indikator teknikal, dan komentar analisis AI berbasis snapshot data aktual.

## Gemini AI commentary

The browser sends only the current market snapshot to `/api/ai-analysis`. The Gemini API key is read only by the server and is never placed in `index.html`.

Configure this environment variable in the Vercel project:

- `GEMINI_API_KEY` — required secret from Google AI Studio / Gemini Developer API.
- `GEMINI_MODEL` — optional model override. Default: `gemini-4-hydrogen`.

After adding the secret, redeploy the Vercel project so the serverless function receives it. Do not commit API keys to this repository or paste them into browser code.

AI commentary is throttled in the browser (one request per market/symbol/timeframe at most every 30 seconds) and the endpoint applies a best-effort per-instance IP cooldown. Market-data collection and technical-indicator calculations continue independently if the AI service is unavailable.

## Data integrity

- No synthetic candles or fabricated market prices.
- Public crypto trades and OHLC data are distinct from delayed public quote/history sources.
- The AI commentary is an interpretation of the supplied snapshot, not a source of market prices or a guarantee of future movement.
- If market data or the AI provider is unavailable, the terminal should show the unavailable state rather than invent a result.
