/*
 * PRE-AUTH BRAND PALETTE. Four things about the colours in this file:
 *
 * 1. SINCE THE CORE CATCH-UP (2026-12, hosted Wave 4) THE SIGN-IN PAGES FOLLOW THE THEME, through the
 *    `--auth-*` tokens only (scoped to `.fp-auth` in `styles/revamp-w34.css`, which AuthShell sets). They
 *    were hardcoded dark hex before, because an APP token here would resolve to values meant for another
 *    surface; the auth tokens exist for exactly these surfaces and are measured in both themes. The one
 *    hardcoded text colour left is white on the brand-green button, in both themes.
 *
 * 2. The green was NOT a finPal green. It was #10b981 / #059669 — emerald-500/600, which
 *    is not a brand value and not a token. finPal's is #15803d, with #166534 dark and
 *    #22c55e glow.
 *
 * 3. The page was slate. #0f172a → #1e293b is the same leftover navy that made dark mode
 *    read as two designs stacked (see darkSurfacesAreNotBlue.test.ts); the gradient is now
 *    --kt-wash → --kt-card, the palette the rest of dark mode resolves through.
 *
 * 4. THE OLD GREEN ALSO FAILED WCAG AA, WHICH IS WHY THE ROLES ARE SPLIT. White on
 *    #10b981 is 2.54:1 — and that was the primary call to action on this page. The brand
 *    green fixes it: white on #15803d is 5.02:1 and on #166534 is 7.13:1. But #15803d is
 *    only 3.64:1 against the new page background, so it is wrong for TEXT. Hence two
 *    values doing two jobs, not one green used everywhere:
 *
 *      button background   #15803d, hover #166534   (white on it: 5.02 / 7.13)
 *      accent text/icon/border  #22c55e             (on the page: 8.02:1)
 *
 *    Measured, not eyeballed. Pinned by authPagesUseBrandColours.test.ts.
 */
import React, { useState, useEffect } from 'react';
import { useNavigate, Link, useLocation, useSearchParams } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { authService } from '../services/authService';
import AuthShell from '../components/auth/AuthShell';
import { demoService, DemoAccount, DemoStatus } from '../services/demoService';
import { useToast } from '../contexts/ToastContext';
import { Eye, EyeOff, User as UserIcon } from 'lucide-react';
import { apiErrorMessage } from '../utils/apiError';

/**
 * The way back to the credential form when the demo is leading.
 *
 * Deliberately a text button rather than a second call to action: the personas
 * above it are the offer, and another green button would make the page ask
 * twice. #9CB3A3 is 7.22:1 on this card and goes to white on hover — the same
 * pair the rest of the pre-auth flow uses, both pinned by
 * `authShellArtIsImported.test.ts`.
 */
const emailInsteadStyle: React.CSSProperties = {
  display: 'block',
  width: '100%',
  marginTop: '1.25rem',
  padding: '0.5rem',
  background: 'transparent',
  border: 'none',
  color: 'var(--auth-muted)',
  fontSize: '0.8125rem',
  fontWeight: 600,
  cursor: 'pointer',
  transition: 'color 0.2s cubic-bezier(0.23, 1, 0.32, 1)',
  textAlign: 'center',
};

export const Login: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { login } = useAuthStore();
  const { showToast } = useToast();
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [formData, setFormData] = useState({
    email: '',
    password: '',
  });
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});

  // Demo mode state
  const [demoStatus, setDemoStatus] = useState<DemoStatus | null>(null);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccount[]>([]);
  const [isDemoLoading, setIsDemoLoading] = useState(true);

  /**
   * *** THE DEMO LEADS, AND THE CREDENTIAL BLOCK IS ONE CLICK AWAY. ***
   *
   * Declared here rather than beside `demoStatus` because it READS
   * `isDemoLoading` and `demoAccounts`, and a `const` that references a
   * later-declared `const` is a TDZ error rather than a warning — the first
   * version of this did exactly that and `tsc` refused it.
   *
   * Keyed on the personas being PRESENT, not just on the flag: a page that hid
   * the only way in because `DEMO_MODE` was set and the fetch failed would be a
   * login page with no login on it, which is worse than what this fixes.
   * `demoAccounts.length > 0` is doing real work in that condition.
   */
  const [showCredentials, setShowCredentials] = useState(false);
  const demoFirst = Boolean(demoStatus?.enabled) && !isDemoLoading
    && demoAccounts.length > 0;

  // Check for demo session expiry message
  useEffect(() => {
    const state = location.state as { message?: string } | null;
    if (state?.message) {
      showToast(state.message, 'info');
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [location, showToast, navigate]);

  // Show OIDC/auth errors passed as ?error= query param (e.g. provider conflict)
  useEffect(() => {
    const error = searchParams.get('error');
    if (error) {
      showToast(error, 'error');
      navigate(location.pathname, { replace: true });
    }
  }, [searchParams, showToast, navigate, location.pathname]);

  // Fetch demo status on mount
  useEffect(() => {
    const fetchDemoStatus = async () => {
      try {
        const status = await demoService.getDemoStatus();
        setDemoStatus(status);

        if (status.enabled) {
          const accounts = await demoService.getDemoAccounts();
          setDemoAccounts(accounts);
        }
      } catch (error) {
        console.error('Failed to fetch demo status:', error);
      } finally {
        setIsDemoLoading(false);
      }
    };

    fetchDemoStatus();
  }, []);

  const validateForm = () => {
    const newErrors: { email?: string; password?: string } = {};

    if (!formData.email) {
      newErrors.email = 'Email is required';
    } else if (!/\S+@\S+\.\S+/.test(formData.email)) {
      newErrors.email = 'Email is invalid';
    }

    if (!formData.password) {
      newErrors.password = 'Password is required';
    } else if (formData.password.length < 6) {
      newErrors.password = 'Password must be at least 6 characters';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateForm()) {
      return;
    }

    setIsLoading(true);

    try {
      const response = await authService.login(formData);
      login(response.user, response.access_token, response.refresh_token, response.demo_expires_at, response.features);

      showToast('Login successful!', 'success');

      // Redirect based on onboarding status
      if (response.user.hasCompletedOnboarding) {
        navigate('/dashboard');
      } else {
        navigate('/onboarding');
      }
    } catch (error: any) {
      console.error('Login error:', error);
      showToast(
        apiErrorMessage(error, 'Login failed. Please check your credentials.'),
        'error'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleDemoLogin = async (account: DemoAccount) => {
    setIsLoading(true);
    setFormData({ email: account.email, password: account.password });

    try {
      const response = await authService.login({
        email: account.email,
        password: account.password
      });
      login(response.user, response.access_token, response.refresh_token, response.demo_expires_at, response.features);

      showToast(`Welcome to the demo, ${account.name}!`, 'success');
      navigate('/dashboard');
    } catch (error: any) {
      console.error('Demo login error:', error);
      showToast(
        apiErrorMessage(error, 'Demo login failed. Please try again.'),
        'error'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    // Clear error when user starts typing
    if (errors[name as keyof typeof errors]) {
      setErrors((prev) => ({ ...prev, [name]: undefined }));
    }
  };

  const handleGoogleSignIn = () => {
    showToast('Google Sign-In coming soon!', 'info');
  };

  /*
   * *** THE SHELL IS THE PAGE NOW, SO THIS RETURN IS ONE ELEMENT. ***
   *
   * This used to open a 100vh wash, paint a background grid inside it, position
   * its own "Back to Home", and centre a 46rem column — all of which existed
   * because `AuthShell` was a CARD that needed a page around it. It IS the page
   * now: full-bleed, with the frieze positioned against its own box. Nesting it
   * in a centred column would put the horizon inside the card instead of on the
   * floor.
   *
   * "Back to Home" and the palStack footer moved INTO the shell, because both
   * were duplicated verbatim here and on the other sign-in screen, and three of
   * the five pre-auth pages had no way home at all.
   *
   * (Written as a JS comment rather than a JSX one deliberately: `{/* … *\/}`
   * immediately after `return (` is not a comment, it is an object-literal
   * expression sitting beside the root element, and JSX has no two roots. That
   * was the first version of this, and `tsc` was right to refuse it.)
   */
  return (
    <AuthShell
      art="partway"
      kicker={demoFirst ? 'Have a look round' : 'Welcome back'}
      headline={demoFirst
        ? 'Learn money by managing yours.'
        : 'You left partway up.'}
      blurb={demoFirst
        ? 'Pick an account below and the whole app is already full of somebody\'s figures — accounts, budgets, goals and a shared bill or two.'
        : 'Pick up where you stopped. Nothing moved while you were away.'}
    >
      {/* *** THE HEAD IS NO LONGER A 5rem LOGO AND A GRADIENT-CLIPPED TITLE. ***
          The art panel beside this carries the identity now, so this side
          carries the instruction. The old h1 also set
          `WebkitTextFillColor: 'transparent'` to paint itself with a
          gradient, which is a heading whose text has no computed colour for
          any contrast tool to measure. */}
      {/* "Welcome back" to somebody who has never been here is the same
          mismatch as the hero's, one column over. The h1 follows the offer
          too. Nothing in `e2e/` or the unit suite asserts this string —
          checked, because a heading is exactly the kind of thing a spec
          pins by text. */}
      <h1 style={{
        margin: '0 0 0.25rem',
        fontSize: '1.1875rem',
        fontWeight: 600,
        color: 'var(--auth-ink)'
      }}>
        {demoFirst ? 'Try finPal' : 'Welcome back'}
      </h1>
      {/* The sentence under the title says what this screen is OFFERING,
          and with the demo leading that is no longer "sign in". */}
      <p style={{ color: 'var(--auth-muted)', fontSize: '0.8125rem', margin: '0 0 1.125rem' }}>
        {demoFirst
          ? 'Pick someone to explore as — no sign-up needed.'
          : 'Sign in to finPal'}
      </p>

      {/* *** WHEN DEMO MODE IS ON, THE DEMO IS THE OFFER. ***
          Owner, 2026-09-16: *"cna we make it so when demo is on, only demo
          login is availble?"*. That settles a question both
          `docs/mockups/auth-web.html` and the pantryPal sheet explicitly
          recorded as the owner's rather than a redesign's: *"the credential
          form stays, unlike the other three palStack demos which hide it…
          it is a larger decision than a redesign."* This is that decision.

          So with `DEMO_MODE` on, a visitor sees the four personas and
          nothing else. The credential block — Google, the email/password
          form, SSO and the sign-up link — moves behind a quiet disclosure.

          *** IT IS A DISCLOSURE AND NOT A DELETION, FOR TWO REASONS, AND
          BOTH ARE THE KIND THAT ONLY SHOW UP IF YOU GO LOOKING. ***

          1. `DEMO_MODE=true` IS NOT ONLY THE PUBLIC DEMO. It is the flag a
             self-hoster sets to show their own instance to somebody, and it
             is also what runs the seeder. Deleting the form would lock that
             person out of their own admin account on their own server with
             no way back in from the UI. A one-line disclosure cannot.

          2. `e2e/auth.setup.ts` SIGNS IN THROUGH THIS FORM AND IT IS THE
             SETUP FOR ALL 75 e2e TESTS — and `scripts/e2e/run.sh` sets
             `DEMO_MODE=true`, because that is what runs the seeder the whole
             suite reads. A deletion would have left the entire suite unable
             to authenticate. The setup now clicks a PERSONA, which is what a
             real demo visitor does, and `auth.spec.ts` still drives the form
             through the disclosure — so the two ways in are covered
             separately instead of one being covered twice.

          *** AND HIDING A FORM IS NOT CLOSING A DOOR — D-99. *** The API
          still answers `POST /api/v1/auth/login` for any valid credentials,
          and it should: *"deleting an affordance is not removing a
          capability"* is this project's own recorded lesson, from a pass
          that removed a field from web-ui and called the defect fixed while
          the endpoint kept answering 201. What this changes is what the demo
          OFFERS. Making non-demo login impossible would be a server-side
          refusal and a separate, security-sensitive decision — the same
          shape as D-232. Registration is already refused there:
          `POST /auth/register` answers **403**, measured, because it is
          invitation-gated (D-119). */}
      {demoFirst ? (
        <>
      {demoStatus?.enabled && !isDemoLoading && demoAccounts.length > 0 && (
      /* *** THE HAIRLINE IS ONLY DRAWN WHEN THERE IS SOMETHING ABOVE IT TO
         SEPARATE FROM. *** It was added when the personas sat UNDER the
         credential form, where it said "also this" rather than "instead of
         that". With the demo leading there is nothing above them, so the
         same line becomes a divider to nowhere — a border on the first
         element in a column, which is the tell of chrome that outlived its
         reason. Seen in the render, not in the diff. */
      <div style={demoFirst ? { marginTop: '0.25rem' } : {
        marginTop: '1.5rem',
        paddingTop: '1.25rem',
        borderTop: '1px solid var(--auth-line)'
      }}>
        {/* Demo Header */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem',
          marginBottom: '1rem',
          paddingBottom: '1rem',
          borderBottom: '1px solid rgba(81, 126, 96, 0.1)'
        }}>
          <div style={{
            width: '2.5rem',
            height: '2.5rem',
            borderRadius: '0.5rem',
            background: '#15803d',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
            <UserIcon size={20} color="#ffffff" />
          </div>
          <div>
            <h2 style={{
              color: 'var(--auth-ink)',
              fontSize: '1.125rem',
              fontWeight: 600,
              margin: 0
            }}>
              Demo Mode
            </h2>
            <p style={{
              color: 'var(--auth-muted)',
              fontSize: '0.75rem',
              margin: 0
            }}>
              Try finPal with sample data
            </p>
          </div>
        </div>

        {/* *** THE "N MINUTE SESSION LIMIT" NOTICE IS GONE — D-232, OWNER
            DECISION 2026-09-16. ***

            It rendered `{demoStatus.timeout_minutes} minute session limit`,
            and the server really does send that number, so the client was
            never at fault. The problem is that NOTHING ENFORCES IT.
            Measured from a real token issued by the live demo: `iat → exp`
            is **86400 seconds — 24 hours** — against the 7200 the page
            claimed. A 12x overstatement of a security property, on a public
            service.

            `src/utils/session_timeout.py` is 92 lines with **zero**
            occurrences of `before_request`, `after_request`, `abort(` or
            `401`: it registers no request hook, so nothing can expire
            anything. `init_app` sets three config defaults and stashes
            itself in `app.extensions`, and that is all it does. Every one
            of its four methods has **zero production callers**. D-187's
            shape (an engine with no callers while two docstrings asserted
            the call site) and D-197's (a guard whose precondition is
            unreachable cannot fire), on a claim about security.

            Two fixes were possible and they are not equivalent:
            implementing expiry changes behaviour for every demo visitor and
            is outward-facing security work; withdrawing the claim is honest
            and removes a promise that was never kept. The owner chose to
            withdraw it, so the sentence goes.

            *** `timeout_minutes` IS STILL IN THE PAYLOAD, DELIBERATELY. ***
            Removing it from `/api/v1/demo/status` is a contract change for
            any self-hoster's client, and the decision taken was to stop
            MAKING the claim rather than to delete a config field. The field
            is now documented at the place that serves it as a value nothing
            enforces, so the next person to read it does not assume
            otherwise. */}

        {/* Demo Accounts List */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {demoAccounts.map((account) => (
            <button
              key={account.email}
              onClick={() => handleDemoLogin(account)}
              disabled={isLoading}
              style={{
                width: '100%',
                padding: '0.875rem 1rem',
                borderRadius: '0.5rem',
                border: '1px solid var(--auth-line)',
                background: 'var(--auth-input)',
                color: 'var(--auth-label)',
                fontSize: '0.875rem',
                cursor: isLoading ? 'not-allowed' : 'pointer',
                transition: 'color 150ms cubic-bezier(0.23, 1, 0.32, 1), background-color 150ms cubic-bezier(0.23, 1, 0.32, 1), border-color 150ms cubic-bezier(0.23, 1, 0.32, 1), opacity 150ms cubic-bezier(0.23, 1, 0.32, 1), transform 120ms cubic-bezier(0.23, 1, 0.32, 1)',
                textAlign: 'left',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.25rem',
              }}
              onMouseEnter={(e) => {
                if (!isLoading) {
                  e.currentTarget.style.background = 'rgba(34, 197, 94, 0.1)';
                  e.currentTarget.style.borderColor = 'var(--auth-link)';
                }
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'var(--auth-input)';
                e.currentTarget.style.borderColor = 'var(--auth-line)';
              }}
            >
              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                width: '100%'
              }}>
                <span style={{ fontWeight: 600 }} translate="no">{account.name}</span>
                <span style={{
                  fontSize: '0.75rem',
                  color: 'var(--auth-muted)',
                  background: 'rgba(134, 239, 172, 0.12)',
                  padding: '0.125rem 0.5rem',
                  borderRadius: '9999px'
                }}>
                  {account.currency}
                </span>
              </div>
              <span style={{
                color: 'var(--auth-muted)',
                fontSize: '0.75rem'
              }}>
                {account.persona}
              </span>
            </button>
          ))}
        </div>

        {/* Restrictions Note */}
        <p style={{
          marginTop: '1rem',
          padding: '0.75rem',
          background: 'rgba(251, 191, 36, 0.1)',
          borderRadius: '0.5rem',
          border: '1px solid rgba(251, 191, 36, 0.2)',
          color: 'var(--auth-warn)',
          fontSize: '0.75rem',
          margin: '1rem 0 0 0'
        }}>
          Note: CSV import and API key settings are disabled in demo mode.
        </p>
      </div>
      )}

          {!showCredentials && (
            <button
              type="button"
              onClick={() => setShowCredentials(true)}
              style={emailInsteadStyle}
              onMouseEnter={(e) => { e.currentTarget.style.color = 'var(--auth-ink)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--auth-muted)'; }}
            >
              Use an email and password instead
            </button>
          )}

          {showCredentials && (
            <div style={{ marginTop: '1.5rem', paddingTop: '1.25rem', borderTop: '1px solid var(--auth-line)' }}>
        {/* Google Sign In Button */}
        <button
          type="button"
          onClick={handleGoogleSignIn}
          style={{
            width: '100%',
            padding: '0.875rem 1.5rem',
            borderRadius: '0.5rem',
            border: '1px solid var(--auth-line)',
            background: 'transparent',
            color: 'var(--auth-ink)',
            fontSize: '0.9375rem',
            fontWeight: '500',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.75rem',
            transition: 'color 150ms cubic-bezier(0.23, 1, 0.32, 1), background-color 150ms cubic-bezier(0.23, 1, 0.32, 1), border-color 150ms cubic-bezier(0.23, 1, 0.32, 1), opacity 150ms cubic-bezier(0.23, 1, 0.32, 1), transform 120ms cubic-bezier(0.23, 1, 0.32, 1)',
            marginBottom: '1.5rem'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'rgba(81, 126, 96, 0.3)';
            e.currentTarget.style.borderColor = 'var(--auth-accent)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'transparent';
            e.currentTarget.style.borderColor = 'var(--auth-line)';
          }}
        >
          <svg width="18" height="18" viewBox="0 0 18 18">
            <path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.615z"/>
            <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.184l-2.908-2.258c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332C2.438 15.983 5.482 18 9 18z"/>
            <path fill="#FBBC05" d="M3.964 10.707c-.18-.54-.282-1.117-.282-1.707s.102-1.167.282-1.707V4.961H.957C.347 6.175 0 7.55 0 9s.348 2.825.957 4.039l3.007-2.332z"/>
            <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0 5.482 0 2.438 2.017.957 4.961L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z"/>
          </svg>
          Continue with Google
        </button>

        {/* Divider */}
        <div style={{ position: 'relative', margin: '1.5rem 0' }}>
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center' }}>
            <div style={{ width: '100%', borderTop: '1px solid var(--auth-line)' }}></div>
          </div>
          <div style={{ position: 'relative', display: 'flex', justifyContent: 'center' }}>
            <span style={{ padding: '0 1rem', background: 'var(--auth-raised)', color: 'var(--auth-muted)', fontSize: '0.875rem' }}>
              Or continue with email
            </span>
          </div>
        </div>

        {/* Login Form */}
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Email Input */}
          <div>
            <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--auth-label)', fontSize: '0.875rem', fontWeight: '500' }}>
              Email
            </label>
            <input
              type="email"
              name="email"
              placeholder="you@example.com"
              value={formData.email}
              onChange={handleChange}
              autoComplete="email"
              style={{
                width: '100%',
                padding: '0.875rem 1rem',
                borderRadius: '0.5rem',
                border: errors.email ? '1px solid var(--auth-error)' : '1px solid var(--auth-line)',
                background: 'var(--auth-input)',
                color: 'var(--auth-ink)',
                fontSize: '0.9375rem',
                outline: 'none',
                transition: 'color 150ms cubic-bezier(0.23, 1, 0.32, 1), background-color 150ms cubic-bezier(0.23, 1, 0.32, 1), border-color 150ms cubic-bezier(0.23, 1, 0.32, 1), opacity 150ms cubic-bezier(0.23, 1, 0.32, 1), transform 120ms cubic-bezier(0.23, 1, 0.32, 1)'
              }}
              onFocus={(e) => {
                if (!errors.email) {
                  e.currentTarget.style.borderColor = '#15803d';
                  e.currentTarget.style.boxShadow = '0 0 0 3px rgba(21, 128, 61, 0.1)';
                }
              }}
              onBlur={(e) => {
                e.currentTarget.style.borderColor = errors.email ? 'var(--auth-error)' : 'var(--auth-line)';
                e.currentTarget.style.boxShadow = 'none';
              }}
            />
            {errors.email && (
              <p style={{ marginTop: '0.375rem', color: 'var(--auth-error)', fontSize: '0.75rem' }}>
                {errors.email}
              </p>
            )}
          </div>

          {/* Password Input */}
          <div>
            <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--auth-label)', fontSize: '0.875rem', fontWeight: '500' }}>
              Password
            </label>
            <div style={{ position: 'relative' }}>
              <input
                type={showPassword ? 'text' : 'password'}
                name="password"
                placeholder="********"
                value={formData.password}
                onChange={handleChange}
                autoComplete="current-password"
                style={{
                  width: '100%',
                  padding: '0.875rem 1rem',
                  paddingRight: '3rem',
                  borderRadius: '0.5rem',
                  border: errors.password ? '1px solid var(--auth-error)' : '1px solid var(--auth-line)',
                  background: 'var(--auth-input)',
                  color: 'var(--auth-ink)',
                  fontSize: '0.9375rem',
                  outline: 'none',
                  transition: 'color 150ms cubic-bezier(0.23, 1, 0.32, 1), background-color 150ms cubic-bezier(0.23, 1, 0.32, 1), border-color 150ms cubic-bezier(0.23, 1, 0.32, 1), opacity 150ms cubic-bezier(0.23, 1, 0.32, 1), transform 120ms cubic-bezier(0.23, 1, 0.32, 1)'
                }}
                onFocus={(e) => {
                  if (!errors.password) {
                    e.currentTarget.style.borderColor = '#15803d';
                    e.currentTarget.style.boxShadow = '0 0 0 3px rgba(21, 128, 61, 0.1)';
                  }
                }}
                onBlur={(e) => {
                  e.currentTarget.style.borderColor = errors.password ? 'var(--auth-error)' : 'var(--auth-line)';
                  e.currentTarget.style.boxShadow = 'none';
                }}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                style={{
                  position: 'absolute',
                  right: '1rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--auth-muted)',
                  cursor: 'pointer',
                  padding: '0.25rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'color 0.2s cubic-bezier(0.23, 1, 0.32, 1)'
                }}
                onMouseEnter={(e) => e.currentTarget.style.color = 'var(--auth-muted)'}
                onMouseLeave={(e) => e.currentTarget.style.color = 'var(--auth-muted)'}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            {errors.password && (
              <p style={{ marginTop: '0.375rem', color: 'var(--auth-error)', fontSize: '0.75rem' }}>
                {errors.password}
              </p>
            )}
          </div>

          {/* Remember Me & Forgot Password */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.875rem' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--auth-muted)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                style={{
                  width: '1rem',
                  height: '1rem',
                  borderRadius: '0.25rem',
                  border: '1px solid var(--auth-line)',
                  cursor: 'pointer'
                }}
              />
              <span>Remember me</span>
            </label>
            <Link
              to="/forgot-password"
              style={{
                color: 'var(--auth-link)',
                textDecoration: 'none',
                transition: 'color 0.2s cubic-bezier(0.23, 1, 0.32, 1)'
              }}
              onMouseEnter={(e) => e.currentTarget.style.color = 'var(--auth-accent)'}
              onMouseLeave={(e) => e.currentTarget.style.color = 'var(--auth-link)'}
            >
              Forgot password?
            </Link>
          </div>

          {/* Sign In Button */}
          <button
            type="submit"
            disabled={isLoading}
            style={{
              width: '100%',
              padding: '0.875rem 1.5rem',
              borderRadius: '0.5rem',
              border: 'none',
              background: isLoading ? '#6b7280' : '#15803d',
              color: '#ffffff',
              fontSize: '1rem',
              fontWeight: '600',
              cursor: isLoading ? 'not-allowed' : 'pointer',
              transition: 'color 150ms cubic-bezier(0.23, 1, 0.32, 1), background-color 150ms cubic-bezier(0.23, 1, 0.32, 1), border-color 150ms cubic-bezier(0.23, 1, 0.32, 1), opacity 150ms cubic-bezier(0.23, 1, 0.32, 1), transform 120ms cubic-bezier(0.23, 1, 0.32, 1)',
              boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)'
            }}
            onMouseEnter={(e) => {
              if (!isLoading) {
                /* no hover scale/lift (house design standard 2026-11-16) */
                e.currentTarget.style.boxShadow = '0 10px 15px -3px rgba(0, 0, 0, 0.2), 0 4px 6px -2px rgba(0, 0, 0, 0.1)';
              }
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.transform = 'translateY(0)';
              e.currentTarget.style.boxShadow = '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)';
            }}
          >
            {isLoading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        {/* Divider */}
        <div style={{ position: 'relative', margin: '1.5rem 0' }}>
          <div style={{
            position: 'absolute',
            inset: '0',
            display: 'flex',
            alignItems: 'center'
          }}>
            <div style={{
              width: '100%',
              borderTop: '1px solid var(--auth-line)'
            }} />
          </div>
          <div style={{
            position: 'relative',
            display: 'flex',
            justifyContent: 'center',
            fontSize: '0.75rem'
          }}>
            <span style={{
              background: 'var(--auth-card)',
              padding: '0 0.75rem',
              color: 'var(--auth-muted)'
            }}>
              Or continue with
            </span>
          </div>
        </div>

        {/* OIDC Sign In Button */}
        <button
          type="button"
          onClick={() => {
            // Redirect to backend OIDC login endpoint
            window.location.href = '/login/oidc';
          }}
          style={{
            width: '100%',
            padding: '0.875rem 1.5rem',
            borderRadius: '0.5rem',
            border: '1px solid var(--auth-line)',
            background: 'var(--auth-input)',
            color: 'var(--auth-label)',
            fontSize: '0.9375rem',
            fontWeight: '500',
            cursor: 'pointer',
            transition: 'color 150ms cubic-bezier(0.23, 1, 0.32, 1), background-color 150ms cubic-bezier(0.23, 1, 0.32, 1), border-color 150ms cubic-bezier(0.23, 1, 0.32, 1), opacity 150ms cubic-bezier(0.23, 1, 0.32, 1), transform 120ms cubic-bezier(0.23, 1, 0.32, 1)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.625rem'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'rgba(14, 23, 17, 0.8)';
            e.currentTarget.style.borderColor = '#15803d';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'var(--auth-input)';
            e.currentTarget.style.borderColor = 'var(--auth-line)';
          }}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="10"/>
            <path d="M12 16v-4"/>
            <path d="M12 8h.01"/>
          </svg>
          Sign in with SSO
        </button>

        {/* Sign Up Link */}
        <p style={{ marginTop: '1.5rem', textAlign: 'center', color: 'var(--auth-muted)', fontSize: '0.875rem' }}>
          Don't have an account?{' '}
          <Link
            to="/register"
            style={{
              color: 'var(--auth-link)',
              textDecoration: 'none',
              fontWeight: '500',
              transition: 'color 0.2s cubic-bezier(0.23, 1, 0.32, 1)'
            }}
            onMouseEnter={(e) => e.currentTarget.style.color = 'var(--auth-accent)'}
            onMouseLeave={(e) => e.currentTarget.style.color = 'var(--auth-link)'}
          >
            Sign up for free
          </Link>
        </p>
            </div>
          )}
        </>
      ) : (
        <>
        {/* Google Sign In Button */}
        <button
          type="button"
          onClick={handleGoogleSignIn}
          style={{
            width: '100%',
            padding: '0.875rem 1.5rem',
            borderRadius: '0.5rem',
            border: '1px solid var(--auth-line)',
            background: 'transparent',
            color: 'var(--auth-ink)',
            fontSize: '0.9375rem',
            fontWeight: '500',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.75rem',
            transition: 'color 150ms cubic-bezier(0.23, 1, 0.32, 1), background-color 150ms cubic-bezier(0.23, 1, 0.32, 1), border-color 150ms cubic-bezier(0.23, 1, 0.32, 1), opacity 150ms cubic-bezier(0.23, 1, 0.32, 1), transform 120ms cubic-bezier(0.23, 1, 0.32, 1)',
            marginBottom: '1.5rem'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'rgba(81, 126, 96, 0.3)';
            e.currentTarget.style.borderColor = 'var(--auth-accent)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'transparent';
            e.currentTarget.style.borderColor = 'var(--auth-line)';
          }}
        >
          <svg width="18" height="18" viewBox="0 0 18 18">
            <path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.615z"/>
            <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.184l-2.908-2.258c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332C2.438 15.983 5.482 18 9 18z"/>
            <path fill="#FBBC05" d="M3.964 10.707c-.18-.54-.282-1.117-.282-1.707s.102-1.167.282-1.707V4.961H.957C.347 6.175 0 7.55 0 9s.348 2.825.957 4.039l3.007-2.332z"/>
            <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0 5.482 0 2.438 2.017.957 4.961L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z"/>
          </svg>
          Continue with Google
        </button>

        {/* Divider */}
        <div style={{ position: 'relative', margin: '1.5rem 0' }}>
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center' }}>
            <div style={{ width: '100%', borderTop: '1px solid var(--auth-line)' }}></div>
          </div>
          <div style={{ position: 'relative', display: 'flex', justifyContent: 'center' }}>
            <span style={{ padding: '0 1rem', background: 'var(--auth-raised)', color: 'var(--auth-muted)', fontSize: '0.875rem' }}>
              Or continue with email
            </span>
          </div>
        </div>

        {/* Login Form */}
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Email Input */}
          <div>
            <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--auth-label)', fontSize: '0.875rem', fontWeight: '500' }}>
              Email
            </label>
            <input
              type="email"
              name="email"
              placeholder="you@example.com"
              value={formData.email}
              onChange={handleChange}
              autoComplete="email"
              style={{
                width: '100%',
                padding: '0.875rem 1rem',
                borderRadius: '0.5rem',
                border: errors.email ? '1px solid var(--auth-error)' : '1px solid var(--auth-line)',
                background: 'var(--auth-input)',
                color: 'var(--auth-ink)',
                fontSize: '0.9375rem',
                outline: 'none',
                transition: 'color 150ms cubic-bezier(0.23, 1, 0.32, 1), background-color 150ms cubic-bezier(0.23, 1, 0.32, 1), border-color 150ms cubic-bezier(0.23, 1, 0.32, 1), opacity 150ms cubic-bezier(0.23, 1, 0.32, 1), transform 120ms cubic-bezier(0.23, 1, 0.32, 1)'
              }}
              onFocus={(e) => {
                if (!errors.email) {
                  e.currentTarget.style.borderColor = '#15803d';
                  e.currentTarget.style.boxShadow = '0 0 0 3px rgba(21, 128, 61, 0.1)';
                }
              }}
              onBlur={(e) => {
                e.currentTarget.style.borderColor = errors.email ? 'var(--auth-error)' : 'var(--auth-line)';
                e.currentTarget.style.boxShadow = 'none';
              }}
            />
            {errors.email && (
              <p style={{ marginTop: '0.375rem', color: 'var(--auth-error)', fontSize: '0.75rem' }}>
                {errors.email}
              </p>
            )}
          </div>

          {/* Password Input */}
          <div>
            <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--auth-label)', fontSize: '0.875rem', fontWeight: '500' }}>
              Password
            </label>
            <div style={{ position: 'relative' }}>
              <input
                type={showPassword ? 'text' : 'password'}
                name="password"
                placeholder="********"
                value={formData.password}
                onChange={handleChange}
                autoComplete="current-password"
                style={{
                  width: '100%',
                  padding: '0.875rem 1rem',
                  paddingRight: '3rem',
                  borderRadius: '0.5rem',
                  border: errors.password ? '1px solid var(--auth-error)' : '1px solid var(--auth-line)',
                  background: 'var(--auth-input)',
                  color: 'var(--auth-ink)',
                  fontSize: '0.9375rem',
                  outline: 'none',
                  transition: 'color 150ms cubic-bezier(0.23, 1, 0.32, 1), background-color 150ms cubic-bezier(0.23, 1, 0.32, 1), border-color 150ms cubic-bezier(0.23, 1, 0.32, 1), opacity 150ms cubic-bezier(0.23, 1, 0.32, 1), transform 120ms cubic-bezier(0.23, 1, 0.32, 1)'
                }}
                onFocus={(e) => {
                  if (!errors.password) {
                    e.currentTarget.style.borderColor = '#15803d';
                    e.currentTarget.style.boxShadow = '0 0 0 3px rgba(21, 128, 61, 0.1)';
                  }
                }}
                onBlur={(e) => {
                  e.currentTarget.style.borderColor = errors.password ? 'var(--auth-error)' : 'var(--auth-line)';
                  e.currentTarget.style.boxShadow = 'none';
                }}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                style={{
                  position: 'absolute',
                  right: '1rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--auth-muted)',
                  cursor: 'pointer',
                  padding: '0.25rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'color 0.2s cubic-bezier(0.23, 1, 0.32, 1)'
                }}
                onMouseEnter={(e) => e.currentTarget.style.color = 'var(--auth-muted)'}
                onMouseLeave={(e) => e.currentTarget.style.color = 'var(--auth-muted)'}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            {errors.password && (
              <p style={{ marginTop: '0.375rem', color: 'var(--auth-error)', fontSize: '0.75rem' }}>
                {errors.password}
              </p>
            )}
          </div>

          {/* Remember Me & Forgot Password */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.875rem' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--auth-muted)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                style={{
                  width: '1rem',
                  height: '1rem',
                  borderRadius: '0.25rem',
                  border: '1px solid var(--auth-line)',
                  cursor: 'pointer'
                }}
              />
              <span>Remember me</span>
            </label>
            <Link
              to="/forgot-password"
              style={{
                color: 'var(--auth-link)',
                textDecoration: 'none',
                transition: 'color 0.2s cubic-bezier(0.23, 1, 0.32, 1)'
              }}
              onMouseEnter={(e) => e.currentTarget.style.color = 'var(--auth-accent)'}
              onMouseLeave={(e) => e.currentTarget.style.color = 'var(--auth-link)'}
            >
              Forgot password?
            </Link>
          </div>

          {/* Sign In Button */}
          <button
            type="submit"
            disabled={isLoading}
            style={{
              width: '100%',
              padding: '0.875rem 1.5rem',
              borderRadius: '0.5rem',
              border: 'none',
              background: isLoading ? '#6b7280' : '#15803d',
              color: '#ffffff',
              fontSize: '1rem',
              fontWeight: '600',
              cursor: isLoading ? 'not-allowed' : 'pointer',
              transition: 'color 150ms cubic-bezier(0.23, 1, 0.32, 1), background-color 150ms cubic-bezier(0.23, 1, 0.32, 1), border-color 150ms cubic-bezier(0.23, 1, 0.32, 1), opacity 150ms cubic-bezier(0.23, 1, 0.32, 1), transform 120ms cubic-bezier(0.23, 1, 0.32, 1)',
              boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)'
            }}
            onMouseEnter={(e) => {
              if (!isLoading) {
                /* no hover scale/lift (house design standard 2026-11-16) */
                e.currentTarget.style.boxShadow = '0 10px 15px -3px rgba(0, 0, 0, 0.2), 0 4px 6px -2px rgba(0, 0, 0, 0.1)';
              }
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.transform = 'translateY(0)';
              e.currentTarget.style.boxShadow = '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)';
            }}
          >
            {isLoading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        {/* Divider */}
        <div style={{ position: 'relative', margin: '1.5rem 0' }}>
          <div style={{
            position: 'absolute',
            inset: '0',
            display: 'flex',
            alignItems: 'center'
          }}>
            <div style={{
              width: '100%',
              borderTop: '1px solid var(--auth-line)'
            }} />
          </div>
          <div style={{
            position: 'relative',
            display: 'flex',
            justifyContent: 'center',
            fontSize: '0.75rem'
          }}>
            <span style={{
              background: 'var(--auth-card)',
              padding: '0 0.75rem',
              color: 'var(--auth-muted)'
            }}>
              Or continue with
            </span>
          </div>
        </div>

        {/* OIDC Sign In Button */}
        <button
          type="button"
          onClick={() => {
            // Redirect to backend OIDC login endpoint
            window.location.href = '/login/oidc';
          }}
          style={{
            width: '100%',
            padding: '0.875rem 1.5rem',
            borderRadius: '0.5rem',
            border: '1px solid var(--auth-line)',
            background: 'var(--auth-input)',
            color: 'var(--auth-label)',
            fontSize: '0.9375rem',
            fontWeight: '500',
            cursor: 'pointer',
            transition: 'color 150ms cubic-bezier(0.23, 1, 0.32, 1), background-color 150ms cubic-bezier(0.23, 1, 0.32, 1), border-color 150ms cubic-bezier(0.23, 1, 0.32, 1), opacity 150ms cubic-bezier(0.23, 1, 0.32, 1), transform 120ms cubic-bezier(0.23, 1, 0.32, 1)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.625rem'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'rgba(14, 23, 17, 0.8)';
            e.currentTarget.style.borderColor = '#15803d';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'var(--auth-input)';
            e.currentTarget.style.borderColor = 'var(--auth-line)';
          }}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="10"/>
            <path d="M12 16v-4"/>
            <path d="M12 8h.01"/>
          </svg>
          Sign in with SSO
        </button>

        {/* Sign Up Link */}
        <p style={{ marginTop: '1.5rem', textAlign: 'center', color: 'var(--auth-muted)', fontSize: '0.875rem' }}>
          Don't have an account?{' '}
          <Link
            to="/register"
            style={{
              color: 'var(--auth-link)',
              textDecoration: 'none',
              fontWeight: '500',
              transition: 'color 0.2s cubic-bezier(0.23, 1, 0.32, 1)'
            }}
            onMouseEnter={(e) => e.currentTarget.style.color = 'var(--auth-accent)'}
            onMouseLeave={(e) => e.currentTarget.style.color = 'var(--auth-link)'}
          >
            Sign up for free
          </Link>
        </p>
        </>
      )}
    </AuthShell>
  );
};
