import { useState } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2, Database, Loader2, ShieldCheck } from 'lucide-react';
import { loginStudent, registerStudent, setAccessToken } from '../lib/api';
import type { Profile, PublicConfig } from '../types';

interface AuthScreenProps {
  config: PublicConfig | null;
  onAuthenticated: (profile: Profile) => void;
  onRetryConfig?: () => void;
}

export function AuthScreen({ config, onAuthenticated, onRetryConfig }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [department, setDepartment] = useState('');
  const [phone, setPhone] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const supabaseReady = config?.supabaseConfigured ?? false;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);

    try {
      if (mode === 'login') {
        const result = await loginStudent({ email, password });
        setAccessToken(result.accessToken);
        onAuthenticated(result.profile);
      } else {
        const result = await registerStudent({
          email,
          password,
          full_name: fullName,
          student_id: studentId,
          department,
          phone,
        });
        if (result.accessToken) {
          setAccessToken(result.accessToken);
          onAuthenticated(result.profile);
        } else if (result.emailConfirmationRequired) {
          setNotice(
            'Account created! Please check your student email to confirm your account, then sign in.',
          );
          setMode('login');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Visual & Context Panel */}
      <div className="lg:w-1/2 relative bg-slate-900 flex flex-col justify-between overflow-hidden min-h-[280px] lg:min-h-screen">
        <img
          src="/src/assets/images/campus_welcome_desk_1796901485405.jpg"
          alt="University student union lost and found desk"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-80"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/50 to-slate-950/30"
          aria-hidden="true"
        />

        <div className="relative z-10 p-6 sm:p-10">
          <span className="font-display text-lg font-bold tracking-tight text-white">
            SmartMatch Campus
          </span>
        </div>

        <div className="relative z-10 p-6 sm:p-10 max-w-xl">
          <h1
            className="font-display text-2xl sm:text-4xl font-bold text-white tracking-tight leading-tight mb-4"
            style={{ textWrap: 'balance' }}
          >
            Reuniting campus belongings through verified AI matching.
          </h1>
          <p className="text-sm sm:text-base text-slate-200 leading-relaxed mb-6">
            Report lost or found items in seconds, let Gemini compare descriptions and photos, and
            coordinate secure ownership verification before handover.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-white/15 pt-5 text-xs text-slate-200">
            <div>
              <p className="font-semibold text-white mb-0.5">01. Report & Photo</p>
              <p className="text-slate-300">Log item color, campus spot, and image.</p>
            </div>
            <div>
              <p className="font-semibold text-white mb-0.5">02. AI Comparison</p>
              <p className="text-slate-300">Gemini suggests likely matches with scores.</p>
            </div>
            <div>
              <p className="font-semibold text-white mb-0.5">03. Verified Handover</p>
              <p className="text-slate-300">Ownership questions confirm real owners.</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Authentication Form Panel */}
      <div className="lg:w-1/2 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md space-y-6">
          {!config ? (
            <div className="bg-white border border-slate-200 rounded-xl p-6 flex items-center gap-3 text-sm text-slate-600">
              <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
              <span>Checking backend configuration...</span>
            </div>
          ) : config.backendReachable === false ? (
            <div className="bg-red-50 border border-red-200 rounded-xl p-5 space-y-3">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <h2 className="font-display text-sm font-semibold text-red-950">
                    Backend Server Not Reachable
                  </h2>
                  <p className="text-xs text-red-900 mt-1 leading-relaxed">
                    Could not reach the Express API from{' '}
                    <code className="font-mono bg-red-100 px-1 py-0.5 rounded break-all">
                      {typeof window !== 'undefined' ? window.location.origin : ''}
                    </code>
                    . This app requires the Node/Express server (<code className="font-mono bg-red-100 px-1 py-0.5 rounded">npm run dev</code>{' '}
                    or Cloud Run <code className="font-mono bg-red-100 px-1 py-0.5 rounded">npm start</code>), not static hosting like GitHub Pages.
                  </p>
                  {config.configError && (
                    <p className="text-[11px] font-mono text-red-800 mt-2 break-all">
                      Detail: {config.configError}
                    </p>
                  )}
                </div>
              </div>
              {onRetryConfig && (
                <button
                  type="button"
                  onClick={onRetryConfig}
                  className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-800 hover:bg-red-100 cursor-pointer"
                >
                  Retry Connection
                </button>
              )}
            </div>
          ) : !supabaseReady ? (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 space-y-3">
              <div className="flex items-start gap-3">
                <Database className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <h2 className="font-display text-sm font-semibold text-amber-950">
                    Supabase Configuration Required
                  </h2>
                  <p className="text-xs text-amber-900 mt-1 leading-relaxed">
                    Add missing server environment variables ({(config.missingEnvVars ?? ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY']).join(', ')}) in{' '}
                    <code className="font-mono bg-amber-100 px-1 py-0.5 rounded">.env</code> (local),{' '}
                    <strong>Settings &rarr; Secrets</strong> (AI Studio), or Cloud Run service variables, then restart the server.
                  </p>
                </div>
              </div>
              <div className="text-xs text-amber-900 border-t border-amber-200 pt-2.5 flex items-center justify-between">
                <span>Gemini AI Status</span>
                <span className="font-mono font-medium">
                  {config.geminiConfigured ? 'Configured' : 'Needs GEMINI_API_KEY'}
                </span>
              </div>
            </div>
          ) : null}

          <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
            <div className="flex items-center justify-between gap-4 mb-6">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900">
                  {mode === 'login' ? 'Student Sign In' : 'Create Student Account'}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  {mode === 'login'
                    ? 'Access your lost & found reports, AI matches, and recoveries.'
                    : 'Register with your campus email to report or claim items.'}
                </p>
              </div>
            </div>

            {/* Segmented Mode Switch */}
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  mode === 'login'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  mode === 'register'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Register
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
              >
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {notice && (
              <div
                role="status"
                className="mb-4 flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>{notice}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <>
                  <div>
                    <label
                      htmlFor="auth-fullname"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Full Name
                    </label>
                    <input
                      id="auth-fullname"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Aarav Sharma"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="auth-student-id"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Student ID / Roll No.
                      </label>
                      <input
                        id="auth-student-id"
                        type="text"
                        value={studentId}
                        onChange={(e) => setStudentId(e.target.value)}
                        placeholder="2026BCS042"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="auth-department"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Department
                      </label>
                      <input
                        id="auth-department"
                        type="text"
                        value={department}
                        onChange={(e) => setDepartment(e.target.value)}
                        placeholder="B.Tech CSE"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                      />
                    </div>
                  </div>
                </>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Campus Email
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="student@university.edu"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                />
              </div>

              {mode === 'register' && (
                <div>
                  <label
                    htmlFor="auth-phone"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Phone Number (Optional)
                  </label>
                  <input
                    id="auth-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={loading || !supabaseReady}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{mode === 'login' ? 'Signing in...' : 'Creating account...'}</span>
                  </>
                ) : (
                  <>
                    <span>{mode === 'login' ? 'Sign In' : 'Create Account'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>

            <div className="mt-5 pt-4 border-t border-slate-100 flex items-center gap-2 text-xs text-slate-500">
              <ShieldCheck className="w-4 h-4 text-slate-400 shrink-0" />
              <span>Authenticated via Supabase Auth with verified ownership workflows.</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
