import { randomInt } from "crypto";
import { ALPHABET } from "./cert-code-format";

function block(len: number): string {
  let s = "";
  for (let i = 0; i < len; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return s;
}

/** Public credential code, e.g. "LH-7K3D-9QX2". ~1e12 space per two blocks. */
export function generateCertCode(): string {
  return `LH-${block(4)}-${block(4)}`;
}

export { normalizeCertCode } from "./cert-code-format";
