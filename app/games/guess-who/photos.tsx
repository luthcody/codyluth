'use client';

import React, { ChangeEvent, useEffect, useState } from 'react';
import { BOARD_SIZE, Focus, Person } from '../../../lib/games/types';
import styles from '../games.module.scss';
import { api, sendJson, showError } from './api';
import Face from './face';

const MAX_SIDE = 900;

/** Shrinks a photo. Redrawing it also drops hidden details such as where it was taken. */
async function shrink(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#fff'; // see-through images would otherwise turn black
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    if (!blob) throw new Error();
    return blob;
  } catch {
    throw new Error(`Couldn't open ${file.name}. Try saving it as a JPEG first.`);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** "grandma-sue.jpg" becomes "Grandma Sue"; camera names like IMG_2041 are ignored. */
function nameFromFile(fileName: string) {
  const name = fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
  if (/\d{3,}/.test(name) || /^(img|image|photo|dsc|pxl)\b/i.test(name)) return '';
  return name.replace(/(^|\s)\S/g, (letter) => letter.toUpperCase());
}

export default function Photos({ onDone }: { onDone: () => void }) {
  const [people, setPeople] = useState<Person[] | null>(null);
  const [progress, setProgress] = useState('');
  const [editing, setEditing] = useState<string | null>(null);

  useEffect(() => {
    api('/people').then((result) => setPeople(result.people), showError);
  }, []);

  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    for (let i = 0; i < files.length; i++) {
      setProgress(`Adding ${i + 1} of ${files.length}...`);
      try {
        const body = await shrink(files[i]);
        const name = encodeURIComponent(nameFromFile(files[i].name));
        const { person } = await api(`/people?name=${name}`, {
          method: 'POST',
          headers: { 'Content-Type': 'image/jpeg' },
          body,
        });
        setPeople((current) => [...(current || []), person]);
      } catch (error) {
        showError(error);
      }
    }
    setProgress('');
  };

  const save = async (id: string, changes: { name?: string; focus?: Focus }) => {
    try {
      const { person } = await api(`/people/${id}`, sendJson('PATCH', changes));
      setPeople((current) => current!.map((p) => (p.id === id ? person : p)));
      return true;
    } catch (error) {
      showError(error);
      return false;
    }
  };

  const remove = async (person: Person) => {
    if (!window.confirm(`Remove ${person.name} and their photo?`)) return;
    try {
      await api(`/people/${person.id}`, { method: 'DELETE' });
      setPeople((current) => current!.filter((p) => p.id !== person.id));
      setEditing(null);
    } catch (error) {
      showError(error);
    }
  };

  if (!people) return <p>Loading...</p>;
  const selected = people.find((p) => p.id === editing);

  return (
    <div>
      <div className={styles.toolbar}>
        <label className={`${styles.primary} ${progress ? styles.disabled : ''}`}>
          {progress || 'Add photos'}
          <input type="file" accept="image/*" multiple onChange={upload} disabled={!!progress} className="visually-hidden" />
        </label>
        <button className={styles.secondary} onClick={onDone}>
          Done
        </button>
        <span className={styles.hint} aria-live="polite">
          {people.length} of {BOARD_SIZE} added
          {people.length > BOARD_SIZE && `. Each game picks ${BOARD_SIZE} at random.`}
        </span>
      </div>
      {people.length === 0 && (
        <p className={styles.narrow}>
          Pick all your photos at once, one person in each. If a file is named after the person, like <code>grandma.jpg</code>,
          the name is filled in for you.
        </p>
      )}
      {selected && (
        <Editor
          key={selected.id}
          person={selected}
          onSave={async (changes) => {
            if (await save(selected.id, changes)) setEditing(null);
          }}
          onRemove={() => remove(selected)}
          onCancel={() => setEditing(null)}
        />
      )}
      <div className={styles.board}>
        {people.map((person) => (
          <button
            key={person.id}
            className={`${styles.photoCard} ${person.id === editing ? styles.selected : ''}`}
            onClick={() => {
              setEditing(person.id);
              window.scrollTo({ top: 0 });
            }}
            aria-label={`Edit ${person.name}`}
          >
            <Face person={person} />
            <span className={styles.name}>{person.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Editor(props: {
  person: Person;
  onSave: (changes: { name: string; focus: Focus }) => void;
  onRemove: () => void;
  onCancel: () => void;
}) {
  const { person } = props;
  const [name, setName] = useState(person.name);
  const [focus, setFocus] = useState(person.focus);

  const slider = (key: keyof Focus, label: string, min: number, max: number, step: number) => (
    <label className={styles.slider}>
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={focus[key]}
        onChange={(event) => setFocus({ ...focus, [key]: Number(event.target.value) })}
      />
    </label>
  );

  return (
    <form
      className={styles.editor}
      onSubmit={(event) => {
        event.preventDefault();
        props.onSave({ name, focus });
      }}
    >
      <Face person={{ ...person, focus }} />
      <div>
        <input
          className={styles.input}
          aria-label="Name"
          value={name}
          maxLength={24}
          onChange={(event) => setName(event.target.value)}
        />
        {slider('zoom', 'Zoom', 1, 4, 0.05)}
        {slider('x', 'Left / right', 0, 100, 1)}
        {slider('y', 'Up / down', 0, 100, 1)}
        <div className={styles.inline}>
          <button className={styles.primary} disabled={!name.trim()}>
            Save
          </button>
          <button type="button" className={styles.secondary} onClick={props.onCancel}>
            Cancel
          </button>
          <button type="button" className={styles.textButton} onClick={props.onRemove}>
            Remove
          </button>
        </div>
      </div>
    </form>
  );
}
