'use client';

import React, { useEffect, useState } from 'react';
import styles from './telephone.module.scss';
import { Op, SIZES } from '../sketch/ink';
import { fetchPicture } from './picture';

/**
 * A finished drawing as a plain, still picture. The vote shows every drawing of the game at
 * once, far too many for the moving pad, so this one is just lines.
 */
export function Thumb({ sheet, className = '' }: { sheet: string; className?: string }) {
  const [loaded, setLoaded] = useState<{ sheet: string; ops: Op[] } | null>(null);
  useEffect(() => {
    let stopped = false;
    fetchPicture(sheet).then(
      (ops) => stopped || setLoaded({ sheet, ops }),
      () => stopped || setLoaded({ sheet, ops: [] }),
    );
    return () => {
      stopped = true;
    };
  }, [sheet]);
  const ops = loaded?.sheet === sheet ? loaded.ops : [];
  return (
    <div className={`${styles.pad} ${styles.thumb} ${className}`}>
      <svg className={styles.canvas} viewBox="0 0 1000 1000" role="img" aria-label="A drawing">
        {ops.map((op, i) => {
          const color = `var(--ink${op[2]})`;
          const width = SIZES[op[3] as number] || SIZES[1];
          const points = op.slice(4) as number[];
          // A tap is a dot.
          if (points.length <= 2 || (points.length === 4 && points[0] === points[2] && points[1] === points[3])) {
            return <circle key={i} cx={points[0]} cy={points[1]} r={width / 2} fill={color} />;
          }
          const pairs: string[] = [];
          for (let p = 0; p + 1 < points.length; p += 2) pairs.push(`${points[p]},${points[p + 1]}`);
          return <polyline key={i} points={pairs.join(' ')} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />;
        })}
      </svg>
    </div>
  );
}
