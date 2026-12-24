import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Card } from '../components/Card';
import { PasswordField } from '../components/PasswordField';
import { useAuth } from '../hooks/useAuth';
import { brand } from '../config/brand';
import { api } from '../api/axios';

interface GeoCoords {
  lat: number;
  lng: number;
  accuracy: number;
}

export default function LoginPage() {
  const navigate = useNavigate();
  const { user, isLoading, login } = useAuth();

  const [mode, setMode] = useState<'customer' | 'rider' | 'staff'>('customer');

  // Customer OTP state
  const [phone, setPhone] = useState('');
  const [custOtpSent, setCustOtpSent] = useState(false);
  const [custOtp, setCustOtp] = useState('');
  const [custDevOtp, setCustDevOtp] = useState<string | null>(null);
  const [isNewCustomer, setIsNewCustomer] = useState(false);
  const [custName, setCustName] = useState('');
  const [locality, setLocality] = useState('Kursi Road / Tedhi Pulia');
  const [address, setAddress] = useState('');
  const [gps, setGps] = useState<GeoCoords | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);

  // Rider OTP / Password state
  const [riderPhone, setRiderPhone] = useState('');
  const [riderOtpSent, setRiderOtpSent] = useState(false);
  const [riderOtp, setRiderOtp] = useState('');
  const [riderDevOtp, setRiderDevOtp] = useState<string | null>(null);
  const [riderAuthMethod, setRiderAuthMethod] = useState<'otp' | 'password'>('otp');
  const [riderPassword, setRiderPassword] = useState('');

  // Staff login state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!isLoading && user) {
    return <Navigate to={user.role === 'rider' ? '/riders' : '/'} replace />;
  }

  function requestGps() {
    if (!navigator.geolocation) {
      setGpsStatus('GPS is not supported on this device/browser.');
      return;
    }
    setGpsStatus('Detecting exact GPS location…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGps({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy),
        });
        setGpsStatus(`Exact GPS captured (±${Math.round(pos.coords.accuracy)}m)`);
      },
      () => {
        setGpsStatus('Location permission denied. Please allow location access in browser.');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  async function handleCustomerSendOtp(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.post('/customer-portal/send-otp', { phone });
      setCustOtpSent(true);
      setIsNewCustomer(Boolean(res.data?.data?.isNewCustomer));
      setCustDevOtp(res.data?.data?.devOtp || null);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setError(msg || 'Could not send OTP.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCustomerVerifyOtp(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await api.post('/customer-portal/verify-otp', {
        phone,
        otp: custOtp,
        name: isNewCustomer ? custName : undefined,
        locality: isNewCustomer ? locality : undefined,
        address: isNewCustomer ? address : undefined,
        location: gps ?? undefined,
      });
      navigate('/customer', { replace: true });
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setError(msg || 'Invalid OTP. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRiderSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (riderAuthMethod === 'password') {
        await api.post('/riders/login', { phone: riderPhone, password: riderPassword });
        window.location.href = '/riders';
        return;
      }
      if (!riderOtpSent) {
        const res = await api.post('/riders/send-otp', { phone: riderPhone });
        setRiderOtpSent(true);
        setRiderDevOtp(res.data?.data?.devOtp || null);
      } else {
        await api.post('/riders/verify-otp', { phone: riderPhone, otp: riderOtp });
        window.location.href = '/riders';
      }
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setError(msg || 'Rider login failed.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStaffSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password);
    } catch {
      setError('Invalid email or password.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-cream px-4 py-8">
      <div className="w-full max-w-md">
        <Card>
          <div className="mb-4 text-center">
            <img src={brand.logo} alt={brand.name} className="mx-auto mb-2 h-16 w-16 rounded-full object-cover shadow-sm" />
            <h1 className="font-display text-xl font-semibold text-ink">{brand.name}</h1>
            <p className="text-xs text-ink/60">Kursi Road (Tedhi Pulia) • Gomti Nagar • Hazratganj | Lucknow</p>
          </div>

          <div className="mb-5 grid grid-cols-3 gap-1 rounded-lg bg-ink/5 p-1">
            {(['customer', 'rider', 'staff'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setMode(tab);
                  setError(null);
                }}
                className={`rounded-md py-2 text-xs font-semibold capitalize transition sm:text-sm ${
                  mode === tab ? 'bg-pine text-white shadow-sm' : 'text-ink/70 hover:text-ink'
                }`}
              >
                {tab === 'staff' ? 'Admin / Staff' : tab}
              </button>
            ))}
          </div>

          {mode === 'customer' ? (
            !custOtpSent ? (
              <form onSubmit={(e) => void handleCustomerSendOtp(e)} className="space-y-4">
                <div>
                  <label htmlFor="cust-phone" className="mb-1 block text-sm font-medium text-ink">
                    Mobile Number
                  </label>
                  <input
                    id="cust-phone"
                    type="tel"
                    maxLength={10}
                    required
                    placeholder="10-digit WhatsApp number"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    className="w-full rounded-md border border-ink/20 bg-cream px-3 py-2.5 text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
                  />
                </div>
                {error ? <p className="text-sm text-error">{error}</p> : null}
                <button type="submit" disabled={submitting} className="btn-primary w-full py-2.5">
                  {submitting ? 'Sending OTP…' : 'Send 4-Digit OTP'}
                </button>
              </form>
            ) : (
              <form onSubmit={(e) => void handleCustomerVerifyOtp(e)} className="space-y-3.5">
                <div className="flex items-center justify-between rounded-md bg-pine/10 px-3 py-2 text-xs">
                  <span className="font-medium text-pine">OTP sent to +91 {phone}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setCustOtpSent(false);
                      setCustOtp('');
                      setCustDevOtp(null);
                    }}
                    className="font-semibold text-pine underline"
                  >
                    Change
                  </button>
                </div>

                {custDevOtp ? (
                  <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
                    Test OTP: <span className="tracking-widest">{custDevOtp}</span>
                  </div>
                ) : null}

                <div>
                  <label htmlFor="cust-otp" className="mb-1 block text-sm font-medium text-ink">
                    Enter 4-Digit OTP
                  </label>
                  <input
                    id="cust-otp"
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    required
                    placeholder="4-digit OTP"
                    value={custOtp}
                    onChange={(e) => setCustOtp(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    className="w-full rounded-md border border-ink/20 bg-cream px-3 py-2.5 text-center text-lg font-bold tracking-[0.4em] text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
                  />
                </div>

                {isNewCustomer ? (
                  <>
                    <div>
                      <label htmlFor="cust-name" className="mb-1 block text-sm font-medium text-ink">
                        Full Name
                      </label>
                      <input
                        id="cust-name"
                        type="text"
                        required
                        placeholder="e.g. Aarav Verma"
                        value={custName}
                        onChange={(e) => setCustName(e.target.value)}
                        className="w-full rounded-md border border-ink/20 bg-cream px-3 py-2 text-ink"
                      />
                    </div>
                    <div>
                      <label htmlFor="cust-locality" className="mb-1 block text-sm font-medium text-ink">
                        Lucknow Service Pocket
                      </label>
                      <select
                        id="cust-locality"
                        value={locality}
                        onChange={(e) => setLocality(e.target.value)}
                        className="w-full rounded-md border border-ink/20 bg-cream px-3 py-2 text-ink"
                      >
                        <option value="Kursi Road / Tedhi Pulia">Kursi Road / Tedhi Pulia / Jankipuram (226021)</option>
                        <option value="Gomti Nagar">Gomti Nagar (226010)</option>
                        <option value="Hazratganj">Hazratganj (226001)</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="cust-address" className="mb-1 block text-sm font-medium text-ink">
                        House / Flat &amp; Landmark
                      </label>
                      <input
                        id="cust-address"
                        type="text"
                        required
                        placeholder="e.g. B-12, Vibhuti Khand"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        className="w-full rounded-md border border-ink/20 bg-cream px-3 py-2 text-ink"
                      />
                    </div>
                    <div>
                      <button
                        type="button"
                        onClick={requestGps}
                        className="w-full rounded-lg border border-pine/40 bg-pine/5 py-2 text-xs font-semibold text-pine"
                      >
                        {gps ? 'Exact GPS Location Captured' : 'Share Exact GPS Location'}
                      </button>
                      {gpsStatus ? <p className="mt-1 text-[11px] text-ink/70">{gpsStatus}</p> : null}
                    </div>
                  </>
                ) : null}

                {error ? <p className="text-sm text-error">{error}</p> : null}

                <button type="submit" disabled={submitting} className="btn-primary w-full py-2.5">
                  {submitting ? 'Verifying…' : 'Verify OTP & Continue'}
                </button>
              </form>
            )
          ) : mode === 'rider' ? (
            <form onSubmit={(e) => void handleRiderSubmit(e)} className="space-y-4">
              <div>
                <label htmlFor="rider-phone" className="mb-1 block text-sm font-medium text-ink">
                  Rider Mobile Number
                </label>
                <input
                  id="rider-phone"
                  type="tel"
                  maxLength={10}
                  required
                  placeholder="10-digit registered number"
                  value={riderPhone}
                  onChange={(e) => {
                    setRiderPhone(e.target.value.replace(/\D/g, '').slice(0, 10));
                    if (riderOtpSent) setRiderOtpSent(false);
                  }}
                  className="w-full rounded-md border border-ink/20 bg-cream px-3 py-2.5 text-ink"
                />
              </div>

              {riderAuthMethod === 'otp' ? (
                riderOtpSent ? (
                  <>
                    {riderDevOtp ? (
                      <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
                        Test Rider OTP: <span className="tracking-widest">{riderDevOtp}</span>
                      </div>
                    ) : null}
                    <div>
                      <label htmlFor="rider-otp" className="mb-1 block text-sm font-medium text-ink">
                        4-Digit Rider OTP
                      </label>
                      <input
                        id="rider-otp"
                        type="text"
                        inputMode="numeric"
                        maxLength={4}
                        required
                        placeholder="4-digit OTP"
                        value={riderOtp}
                        onChange={(e) => setRiderOtp(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        className="w-full rounded-md border border-ink/20 bg-cream px-3 py-2.5 text-center text-lg font-bold tracking-[0.4em]"
                      />
                    </div>
                  </>
                ) : null
              ) : (
                <PasswordField id="rider-password" label="Password" value={riderPassword} onChange={setRiderPassword} required />
              )}

              {error ? <p className="text-sm text-error">{error}</p> : null}

              <button type="submit" disabled={submitting} className="btn-primary w-full py-2.5">
                {submitting
                  ? 'Please wait…'
                  : riderAuthMethod === 'password'
                    ? 'Open Rider App'
                    : riderOtpSent
                      ? 'Verify OTP & Open Rider App'
                      : 'Send Rider OTP'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setRiderAuthMethod((m) => (m === 'otp' ? 'password' : 'otp'));
                  setError(null);
                }}
                className="w-full text-center text-xs font-medium text-pine underline"
              >
                {riderAuthMethod === 'otp' ? 'Use Password Instead' : 'Use Mobile OTP Instead'}
              </button>
            </form>
          ) : (
            <form onSubmit={(e) => void handleStaffSubmit(e)} className="space-y-4">
              <div>
                <label htmlFor="email" className="mb-1 block text-sm font-medium text-ink">
                  Staff Email
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-md border border-ink/20 bg-cream px-3 py-2.5 text-ink"
                />
              </div>
              <PasswordField id="password" label="Password" value={password} onChange={setPassword} required />
              {error ? <p className="text-sm text-error">{error}</p> : null}
              <button type="submit" disabled={submitting} className="btn-primary w-full py-2.5">
                {submitting ? 'Signing in…' : 'Sign in to CRM'}
              </button>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}
