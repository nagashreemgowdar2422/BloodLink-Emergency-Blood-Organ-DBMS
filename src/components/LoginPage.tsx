import { FormEvent, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  Droplets,
  Eye,
  EyeOff,
  HeartHandshake,
  HeartPulse,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { apiRequest, ApiError, setAuthToken } from '../lib/api';
import { AuthUser } from '../types';

interface LoginPageProps {
  onLoginSuccess: (user: AuthUser) => void;
}

export function LoginPage({ onLoginSuccess }: LoginPageProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setAuthToken(res.token);
      onLoginSuccess(res.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in. Please check your credentials and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF6F2] relative flex flex-col justify-center px-4 py-8 sm:px-6 lg:px-8 overflow-x-hidden">
      {/* Subtle warm blush ambient backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_at_top,_rgba(197,143,157,0.18),_transparent_70%)]"
      />

      <main className="relative z-10 w-full max-w-5xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch rounded-2xl overflow-hidden bg-white border border-[#E6D7DC] shadow-[0_22px_54px_-18px_rgba(84,43,58,0.22)]">
          {/* Left Brand & Healthcare Identity Column */}
          <section className="lg:col-span-6 relative bg-gradient-to-br from-[#542B3A] via-[#4A2433] to-[#391B26] text-[#FAF6F2] p-8 sm:p-10 lg:p-11 flex flex-col justify-between overflow-hidden">
            {/* Subtle healthcare pulse & concentric arcs motif */}
            <svg
              aria-hidden="true"
              viewBox="0 0 560 460"
              fill="none"
              className="pointer-events-none absolute inset-0 w-full h-full opacity-20"
              preserveAspectRatio="xMidYMid slice"
            >
              <circle cx="470" cy="70" r="170" stroke="#C58F9D" strokeWidth="1" />
              <circle cx="470" cy="70" r="245" stroke="#C58F9D" strokeWidth="0.75" strokeDasharray="4 6" />
              <path
                d="M0 365 H145 L172 330 L198 395 L224 345 L244 365 H340 L365 340 L388 386 L410 352 L428 365 H560"
                stroke="#F3E5E7"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>

            <div className="relative z-10">
              {/* Brand Lockup */}
              <div className="flex items-center gap-3.5 mb-8">
                <div className="h-12 w-12 rounded-xl bg-[#F3E5E7] flex items-center justify-center text-[#542B3A] shrink-0 shadow-sm">
                  <Droplets className="h-6 w-6" />
                </div>
                <div>
                  <h1 className="font-display text-2xl font-bold tracking-tight text-white">
                    BloodLink
                  </h1>
                  <p className="text-xs text-[#DFC4CC] tracking-wide">
                    Emergency Blood Bank &amp; Organ Coordination
                  </p>
                </div>
              </div>

              {/* Tagline */}
              <h2 className="font-display text-2xl sm:text-[1.85rem] font-bold text-white leading-[1.22] tracking-tight text-balance max-w-md">
                Connecting Lives Through Intelligent Blood and Organ Management.
              </h2>

              <p className="mt-4 text-sm text-[#EAD6DC] leading-relaxed max-w-md">
                A unified clinical operations platform for hospital transfusion teams, blood bank specialists, and organ transplant coordinators.
              </p>

              {/* Subtle Clinical Pillar Highlights */}
              <div className="mt-8 pt-6 border-t border-white/15 space-y-4">
                <div className="flex items-start gap-3.5">
                  <HeartPulse className="h-4 w-4 text-[#C58F9D] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-semibold text-white">
                      Component Inventory &amp; Shelf-Life Tracking
                    </div>
                    <p className="text-xs text-[#DFC4CC] mt-0.5 leading-relaxed">
                      Monitor cross-matched blood stock across ABO/Rh groups with expiry alerts.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3.5">
                  <Building2 className="h-4 w-4 text-[#C58F9D] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-semibold text-white">
                      Priority Hospital Dispatch Queue
                    </div>
                    <p className="text-xs text-[#DFC4CC] mt-0.5 leading-relaxed">
                      Coordinate urgent hospital requests with facility-scoped visibility and traceability.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3.5">
                  <HeartHandshake className="h-4 w-4 text-[#C58F9D] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-semibold text-white">
                      Organ Compatibility &amp; Allocation
                    </div>
                    <p className="text-xs text-[#DFC4CC] mt-0.5 leading-relaxed">
                      Support donor consent workflows and recipient priority matching across partner centers.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="relative z-10 mt-8 pt-5 border-t border-white/15 flex items-center justify-between gap-4 text-xs text-[#DFC4CC]">
              <span>Clinical Care Network</span>
              <span aria-hidden="true">·</span>
              <span>Blood &amp; Transplant Services</span>
            </div>
          </section>

          {/* Right Sign-In Form Column */}
          <section className="lg:col-span-6 bg-white p-8 sm:p-10 lg:p-12 flex flex-col justify-between">
            <div className="my-auto py-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#A77C91] mb-2">
                <ShieldCheck className="h-4 w-4 text-[#C58F9D]" />
                <span>Authorized Staff Sign In</span>
              </div>

              <h2 className="font-display text-2xl sm:text-[1.75rem] font-bold text-[#24171C] tracking-tight">
                Welcome back
              </h2>
              <p className="text-sm text-[#6E5660] mt-1.5 mb-7 leading-relaxed">
                Sign in with your organizational email and password to access your BloodLink workspace.
              </p>

              {error && (
                <div
                  role="alert"
                  className="mb-6 rounded-xl border border-[#F4C4C7] bg-[#FDF0F1] px-4 py-3 text-xs text-[#A8272E] flex items-start gap-2.5"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[#D94B52]" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-5">
                <div>
                  <label htmlFor="login-email" className="block text-xs font-semibold text-[#453239] mb-1.5">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="h-4 w-4 text-[#A77C91] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@hospital.org"
                      className="w-full min-h-[44px] rounded-xl border border-[#DECED3] bg-[#FAF6F2]/40 pl-10 pr-4 py-2.5 text-sm text-[#24171C] placeholder:text-[#A48E96] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#542B3A]/25 focus:border-[#542B3A] transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="login-password" className="block text-xs font-semibold text-[#453239] mb-1.5">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-[#A77C91] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full min-h-[44px] rounded-xl border border-[#DECED3] bg-[#FAF6F2]/40 pl-10 pr-11 py-2.5 text-sm text-[#24171C] placeholder:text-[#A48E96] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#542B3A]/25 focus:border-[#542B3A] transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 rounded-lg flex items-center justify-center text-[#7B646C] hover:text-[#542B3A] hover:bg-[#F3E5E7]/60 transition-colors focus-visible:outline-2 focus-visible:outline-[#542B3A]"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[46px] py-2.5 px-4 rounded-xl bg-[#542B3A] hover:bg-[#42202D] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors shadow-sm disabled:opacity-60 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#542B3A]"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Signing in...</span>
                    </>
                  ) : (
                    <>
                      <span>Sign In</span>
                      <ArrowRight className="h-4 w-4 text-[#DFC4CC]" />
                    </>
                  )}
                </button>
              </form>
            </div>

            <div className="mt-8 pt-5 border-t border-[#F3E5E7] text-xs text-[#7B646C] space-y-1">
              <p className="font-medium text-[#453239]">
                Role-based workspace for Administrators, Blood Bank Staff, and Hospital Staff
              </p>
              <p>
                For account provisioning or password resets, contact your system administrator.
              </p>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
