import fs from "node:fs";
import path from "node:path";
import { prisma } from "@/lib/prisma";

export async function pingDb(): Promise<{ ok: boolean; ms: number | null }> {
  const start = Date.now();
  try {
    let timer: NodeJS.Timeout | undefined;
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("DB ping timeout (5s)")), 5000);
    });

    const queryPromise = Promise.resolve(prisma.$queryRaw`SELECT 1`).catch((err) => {
      throw err;
    });

    try {
      await Promise.race([queryPromise, timeoutPromise]);
      const ms = Math.max(0, Date.now() - start);
      return { ok: true, ms };
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch {
    return { ok: false, ms: null };
  }
}

export function checkLogDir(dir: string | undefined): {
  ok: boolean;
  usedBytes: number | null;
  freeBytes: number | null;
} {
  if (!dir) {
    return { ok: false, usedBytes: null, freeBytes: null };
  }

  try {
    const probeFile = path.join(/*turbopackIgnore: true*/ dir, ".health-probe");
    fs.writeFileSync(probeFile, "probe", "utf8");
    try {
      fs.unlinkSync(probeFile);
    } catch {
      // ignore unlink failure if already gone
    }

    const files = fs.readdirSync(/*turbopackIgnore: true*/ dir);
    let usedBytes = 0;
    for (const file of files) {
      if (file.includes(".log")) {
        try {
          const stat = fs.statSync(path.join(/*turbopackIgnore: true*/ dir, file));
          if (stat.isFile()) {
            usedBytes += stat.size;
          }
        } catch {
          // ignore stat failure on a specific file
        }
      }
    }

    let freeBytes: number | null = null;
    if (typeof fs.statfsSync === "function") {
      const statfs = fs.statfsSync(/*turbopackIgnore: true*/ dir);
      freeBytes = Number(BigInt(statfs.bavail) * BigInt(statfs.bsize));
    }

    return { ok: true, usedBytes, freeBytes };
  } catch {
    return { ok: false, usedBytes: null, freeBytes: null };
  }
}
