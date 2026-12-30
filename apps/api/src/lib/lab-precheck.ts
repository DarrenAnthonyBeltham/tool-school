import type { LabPrecheckReport } from '@tool-school/shared';
import { env } from '../env';
import { fetchWithTimeout } from './http-client';

function isSafeGithubSegment(segment: string): boolean {
  if (!segment || segment === '.' || segment === '..' || segment.length > 100) {
    return false;
  }
  return /^[A-Za-z0-9_.-]+$/.test(segment);
}

export function parseGithubRepoUrl(
  rawUrl: string
): { owner: string; repo: string } | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    if (host !== 'github.com' && host !== 'www.github.com') {
      return null;
    }
    const segments = parsed.pathname
      .split('/')
      .map((s) => s.trim())
      .filter(Boolean);
    if (segments.length < 2) {
      return null;
    }
    const owner = segments[0]!;
    const repo = segments[1]!.replace(/\.git$/i, '');
    if (!isSafeGithubSegment(owner) || !isSafeGithubSegment(repo)) {
      return null;
    }
    return { owner, repo };
  } catch {
    return null;
  }
}

export async function runGithubLabPrecheck(
  repoUrl: string,
  checklistCount: number
): Promise<LabPrecheckReport> {
  const checkedAt = new Date().toISOString();
  const parsed = parseGithubRepoUrl(repoUrl);

  if (!parsed) {
    return {
      checkedAt,
      provider: 'external',
      repoReachable: true,
      defaultBranch: null,
      hasReadme: false,
      pushedAt: null,
      stars: null,
      ciConclusion: null,
      signals: [
        'Non-GitHub repository URL; manual creator inspection required.',
        `Submitted checklist count: ${checklistCount}`
      ],
      recommendedVerdict: 'NEEDS_ATTENTION'
    };
  }

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Tool-School-Lab-Precheck/1.0',
    ...(env.GITHUB_TOKEN ? { Authorization: `Bearer ${env.GITHUB_TOKEN}` } : {})
  };
  const base = `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}`;

  try {
    const repoRes = await fetchWithTimeout(base, { headers }, 8_000);
    if (!repoRes.ok) {
      const remaining = repoRes.headers.get('x-ratelimit-remaining');
      const isRateLimited =
        repoRes.status === 429 || (repoRes.status === 403 && remaining === '0');
      if (isRateLimited) {
        return {
          checkedAt,
          provider: 'github',
          repoReachable: false,
          defaultBranch: null,
          hasReadme: false,
          pushedAt: null,
          stars: null,
          ciConclusion: null,
          signals: [
            `GitHub API rate limit reached (HTTP ${repoRes.status}); manual inspection required.`
          ],
          recommendedVerdict: 'NEEDS_ATTENTION'
        };
      }
      return {
        checkedAt,
        provider: 'github',
        repoReachable: false,
        defaultBranch: null,
        hasReadme: false,
        pushedAt: null,
        stars: null,
        ciConclusion: null,
        signals: [`GitHub repository returned HTTP ${repoRes.status} (private or missing).`],
        recommendedVerdict: 'UNREACHABLE'
      };
    }

    const repoData = (await repoRes.json()) as {
      default_branch?: string;
      pushed_at?: string;
      stargazers_count?: number;
      size?: number;
    };

    const [readmeRes, actionsRes] = await Promise.all([
      fetchWithTimeout(`${base}/readme`, { headers }, 6_000).catch(() => null),
      fetchWithTimeout(`${base}/actions/runs?per_page=1`, { headers }, 6_000).catch(
        () => null
      )
    ]);

    const hasReadme = Boolean(readmeRes?.ok);
    let ciConclusion: string | null = null;
    if (actionsRes?.ok) {
      const runsData = (await actionsRes.json().catch(() => ({}))) as {
        workflow_runs?: Array<{ conclusion?: string | null; status?: string | null }>;
      };
      const latestRun = runsData.workflow_runs?.[0];
      if (latestRun) {
        ciConclusion = latestRun.conclusion ?? latestRun.status ?? null;
      }
    }

    const signals: string[] = [];
    signals.push(`Public GitHub repo verified (${parsed.owner}/${parsed.repo})`);
    signals.push(hasReadme ? 'README found' : 'README missing');
    if (repoData.pushed_at) {
      signals.push(`Last push: ${repoData.pushed_at.slice(0, 10)}`);
    }
    if (ciConclusion) {
      signals.push(`Latest GitHub Actions run: ${ciConclusion}`);
    }
    if ((repoData.size ?? 0) === 0) {
      signals.push('Repository appears empty (0 KB)');
    }

    const looksGood =
      hasReadme &&
      (repoData.size ?? 0) > 0 &&
      (ciConclusion === null || ciConclusion === 'success');

    return {
      checkedAt,
      provider: 'github',
      repoReachable: true,
      defaultBranch: repoData.default_branch ?? null,
      hasReadme,
      pushedAt: repoData.pushed_at ?? null,
      stars: typeof repoData.stargazers_count === 'number' ? repoData.stargazers_count : null,
      ciConclusion,
      signals,
      recommendedVerdict: looksGood ? 'LOOKS_GOOD' : 'NEEDS_ATTENTION'
    };
  } catch {
    return {
      checkedAt,
      provider: 'github',
      repoReachable: false,
      defaultBranch: null,
      hasReadme: false,
      pushedAt: null,
      stars: null,
      ciConclusion: null,
      signals: ['Could not contact GitHub API within timeout; verify manually.'],
      recommendedVerdict: 'NEEDS_ATTENTION'
    };
  }
}
