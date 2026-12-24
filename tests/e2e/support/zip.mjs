// Đóng zip kiểu lưu thẳng, đủ cho gói mẫu. Không cần thêm thư viện.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { crc32 } from "node:zlib";

const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };

/** entries: [[tên, Buffer]] */
export function zip(entries) {
  const body = [], central = [];
  let offset = 0;
  for (const [name, data] of entries) {
    const n = Buffer.from(name, "utf8");
    const meta = Buffer.concat([u16(20), u16(0x800), u16(0), u16(0), u16(0x21), u32(crc32(data)), u32(data.length), u32(data.length), u16(n.length), u16(0)]);
    const local = Buffer.concat([u32(0x04034b50), meta, n, data]);
    central.push(Buffer.concat([u32(0x02014b50), u16(20), meta, u16(0), u16(0), u16(0), u32(0), u32(offset), n]));
    body.push(local);
    offset += local.length;
  }
  const dir = Buffer.concat(central);
  return Buffer.concat([...body, dir, u32(0x06054b50), u16(0), u16(0), u16(entries.length), u16(entries.length), u32(dir.length), u32(offset), u16(0)]);
}
export function zipFolder(root, prefix = "") {
  const out = [];
  for (const n of readdirSync(join(root, prefix)).sort()) {
    const p = prefix ? `${prefix}/${n}` : n;
    if (statSync(join(root, p)).isDirectory()) out.push(...zipFolder(root, p));
    else out.push([p, readFileSync(join(root, p))]);
  }
  return out;
}
