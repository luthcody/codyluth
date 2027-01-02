import React, { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { GroupView } from '../../../lib/games/sessions';
import games from '../../games/games.module.scss';
import { SendLink } from '../../games/kit/invite';
import { Padlock } from '../../games/kit/locked';
import { ConfirmButton } from '../../games/kit/master';
import { Qr, joinUrl } from '../../games/kit/qr';
import CopyPeople from './copy-people';
import styles from './games.module.scss';
import type { Ask } from './panel';

const MAX_NAME = 24;

const day = (time: number) => new Date(time).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
const people = (count: number) => (count === 1 ? '1 person' : `${count || 'no'} people`);

/** One group: whether its games are on, and how to get people in. */
export default function GroupCard({
  group,
  busy,
  others,
  names,
  ask,
}: {
  group: GroupView;
  busy: boolean;
  /** Whether there are other groups to bring people over from. */
  others: boolean;
  /** Every group's name, by id. */
  names: Record<string, string>;
  ask: Ask;
}) {
  const router = useRouter();
  const [open, setOpen] = useState<'name' | 'people' | null>(null);
  const url = group.pass && joinUrl(null, group.pass);

  return (
    <section className={`${styles.group} ${group.on ? styles.on : ''}`} aria-label={group.name}>
      <header className={styles.state}>
        <Padlock className={styles.stateLock} />
        <div>
          <h2>{group.name}</h2>
          <p>
            <strong>{group.on ? 'On' : 'Off'}</strong>
            {group.on
              ? ` since ${day(group.since!)}. ${group.running === 1 ? 'One game is' : `${group.running || 'No'} games are`} being played.`
              : `. Nobody can get in. ${people(group.people).replace(/^n/, 'N')} in its photos.`}
          </p>
        </div>
      </header>

      {url ? (
        <>
          <div className={styles.invite}>
            <Qr value={url} className={styles.qr} />
            <div>
              <h3>Scan to join {group.name}</h3>
              <p>The code and the link work until you turn {group.name} off. Anyone who has either one can get in, so only share them with this group.</p>
              <div className={games.inline}>
                <SendLink url={url} group={group.name} className={games.primary} />
                {/* This device can only be in one group at a time, so this moves it to this one. */}
                <button className={games.secondary} disabled={busy} onClick={async () => (await ask({ type: 'enter' })) && router.push('/games')}>
                  Go to the games
                </button>
              </div>
            </div>
          </div>
          <ConfirmButton
            className={games.secondary}
            disabled={busy}
            question={group.running ? `${group.name} is playing. Lock them all out?` : `Lock out every ${group.name} phone and TV?`}
            yes="Turn off"
            onConfirm={() => ask({ type: 'off' })}
          >
            Turn {group.name} off
          </ConfirmButton>
          <p className={games.hint}>Photos, drawings and leaderboards are kept. Next time, everyone scans a new code.</p>
        </>
      ) : (
        <button className={`${games.primary} ${styles.go}`} onClick={() => ask({ type: 'on' })} disabled={busy}>
          {busy ? 'One moment...' : `Turn ${group.name} on`}
        </button>
      )}

      {open === 'name' ? (
        <NameForm
          label="Rename this group"
          save="Save"
          start={group.name}
          busy={busy}
          onSave={async (name) => {
            if (await ask({ type: 'rename', name })) setOpen(null);
          }}
          onCancel={() => setOpen(null)}
        />
      ) : open === 'people' ? (
        <CopyPeople group={group} names={names} busy={busy} ask={ask} onClose={() => setOpen(null)} />
      ) : (
        <div className={styles.more}>
          {others && (
            <button className={games.textButton} onClick={() => setOpen('people')}>
              Add people from another group
            </button>
          )}
          <button className={games.textButton} onClick={() => setOpen('name')}>
            Rename
          </button>
        </div>
      )}
    </section>
  );
}

export function NameForm({
  label,
  save,
  start = '',
  busy,
  onSave,
  onCancel,
}: {
  label: string;
  save: string;
  start?: string;
  busy: boolean;
  onSave: (name: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(start);
  return (
    <form
      className={styles.nameForm}
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        onSave(name);
      }}
    >
      <label>
        {label}
        <input className={games.input} value={name} maxLength={MAX_NAME} autoFocus autoComplete="off" onChange={(event) => setName(event.target.value)} />
      </label>
      <div className={games.inline}>
        <button className={games.primary} disabled={busy || !name.trim()}>
          {save}
        </button>
        <button type="button" className={games.secondary} disabled={busy} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
