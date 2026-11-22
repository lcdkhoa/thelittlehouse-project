// Sinh docs/legal-compliance.html từ docs/legal-compliance.md (nguồn chuẩn).
// Chạy từ gốc repo:  node .agents/skills/legal-compliance/build-html.mjs
// Không phụ thuộc thư viện: chỉ hiểu tập con Markdown mà file nguồn dùng
// (#..####, đoạn, danh sách -, 1., bảng GFM, trích dẫn >, `code`, **đậm**, [link](url)).
import { readFileSync, writeFileSync } from "node:fs";
import process from "node:process";

const SRC = "docs/legal-compliance.md";
const OUT = "docs/legal-compliance.html";

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const slug = (s) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

function inline(raw) {
  const codes = [];
  let s = raw.replace(/`([^`]+)`/g, (_m, c) => `${codes.push(c) - 1}`);
  s = esc(s);
  s = s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  s = s.replace(/\[(NV|TT|KT)\]/g, '<span class="cf cf-$1" title="độ tin cậy">$1</span>');
  s = s.replace(/(✅|🟡|❌|❓)/g, '<span class="st">$1</span>');
  s = s.replace(/\bR-(\d\d)\b/g, '<span class="rid">R-$1</span>');
  return s.replace(/(\d+)/g, (_m, i) => `<code>${esc(codes[+i])}</code>`);
}

const cells = (line) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => c.trim());

function render(md) {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const out = [];
  const toc = [];
  let title = "";
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) {
      const level = h[1].length;
      const text = h[2];
      if (level === 1) {
        title = text;
        out.push(`<h1>${inline(text)}</h1>`);
      } else {
        const id = slug(text);
        if (level === 2) toc.push({ id, text });
        out.push(`<h${level} id="${id}">${inline(text)}</h${level}>`);
      }
      i++;
      continue;
    }
    if (line.startsWith(">")) {
      const buf = [];
      while (i < lines.length && lines[i].startsWith(">")) buf.push(lines[i++].replace(/^>\s?/, ""));
      const warn = buf[0].startsWith("⚠");
      out.push(`<blockquote${warn ? ' class="warn"' : ""}>${render(buf.join("\n")).body}</blockquote>`);
      continue;
    }
    if (line.trim().startsWith("|")) {
      const head = cells(line);
      i += 2; // bỏ dòng phân cách
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) rows.push(cells(lines[i++]));
      out.push(
        `<div class="tbl"><table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>` +
          rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("") +
          `</tbody></table></div>`,
      );
      continue;
    }
    const li = /^(\s*)(-|\d+\.)\s+(.*)$/.exec(line);
    if (li) {
      const ordered = /\d/.test(li[2]);
      const items = [];
      while (i < lines.length) {
        const m = /^(\s*)(-|\d+\.)\s+(.*)$/.exec(lines[i]);
        if (m) items.push(m[3]);
        else if (/^\s{2,}\S/.test(lines[i]) && items.length) items[items.length - 1] += " " + lines[i].trim();
        else break;
        i++;
      }
      const tag = ordered ? "ol" : "ul";
      out.push(`<${tag}>${items.map((t) => `<li>${inline(t)}</li>`).join("")}</${tag}>`);
      continue;
    }
    const buf = [];
    while (i < lines.length && lines[i].trim() && !/^(#|>|\||\s*(-|\d+\.)\s)/.test(lines[i])) buf.push(lines[i++].trim());
    out.push(`<p>${inline(buf.join(" "))}</p>`);
  }
  return { body: out.join("\n"), toc, title };
}

const { body, toc, title } = render(readFileSync(SRC, "utf8"));

const html = `<!doctype html>
<!-- SINH TỰ ĐỘNG từ ${SRC} — đừng sửa tay. Chạy: node .agents/skills/legal-compliance/build-html.mjs -->
<html lang="vi">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Tuân thủ pháp lý</title>
<style>
  :root {
    --bg: #fbfaf7; --surface: #ffffff; --ink: #1f2328; --muted: #5b6470; --line: #e4e1d8;
    --accent: #2f5d50; --accent-soft: #e6efe9; --warn: #8a4b00; --warn-soft: #fff4e2;
    --code: #f2efe8; --radius: 10px;
  }
  @media (prefers-color-scheme: dark) {
    :root:not([data-theme="light"]) {
      --bg: #16181b; --surface: #1d2024; --ink: #e8e6e1; --muted: #a2a8b0; --line: #30343a;
      --accent: #8cc4ad; --accent-soft: #1f2e28; --warn: #f0b46a; --warn-soft: #2c2214; --code: #262a30;
    }
  }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--ink);
    font: 15px/1.6 "Segoe UI", system-ui, -apple-system, Roboto, sans-serif; }
  .wrap { display: grid; grid-template-columns: 240px minmax(0, 1fr); gap: 40px;
    max-width: 1280px; margin: 0 auto; padding: 32px 24px 80px; }
  nav { position: sticky; top: 24px; align-self: start; font-size: 13.5px; }
  nav b { display: block; color: var(--muted); font-size: 12px; letter-spacing: .06em;
    text-transform: uppercase; margin-bottom: 8px; }
  nav a { display: block; padding: 5px 10px; border-radius: 6px; color: var(--ink); text-decoration: none; }
  nav a:hover { background: var(--accent-soft); color: var(--accent); }
  main { min-width: 0; }
  h1 { font-size: 30px; line-height: 1.25; margin: 0 0 16px; }
  h2 { font-size: 21px; margin: 44px 0 12px; padding-top: 12px; border-top: 1px solid var(--line); }
  h3 { font-size: 17px; margin: 28px 0 8px; color: var(--accent); }
  p, li { max-width: 80ch; }
  a { color: var(--accent); }
  code { background: var(--code); padding: 1px 5px; border-radius: 4px; font-size: 0.88em;
    font-family: "Cascadia Code", Consolas, monospace; word-break: break-word; }
  blockquote { margin: 12px 0; padding: 10px 16px; background: var(--accent-soft);
    border-left: 4px solid var(--accent); border-radius: 0 var(--radius) var(--radius) 0; }
  blockquote.warn { background: var(--warn-soft); border-left-color: var(--warn); }
  blockquote p { margin: 6px 0; }
  .tbl { overflow-x: auto; margin: 12px 0 20px; border: 1px solid var(--line);
    border-radius: var(--radius); background: var(--surface); }
  table { border-collapse: collapse; width: 100%; font-size: 13.5px; }
  th, td { text-align: left; vertical-align: top; padding: 8px 12px; border-bottom: 1px solid var(--line); }
  th { background: var(--code); font-weight: 600; white-space: nowrap; position: sticky; top: 0; }
  tr:last-child td { border-bottom: 0; }
  td:first-child { font-weight: 500; }
  .cf { display: inline-block; font-size: 11px; font-weight: 700; padding: 0 5px; border-radius: 4px;
    border: 1px solid currentColor; vertical-align: 1px; }
  .cf-NV { color: var(--accent); } .cf-TT { color: var(--warn); } .cf-KT { color: var(--muted); }
  .rid { font-family: "Cascadia Code", Consolas, monospace; font-weight: 700; white-space: nowrap; }
  @media (max-width: 860px) {
    .wrap { grid-template-columns: 1fr; padding: 20px 16px 60px; gap: 8px; }
    nav { position: static; display: flex; flex-wrap: wrap; gap: 4px; }
    nav b { width: 100%; }
    h1 { font-size: 24px; }
  }
</style>
</head>
<body>
<div class="wrap">
<nav aria-label="Mục lục"><b>Mục lục</b>${toc.map((t) => `<a href="#${t.id}">${inline(t.text)}</a>`).join("")}</nav>
<main>
${body}
</main>
</div>
</body>
</html>
`;

writeFileSync(OUT, html);
process.stdout.write(`wrote ${OUT} (${title}; ${toc.length} sections)\n`);
