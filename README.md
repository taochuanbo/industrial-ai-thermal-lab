# Thermal Control Lab

An industrial automation prototype for a simulated electrical cabinet. It shows how time-stamped telemetry becomes a diagnosis, a bounded cooling adjustment, and a follow-up check. All data and commands are simulated.

## Try it

Open `index.html` in a browser. Use **Replay** or scrub the time slider to inspect the decision at 18 s. The default heat-load scenario compares the adjustment against a fixed 45% fan command. The stale-sensor scenario starts with the same heat disturbance but freezes the sensor reading. The adjustment is blocked and verification is unavailable until fresh data is present. The language switch supports English and Simplified Chinese.

Use **Export run JSON** to save one-second samples, the recommendation, the approved fan changes, and both sets of metrics. Mean absolute error and peak temperature use the same post-disturbance samples in both runs.

## How it works

1. **Collect.** The simulation produces one sample per simulated second, with a measured temperature, sample age, and an estimated added heat load expressed as an equivalent temperature rise.
2. **Analyze.** At 18 s, the offline policy provides a deterministic example recommendation. In live mode, Grok receives the seven samples from 12–18 s and returns one of two actions, `increase_cooling` or `hold`, with a short explanation.
3. **Adjust.** Local logic checks sample freshness and computes the command. It limits the simulated fan to 35–75%, changing it by at most eight percentage points every three seconds. The recommendation contains no actuator setpoint.
4. **Verify.** Follow-up samples are compared with the 44–46 °C band. The demo reports recovery after five consecutive in-band samples. The comparison also shows peak temperature and mean absolute temperature error for each run.

The cabinet uses a first-order thermal model. The stale-data response, target band, and rate limits are parameters for this experiment and should be validated separately for any physical equipment.

## Optional live Grok analysis

Run with Node.js 22 or later. Set `XAI_API_KEY` in the local server environment. The default model is `grok-4.7`. Set `XAI_MODEL` if you use another model with structured-output support. Keep your key out of `index.html` and Git.

```text
node server.mjs
```

Open `http://127.0.0.1:4173` and choose **Run with Grok** to make one API request using the selected scenario's synthetic sample window. The exported JSON records the model, its recommendation, and the response ID when returned. If a request fails, the UI displays a clearly labeled offline run. This server is for local use. A static deployment of `index.html` provides the offline simulation.

[Grok Responses API](https://docs.grok.com/developers/rest-api-reference/inference/responses) · [Structured outputs](https://docs.grok.com/developers/model-capabilities/text/structured-outputs)
