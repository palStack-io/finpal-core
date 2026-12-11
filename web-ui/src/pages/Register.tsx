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
import React, { useState } from 'react';
import { FINPAL_PRIVACY, FINPAL_TERMS } from '../constants/links';
import { useNavigate, Link } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { authService } from '../services/authService';
import AuthShell from '../components/auth/AuthShell';
import { useToast } from '../contexts/ToastContext';
import { Eye, EyeOff, Check, X } from 'lucide-react';
import { apiErrorMessage } from '../utils/apiError';

export const Register: React.FC = () => {
  const navigate = useNavigate();
  const { login } = useAuthStore();
  const { showToast } = useToast();
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    password: '',
    confirmPassword: '',
  });
  const [errors, setErrors] = useState<{
    username?: string;
    email?: string;
    password?: string;
    confirmPassword?: string;
  }>({});

  // Password strength validation
  const getPasswordStrength = (password: string) => {
    const checks = {
      length: password.length >= 8,
      uppercase: /[A-Z]/.test(password),
      lowercase: /[a-z]/.test(password),
      number: /[0-9]/.test(password),
      special: /[^A-Za-z0-9]/.test(password)
    };

    const strength = Object.values(checks).filter(Boolean).length;
    return { checks, strength };
  };

  const passwordStrength = getPasswordStrength(formData.password);

  const validateForm = () => {
    const newErrors: any = {};

    if (!formData.username) {
      newErrors.username = 'Name is required';
    } else if (formData.username.length < 2) {
      newErrors.username = 'Name must be at least 2 characters';
    }

    if (!formData.email) {
      newErrors.email = 'Email is required';
    } else if (!/\S+@\S+\.\S+/.test(formData.email)) {
      newErrors.email = 'Email is invalid';
    }

    if (!formData.password) {
      newErrors.password = 'Password is required';
    } else if (formData.password.length < 8) {
      newErrors.password = 'Password must be at least 8 characters';
    }

    if (!formData.confirmPassword) {
      newErrors.confirmPassword = 'Please confirm your password';
    } else if (formData.password !== formData.confirmPassword) {
      newErrors.confirmPassword = 'Passwords do not match';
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
      const response = await authService.register({
        email: formData.email,
        password: formData.password,
        username: formData.username,
      });

      login(response.user, response.access_token, response.refresh_token);

      showToast("Account added.", 'success');
      navigate('/onboarding');
    } catch (error: any) {
      console.error('Registration error:', error);
      showToast(
        apiErrorMessage(error, 'Registration failed. Please try again.'),
        'error'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name as keyof typeof errors]) {
      setErrors((prev) => ({ ...prev, [name]: undefined }));
    }
  };

  const handleGoogleSignUp = () => {
    showToast('Google Sign-Up coming soon!', 'info');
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
      art="unclimbed"
      kicker="Your first peak"
      headline="Learn money by managing yours."
      blurb="Pick one, and the range fills in as you climb. That's what pals do — they show up and help with the everyday stuff."
    >
      {/* *** THE HEAD IS NO LONGER A CENTRED LOGO. *** A 5rem 💲 medallion and a
          gradient-clipped 2rem title above a form is a lot of chrome for a
          screen whose job is four fields; the art panel beside it now carries
          the identity, so this side carries the instruction. The h1 stays an
          h1 — it is the page's only one, and `every-page.spec.ts` asserts
          exactly that. */}
      <h1 style={{
        margin: '0 0 0.25rem',
        fontSize: '1.1875rem',
        fontWeight: 600,
        color: 'var(--auth-ink)'
      }}>
        Create account
      </h1>
      {/* *** finPal, NOT DollarPal — AND THIS FILE NEVER IMPORTED `getBranding`. ***
          `DollarPal` is a real feature: `config/branding.ts` brands the app by
          the reader's currency (DollarPal, EuroPal, PoundPal, RupeePal...), and
          `Landing.tsx` advertises exactly that. But it was HARDCODED here, so
          every prospective user in the world was invited to join the US one.
          And at signup there is no currency yet to brand with — the account
          does not exist — so no branded name is correct and the unbranded
          product name is the only honest option.
          `Onboarding.tsx` already carries this rule in a comment: "never
          `brandingMap.USD`'s fallback, which would label every unbranded
          currency DollarPal". Same mistake, one screen earlier. */}
      <p style={{ color: 'var(--auth-muted)', fontSize: '0.8125rem', margin: '0 0 1.125rem' }}>
        Join finPal today
      </p>

      {/* Google Sign Up Button */}
      <button
        type="button"
        onClick={handleGoogleSignUp}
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

      {/* Register Form */}
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {/* Full Name Input */}
        <div>
          <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--auth-label)', fontSize: '0.875rem', fontWeight: '500' }}>
            Full Name
          </label>
          <input
            type="text"
            name="username"
            placeholder="John Doe"
            value={formData.username}
            onChange={handleChange}
            autoComplete="name"
            style={{
              width: '100%',
              padding: '0.875rem 1rem',
              borderRadius: '0.5rem',
              border: errors.username ? '1px solid var(--auth-error)' : '1px solid var(--auth-line)',
              background: 'var(--auth-input)',
              color: 'var(--auth-ink)',
              fontSize: '0.9375rem',
              outline: 'none',
              transition: 'color 150ms cubic-bezier(0.23, 1, 0.32, 1), background-color 150ms cubic-bezier(0.23, 1, 0.32, 1), border-color 150ms cubic-bezier(0.23, 1, 0.32, 1), opacity 150ms cubic-bezier(0.23, 1, 0.32, 1), transform 120ms cubic-bezier(0.23, 1, 0.32, 1)'
            }}
            onFocus={(e) => {
              if (!errors.username) {
                e.currentTarget.style.borderColor = '#15803d';
                e.currentTarget.style.boxShadow = '0 0 0 3px rgba(21, 128, 61, 0.1)';
              }
            }}
            onBlur={(e) => {
              e.currentTarget.style.borderColor = errors.username ? 'var(--auth-error)' : 'var(--auth-line)';
              e.currentTarget.style.boxShadow = 'none';
            }}
          />
          {errors.username && (
            <p style={{ marginTop: '0.375rem', color: 'var(--auth-error)', fontSize: '0.75rem' }}>
              {errors.username}
            </p>
          )}
        </div>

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
              placeholder="••••••••"
              value={formData.password}
              onChange={handleChange}
              autoComplete="new-password"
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
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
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

          {/* Password Strength Indicator */}
          {formData.password && (
            <div style={{ marginTop: '0.75rem' }}>
              <div style={{ display: 'flex', gap: '0.25rem', marginBottom: '0.5rem' }}>
                {[1, 2, 3, 4, 5].map((level) => (
                  <div
                    key={level}
                    style={{
                      flex: 1,
                      height: '0.25rem',
                      borderRadius: '0.125rem',
                      background: passwordStrength.strength >= level
                        ? passwordStrength.strength <= 2 ? 'var(--auth-error)'
                        : passwordStrength.strength <= 3 ? '#fbbf24'
                        : 'var(--auth-link)'
                        : 'var(--auth-line)',
                      transition: 'background 0.2s cubic-bezier(0.23, 1, 0.32, 1)'
                    }}
                  />
                ))}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                {[
                  { key: 'length', label: 'At least 8 characters' },
                  { key: 'uppercase', label: 'One uppercase letter' },
                  { key: 'lowercase', label: 'One lowercase letter' },
                  { key: 'number', label: 'One number' },
                  { key: 'special', label: 'One special character' }
                ].map(({ key, label }) => (
                  <div key={key} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.75rem' }}>
                    {passwordStrength.checks[key as keyof typeof passwordStrength.checks] ? (
                      <Check size={12} color="#22c55e" />
                    ) : (
                      <X size={12} color="#9CB3A3" />
                    )}
                    <span style={{ color: passwordStrength.checks[key as keyof typeof passwordStrength.checks] ? '#ffffff' : 'var(--auth-muted)' }}>
                      {label}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Confirm Password Input */}
        <div>
          <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--auth-label)', fontSize: '0.875rem', fontWeight: '500' }}>
            Confirm Password
          </label>
          <div style={{ position: 'relative' }}>
            <input
              type={showConfirmPassword ? 'text' : 'password'}
              name="confirmPassword"
              placeholder="••••••••"
              value={formData.confirmPassword}
              onChange={handleChange}
              autoComplete="new-password"
              style={{
                width: '100%',
                padding: '0.875rem 1rem',
                paddingRight: '3rem',
                borderRadius: '0.5rem',
                border: errors.confirmPassword ? '1px solid var(--auth-error)' : '1px solid var(--auth-line)',
                background: 'var(--auth-input)',
                color: 'var(--auth-ink)',
                fontSize: '0.9375rem',
                outline: 'none',
                transition: 'color 150ms cubic-bezier(0.23, 1, 0.32, 1), background-color 150ms cubic-bezier(0.23, 1, 0.32, 1), border-color 150ms cubic-bezier(0.23, 1, 0.32, 1), opacity 150ms cubic-bezier(0.23, 1, 0.32, 1), transform 120ms cubic-bezier(0.23, 1, 0.32, 1)'
              }}
              onFocus={(e) => {
                if (!errors.confirmPassword) {
                  e.currentTarget.style.borderColor = '#15803d';
                  e.currentTarget.style.boxShadow = '0 0 0 3px rgba(21, 128, 61, 0.1)';
                }
              }}
              onBlur={(e) => {
                e.currentTarget.style.borderColor = errors.confirmPassword ? 'var(--auth-error)' : 'var(--auth-line)';
                e.currentTarget.style.boxShadow = 'none';
              }}
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword(!showConfirmPassword)}
              aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showConfirmPassword}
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
              {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          {errors.confirmPassword && (
            <p style={{ marginTop: '0.375rem', color: 'var(--auth-error)', fontSize: '0.75rem' }}>
              {errors.confirmPassword}
            </p>
          )}
        </div>

        {/* *** BOTH OF THESE WERE RELATIVE PATHS AND NEITHER IS A ROUTE. ***
            `/terms` and `/privacy` fell through to the catch-all, so a user
            on the one screen where they are asked to AGREE to something
            clicked "Terms of Service" and was bounced off the form they were
            filling in. They are external pages and are now linked as such,
            from `constants/links.ts` so the URL is spelled once. D-201. */}
        <p style={{ fontSize: '0.75rem', color: 'var(--auth-muted)', margin: 0 }}>
          By creating an account, you agree to our{' '}
          <a
            href={FINPAL_TERMS}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'var(--auth-link)', textDecoration: 'underline' }}
          >
            Terms of Service
          </a>
          {' '}and{' '}
          <a
            href={FINPAL_PRIVACY}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'var(--auth-link)', textDecoration: 'underline' }}
          >
            Privacy Policy
          </a>.
        </p>

        {/* Create Account Button */}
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
          {isLoading ? 'Creating Account...' : 'Create Account'}
        </button>
      </form>

      {/* Sign In Link */}
      <p style={{ marginTop: '1.5rem', textAlign: 'center', color: 'var(--auth-muted)', fontSize: '0.875rem' }}>
        Already have an account?{' '}
        <Link
          to="/login"
          style={{
            color: 'var(--auth-link)',
            textDecoration: 'none',
            fontWeight: '500',
            transition: 'color 0.2s cubic-bezier(0.23, 1, 0.32, 1)'
          }}
          onMouseEnter={(e) => e.currentTarget.style.color = 'var(--auth-accent)'}
          onMouseLeave={(e) => e.currentTarget.style.color = 'var(--auth-link)'}
        >
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
};
