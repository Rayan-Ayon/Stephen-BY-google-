import React, { useState } from 'react';
import {
  Building2,
  CheckCircle2,
  ArrowLeft,
  ArrowRight,
  Send,
  Users,
  Mail,
  Phone,
  MapPin,
  Layers,
  X,
  Plus,
} from 'lucide-react';
import { toast } from 'sonner';
import { submitPublicWorkspaceRequest } from '../services/superadminService';
import { IeltsDynastyEmblem } from './Navbar';

interface RequestWorkspaceViewProps {
  onBack?: () => void;
  onGoInstitutionLogin?: () => void;
}

const SEAT_PRESETS = [50, 150, 500];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const RequestWorkspaceView: React.FC<RequestWorkspaceViewProps> = ({
  onBack,
  onGoInstitutionLogin,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [stepError, setStepError] = useState<string>('');

  // Step 1 — Organization & Owner Identity
  const [instituteName, setInstituteName] = useState('');
  const [cityBranch, setCityBranch] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');

  // Step 2 — Scale, Batches & Plan
  const [seatPreset, setSeatPreset] = useState<number | 'custom'>(50);
  const [customSeats, setCustomSeats] = useState('250');
  const [expectedBatches, setExpectedBatches] = useState('3');
  const [expectedStaff, setExpectedStaff] = useState('5');
  const [planTier, setPlanTier] = useState<'starter' | 'growth' | 'enterprise'>('growth');

  // Step 3 — Business Partners, Requirements & Review
  const [partnerInput, setPartnerInput] = useState('');
  const [partnerChips, setPartnerChips] = useState<string[]>([]);
  const [requestNote, setRequestNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [submittedRef, setSubmittedRef] = useState<{
    referenceId: string;
    instituteName: string;
    ownerEmail: string;
  } | null>(null);

  const resolvedSeats =
    seatPreset === 'custom'
      ? Math.max(5, Math.min(10000, parseInt(customSeats, 10) || 50))
      : seatPreset;

  const validateStep1 = (): boolean => {
    if (instituteName.trim().length < 2) {
      setStepError('Please enter your Institute or Coaching Center name (at least 2 characters).');
      return false;
    }
    if (ownerName.trim().length < 2) {
      setStepError('Please enter the Primary Owner full name.');
      return false;
    }
    if (!EMAIL_REGEX.test(ownerEmail.trim())) {
      setStepError('Please enter a valid Primary Owner Gmail address.');
      return false;
    }
    setStepError('');
    return true;
  };

  const validateStep2 = (): boolean => {
    if (resolvedSeats < 5 || resolvedSeats > 10000) {
      setStepError('Target student seats must be between 5 and 10,000.');
      return false;
    }
    const batchesNum = parseInt(expectedBatches, 10);
    const staffNum = parseInt(expectedStaff, 10);
    if (!batchesNum || batchesNum < 1) {
      setStepError('Please specify expected number of batches (at least 1).');
      return false;
    }
    if (!staffNum || staffNum < 1) {
      setStepError('Please specify expected staff / instructor count (at least 1).');
      return false;
    }
    setStepError('');
    return true;
  };

  const handleNext = () => {
    if (step === 1 && validateStep1()) {
      setStep(2);
    } else if (step === 2 && validateStep2()) {
      setStep(3);
    }
  };

  const addPartnerChip = () => {
    const candidates = partnerInput
      .split(/[,\s]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (candidates.length === 0) return;

    const invalid = candidates.find((c) => !EMAIL_REGEX.test(c));
    if (invalid) {
      setStepError(`Invalid partner email: ${invalid}`);
      return;
    }
    setStepError('');
    const merged = Array.from(
      new Set([
        ...partnerChips,
        ...candidates.filter((c) => c !== ownerEmail.trim().toLowerCase()),
      ])
    );
    setPartnerChips(merged);
    setPartnerInput('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateStep1() || !validateStep2()) return;

    // Also include any typed email still sitting in partnerInput
    const trailingPartners = partnerInput
      .split(/[,\n]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    for (const tp of trailingPartners) {
      if (!EMAIL_REGEX.test(tp)) {
        setStepError(`Invalid partner email: ${tp}`);
        return;
      }
    }
    const allPartners = Array.from(
      new Set([...partnerChips, ...trailingPartners].filter((p) => p !== ownerEmail.trim().toLowerCase()))
    );

    const structuredNoteParts = [
      `Expected Batches: ${expectedBatches}`,
      `Expected Staff: ${expectedStaff}`,
    ];
    if (requestNote.trim()) {
      structuredNoteParts.push(`Requirements: ${requestNote.trim()}`);
    }

    setSubmitting(true);
    setStepError('');
    try {
      const res = await submitPublicWorkspaceRequest({
        institute_name: instituteName.trim(),
        city_branch: cityBranch.trim() || undefined,
        owner_name: ownerName.trim(),
        owner_email: ownerEmail.trim().toLowerCase(),
        contact_phone: contactPhone.trim() || undefined,
        requested_seats: resolvedSeats,
        requested_plan: planTier,
        partner_emails: allPartners,
        request_note: structuredNoteParts.join(' | '),
      });
      setSubmittedRef({
        referenceId: res.reference_id,
        instituteName: instituteName.trim(),
        ownerEmail: ownerEmail.trim().toLowerCase(),
      });
      toast.success('Enterprise workspace request submitted!');
    } catch (err: any) {
      setStepError(err?.message || 'Failed to submit workspace request.');
      toast.error(err?.message || 'Failed to submit workspace request.');
    } finally {
      setSubmitting(false);
    }
  };

  const stepsMeta = [
    { num: 1 as const, label: 'Organization & Owner' },
    { num: 2 as const, label: 'Scale & Plan' },
    { num: 3 as const, label: 'Partners & Review' },
  ];

  return (
    <div className="min-h-screen w-full bg-[#0D0F12] text-slate-100 flex flex-col p-4 md:p-8">
      <div className="max-w-4xl w-full mx-auto flex items-center justify-between mb-6">
        <button
          type="button"
          onClick={() => {
            if (onBack) onBack();
            else {
              window.history.pushState({}, '', '/');
              window.dispatchEvent(new PopStateEvent('popstate'));
            }
          }}
          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Home
        </button>

        <button
          type="button"
          onClick={() => {
            if (onGoInstitutionLogin) onGoInstitutionLogin();
            else {
              window.history.pushState({}, '', '/institution/login');
              window.dispatchEvent(new PopStateEvent('popstate'));
            }
          }}
          className="text-xs font-semibold text-rose-400 hover:text-rose-300 transition-colors"
        >
          Already approved? Sign in to /org-space →
        </button>
      </div>

      <div className="max-w-4xl w-full mx-auto rounded-2xl border border-[#222732] bg-[#15181E] shadow-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Left Info Rail */}
        <div className="lg:col-span-4 bg-[#0D0F12] p-6 md:p-8 border-b lg:border-b-0 lg:border-r border-[#222732] flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[#15181E] border border-[#222732] flex items-center justify-center p-1.5">
                <IeltsDynastyEmblem className="w-5 h-5 text-white" />
              </div>
              <span className="text-base font-extrabold text-white">
                IELTS <span className="text-rose-500">Dynasty</span>
              </span>
            </div>

            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-500/10 border border-rose-500/20 text-[11px] font-semibold text-rose-400">
              <Building2 className="w-3.5 h-3.5" />
              Enterprise Onboarding
            </div>

            <h1 className="text-2xl font-extrabold text-white tracking-tight">
              Request Enterprise Workspace
            </h1>
            <p className="text-xs text-slate-400 leading-relaxed">
              Apply for an isolated multi-batch coaching command center with co-owner partner access, secret student join codes, and teacher-calibrated AI evaluations.
            </p>

            <div className="space-y-3 pt-2 text-xs text-slate-300">
              {[
                'Isolated batch telemetry & student join codes',
                'Multiple co-owner partner & instructor Gmails',
                'Live AI Writing OCR, Speaking audits & teacher overrides',
                'Dedicated seat & AI credit allocation by Super Admin',
              ].map((pt, i) => (
                <div key={i} className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{pt}</span>
                </div>
              ))}
            </div>
          </div>

          <p className="text-[11px] text-slate-500">
            Approvals activate your Gmail for <code className="text-slate-300">/org-space</code> immediately.
          </p>
        </div>

        {/* Right Wizard / Confirmation */}
        <div className="lg:col-span-8 p-6 md:p-8 flex flex-col justify-between">
          {submittedRef ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-8 space-y-5">
              <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <div className="space-y-2 max-w-md">
                <span className="inline-block px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  Pending Super Admin Review
                </span>
                <h2 className="text-xl font-bold text-white">
                  Request Received for {submittedRef.instituteName}
                </h2>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Your request has been sent to Platform Super Admin. Once approved, your Gmail (
                  <strong className="text-white">{submittedRef.ownerEmail}</strong>) will receive activation access to <code className="text-rose-400">/org-space</code>.
                </p>
                <div className="mt-3 p-3 rounded-xl bg-[#0D0F12] border border-[#222732] text-xs font-mono text-slate-300">
                  Reference ID: <span className="text-white">{submittedRef.referenceId}</span>
                </div>
              </div>

              <div className="flex flex-wrap gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    if (onGoInstitutionLogin) onGoInstitutionLogin();
                    else {
                      window.history.pushState({}, '', '/institution/login');
                      window.dispatchEvent(new PopStateEvent('popstate'));
                    }
                  }}
                  className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                >
                  Go to Institution Login
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (onBack) onBack();
                    else {
                      window.history.pushState({}, '', '/');
                      window.dispatchEvent(new PopStateEvent('popstate'));
                    }
                  }}
                  className="px-5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200"
                >
                  Back to Home
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-6">
              {/* Top Step Progress Bar */}
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2">
                  {stepsMeta.map((s) => {
                    const isActive = step === s.num;
                    const isDone = step > s.num;
                    return (
                      <div
                        key={s.num}
                        className={`rounded-xl border p-2.5 transition-all ${
                          isActive
                            ? 'border-rose-500/60 bg-rose-500/10'
                            : isDone
                              ? 'border-emerald-500/40 bg-emerald-500/10'
                              : 'border-[#222732] bg-[#0D0F12]/60'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${
                              isActive
                                ? 'bg-rose-600 text-white'
                                : isDone
                                  ? 'bg-emerald-500 text-black'
                                  : 'bg-[#222732] text-slate-400'
                            }`}
                          >
                            {isDone ? '✓' : s.num}
                          </span>
                          <span
                            className={`text-[11px] font-semibold truncate ${
                              isActive ? 'text-white' : isDone ? 'text-emerald-300' : 'text-slate-400'
                            }`}
                          >
                            {s.label}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="h-1 bg-[#0D0F12] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-rose-500 transition-all duration-300"
                    style={{ width: `${(step / 3) * 100}%` }}
                  />
                </div>
              </div>

              {stepError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
                  {stepError}
                </div>
              )}

              {/* STEP 1 — Organization & Owner Identity */}
              {step === 1 && (
                <div className="space-y-4">
                  <div>
                    <h2 className="text-base font-bold text-white">Step 1 — Organization & Owner Identity</h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Tell us who operates this coaching center and which primary Gmail will own it.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                        Institute / Coaching Center Name *
                      </label>
                      <div className="relative">
                        <Building2 className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-3" />
                        <input
                          type="text"
                          value={instituteName}
                          onChange={(e) => setInstituteName(e.target.value)}
                          placeholder="e.g. Dhaka Premier IELTS Academy"
                          className="w-full bg-[#0D0F12] border border-[#222732] rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-rose-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                        City / Branch
                      </label>
                      <div className="relative">
                        <MapPin className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-3" />
                        <input
                          type="text"
                          value={cityBranch}
                          onChange={(e) => setCityBranch(e.target.value)}
                          placeholder="e.g. Dhanmondi, Dhaka"
                          className="w-full bg-[#0D0F12] border border-[#222732] rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-rose-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                        Primary Owner Full Name *
                      </label>
                      <div className="relative">
                        <Users className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-3" />
                        <input
                          type="text"
                          value={ownerName}
                          onChange={(e) => setOwnerName(e.target.value)}
                          placeholder="e.g. Tariqul Islam"
                          className="w-full bg-[#0D0F12] border border-[#222732] rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-rose-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                        Primary Owner Gmail Address *
                      </label>
                      <div className="relative">
                        <Mail className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-3" />
                        <input
                          type="email"
                          value={ownerEmail}
                          onChange={(e) => setOwnerEmail(e.target.value)}
                          placeholder="director@gmail.com"
                          className="w-full bg-[#0D0F12] border border-[#222732] rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-rose-500"
                        />
                      </div>
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                        Contact Phone / WhatsApp
                      </label>
                      <div className="relative">
                        <Phone className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-3" />
                        <input
                          type="text"
                          value={contactPhone}
                          onChange={(e) => setContactPhone(e.target.value)}
                          placeholder="+880 1XXX-XXXXXX"
                          className="w-full bg-[#0D0F12] border border-[#222732] rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-rose-500"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 2 — Scale, Batches & Plan */}
              {step === 2 && (
                <div className="space-y-4">
                  <div>
                    <h2 className="text-base font-bold text-white">Step 2 — Scale, Batches & Plan</h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Specify expected student capacity, batches, instructors, and target tier.
                    </p>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-2">
                      Target Student Seats *
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {SEAT_PRESETS.map((num) => (
                        <button
                          key={num}
                          type="button"
                          onClick={() => setSeatPreset(num)}
                          className={`p-3 rounded-xl border text-left transition-all ${
                            seatPreset === num
                              ? 'bg-rose-600/15 border-rose-500 text-white'
                              : 'bg-[#0D0F12] border-[#222732] text-slate-300 hover:border-slate-600'
                          }`}
                        >
                          <div className="text-base font-bold font-mono">{num}</div>
                          <div className="text-[10px] text-slate-400">Student Seats</div>
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setSeatPreset('custom')}
                        className={`p-3 rounded-xl border text-left transition-all ${
                          seatPreset === 'custom'
                            ? 'bg-rose-600/15 border-rose-500 text-white'
                            : 'bg-[#0D0F12] border-[#222732] text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <div className="text-base font-bold">Custom</div>
                        <div className="text-[10px] text-slate-400">Enter exact seats</div>
                      </button>
                    </div>
                    {seatPreset === 'custom' && (
                      <input
                        type="number"
                        min="5"
                        max="10000"
                        value={customSeats}
                        onChange={(e) => setCustomSeats(e.target.value)}
                        placeholder="e.g. 250"
                        className="mt-2.5 w-44 bg-[#0D0F12] border border-[#222732] rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-rose-500"
                      />
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                        Expected Number of Batches *
                      </label>
                      <div className="relative">
                        <Layers className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-3" />
                        <input
                          type="number"
                          min="1"
                          max="200"
                          value={expectedBatches}
                          onChange={(e) => setExpectedBatches(e.target.value)}
                          className="w-full bg-[#0D0F12] border border-[#222732] rounded-xl pl-9 pr-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-rose-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                        Expected Staff / Teachers Count *
                      </label>
                      <div className="relative">
                        <Users className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-3" />
                        <input
                          type="number"
                          min="1"
                          max="500"
                          value={expectedStaff}
                          onChange={(e) => setExpectedStaff(e.target.value)}
                          className="w-full bg-[#0D0F12] border border-[#222732] rounded-xl pl-9 pr-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-rose-500"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-2">
                      Plan Tier
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {[
                        { id: 'starter', title: 'Starter', desc: 'Single campus, core batches' },
                        { id: 'growth', title: 'Growth', desc: 'Multi-batch & high AI credits' },
                        { id: 'enterprise', title: 'Enterprise', desc: 'Custom campus network scale' },
                      ].map((tier) => (
                        <button
                          key={tier.id}
                          type="button"
                          onClick={() => setPlanTier(tier.id as any)}
                          className={`p-3 rounded-xl border text-left transition-all ${
                            planTier === tier.id
                              ? 'bg-rose-600/15 border-rose-500 text-white'
                              : 'bg-[#0D0F12] border-[#222732] text-slate-300 hover:border-slate-600'
                          }`}
                        >
                          <div className="text-xs font-bold">{tier.title}</div>
                          <div className="text-[10px] text-slate-400 mt-0.5">{tier.desc}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 3 — Partners, Requirements & Review */}
              {step === 3 && (
                <div className="space-y-4">
                  <div>
                    <h2 className="text-base font-bold text-white">Step 3 — Business Partners, Notes & Review</h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Add optional co-owner partner Gmails and verify your summary before sending.
                    </p>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Optional Business Partner Gmails
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={partnerInput}
                        onChange={(e) => setPartnerInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addPartnerChip();
                          }
                        }}
                        placeholder="partner@gmail.com (press Add or Enter)"
                        className="flex-1 bg-[#0D0F12] border border-[#222732] rounded-xl px-3 py-2 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-rose-500"
                      />
                      <button
                        type="button"
                        onClick={addPartnerChip}
                        className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-white inline-flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add
                      </button>
                    </div>
                    {partnerChips.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {partnerChips.map((email) => (
                          <span
                            key={email}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200"
                          >
                            {email}
                            <button
                              type="button"
                              onClick={() =>
                                setPartnerChips((prev) => prev.filter((item) => item !== email))
                              }
                              className="hover:text-white"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                      Short Note / Special Requirements
                    </label>
                    <textarea
                      rows={3}
                      value={requestNote}
                      onChange={(e) => setRequestNote(e.target.value)}
                      placeholder="Launch timeline, custom mock frequency, or campus notes..."
                      className="w-full bg-[#0D0F12] border border-[#222732] rounded-xl p-3 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-rose-500 resize-none"
                    />
                  </div>

                  {/* Compact Summary Preview */}
                  <div className="rounded-xl bg-[#0D0F12] border border-[#222732] p-4 space-y-2 text-xs">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Summary Preview
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <span className="text-slate-500">Institute:</span>{' '}
                        <strong className="text-white">{instituteName}</strong>
                        {cityBranch ? ` (${cityBranch})` : ''}
                      </div>
                      <div>
                        <span className="text-slate-500">Primary Owner:</span>{' '}
                        <strong className="text-white">{ownerName}</strong> ({ownerEmail})
                      </div>
                      <div>
                        <span className="text-slate-500">Scale:</span>{' '}
                        <strong className="text-emerald-400">{resolvedSeats} seats</strong> · {expectedBatches} batches · {expectedStaff} staff
                      </div>
                      <div>
                        <span className="text-slate-500">Plan Tier:</span>{' '}
                        <strong className="uppercase text-amber-300">{planTier}</strong>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Navigation Buttons */}
              <div className="flex items-center justify-between pt-3 border-t border-[#222732]">
                {step > 1 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setStepError('');
                      setStep((prev) => (prev === 3 ? 2 : 1));
                    }}
                    className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Back
                  </button>
                ) : (
                  <span className="text-[11px] text-slate-500">Step {step} of 3</span>
                )}

                {step < 3 ? (
                  <button
                    type="button"
                    onClick={handleNext}
                    className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-lg shadow-rose-600/20"
                  >
                    <span>Next Step</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-2 shadow-lg shadow-rose-600/20 disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {submitting ? 'Submitting...' : 'Submit Enterprise Request'}
                  </button>
                )}
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

export default RequestWorkspaceView;
