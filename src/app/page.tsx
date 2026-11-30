import { ArrowUpRight, LockKeyhole, Quote, Sparkles } from 'lucide-react'
import { AuthRedirect } from '@/components/AuthRedirect'
import { GoogleSignInButton } from '@/components/GoogleSignInButton'
import { FormMessage, type Message } from '@/components/FormMessage'
import styles from './sign-in.module.css'

export default async function LandingPage(props: {
  searchParams: Promise<Message>
}) {
  const searchParams = await props.searchParams
  const hasMessage =
    'error' in searchParams ||
    'success' in searchParams ||
    'message' in searchParams

  return (
    <div className={styles.page}>
      <AuthRedirect />
      <header className={styles.header}>
        <div className={styles.brand} aria-label="Crack’d Admin">
          <span className={styles.brandMark} aria-hidden="true">
            <Quote size={24} strokeWidth={2.2} />
          </span>
          <span className={styles.wordmark}>
            crack’d<span className={styles.brandLabel}>ADMIN</span>
          </span>
        </div>
        <span className={styles.workspaceLabel}>
          <span className={styles.statusDot} aria-hidden="true" />
          Admin workspace
        </span>
      </header>

      <main className={styles.main}>
        <aside className={styles.hero} aria-labelledby="sign-in-intro">
          <div className={styles.heroRing} aria-hidden="true" />
          <div className={styles.heroContent}>
            <p className={styles.eyebrow}>A home for the funny business</p>
            <h2 id="sign-in-intro" className={styles.headline}>
              A little order.
              <br />A lot of <span>funny.</span>
            </h2>
            <p className={styles.heroDescription}>
              Your images, captions, and studies.
              <br />
              One place to bring it all together.
            </p>
          </div>

          <div className={styles.artwork} aria-hidden="true">
            <Sparkles className={styles.sparkle} size={32} strokeWidth={1.5} />
            <div className={styles.captionCard}>
              <Quote size={28} strokeWidth={1.8} />
              <p>
                Business as usual.
                <br />
                <span>But funnier.</span>
              </p>
              <span className={styles.captionRule} />
            </div>
            <div className={styles.replyBubble}>
              <span />
              <span />
              <span />
            </div>
            <ArrowUpRight
              className={styles.artworkArrow}
              size={42}
              strokeWidth={1.4}
            />
          </div>

          <p className={styles.heroFooter}>
            Behind every good laugh, a little organization.
          </p>
        </aside>

        <section className={styles.signIn} aria-labelledby="sign-in-title">
          <div className={styles.signInContent}>
            <span className={styles.signInEyebrow}>Let’s get to work</span>
            <h1 id="sign-in-title">Welcome back.</h1>
            <p className={styles.description}>
              Sign in to manage your images, captions, and studies.
            </p>

            <div className={styles.signInAction}>
              <GoogleSignInButton />
            </div>

            {hasMessage && (
              <div
                className={styles.feedback}
                role={'error' in searchParams ? 'alert' : 'status'}
              >
                <FormMessage message={searchParams} />
              </div>
            )}

            <p className={styles.accessNote}>
              <LockKeyhole size={14} aria-hidden="true" />
              Approved administrators only
            </p>

            <div className={styles.help}>
              <p>Need access?</p>
              <span>Contact your workspace administrator to get started.</span>
            </div>
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <span>The Humor Project</span>
        <span>A hub for managing the funny business.</span>
      </footer>
    </div>
  )
}
