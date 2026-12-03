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

export async function analyzePublicGitHubProfile(params: {
  username: string;
  targetCareer: string;
  missingSkills: string[];
  githubToken?: string;
}): Promise<GitHubPortfolioAnalysis> {
  const { username, targetCareer, missingSkills, githubToken } = params;
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'NEXUS-CareerOS/1.0',
  };
  if (githubToken) {
    headers.Authorization = `Bearer ${githubToken}`;
  }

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
        { headers, signal: controller.signal },
      ),
    ]);

    if (userRes.status === 404) {
      throw new AppHttpError(404, 'GITHUB_USER_NOT_FOUND', `GitHub user "${username}" was not found.`);
    }

    const isRateLimited =
      userRes.status === 429 ||
      reposRes.status === 429 ||
      (userRes.status === 403 && userRes.headers.get('x-ratelimit-remaining') === '0') ||
      (reposRes.status === 403 && reposRes.headers.get('x-ratelimit-remaining') === '0') ||
      (userRes.status === 403 && reposRes.status === 403 && !githubToken);

    if (isRateLimited) {
      const resetEpochSec = Number(
        userRes.headers.get('x-ratelimit-reset') ?? reposRes.headers.get('x-ratelimit-reset') ?? 0,
      );
      const waitMinutes =
        resetEpochSec > 0
          ? Math.max(1, Math.ceil((resetEpochSec * 1000 - Date.now()) / 60_000))
          : null;
      const retryWindow = waitMinutes ? `in ~${String(waitMinutes)} min` : 'shortly';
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

    const user = (await userRes.json()) as GitHubApiUser;
    const rawRepos = (await reposRes.json()) as GitHubApiRepo[];
    const nonForkRepos = rawRepos.filter((r) => !r.fork).slice(0, 12);

    const langCounts = new Map<string, number>();
    let documentedCount = 0;

    const observedRepos: GitHubRepoSummary[] = nonForkRepos.map((repo) => {
      const cleanDesc = sanitizeUntrustedText(repo.description ?? '', 240);
      const hasDescription = cleanDesc.length >= 10;
      if (hasDescription) documentedCount += 1;

      if (repo.language) {
        langCounts.set(repo.language, (langCounts.get(repo.language) ?? 0) + 1);
      }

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

    const matchedMissing = missingSkills.filter((skill) => {
      const tokens = skill.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length >= 2);
      return tokens.some((tok) => observedText.includes(tok));
    });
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
    const uncoveredSkills = missingSkills.filter((s) => !matchedMissing.includes(s)).slice(0, 4);
    if (uncoveredSkills.length > 0) {
      portfolioGaps.push(
        `No public repository evidence observed yet for ${targetCareer} targets: ${uncoveredSkills.join(', ')}.`,
      );
    }
    if (observedRepos.length === 0) {
      portfolioGaps.push('No non-fork public repositories found to connect to your target career.');
    }

    return {
      username: user.login,
      profileUrl: user.html_url,
      analyzedAt: new Date().toISOString(),
      publicRepoCount: user.public_repos,
      topLanguages,
      documentationScore,
      observedRepos,
      roadmapConnections,
      portfolioGaps,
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
