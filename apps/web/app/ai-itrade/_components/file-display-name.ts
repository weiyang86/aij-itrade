/** Display compatibility only: never changes FileAsset/history/hash/ownership.
 * Old uploads sometimes lost C1 bytes during sanitization; those cannot be
 * reconstructed reliably. Mark that condition rather than inventing a name. */
export function displayFileName(raw: string): string {
  if (!Array.from(raw).every(c => c.codePointAt(0)! <= 255)) return raw;
  const signatures = raw.match(/[\u00c2-\u00f4][\u0080-\u00bf]/g)?.length ?? 0;
  if (!signatures) return raw;
  try {
    const decoded = new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(raw, c => c.charCodeAt(0)));
    return /[\u3400-\u9fff]/u.test(decoded) ? decoded : raw;
  }
  catch {
    if (signatures < 2) return raw;
    const extension = /\.([a-z0-9]{1,8})$/i.exec(raw)?.[1].toUpperCase();
    return `${extension ?? "已上传"} 文件（名称编码异常，请重新确认）`;
  }
}
