'use client';

import React from 'react';
import { toast } from 'react-toastify';
import games from '../games.module.scss';
import { useGroup } from './group';
import { useJoinUrl } from './qr';

/**
 * Sends someone who can't see a QR code the same way in, as a link: the phone's own share sheet,
 * or a copy where there isn't one. It works for as long as the QR code does.
 */
export function SendLink({ url, group = '', className = games.secondary }: { url: string | null; group?: string; className?: string }) {
  const send = async () => {
    if (!url) return;
    try {
      if (navigator.share) await navigator.share({ title: `${group} games`.trim(), text: `You're invited to the ${group} games.`.replace('  ', ' '), url });
      else {
        await navigator.clipboard.writeText(url);
        toast.success('Invite link copied');
      }
    } catch (error: any) {
      if (error.name !== 'AbortError') toast.info(`Send this link: ${url}`, { autoClose: false });
    }
  };
  return (
    <button type="button" className={className} onClick={send} disabled={!url}>
      Send invite link
    </button>
  );
}

/** An invite to one game, or to the games page without a code. */
export function InviteLink({ code, className }: { code: string | null; className?: string }) {
  return <SendLink url={useJoinUrl(code)} group={useGroup()?.name} className={className} />;
}
