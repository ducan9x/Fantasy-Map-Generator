const prefixes =
  "Thanh Huyền Bạch Tử Vân Ngọc Kim Bích Hàn Xích Thiên Linh Nguyệt Lạc Cửu Thương Hạo Tĩnh Trường Minh".split(" ");
const roots = "Sơn Hải Lĩnh Uyên Châu Khê Hà Phong Trúc Tuyền Dương Lâm Môn Long Đài Giang Trì Hạc Vũ Sa".split(" ");

export function cultivationName(value = Math.floor(Math.random() * prefixes.length * roots.length)): string {
  return `${prefixes[value % prefixes.length]} ${roots[Math.floor(value / prefixes.length) % roots.length]}`;
}

function hasNonAscii(name: string): boolean {
  for (let index = 0; index < name.length; index++) if (name.charCodeAt(index) > 127) return true;
  return false;
}

export function oldPlaceLabel(name: string, kind: string, suffix = ""): string | undefined {
  if (!options.map.cultivation || options.map.cultivationNames || !name || hasNonAscii(name)) return;
  let hash = 2166136261;
  for (const letter of kind + name) hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619);
  return `${cultivationName(hash >>> 0)} ${suffix}`.trim();
}
