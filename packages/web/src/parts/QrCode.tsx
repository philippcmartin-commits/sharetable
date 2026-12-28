import { useMemo } from 'react';
import { encodeQr } from './qr.ts';
import styles from './QrCode.module.css';

/** A QR code of `text` as one path, with four empty modules around it. */
export function QrCode({ text, label, otherwise }: { text: string; label: string; /** Said if the text is too long for a code. */ otherwise: string }) {
  const code = useMemo(() => {
    try {
      const matrix = encodeQr(text);
      const margin = 4;
      const parts: string[] = [];
      for (let y = 0; y < matrix.length; y++) {
        const row = matrix[y] ?? [];
        let x = 0;
        while (x < row.length) {
          if (row[x] !== true) {
            x++;
            continue;
          }
          let length = 1;
          while (row[x + length] === true) length++;
          parts.push(`M${x + margin} ${y + margin}h${length}v1h-${length}z`);
          x += length;
        }
      }
      return { size: matrix.length + margin * 2, d: parts.join('') };
    } catch {
      return null;
    }
  }, [text]);
  if (!code) {
    return <p className={styles['tooLong']}>{otherwise}</p>;
  }
  return (
    <svg className={styles['qr']} viewBox={`0 0 ${code.size} ${code.size}`} role="img" aria-label={label}
      shapeRendering="crispEdges">
      <path d={code.d} />
    </svg>
  );
}
