import { Quote } from 'lucide-react'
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
      <main className={styles.main}>
        <section className={styles.signIn} aria-labelledby="sign-in-title">
          <span className={styles.brandMark} aria-hidden="true">
            <Quote size={22} strokeWidth={2.2} />
          </span>
          <h1 id="sign-in-title">crack’d admin</h1>
          <p className={styles.description}>
            Sign in to manage images, captions, and studies.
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
            Approved administrators only. Need access? Contact your workspace
            administrator.
          </p>
        </section>
      </main>
    </div>
  )
}
