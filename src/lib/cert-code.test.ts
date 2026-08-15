import { describe, expect, it } from "vitest";
import { generateCertCode, normalizeCertCode } from "./cert-code";

/** Migrated from scripts/check-cert-code.ts (smaller sample for speed). */
const RE = /^LH-[0-9ABCDEFGHJKMNPQRSTVWXYZ]{4}-[0-9ABCDEFGHJKMNPQRSTVWXYZ]{4}$/;

describe("generateCertCode", () => {
  it("always matches the LH-XXXX-XXXX Crockford-base32 format", () => {
    for (let i = 0; i < 1000; i++) {
      expect(generateCertCode()).toMatch(RE);
    }
  });

  it("never uses the excluded ambiguous glyphs I/L/O/U in the random blocks", () => {
    // Only inspect the two random blocks — the fixed "LH-" prefix legitimately
    // contains an L/H.
    const blocks = Array.from({ length: 200 }, generateCertCode)
      .flatMap((c) => c.split("-").slice(1))
      .join("");
    expect(blocks).not.toMatch(/[ILOU]/);
  });

  it("is effectively collision-free across a large sample", () => {
    const seen = new Set<string>();
    let dupes = 0;
    for (let i = 0; i < 20_000; i++) {
      const c = generateCertCode();
      if (seen.has(c)) dupes++;
      seen.add(c);
    }
    expect(dupes).toBeLessThanOrEqual(1);
  });
});

describe("normalizeCertCode", () => {
  it("accepts a code exactly as it is printed on the certificate", () => {
    expect(normalizeCertCode("LH-7K3D-9QX2")).toBe("LH-7K3D-9QX2");
  });

  it("accepts the code typed in lower case", () => {
    expect(normalizeCertCode("lh-7k3d-9qx2")).toBe("LH-7K3D-9QX2");
  });

  it("accepts the code with no dashes at all", () => {
    expect(normalizeCertCode("LH7K3D9QX2")).toBe("LH-7K3D-9QX2");
  });

  it("accepts the code without the LH prefix", () => {
    // Người cầm tờ chứng chỉ hay chỉ gõ hai khối, bỏ tiền tố.
    expect(normalizeCertCode("7K3D-9QX2")).toBe("LH-7K3D-9QX2");
    expect(normalizeCertCode("7K3D9QX2")).toBe("LH-7K3D-9QX2");
  });

  it("ignores spaces anywhere in the code", () => {
    expect(normalizeCertCode("  LH 7K3D 9QX2 ")).toBe("LH-7K3D-9QX2");
  });

  it("repairs the glyphs Crockford base32 leaves out", () => {
    // Bảng chữ sinh mã KHÔNG chứa I, L, O, U — nên gặp chúng chắc chắn là người
    // gõ nhầm 1 và 0, sửa được mà không thể va vào một mã hợp lệ khác.
    expect(normalizeCertCode("LH-I23O-4567")).toBe("LH-1230-4567");
    expect(normalizeCertCode("LH-l23o-4567")).toBe("LH-1230-4567");
  });

  it("rejects a code that is the wrong length", () => {
    expect(normalizeCertCode("LH-7K3D-9QX")).toBeNull();
    expect(normalizeCertCode("LH-7K3D-9QX23")).toBeNull();
  });

  it("rejects letters the alphabet cannot repair", () => {
    // U bị loại khỏi bảng chữ CÓ CHỦ Ý và không ánh xạ về đâu cả.
    expect(normalizeCertCode("LH-U23D-4567")).toBeNull();
  });

  it("rejects empty or junk input instead of guessing", () => {
    expect(normalizeCertCode("")).toBeNull();
    expect(normalizeCertCode("   ")).toBeNull();
    expect(normalizeCertCode("chứng chỉ của tôi")).toBeNull();
  });

  it("does not eat the first block when it happens to start like the prefix", () => {
    // Bảng chữ không có L, nhưng CÓ 1 và H — nên tồn tại mã thật bắt đầu bằng
    // "1H". Nếu bước bỏ tiền tố cứ thấy "1H" là cắt, mã đó gõ thiếu tiền tố sẽ
    // bị từ chối oan.
    expect(normalizeCertCode("1H3D9QX2")).toBe("LH-1H3D-9QX2");
    expect(normalizeCertCode("1H3D-9QX2")).toBe("LH-1H3D-9QX2");
    expect(normalizeCertCode("LH-1H3D-9QX2")).toBe("LH-1H3D-9QX2");
  });

  it("round-trips every code the generator produces", () => {
    for (let i = 0; i < 500; i++) {
      const code = generateCertCode();
      expect(normalizeCertCode(code)).toBe(code);
      expect(normalizeCertCode(code.toLowerCase().replace(/-/g, ""))).toBe(code);
    }
  });
});
