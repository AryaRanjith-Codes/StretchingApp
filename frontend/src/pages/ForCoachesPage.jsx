import { Link } from 'react-router-dom';
import Navbar from '../components/Navbar.jsx';
import Footer from '../components/Footer.jsx';

/**
 * Marketing page targeted at coaches.
 * The Navbar's "Coaches" link routes here, and every CTA funnels into the
 * auth page with role=coach preselected via ?role=coach — the AuthPage reads
 * that search param and sets the role pill accordingly.
 */

const VALUE_PROPS = [
  {
    title: 'Log in under 30 seconds',
    body:
      'Open the session, tap present/completed per player, done. No spreadsheets, no paper rosters, no manual exports on Sunday night.',
  },
  {
    title: 'See compliance, not just attendance',
    body:
      'FIFA 11+ cuts injuries up to 46% — but only when it is actually run twice a week. Compliance % per player and per team, at a glance.',
  },
  {
    title: 'Evidence your AD can quote',
    body:
      'Printable reports on session frequency, duration and Nordic coverage. Backed by the same protocols BJSM and AJSM publish on.',
  },
  {
    title: 'Built for the season you already run',
    body:
      'Age groups, rosters, seasons. Swap programs mid-year. Players carry their history if they move teams on the same account.',
  },
];

const FEATURES = [
  'Roster management (jersey #, age group, active/inactive)',
  'FIFA 11+ and Nordic Hamstring programs ship pre-loaded',
  'Per-session partial-credit notes (e.g. "skipped plyos")',
  'Row-level security — a coach only sees their own teams',
];

export default function ForCoachesPage() {
  return (
    <div className="min-h-screen flex flex-col bg-stone-50 dark:bg-stone-950">
      <Navbar />

      <main className="flex-1">
        {/* Hero */}
        <section className="relative overflow-hidden pt-28 pb-20 sm:pt-36 sm:pb-24">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-64 opacity-40 dark:opacity-30"
            style={{
              backgroundImage:
                'radial-gradient(circle at 1px 1px, currentColor 1px, transparent 0)',
              backgroundSize: '18px 18px',
              color: 'rgba(120, 113, 108, 0.4)',
              maskImage:
                'linear-gradient(to bottom, transparent 0%, black 40%, black 100%)',
            }}
          />

          <div className="container-page relative">
            <div className="max-w-3xl">
              <p className="text-xs sm:text-sm uppercase tracking-[0.2em] text-stone-600 dark:text-stone-300 mb-6">
                For Coaches
              </p>
              <h1 className="text-4xl sm:text-6xl font-semibold leading-[1.05] text-stone-900 dark:text-stone-50">
                Your warm-up is the<br />
                <span className="italic text-stone-800 dark:text-stone-200">
                  intervention.
                </span>
              </h1>
              <p className="mt-7 text-base sm:text-lg text-stone-700 dark:text-stone-300 max-w-2xl">
                Protocols only work when they are run. WarmUp helps you log FIFA 11+ and
                Nordic Hamstring sessions in seconds and turns raw attendance into
                compliance that stands up to a trainer or AD review.
              </p>

              <div className="mt-10 flex flex-col sm:flex-row items-start sm:items-center gap-3">
                <Link to="/auth?mode=signup&role=coach" className="btn-primary">
                  Create your coach account
                  <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor">
                    <path d="M11.78 4.22a.75.75 0 010 1.06L7.56 9.5h8.19a.75.75 0 010 1.5H7.56l4.22 4.22a.75.75 0 11-1.06 1.06l-5.5-5.5a.75.75 0 010-1.06l5.5-5.5a.75.75 0 011.06 0z" transform="rotate(180 10 10)" />
                  </svg>
                </Link>
                <Link to="/auth?role=coach" className="btn-ghost">
                  I already have an account
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Value props */}
        <section className="py-16 sm:py-24 border-t border-stone-200/70 dark:border-stone-800/60">
          <div className="container-page">
            <h2 className="text-2xl sm:text-3xl font-semibold text-stone-900 dark:text-stone-50 max-w-2xl">
              Four reasons coaches switch from clipboards.
            </h2>

            <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 gap-8 sm:gap-10">
              {VALUE_PROPS.map((v, i) => (
                <div key={v.title} className="flex gap-4">
                  <div className="flex-none pt-1 text-xs font-mono text-stone-400 dark:text-stone-500 w-6">
                    {String(i + 1).padStart(2, '0')}
                  </div>
                  <div>
                    <h3 className="font-serif text-lg text-stone-900 dark:text-stone-100">
                      {v.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-stone-700 dark:text-stone-300">
                      {v.body}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Feature checklist */}
        <section className="py-16 sm:py-20 bg-stone-100/60 dark:bg-stone-900/40 border-y border-stone-200/60 dark:border-stone-800/60">
          <div className="container-page grid grid-cols-1 lg:grid-cols-2 gap-10 items-start">
            <div>
              <h2 className="text-2xl sm:text-3xl font-semibold text-stone-900 dark:text-stone-50">
                What you get on day one.
              </h2>
              <p className="mt-4 text-stone-700 dark:text-stone-300 max-w-md">
                No setup call, no spreadsheet import. Sign up, add a team, and log your
                first session before practice ends.
              </p>
            </div>
            <ul className="space-y-4">
              {FEATURES.map((f) => (
                <li key={f} className="flex items-start gap-3 text-sm text-stone-800 dark:text-stone-200">
                  <svg viewBox="0 0 20 20" className="h-5 w-5 flex-none text-emerald-600 dark:text-emerald-400" fill="currentColor" aria-hidden="true">
                    <path fillRule="evenodd" d="M16.7 5.3a1 1 0 010 1.4l-7.5 7.5a1 1 0 01-1.4 0L3.3 9.7a1 1 0 011.4-1.4L8.5 12l6.8-6.7a1 1 0 011.4 0z" clipRule="evenodd" />
                  </svg>
                  <span>{f}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Closing CTA */}
        <section className="py-20 sm:py-28">
          <div className="container-page text-center max-w-2xl">
            <h2 className="text-3xl sm:text-4xl font-semibold text-stone-900 dark:text-stone-50">
              The hardest part is doing the warm-up.
            </h2>
            <p className="mt-4 text-stone-700 dark:text-stone-300">
              Tracking it shouldn't be. Spin up a coach account — it's free while we're in
              early access.
            </p>
            <div className="mt-8 flex justify-center">
              <Link to="/auth?mode=signup&role=coach" className="btn-primary">
                Start as a coach
                <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor">
                  <path d="M11.78 4.22a.75.75 0 010 1.06L7.56 9.5h8.19a.75.75 0 010 1.5H7.56l4.22 4.22a.75.75 0 11-1.06 1.06l-5.5-5.5a.75.75 0 010-1.06l5.5-5.5a.75.75 0 011.06 0z" transform="rotate(180 10 10)" />
                </svg>
              </Link>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
