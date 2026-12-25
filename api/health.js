module.exports = function (req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }
  return res.status(200).json({
    ok: true,
    service: "market-learning-lab-api",
    timestamp: new Date().toISOString(),
    providers: {
      twelveDataConfigured: Boolean(process.env.TWELVEDATA_API_KEY),
      finnhubConfigured: Boolean(process.env.FINNHUB_API_KEY)
    }
  });
};
