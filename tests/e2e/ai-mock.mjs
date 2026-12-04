// Stand-in for the Claude Messages API (port 4030) so the assistant can be tested without a real key.
// Accepts only the key "sk-ant-test-0000000000000000000000"; checks the headers a browser call must send.
import http from "node:http";
const GOOD = "sk-ant-test-0000000000000000000000";
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type,x-api-key,anthropic-version,anthropic-dangerous-direct-browser-access", "access-control-allow-methods": "POST,OPTIONS" };
export const seen = [];
http
  .createServer((req, res) => {
    if (req.method === "OPTIONS") return res.writeHead(204, cors).end();
    if (req.url === "/__seen") return res.writeHead(200, { "content-type": "application/json", ...cors }).end(JSON.stringify(seen));
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const send = (code, obj) => res.writeHead(code, { "content-type": "application/json", ...cors }).end(JSON.stringify(obj));
      if (req.url !== "/v1/messages") return send(404, { type: "error", error: { type: "not_found_error", message: "not found" } });
      if (!req.headers["anthropic-dangerous-direct-browser-access"] || req.headers["anthropic-version"] !== "2023-06-01") return send(401, { type: "error", error: { type: "authentication_error", message: "CORS requests must set 'anthropic-dangerous-direct-browser-access' header" } });
      if (req.headers["x-api-key"] !== GOOD) return send(401, { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } });
      const j = JSON.parse(body);
      const content = j.messages[0].content;
      const img = content.find((b) => b.type === "image");
      const text = content.find((b) => b.type === "text")?.text || "";
      seen.push({ model: j.model, hasImage: !!img, imageBytes: img ? Math.round((img.source.data.length * 3) / 4) : 0, mediaType: img?.source.media_type, text, system: (j.system || "").slice(0, 60) });
      if (/ping/.test(text)) return send(200, { content: [{ type: "text", text: "OK" }] });
      if (/garbage/.test(text)) return send(200, { content: [{ type: "text", text: "Sorry, I can't help with that." }] });
      let out;
      if (img && !/said or typed/.test(text)) {
        // photo only: one weight read off a scale, one judged by eye, one dish USDA won't have
        out = { items: [{ name: "Chicken breast", usda_query: "chicken breast raw", grams: 312, weight_source: "scale", prep: "raw" }, { name: "Side salad", usda_query: "chicken salad", grams: 90, weight_source: "estimated", prep: null }], split: 1, note: "The salad's weight is a guess." };
      } else {
        out = { items: [{ name: "Beef tenderloin", usda_query: "beef tenderloin steak raw", grams: 498, weight_source: "stated", prep: "raw" }, { name: "Olive oil", usda_query: "olive oil", grams: 10, weight_source: "stated", prep: null, per100g_estimate: { kcal: 884, protein: 0, carbs: 0, fat: 100 } }], split: /girlfriend|divide/.test(text) ? 2 : 1, note: "" };
      }
      // answer the way a model might: a thinking block first, then JSON wrapped in a code fence
      send(200, { content: [{ type: "thinking", thinking: "…" }, { type: "text", text: "```json\n" + JSON.stringify(out) + "\n```" }] });
    });
  })
  .listen(4030, "127.0.0.1", () => console.log("ai mock on 4030"));
