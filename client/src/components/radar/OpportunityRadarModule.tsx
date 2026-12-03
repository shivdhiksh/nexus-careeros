import { useState, type SyntheticEvent } from 'react';
import { BookmarkPlus, Calendar, ExternalLink, Radar, Search, Trash2 } from 'lucide-react';
import type {
  OpportunitiesState,
  OpportunityCategory,
  OpportunityDiscoverResponse,
  SavedOpportunity,
  StudentProfile,
} from '@nexus/shared';

interface OpportunityRadarModuleProps {
  profile: StudentProfile;
  opportunitiesState: OpportunitiesState;
  latestDiscovery: OpportunityDiscoverResponse | null;
  isBusy: boolean;
  onDiscover: (category: OpportunityCategory) => Promise<void>;
  onSaveOpportunity: (item: SavedOpportunity) => Promise<void>;
  onUpdateStatus: (id: string, status: SavedOpportunity['status']) => Promise<void>;
  onDeleteOpportunity: (id: string) => Promise<void>;
}

const CATEGORY_OPTIONS: Array<{ value: OpportunityCategory; label: string }> = [
  { value: 'hackathon', label: 'Hackathons' },
  { value: 'open_source', label: 'Open-Source Programs' },
  { value: 'scholarship', label: 'Scholarships & Fellowships' },
  { value: 'competition', label: 'Engineering Competitions' },
  { value: 'developer_event', label: 'Developer Events & Summits' },
  { value: 'workshop_certification', label: 'Workshops & Certifications' },
];

export function OpportunityRadarModule({
  profile,
  opportunitiesState,
  latestDiscovery,
  isBusy,
  onDiscover,
  onSaveOpportunity,
  onUpdateStatus,
  onDeleteOpportunity,
}: OpportunityRadarModuleProps) {
  const [category, setCategory] = useState<OpportunityCategory>('hackathon');
  const [manualTitle, setManualTitle] = useState('');
  const [manualUrl, setManualUrl] = useState('');
  const [manualDeadline, setManualDeadline] = useState('');
  const [manualEligibility, setManualEligibility] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);

  const handleAddManual = async (e: SyntheticEvent) => {
    e.preventDefault();
    const cleanTitle = manualTitle.trim();
    const cleanUrl = manualUrl.trim();
    if (cleanTitle.length < 2) {
      setManualError('Enter a valid opportunity title.');
      return;
    }
    if (!/^https?:\/\//i.test(cleanUrl)) {
      setManualError('Provide an official https:// URL for the opportunity.');
      return;
    }
    setManualError(null);
    await onSaveOpportunity({
      id: `opp-${String(Date.now())}`,
      title: cleanTitle,
      category,
      url: cleanUrl,
      retrievedAt: new Date().toISOString(),
      ...(manualDeadline.trim() ? { deadline: manualDeadline.trim() } : {}),
      eligibility: manualEligibility.trim() || 'Eligibility not provided',
      status: 'saved',
      isGrounded: false,
    });
    setManualTitle('');
    setManualUrl('');
    setManualDeadline('');
    setManualEligibility('');
  };

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-5 sm:p-6">
        <span className="font-mono-tech text-xs uppercase tracking-widest text-[#E04F67]">
          Block 05 · Grounded Opportunity Radar
        </span>
        <h1 className="font-display text-2xl font-bold text-[#EDF0F5] mt-1">
          Hackathons, Scholarships, Open-Source & Developer Events
        </h1>
        <p className="text-sm text-[#A6B0C0] mt-1">
          Finds search references related to {profile.targetCareer} ({profile.branch}) using Google
          Search grounding. Search citations may be unrelated or outdated; check official sources
          for eligibility and deadlines — never fabricated deadlines or synthetic links.
        </p>

        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div className="min-w-[220px] flex-1">
            <label htmlFor="radar-category" className="block text-xs text-[#A6B0C0] mb-1">
              Opportunity Category
            </label>
            <select
              id="radar-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as OpportunityCategory)}
              className="w-full px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
            >
              {CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void onDiscover(category)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#9E1B32] hover:bg-[#B81D3A] disabled:opacity-50 text-white text-sm font-medium"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            Discover via Search Grounding
          </button>
        </div>

        {latestDiscovery && (
          <div className="mt-5 p-4 rounded-xl bg-[#090A0D]/80 border border-[#2A2F3D] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Radar className="h-4 w-4 text-[#E04F67]" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-[#EDF0F5]">
                  Search Grounding Results ({latestDiscovery.category.replace('_', ' ')})
                </h2>
              </div>
              <span className="font-mono-tech text-[11px] text-[#A6B0C0]">
                Retrieved {new Date(latestDiscovery.retrievedAt).toLocaleString()}
              </span>
            </div>

            <p className="text-xs sm:text-sm text-[#A6B0C0]">{latestDiscovery.summary}</p>

            {latestDiscovery.leads.length === 0 ? (
              <p className="text-xs text-amber-200">
                No direct web citation links were returned by Search grounding. Add verified links
                manually below.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {latestDiscovery.leads.map((lead) => {
                  const alreadySaved = opportunitiesState.items.some((i) => i.url === lead.url);
                  return (
                    <div
                      key={lead.url}
                      className="p-3.5 rounded-lg bg-[#12141A] border border-[#2A2F3D] flex flex-col justify-between gap-2.5"
                    >
                      <div className="space-y-1">
                        <a
                          href={lead.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#FF99AA] hover:underline"
                        >
                          <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{lead.title}</span>
                        </a>
                        <p className="text-xs text-[#A6B0C0]">{lead.eligibilityNote}</p>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-tech text-[10px] text-[#8E98AB]">
                          Verified {new Date(lead.retrievedAt).toLocaleDateString()}
                        </span>
                        <button
                          type="button"
                          disabled={alreadySaved}
                          onClick={() =>
                            void onSaveOpportunity({
                              id: `opp-${String(Date.now())}`,
                              title: lead.title,
                              category: latestDiscovery.category,
                              url: lead.url,
                              retrievedAt: lead.retrievedAt,
                              eligibility: lead.eligibilityNote,
                              status: 'saved',
                              isGrounded: false,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#1A1D26] hover:bg-[#232836] disabled:opacity-50 border border-[#2A2F3D] text-xs text-[#EDF0F5]"
                        >
                          <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
                          {alreadySaved ? 'Saved' : 'Save Opportunity'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Manual Verified Opportunity Bookmark + Saved Deadline Tracker */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={(e) => void handleAddManual(e)}
          className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-5 space-y-3"
        >
          <h2 className="font-display text-lg font-semibold text-[#EDF0F5]">
            Log Official Opportunity
          </h2>
          {manualError && (
            <p role="alert" className="text-xs text-[#FFD6DD]">
              {manualError}
            </p>
          )}
          <div>
            <label htmlFor="opp-title" className="block text-xs text-[#A6B0C0] mb-1">
              Program / Hackathon Name
            </label>
            <input
              id="opp-title"
              value={manualTitle}
              onChange={(e) => setManualTitle(e.target.value)}
              placeholder="Smart India Hackathon / GSoC / AWS Builders"
              className="w-full px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
            />
          </div>
          <div>
            <label htmlFor="opp-url" className="block text-xs text-[#A6B0C0] mb-1">
              Official Source URL (https://)
            </label>
            <input
              id="opp-url"
              type="url"
              value={manualUrl}
              onChange={(e) => setManualUrl(e.target.value)}
              placeholder="https://example.org/apply"
              className="w-full px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="opp-deadline" className="block text-xs text-[#A6B0C0] mb-1">
                Verified Deadline (Optional)
              </label>
              <input
                id="opp-deadline"
                type="date"
                value={manualDeadline}
                onChange={(e) => setManualDeadline(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
              />
            </div>
            <div>
              <label htmlFor="opp-elig" className="block text-xs text-[#A6B0C0] mb-1">
                Eligibility Note
              </label>
              <input
                id="opp-elig"
                value={manualEligibility}
                onChange={(e) => setManualEligibility(e.target.value)}
                placeholder="B.Tech 2nd-4th year"
                className="w-full px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={isBusy}
            className="px-4 py-2 rounded-lg bg-[#9E1B32] hover:bg-[#B81D3A] text-white text-sm font-medium"
          >
            Save & Track Deadline
          </button>
        </form>

        <section className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold text-[#EDF0F5]">
              Saved Opportunities ({opportunitiesState.items.length})
            </h2>
          </div>

          {opportunitiesState.items.length === 0 ? (
            <p className="text-sm text-[#A6B0C0]">
              No saved opportunities yet. Run Search discovery or log an official link to track
              deadlines.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {opportunitiesState.items.map((item) => (
                <li
                  key={item.id}
                  className="p-3 rounded-lg bg-[#090A0D] border border-[#2A2F3D] space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-sm font-medium text-[#FF99AA] hover:underline"
                      >
                        {item.title}
                      </a>
                      <div className="text-[11px] text-[#A6B0C0] mt-0.5">
                        {item.category.replace('_', ' ')} · {item.eligibility}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onDeleteOpportunity(item.id)}
                      aria-label={`Remove ${item.title}`}
                      className="p-1.5 rounded text-[#A6B0C0] hover:text-[#FF99AA]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 font-mono-tech text-[11px] text-[#8E98AB]">
                      <Calendar className="h-3 w-3" aria-hidden="true" />
                      {item.deadline
                        ? `Deadline: ${item.deadline}`
                        : 'No verified deadline entered'}
                    </span>
                    <select
                      aria-label={`Status for ${item.title}`}
                      value={item.status}
                      onChange={(e) =>
                        void onUpdateStatus(item.id, e.target.value as SavedOpportunity['status'])
                      }
                      className="px-2 py-1 rounded bg-[#12141A] border border-[#2A2F3D] text-xs text-[#EDF0F5]"
                    >
                      <option value="saved">Saved</option>
                      <option value="applied">Applied</option>
                      <option value="completed">Completed</option>
                    </select>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
