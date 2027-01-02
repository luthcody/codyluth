import Link from 'next/link'
import { ToastContainer } from 'react-toastify';
import styles from './layout.module.scss'
import 'react-toastify/dist/ReactToastify.css';
import { Metadata, Viewport } from 'next';
import '../static/global.scss'
import { Arrive, Dots } from './dots';
import { Fresh } from './fresh';
import LoginLink from './login/link';

export const metadata: Metadata = {
    title: 'Cody Luth',
    description: "I'm a developer.",
    keywords: ['Developer', 'Azure', 'Shopify', 'Cody', 'Luth']
  }

export const viewport: Viewport = {
    themeColor: [
      { media: '(prefers-color-scheme: light)', color: '#f2eee4' },
      { media: '(prefers-color-scheme: dark)', color: '#0a0a0c' },
    ],
  }

export default function RootLayout({
    children,
  }: {
    children: React.ReactNode
  }) {
    return (
      <html lang="en">
        <body>
            <Dots>
            <div className={styles.main}>
                <nav className={styles.menu} aria-label="Site">
                    <Link href="/" className={styles.name}>Cody Luth</Link>
                    <div className={styles.links}>
                        <Link href="/games" className={styles.link}>Games</Link>
                        <a href="https://github.com/luthcody" target="_blank" rel="noreferrer" className={styles.link}>GitHub</a>
                        <LoginLink className={styles.link} />
                    </div>
                </nav>
                <main>
                    <Arrive>{children}</Arrive>
                </main>
                <ToastContainer theme="dark" />
                <Fresh />
            </div>
            </Dots>
        </body>
      </html>
    )
}
