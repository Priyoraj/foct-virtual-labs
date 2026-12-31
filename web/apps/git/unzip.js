// Reads a .zip file: stored and deflated entries
export async function unzip(data) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength), out = [];
  let end = data.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("this is not a .zip file");
  let at = view.getUint32(end + 16, true);
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error("the .zip file is damaged");
    const method = view.getUint16(at + 10, true), size = view.getUint32(at + 20, true), names = view.getUint16(at + 28, true), start = view.getUint32(at + 42, true), name = new TextDecoder().decode(data.subarray(at + 46, at + 46 + names)).replace(/\\/g, "/");
    const from = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true), raw = data.subarray(from, from + size);
    at += 46 + names + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    if (name.split("/").includes("..") || name.startsWith("/")) continue;
    if (method === 0) out.push({ name, data: raw.slice() });
    else if (method === 8) out.push({ name, data: new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer()) });
    else throw new Error(`${name} is packed in a way that is not supported`);
  }
  return out;
}
