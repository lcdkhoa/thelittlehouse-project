// Tách chuỗi object JSON pretty-print nối nhau mà `wrangler tail --format json` in ra.
import fs from "node:fs";

const raw = fs.readFileSync(process.argv[2] || "tail.ndjson", "utf8");
const objs = [];
let depth = 0,
  start = -1,
  inStr = false,
  esc = false;

for (let i = 0; i < raw.length; i++) {
  const c = raw[i];
  if (inStr) {
    if (esc) esc = false;
    else if (c === "\\") esc = true;
    else if (c === '"') inStr = false;
    continue;
  }
  if (c === '"') {
    inStr = true;
    continue;
  }
  if (c === "{") {
    if (depth === 0) start = i;
    depth++;
  } else if (c === "}") {
    depth--;
    if (depth === 0 && start >= 0) {
      objs.push(raw.slice(start, i + 1));
      start = -1;
    }
  }
}

console.log("events:", objs.length);
for (const s of objs) {
  let e;
  try {
    e = JSON.parse(s);
  } catch {
    continue;
  }
  const url = e.event?.request?.url || "";
  const variant = (url.match(/variant=([a-z0-9]+)/i) || [])[1] || "(none)";
  const mb = (url.match(/key=[^&]*?(\d+)mb/i) || [])[1];
  const label = mb ? `${variant}/${mb}MB` : variant;
  console.log(
    label.padEnd(20),
    "cpu=" + String(e.cpuTime).padStart(5) + "ms",
    "wall=" + String(e.wallTime).padStart(7) + "ms",
    "outcome=" + e.outcome,
    (e.exceptions || []).map((x) => x.message).join(" | "),
  );
}
