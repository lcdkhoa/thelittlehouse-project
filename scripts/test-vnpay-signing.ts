import assert from "node:assert";
import { createRequire } from "node:module";

// `config.ts` (imported transitively by vnpay.ts) opens with `import "server-only"`,
// whose default (CJS) entry throws outside the Next bundler. Under tsx we stub it to a
// no-op so the module can load; the marker has no runtime behavior to exercise here.
const require = createRequire(import.meta.url);
type ModuleWithLoader = { _load: (...args: unknown[]) => unknown };
const Module = require("node:module") as ModuleWithLoader;
const origLoad = Module._load.bind(Module);
Module._load = (...args: unknown[]) => (args[0] === "server-only" ? {} : origLoad(...args));

const SECRET = process.env.VNPAY_HASH_SECRET || "TESTSECRET";
let passed = 0;
function check(n: string, f: () => void) {
  f();
  passed++;
  console.log("✓", n);
}

async function main() {
  const { signVnpParams, vnpayProvider } = await import("../src/lib/payments/vnpay");

  check("signVnpParams sorts keys before signing (order-independent)", () => {
    const a = signVnpParams({ vnp_Amount: "100", vnp_TxnRef: "T1" }, SECRET);
    const b = signVnpParams({ vnp_TxnRef: "T1", vnp_Amount: "100" }, SECRET);
    assert.equal(a, b);
    assert.match(a, /^[0-9a-f]{128}$/); // SHA512 hex
  });

  check("verifyIpn accepts a correctly-signed success payload", () => {
    const params: Record<string, string> = {
      vnp_TxnRef: "ORDER123",
      vnp_Amount: "9900000",
      vnp_ResponseCode: "00",
      vnp_TransactionNo: "GW999",
      vnp_TransactionStatus: "00",
    };
    params.vnp_SecureHash = signVnpParams(params, SECRET);
    const r = vnpayProvider.verifyIpn(params);
    assert.equal(r.valid, true);
    assert.equal(r.success, true);
    assert.equal(r.orderCode, "ORDER123");
    assert.equal(r.amount, 99000); // VND = vnp_Amount / 100
    assert.equal(r.gatewayTxnRef, "GW999");
  });

  check("verifyIpn rejects a tampered payload", () => {
    const params: Record<string, string> = {
      vnp_TxnRef: "ORDER123",
      vnp_Amount: "9900000",
      vnp_ResponseCode: "00",
    };
    params.vnp_SecureHash = signVnpParams(params, SECRET);
    params.vnp_Amount = "100"; // tamper after signing
    assert.equal(vnpayProvider.verifyIpn(params).valid, false);
  });

  check("verifyIpn marks non-00 response as not success", () => {
    const params: Record<string, string> = {
      vnp_TxnRef: "ORDER123",
      vnp_Amount: "9900000",
      vnp_ResponseCode: "24",
      vnp_TransactionStatus: "02",
    };
    params.vnp_SecureHash = signVnpParams(params, SECRET);
    const r = vnpayProvider.verifyIpn(params);
    assert.equal(r.valid, true);
    assert.equal(r.success, false);
  });

  console.log(`\n${passed} checks passed`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
