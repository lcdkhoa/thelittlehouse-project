import { generateCertCode } from "../src/lib/cert-code";

const RE = /^LH-[0-9ABCDEFGHJKMNPQRSTVWXYZ]{4}-[0-9ABCDEFGHJKMNPQRSTVWXYZ]{4}$/;
let failed = 0;

for (let i = 0; i < 1000; i++) {
  const code = generateCertCode();
  if (!RE.test(code)) {
    console.error(`  ✗ bad code format: ${code}`);
    failed++;
    break;
  }
}

const seen = new Set<string>();
let dupes = 0;
for (let i = 0; i < 100_000; i++) {
  const c = generateCertCode();
  if (seen.has(c)) dupes++;
  seen.add(c);
}
if (dupes > 5) {
  console.error(`  ✗ too many collisions in 100k samples: ${dupes}`);
  failed++;
}

if (failed) process.exit(1);
console.log(`✓ cert code format valid; ${dupes} collisions / 100k samples.`);
