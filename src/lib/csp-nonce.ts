/**
 * Nonce cho từng request (D-457 H4). Web Crypto có sẵn cả ở edge (proxy) lẫn Node.
 * 16 byte ngẫu nhiên ⇒ base64 dài 24 ký tự, khớp `buildScriptPolicy`.
 */
export function createNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}
