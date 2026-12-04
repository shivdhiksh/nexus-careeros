import {
  sanitizeUntrustedText,
  type GitHubPortfolioAnalysis,
  type GitHubRepoSummary,
} from '@nexus/shared';
import { AppHttpError } from '../middleware/errorHandler.js';

interface GitHubApiUser {
  login: string;
  html_url: string;
  public_repos: number;
}

interface GitHubApiRepo {
  name: string;
  html_url: string;
  description: string | null;
  language: string | null;
  stargazers_count: number;
  updated_at: string;
  fork: boolean;
  topics?: string[];
}

function buildHeaders(githubToken?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'NEXUS-CareerOS/1.0',
  };
  if (githubToken) headers.Authorization = `Bearer ${githubToken}`;
  return headers;
}

function isRateLimitedResponse(res: Response): boolean {
  return (
    res.status === 429 || (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0')
  );
}

function resolveRetryWindow(userRes: Response, reposRes: Response): string {
  const retryAfterRaw = userRes.headers.get('retry-after') ?? reposRes.headers.get('retry-after');
  const retryAfterSecs = Number(retryAfterRaw ?? 0);
  if (Number.isFinite(retryAfterSecs) && retryAfterSecs > 0) {
    const waitMins = Math.max(1, Math.ceil(retryAfterSecs / 60));
    return `in ~${String(waitMins)} min`;
  }
  const headerVal =
    userRes.headers.get('x-ratelimit-reset') ?? reposRes.headers.get('x-ratelimit-reset');
  const resetEpoch = Number(headerVal ?? 0);
  if (resetEpoch <= 0) return 'shortly';
  const waitMins = Math.max(1, Math.ceil((resetEpoch * 1000 - Date.now()) / 60_000));
  return `in ~${String(waitMins)} min`;
}

function throwIfGitHubError(
  userRes: Response,
  reposRes: Response,
  username: string,
  hasToken: boolean,
): void {
  if (userRes.status === 404) {
    throw new AppHttpError(
      404,
      'GITHUB_USER_NOT_FOUND',
      `GitHub user "${username}" was not found.`,
    );
  }
  const sharedAnonymousLimit = (userRes.status === 403 || reposRes.status === 403) && !hasToken;
  if (isRateLimitedResponse(userRes) || isRateLimitedResponse(reposRes) || sharedAnonymousLimit) {
    const retryWindow = resolveRetryWindow(userRes, reposRes);
    throw new AppHttpError(
      429,
      'GITHUB_RATE_LIMITED',
      `GitHub public API rate limit reached on the shared server. No private token is required—please retry ${retryWindow}, or continue tracking project milestones directly.`,
    );
  }
  if (!userRes.ok || !reposRes.ok) {
    throw new AppHttpError(
      502,
      'GITHUB_API_ERROR',
      `GitHub API returned status ${String(userRes.status)}/${String(reposRes.status)}.`,
    );
  }
}

function summarizeRepos(rawRepos: GitHubApiRepo[]): {
  observedRepos: GitHubRepoSummary[];
  topLanguages: Array<{ language: string; count: number }>;
  documentationScore: number;
} {
  const langCounts = new Map<string, number>();
  let documentedCount = 0;

  const observedRepos = rawRepos
    .filter((r) => !r.fork)
    .slice(0, 12)
    .map((repo) => {
      const cleanDesc = sanitizeUntrustedText(repo.description ?? '', 240);
      const hasDescription = cleanDesc.length >= 10;
      if (hasDescription) documentedCount += 1;
      if (repo.language) langCounts.set(repo.language, (langCounts.get(repo.language) ?? 0) + 1);

      return {
        name: sanitizeUntrustedText(repo.name, 100),
        url: repo.html_url,
        description: cleanDesc || 'No repository description provided.',
        primaryLanguage: repo.language,
        stars: repo.stargazers_count,
        updatedAt: repo.updated_at,
        hasDescription,
        topics: (repo.topics ?? []).slice(0, 8).map((t) => sanitizeUntrustedText(t, 40)),
      };
    });

  const topLanguages = [...langCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([language, count]) => ({ language, count }));
  const documentationScore =
    observedRepos.length > 0 ? Math.round((documentedCount / observedRepos.length) * 100) : 0;

  return { observedRepos, topLanguages, documentationScore };
}

function buildPortfolioInsights(params: {
  observedRepos: GitHubRepoSummary[];
  topLanguages: Array<{ language: string; count: number }>;
  documentationScore: number;
  missingSkills: string[];
  targetCareer: string;
}): { roadmapConnections: string[]; portfolioGaps: string[] } {
  const { observedRepos, topLanguages, documentationScore, missingSkills, targetCareer } = params;
  const observedText = observedRepos
    .map((r) => `${r.name} ${r.description} ${r.primaryLanguage ?? ''} ${r.topics.join(' ')}`)
    .join(' ')
    .toLowerCase();

  const roadmapConnections: string[] = [];
  if (topLanguages.length > 0) {
    roadmapConnections.push(
      `Observed public repositories primarily use ${topLanguages
        .slice(0, 3)
        .map((l) => `${l.language} (${String(l.count)})`)
        .join(', ')}.`,
    );
  }
  const matchedMissing = missingSkills.filter((skill) =>
    skill
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 2)
      .some((tok) => observedText.includes(tok)),
  );
  if (matchedMissing.length > 0) {
    roadmapConnections.push(
      `Portfolio keywords overlap with roadmap target areas: ${matchedMissing.slice(0, 4).join(', ')}.`,
    );
  }

  const portfolioGaps: string[] = [];
  if (documentationScore < 70) {
    portfolioGaps.push(
      `Only ${String(documentationScore)}% of inspected public repositories have clear descriptions. Add concise architecture READMEs.`,
    );
  }
  const uncovered = missingSkills.filter((s) => !matchedMissing.includes(s)).slice(0, 4);
  if (uncovered.length > 0) {
    portfolioGaps.push(
      `No public repository evidence observed yet for ${targetCareer} targets: ${uncovered.join(', ')}.`,
    );
  }
  if (observedRepos.length === 0) {
    portfolioGaps.push('No non-fork public repositories found to connect to your target career.');
  }

  return { roadmapConnections, portfolioGaps };
}

/**
 * Inspects public GitHub repositories for a student handle, handling rate limits gracefully
 * without requiring private tokens, and maps observed stack evidence to roadmap gaps.
 */
export async function analyzePublicGitHubProfile(params: {
  username: string;
  targetCareer: string;
  missingSkills: string[];
  githubToken?: string;
}): Promise<GitHubPortfolioAnalysis> {
  const { username, targetCareer, missingSkills, githubToken } = params;
  const headers = buildHeaders(githubToken);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);

  try {
    const [userRes, reposRes] = await Promise.all([
      fetch(`https://api.github.com/users/${encodeURIComponent(username)}`, {
        headers,
        signal: controller.signal,
      }),
      fetch(
        `https://api.github.com/users/${encodeURIComponent(username)}/repos?sort=updated&per_page=15`,
        {
          headers,
          signal: controller.signal,
        },
      ),
    ]);

    throwIfGitHubError(userRes, reposRes, username, Boolean(githubToken));
    const user = (await userRes.json()) as GitHubApiUser;
    const rawRepos = (await reposRes.json()) as GitHubApiRepo[];
    const summary = summarizeRepos(rawRepos);
    const insights = buildPortfolioInsights({ ...summary, missingSkills, targetCareer });

    return {
      username: user.login,
      profileUrl: user.html_url,
      analyzedAt: new Date().toISOString(),
      publicRepoCount: user.public_repos,
      ...summary,
      ...insights,
      disclaimer:
        'Observed public GitHub metadata is portfolio evidence only—it is not definitive proof of engineering depth or readiness.',
    };
  } catch (err) {
    if (err instanceof AppHttpError) throw err;
    throw new AppHttpError(
      502,
      'GITHUB_FETCH_FAILED',
      err instanceof Error ? err.message : 'Unable to reach GitHub API.',
    );
  } finally {
    clearTimeout(timer);
  }
}
