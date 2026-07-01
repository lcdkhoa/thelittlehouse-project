import assert from "node:assert";
import { createRequire } from "node:module";

// `config.ts` (imported transitively by momo.ts) opens with `import "server-only"`,
// whose default (CJS) entry throws outside the Next bundler. Under tsx we stub it to a
// no-op so the module can load; the marker has no runtime behavior to exercise here.
const require = createRequire(import.meta.url);
type ModuleWithLoader = { _load: (...args: unknown[]) => unknown };
const Module = require("node:module") as ModuleWithLoader;
const origLoad = Module._load.bind(Module);
Module._load = (...args: unknown[]) => (args[0] === "server-only" ? {} : origLoad(...args));

const ACCESS = process.env.MOMO_ACCESS_KEY || "ACCESSKEY";
const SECRET = process.env.MOMO_SECRET_KEY || "SECRETKEY";
let passed = 0;
function check(n: string, f: () => void) {
  f();
  passed++;
  console.log("✓", n);
}

async function main() {
  const { signMomo, buildIpnSignatureBase, momoProvider } =
    await import("../src/lib/payments/momo");

  check("signMomo is HMAC-SHA256 hex", () => {
    const s = signMomo("amount=99000&orderId=O1", SECRET);
    assert.match(s, /^[0-9a-f]{64}$/);
  });

  check("verifyIpn accepts a correctly-signed success payload (resultCode 0)", () => {
    const p: Record<string, string> = {
      partnerCode: "MOMOTEST",
      orderId: "ORDER123",
      requestId: "REQ1",
      amount: "99000",
      orderInfo: "goi premium",
      orderType: "momo_wallet",
      transId: "MT777",
      resultCode: "0",
      message: "ok",
      payType: "qr",
      responseTime: "1700000000000",
      extraData: "",
    };
    p.signature = signMomo(buildIpnSignatureBase(p, ACCESS), SECRET);
    const r = momoProvider.verifyIpn(p);
    assert.equal(r.valid, true);
    assert.equal(r.success, true);
    assert.equal(r.orderCode, "ORDER123");
    assert.equal(r.amount, 99000);
    assert.equal(r.gatewayTxnRef, "MT777");
  });

  check("verifyIpn rejects tampered amount", () => {
    const p: Record<string, string> = {
      partnerCode: "MOMOTEST",
      orderId: "ORDER123",
      requestId: "REQ1",
      amount: "99000",
      orderInfo: "x",
      orderType: "momo_wallet",
      transId: "MT777",
      resultCode: "0",
      message: "ok",
      payType: "qr",
      responseTime: "1700000000000",
      extraData: "",
    };
    p.signature = signMomo(buildIpnSignatureBase(p, ACCESS), SECRET);
    p.amount = "1";
    assert.equal(momoProvider.verifyIpn(p).valid, false);
  });

  check("verifyIpn marks nonzero resultCode as not success", () => {
    const p: Record<string, string> = {
      partnerCode: "MOMOTEST",
      orderId: "ORDER123",
      requestId: "REQ1",
      amount: "99000",
      orderInfo: "x",
      orderType: "momo_wallet",
      transId: "0",
      resultCode: "1006",
      message: "denied",
      payType: "",
      responseTime: "1700000000000",
      extraData: "",
    };
    p.signature = signMomo(buildIpnSignatureBase(p, ACCESS), SECRET);
    const r = momoProvider.verifyIpn(p);
    assert.equal(r.valid, true);
    assert.equal(r.success, false);
  });

  console.log(`\n${passed} checks passed`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
