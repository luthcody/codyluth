import Link from 'next/link';
import styles from './message.module.scss';

export default function NotFound() {
  return (
    <div className={styles.message}>
      <h1 className={styles.big}>404</h1>
      <p>I haven&apos;t built that page yet.</p>
      <Link href="/" className={styles.action}>Back to the start</Link>
    </div>
  );
}
