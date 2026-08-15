import { randomInt } from "crypto";

// Crockford base32 minus ambiguous glyphs (already excludes I, L, O, U).
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

function block(len: number): string {
  let s = "";
  for (let i = 0; i < len; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return s;
}

/** Public credential code, e.g. "LH-7K3D-9QX2". ~1e12 space per two blocks. */
export function generateCertCode(): string {
  return `LH-${block(4)}-${block(4)}`;
}

/**
 * Đưa thứ người ta GÕ VÀO về đúng dạng mã, hoặc `null` nếu không thể (D-388).
 *
 * Trang `/verify` cho nhập mã in trên tờ chứng chỉ, nên phải chịu được cách gõ
 * thật: chữ thường, thiếu gạch nối, thiếu tiền tố `LH`, thừa khoảng trắng.
 *
 * I/L/O được sửa thành 1/1/0 vì `ALPHABET` **không chứa** chúng — gặp là chắc
 * chắn gõ nhầm, và sửa không thể va vào một mã hợp lệ khác. `U` cũng bị loại
 * khỏi bảng chữ nhưng KHÔNG ánh xạ về đâu, nên mã có `U` bị từ chối.
 */
export function normalizeCertCode(input: string): string | null {
  const cleaned = input
    .toUpperCase()
    .replace(/[\s-]/g, "")
    .replace(/[IL]/g, "1")
    .replace(/O/g, "0");

  // Tiền tố tuỳ chọn: người cầm tờ giấy hay chỉ gõ hai khối. Quyết định bằng ĐỘ
  // DÀI chứ không bằng "thấy tiền tố thì cắt": bảng chữ có cả `1` và `H`, nên
  // mã thật có thể bắt đầu bằng "1H" (và "LH" cũng thành "1H" sau bước sửa
  // glyph ở trên) — cắt mù quáng sẽ từ chối oan đúng những mã đó.
  const body = cleaned.length === 10 ? cleaned.replace(/^(?:LH|1H)/, "") : cleaned;
  if (body.length !== 8) return null;
  if (!new RegExp(`^[${ALPHABET}]{8}$`).test(body)) return null;

  return `LH-${body.slice(0, 4)}-${body.slice(4)}`;
}
