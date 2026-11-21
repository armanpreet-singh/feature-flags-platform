import Link from "next/link";

export default function HomePage() {
  return (
    <main className="page">
      <section className="intro" aria-labelledby="page-title">
        <p className="eyebrow">Feature management</p>
        <h1 id="page-title">Feature Flags Platform</h1>
        <p>
          Manage feature releases and experimentation from one place.
        </p>
        <nav className="home-auth-links" aria-label="Account">
          <Link className="home-primary-link" href="/sign-in">
            Sign in
          </Link>
          <Link className="home-secondary-link" href="/sign-up">
            Create an account
          </Link>
          <Link className="home-secondary-link" href="/profile">
            My profile
          </Link>
          <Link className="home-secondary-link" href="/organizations">
            Organizations
          </Link>
          <Link className="home-secondary-link" href="/dashboard">
            Feature dashboard
          </Link>
        </nav>
      </section>
    </main>
  );
}
