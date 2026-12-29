import Link from 'next/link';
import { Metadata } from 'next';
import styles from './games.module.scss';

export const metadata: Metadata = {
  title: 'Games | Cody Luth',
  description: 'Games to play together.',
};

export default function GamesPage() {
  return (
    <div className={styles.page}>
      <h1 className={styles.title}>Games</h1>
      <Link href="/games/guess-who" className={styles.gameLink}>
        <span className={styles.miniBoard} aria-hidden="true">
          {Array.from({ length: 12 }, (_, i) => (
            <i key={i} className={[1, 4, 6, 11].includes(i) ? styles.miniDown : undefined} />
          ))}
        </span>
        <span>
          <strong>Family Guess Who</strong>
          <small>Two teams, everyone on their own phone. Family code needed.</small>
        </span>
      </Link>
      <p className={styles.hint} style={{ marginTop: 24 }}>
        <Link href="/games/photos">Add family photos</Link> for every game to use.
      </p>
    </div>
  );
}
