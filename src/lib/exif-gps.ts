export interface ExifGpsCoords {
  lat: number;
  lng: number;
}

function readAscii(view: DataView, offset: number, length: number): string {
  let out = "";
  const end = Math.min(view.byteLength, offset + length);
  for (let i = offset; i < end; i++) {
    const code = view.getUint8(i);
    if (code === 0) break;
    out += String.fromCharCode(code);
  }
  return out;
}

function readRational(
  view: DataView,
  offset: number,
  littleEndian: boolean
): number | null {
  if (offset < 0 || offset + 8 > view.byteLength) return null;
  const num = view.getUint32(offset, littleEndian);
  const den = view.getUint32(offset + 4, littleEndian);
  if (!den) return null;
  return num / den;
}

function readDms(
  view: DataView,
  offset: number,
  littleEndian: boolean
): number | null {
  const deg = readRational(view, offset, littleEndian);
  const min = readRational(view, offset + 8, littleEndian);
  const sec = readRational(view, offset + 16, littleEndian);
  if (deg === null || min === null || sec === null) return null;
  return deg + min / 60 + sec / 3600;
}

/**
 * Extracts GPS latitude/longitude from a JPEG file's EXIF APP1 header before
 * canvas resizing strips metadata. Returns null safely for PNG/WebP or photos
 * without GPS tags.
 */
export async function extractExifGps(file: File): Promise<ExifGpsCoords | null> {
  try {
    if (!file || (file.type && !file.type.includes("jpeg") && !file.type.includes("jpg"))) {
      return null;
    }

    // EXIF APP1 sits near the start of the file; read up to 256 KB
    const slice = file.slice(0, 262144);
    const buffer = await slice.arrayBuffer();
    const view = new DataView(buffer);

    if (view.byteLength < 12 || view.getUint16(0, false) !== 0xffd8) {
      return null;
    }

    let offset = 2;
    while (offset + 4 <= view.byteLength) {
      const marker = view.getUint16(offset, false);
      if ((marker & 0xff00) !== 0xff00) break;
      if (marker === 0xffda || marker === 0xffd9) break;

      const segmentLength = view.getUint16(offset + 2, false);
      if (segmentLength < 2) break;

      if (marker === 0xffe1) {
        const exifHeaderOffset = offset + 4;
        if (exifHeaderOffset + 14 > view.byteLength) return null;
        if (readAscii(view, exifHeaderOffset, 4) !== "Exif") {
          offset += 2 + segmentLength;
          continue;
        }

        const tiffOffset = exifHeaderOffset + 6;
        const endianTag = view.getUint16(tiffOffset, false);
        const littleEndian = endianTag === 0x4949;
        if (!littleEndian && endianTag !== 0x4d4d) return null;

        if (view.getUint16(tiffOffset + 2, littleEndian) !== 42) return null;
        const ifd0Rel = view.getUint32(tiffOffset + 4, littleEndian);
        const ifd0Offset = tiffOffset + ifd0Rel;
        if (ifd0Offset + 2 > view.byteLength) return null;

        const entryCount = view.getUint16(ifd0Offset, littleEndian);
        let gpsIfdOffset: number | null = null;

        for (let i = 0; i < entryCount; i++) {
          const entryOffset = ifd0Offset + 2 + i * 12;
          if (entryOffset + 12 > view.byteLength) break;
          const tag = view.getUint16(entryOffset, littleEndian);
          if (tag === 0x8825) {
            gpsIfdOffset = tiffOffset + view.getUint32(entryOffset + 8, littleEndian);
            break;
          }
        }

        if (gpsIfdOffset === null || gpsIfdOffset + 2 > view.byteLength) {
          return null;
        }

        const gpsCount = view.getUint16(gpsIfdOffset, littleEndian);
        let latRef = "";
        let lngRef = "";
        let latVal: number | null = null;
        let lngVal: number | null = null;

        for (let i = 0; i < gpsCount; i++) {
          const entryOffset = gpsIfdOffset + 2 + i * 12;
          if (entryOffset + 12 > view.byteLength) break;
          const tag = view.getUint16(entryOffset, littleEndian);
          const count = view.getUint32(entryOffset + 4, littleEndian);

          if (tag === 1) {
            latRef = readAscii(view, entryOffset + 8, Math.min(4, count)).toUpperCase();
          } else if (tag === 2 && count === 3) {
            const valOffset = tiffOffset + view.getUint32(entryOffset + 8, littleEndian);
            latVal = readDms(view, valOffset, littleEndian);
          } else if (tag === 3) {
            lngRef = readAscii(view, entryOffset + 8, Math.min(4, count)).toUpperCase();
          } else if (tag === 4 && count === 3) {
            const valOffset = tiffOffset + view.getUint32(entryOffset + 8, littleEndian);
            lngVal = readDms(view, valOffset, littleEndian);
          }
        }

        if (latVal === null || lngVal === null) return null;

        const lat = latRef === "S" ? -latVal : latVal;
        const lng = lngRef === "W" ? -lngVal : lngVal;

        if (
          !Number.isFinite(lat) ||
          !Number.isFinite(lng) ||
          lat < -90 ||
          lat > 90 ||
          lng < -180 ||
          lng > 180 ||
          (lat === 0 && lng === 0)
        ) {
          return null;
        }

        return {
          lat: Number(lat.toFixed(6)),
          lng: Number(lng.toFixed(6)),
        };
      }

      offset += 2 + segmentLength;
    }

    return null;
  } catch {
    return null;
  }
}
