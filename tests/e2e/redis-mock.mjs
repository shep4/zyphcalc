import http from "node:http";
const db = new Map();
http.createServer((req, res) => {
  let b = ""; req.on("data", c => b += c); req.on("end", () => {
    res.setHeader("Content-Type", "application/json");
    if (req.headers.authorization !== "Bearer testtoken") { res.statusCode = 401; return res.end(JSON.stringify({ error: "unauthorized" })); }
    const [cmd, ...args] = JSON.parse(b);
    if (cmd === "GET") return res.end(JSON.stringify({ result: db.get(args[0]) ?? null }));
    if (cmd === "SET") {
      const nx = args.includes("NX");
      if (nx && db.has(args[0])) return res.end(JSON.stringify({ result: null }));
      db.set(args[0], args[1]); return res.end(JSON.stringify({ result: "OK" }));
    }
    if (cmd === "KEYS") { const pre = args[0].replace(/\*$/, ""); return res.end(JSON.stringify({ result: [...db.keys()].filter(k => k.startsWith(pre)) })); }
    if (cmd === "DEL") { let n = 0; for (const k of args) n += db.delete(k) ? 1 : 0; return res.end(JSON.stringify({ result: n })); }
    if (cmd === "INCR") { const n = Number(db.get(args[0]) || 0) + 1; db.set(args[0], String(n)); return res.end(JSON.stringify({ result: n })); }
    if (cmd === "EXPIRE") return res.end(JSON.stringify({ result: 1 }));
    if (cmd === "EXISTS") return res.end(JSON.stringify({ result: db.has(args[0]) ? 1 : 0 }));
    if (cmd === "FLUSH") { db.clear(); return res.end(JSON.stringify({ result: "OK" })); }
    res.statusCode = 400; res.end(JSON.stringify({ error: "bad cmd " + cmd }));
  });
}).listen(4020, () => console.log("redis mock 4020"));
