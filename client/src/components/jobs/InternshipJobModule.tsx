import { useState } from 'react';
import { Briefcase, CheckCircle2, ClipboardCheck, Plus, Trash2 } from 'lucide-react';
import type {
  ApplicationStatus,
  JobsState,
  StudentProfile,
  TrackedApplication,
} from '@nexus/shared';

interface InternshipJobModuleProps {
  profile: StudentProfile;
  jobsState: JobsState;
  isBusy: boolean;
  onAnalyzeJob: (payload: {
    roleTitle: string;
    companyOrOrg: string;
    jobDescription: string;
    postingUrl?: string;
  }) => Promise<void>;
  onSaveApplication: (app: TrackedApplication) => Promise<void>;
  onUpdateApplicationStatus: (id: string, status: ApplicationStatus) => Promise<void>;
  onDeleteApplication: (id: string) => Promise<void>;
}

const STATUS_LABELS: Record<ApplicationStatus, string> = {
  researching: 'Researching',
  preparing: 'Preparing',
  applied: 'Applied',
  interviewing: 'Interviewing',
  offer: 'Offer',
  rejected: 'Closed / Rejected',
};

export function InternshipJobModule({
  profile,
  jobsState,
  isBusy,
  onAnalyzeJob,
  onSaveApplication,
  onUpdateApplicationStatus,
  onDeleteApplication,
}: InternshipJobModuleProps) {
  const [roleTitle, setRoleTitle] = useState(`${profile.targetCareer} Intern`);
  const [companyOrOrg, setCompanyOrOrg] = useState('');
  const [postingUrl, setPostingUrl] = useState('');
  const [deadline, setDeadline] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const handleRunAnalyze = () => {
    if (roleTitle.trim().length < 2 || companyOrOrg.trim().length < 1) {
      setFormError('Enter both a target Role Title and Company/Organization.');
      return;
    }
    if (jobDescription.trim().length < 50) {
      setFormError('Paste at least 50 characters of a genuine Job Description.');
      return;
    }
    setFormError(null);
    void onAnalyzeJob({
      roleTitle: roleTitle.trim(),
      companyOrOrg: companyOrOrg.trim(),
      jobDescription: jobDescription.trim(),
      ...(postingUrl.trim() ? { postingUrl: postingUrl.trim() } : {}),
    });
  };

  const lastAnalysis = jobsState.lastAnalysis;

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-5 sm:p-6 space-y-4">
        <div>
          <span className="font-mono-tech text-xs uppercase tracking-widest text-[#E04F67]">
            Block 07 · Internship & Job Intelligence
          </span>
          <h1 className="font-display text-2xl font-bold text-[#EDF0F5] mt-1">
            Job Description Analyzer & Application Pipeline Tracker
          </h1>
          <p className="text-sm text-[#A6B0C0] mt-1">
            Paste any real internship or new-grad job description to inspect required skills,
            heuristic role fit, missing prerequisites, and interview preparation steps. NEXUS AI
            does not verify the posting. Your job description and profile skills are sent to an AI
            provider; omit personal or confidential information.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label htmlFor="job-role-title" className="block text-xs text-[#A6B0C0] mb-1">
              Role Title
            </label>
            <input
              id="job-role-title"
              value={roleTitle}
              onChange={(e) => setRoleTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
            />
          </div>
          <div>
            <label htmlFor="job-company" className="block text-xs text-[#A6B0C0] mb-1">
              Company / Organization
            </label>
            <input
              id="job-company"
              value={companyOrOrg}
              onChange={(e) => setCompanyOrOrg(e.target.value)}
              placeholder="Acme Cloud / FinTech Lab"
              className="w-full px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
            />
          </div>
          <div>
            <label htmlFor="job-deadline" className="block text-xs text-[#A6B0C0] mb-1">
              Application Deadline (Optional)
            </label>
            <input
              id="job-deadline"
              type="date"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
            />
          </div>
        </div>

        <div>
          <label htmlFor="job-url" className="block text-xs text-[#A6B0C0] mb-1">
            Official Posting URL (Optional https://)
          </label>
          <input
            id="job-url"
            type="url"
            value={postingUrl}
            onChange={(e) => setPostingUrl(e.target.value)}
            placeholder="https://careers.example.com/intern"
            className="w-full px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
          />
        </div>

        <div>
          <label htmlFor="job-jd-text" className="block text-xs text-[#A6B0C0] mb-1">
            Real Job Description Text (min 50 characters)
          </label>
          <textarea
            id="job-jd-text"
            rows={4}
            value={jobDescription}
            onChange={(e) => setJobDescription(e.target.value)}
            placeholder="Paste requirements, preferred qualifications, and responsibilities..."
            className="w-full px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
          />
        </div>

        {formError && (
          <p role="alert" className="text-xs text-[#FFD6DD]">
            {formError}
          </p>
        )}

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={isBusy}
            onClick={handleRunAnalyze}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#9E1B32] hover:bg-[#B81D3A] disabled:opacity-50 text-white text-sm font-medium"
          >
            <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
            Analyze JD & Preparation Plan
          </button>

          {lastAnalysis && (
            <button
              type="button"
              onClick={() =>
                void onSaveApplication({
                  id: `app-${String(Date.now())}`,
                  roleTitle: lastAnalysis.roleTitle,
                  companyOrOrg: lastAnalysis.companyOrOrg,
                  ...(postingUrl.trim() && /^https?:\/\//i.test(postingUrl.trim())
                    ? { postingUrl: postingUrl.trim() }
                    : {}),
                  status: 'preparing',
                  ...(deadline.trim() ? { deadline: deadline.trim() } : {}),
                  heuristicMatchScore: lastAnalysis.heuristicMatchScore,
                  missingSkills: lastAnalysis.missingSkills,
                  prepPlan: lastAnalysis.preparationPlan,
                  notes: lastAnalysis.eligibilityAssessment.slice(0, 300),
                  updatedAt: new Date().toISOString(),
                })
              }
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1A1D26] hover:bg-[#232836] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
            >
              <Plus className="h-4 w-4 text-[#E04F67]" aria-hidden="true" />
              Track This Application
            </button>
          )}
        </div>

        {lastAnalysis && (
          <div className="p-4 rounded-xl bg-[#090A0D]/80 border border-[#2A2F3D] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-[#EDF0F5]">
                  {lastAnalysis.roleTitle} · {lastAnalysis.companyOrOrg}
                </h2>
                <p className="text-[11px] text-[#8E98AB]">{lastAnalysis.heuristicDisclaimer}</p>
              </div>
              <span className="font-mono-tech text-xl font-bold text-[#FF99AA]">
                {lastAnalysis.heuristicMatchScore}% Heuristic Match
              </span>
            </div>

            <p className="text-xs text-[#A6B0C0]">{lastAnalysis.eligibilityAssessment}</p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-[#12141A] border border-[#2A2F3D]">
                <div className="font-mono-tech uppercase text-[#A6B0C0] mb-1">
                  Matched vs Missing
                </div>
                <p className="text-emerald-300">
                  Matched: {lastAnalysis.matchedSkills.join(', ') || 'None detected yet'}
                </p>
                <p className="text-[#FF99AA] mt-1">
                  Missing: {lastAnalysis.missingSkills.join(', ') || 'None'}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[#12141A] border border-[#2A2F3D]">
                <div className="font-mono-tech uppercase text-[#A6B0C0] mb-1">
                  Preparation Steps
                </div>
                <ul className="list-disc pl-4 space-y-1 text-[#EDF0F5]">
                  {lastAnalysis.preparationPlan.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Application Tracker */}
      <section className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Briefcase className="h-4 w-4 text-[#E04F67]" aria-hidden="true" />
          <h2 className="font-display text-lg font-semibold text-[#EDF0F5]">
            Internship & Job Application Tracker ({jobsState.applications.length})
          </h2>
        </div>

        {jobsState.applications.length === 0 ? (
          <p className="text-sm text-[#A6B0C0]">
            No applications tracked yet. Analyze a real job description above and click “Track This
            Application”.
          </p>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {jobsState.applications.map((app) => (
              <div
                key={app.id}
                className="p-4 rounded-xl bg-[#090A0D] border border-[#2A2F3D] space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[#EDF0F5]">
                      {app.roleTitle} · {app.companyOrOrg}
                    </h3>
                    <div className="text-[11px] text-[#A6B0C0]">
                      {app.deadline ? `Deadline: ${app.deadline}` : 'No deadline set'}
                      {app.heuristicMatchScore !== undefined
                        ? ` · ${String(app.heuristicMatchScore)}% fit`
                        : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete application ${app.roleTitle}`}
                    onClick={() => void onDeleteApplication(app.id)}
                    className="p-1.5 rounded text-[#A6B0C0] hover:text-[#FF99AA]"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                {app.missingSkills.length > 0 && (
                  <p className="text-xs text-[#FF99AA]">
                    Focus gaps: {app.missingSkills.join(', ')}
                  </p>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {STATUS_LABELS[app.status]}
                  </span>
                  <select
                    aria-label={`Application status for ${app.roleTitle}`}
                    value={app.status}
                    onChange={(e) =>
                      void onUpdateApplicationStatus(app.id, e.target.value as ApplicationStatus)
                    }
                    className="px-2.5 py-1 rounded bg-[#12141A] border border-[#2A2F3D] text-xs text-[#EDF0F5]"
                  >
                    {Object.entries(STATUS_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
