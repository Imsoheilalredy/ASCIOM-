// Client-side GIF89a LZW encoder with 216-color web cube + 40 grayscale ramp
export function encodeAnimatedGIF(
  frames: ImageData[],
  width: number,
  height: number,
  delayCs: number
): Blob {
  const bytes: number[] = [];
  const writeStr = (s: string) => {
    for (let i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i));
  };
  const write16 = (v: number) => bytes.push(v & 0xff, (v >> 8) & 0xff);

  const pal = new Uint8Array(256 * 3);
  let pi = 0;
  for (let r = 0; r < 6; r++) {
    for (let g = 0; g < 6; g++) {
      for (let b = 0; b < 6; b++) {
        pal[pi++] = r * 51;
        pal[pi++] = g * 51;
        pal[pi++] = b * 51;
      }
    }
  }
  for (let k = 0; k < 40; k++) {
    const v = Math.round((k / 39) * 255);
    pal[pi++] = v;
    pal[pi++] = v;
    pal[pi++] = v;
  }

  writeStr('GIF89a');
  write16(width);
  write16(height);
  bytes.push(0xf7, 0, 0);
  for (let i = 0; i < pal.length; i++) bytes.push(pal[i]);

  // Netscape 2.0 infinite loop extension
  bytes.push(0x21, 0xff, 0x0b);
  writeStr('NETSCAPE2.0');
  bytes.push(0x03, 0x01, 0, 0, 0);

  for (const img of frames) {
    bytes.push(0x21, 0xf9, 0x04, 0);
    write16(Math.max(2, delayCs));
    bytes.push(0, 0, 0x2c);
    write16(0);
    write16(0);
    write16(width);
    write16(height);
    bytes.push(0);

    const px = img.data;
    const n = width * height;
    const idx = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const r = px[i * 4];
      const g = px[i * 4 + 1];
      const b = px[i * 4 + 2];
      // Use grayscale ramp when near achromatic for smoother monochrome ASCII
      if (Math.abs(r - g) < 8 && Math.abs(g - b) < 8) {
        idx[i] = 216 + Math.min(39, Math.round(((r + g + b) / 765) * 39));
      } else {
        idx[i] =
          Math.round(r / 51) * 36 + Math.round(g / 51) * 6 + Math.round(b / 51);
      }
    }

    bytes.push(8);
    const clear = 256;
    const eoi = 257;
    let cs = 9;
    let nc = 258;
    const tbl = new Map<number, number>();
    const sub: number[] = [];
    let bb = 0;
    let bc = 0;

    const emit = (code: number) => {
      bb |= code << bc;
      bc += cs;
      while (bc >= 8) {
        sub.push(bb & 0xff);
        bb >>= 8;
        bc -= 8;
      }
    };

    emit(clear);
    let pref = idx[0];
    for (let i = 1; i < n; i++) {
      const k = idx[i];
      const key = (pref << 8) | k;
      const hit = tbl.get(key);
      if (hit !== undefined) {
        pref = hit;
      } else {
        emit(pref);
        if (nc < 4096) {
          tbl.set(key, nc++);
          if (nc > (1 << cs) && cs < 12) cs++;
        } else {
          emit(clear);
          tbl.clear();
          cs = 9;
          nc = 258;
        }
        pref = k;
      }
    }
    emit(pref);
    emit(eoi);
    if (bc > 0) sub.push(bb & 0xff);

    for (let pos = 0; pos < sub.length; pos += 255) {
      const cl = Math.min(255, sub.length - pos);
      bytes.push(cl);
      for (let j = 0; j < cl; j++) bytes.push(sub[pos + j]);
    }
    bytes.push(0);
  }

  bytes.push(0x3b);
  return new Blob([new Uint8Array(bytes)], { type: 'image/gif' });
}
