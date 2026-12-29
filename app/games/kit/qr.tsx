import React, { useEffect, useState } from 'react';
import { renderSVG } from 'uqr';
import { api } from '../guess-who/api';

/**
 * The address for a QR code that signs a phone in and takes it straight into a game,
 * or to the games page when there's no code. Null until it's ready.
 * The pass goes after the #, which browsers never send to a server or keep in its logs.
 */
export function useJoinUrl(code: string | null) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let stopped = false;
    const load = () =>
      api(`/session/pass${code ? `?room=${encodeURIComponent(code)}` : ''}`).then(
        ({ pass }) => stopped || setUrl(`${window.location.origin}/games/join#${code || ''}.${pass}`),
        () => undefined,
      );
    load();
    // The pass on a waiting screen changes every day, and a TV can be left on for longer.
    const timer = code ? undefined : setInterval(load, 6 * 60 * 60 * 1000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [code]);
  return url;
}

/** Draws a QR code. It keeps its place while the address is being fetched. */
export function Qr({ value, className }: { value: string | null; className?: string }) {
  if (!value) return <span className={className} aria-hidden="true" />;
  const svg = renderSVG(value, { border: 2, ecc: 'L' });
  return (
    // eslint-disable-next-line @next/next/no-img-element -- drawn here, nothing to download
    <img className={className} alt="Code to scan with a phone" src={`data:image/svg+xml,${encodeURIComponent(svg)}`} />
  );
}

/** A QR code that lets a phone into one game without typing the family code or the game code. */
export function JoinQr({ code, className }: { code: string | null; className?: string }) {
  return <Qr value={useJoinUrl(code)} className={className} />;
}
