import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
};

export function resolveDocPath(root: string, urlPath: string): string | null {
  let pathname = urlPath.split(/[?#]/, 1)[0] ?? "/";
  try {
    pathname = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (pathname.includes("\0")) return null;

  const rel = pathname === "/" || pathname === "" ? "viewer.html" : pathname.replace(/^\/+/, "");
  if (!rel || rel.includes("..")) return null;

  const absRoot = path.resolve(root);
  const candidate = path.resolve(absRoot, rel);
  const relFromRoot = path.relative(absRoot, candidate);
  if (!relFromRoot || relFromRoot.startsWith("..") || path.isAbsolute(relFromRoot)) {
    return null;
  }
  return candidate;
}

export function startServer(port = 4010): http.Server {
  const docsRoot = path.resolve(process.cwd(), "docs", "api");

  const server = http.createServer((req, res) => {
    const urlPath = req.url ?? "/";
    const filePath = resolveDocPath(docsRoot, urlPath);
    if (!filePath || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = CONTENT_TYPES[ext];
    if (!contentType) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }

    const content = fs.readFileSync(filePath);
    res.writeHead(200, { "Content-Type": contentType });
    res.end(content);
  });

  server.listen(port, "127.0.0.1", () => {
    console.log(`API docs viewer running at http://127.0.0.1:${port}/`);
  });

  return server;
}

function isMainModule(): boolean {
  if (!process.argv[1]) return false;
  return path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
}

if (isMainModule()) {
  startServer();
}
