export interface UpdateCheckStatus {
  state: 'idle' | 'checking' | 'up_to_date' | 'update_available' | 'downloading' | 'error';
  latestVersion?: string;
  apkUrl?: string;
  apkName?: string;
  releaseUrl?: string;
  message?: string;
}

const LATEST_RELEASE_API =
  'https://api.github.com/repos/pkbehera-dev/Money-manager/releases/latest';
const RELEASES_PAGE_URL =
  'https://github.com/pkbehera-dev/Money-manager/releases';

function parseSemver(ver: string): [number, number, number] {
  const clean = ver.trim().replace(/^v/i, '').split('-')[0];
  const parts = clean.split('.').map((n) => parseInt(n, 10) || 0);
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

export function isNewerVersion(latest: string, current: string): boolean {
  const a = parseSemver(latest);
  const b = parseSemver(current);
  for (let i = 0; i < 3; i++) {
    if (a[i] > b[i]) return true;
    if (a[i] < b[i]) return false;
  }
  return false;
}

interface GitHubAsset {
  name?: string;
  browser_download_url?: string;
}

interface GitHubReleaseResponse {
  tag_name?: string;
  html_url?: string;
  assets?: GitHubAsset[];
}

export async function checkForLatestApkUpdate(
  currentVersion: string
): Promise<UpdateCheckStatus> {
  try {
    const res = await fetch(LATEST_RELEASE_API, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (!res.ok) {
      return {
        state: 'error',
        message: 'Could not reach GitHub right now. Try again later.',
      };
    }
    const data = (await res.json()) as GitHubReleaseResponse;
    const tag = data.tag_name?.trim() ?? '';
    if (!tag) {
      return { state: 'error', message: 'No published release found yet.' };
    }

    const cleanLatest = tag.replace(/^v/i, '');
    if (!isNewerVersion(cleanLatest, currentVersion)) {
      return {
        state: 'up_to_date',
        latestVersion: cleanLatest,
        message: `You're on the latest version (v${currentVersion}).`,
      };
    }

    const apkAsset = data.assets?.find(
      (a) => typeof a.name === 'string' && a.name.toLowerCase().endsWith('.apk')
    );

    return {
      state: 'update_available',
      latestVersion: cleanLatest,
      apkUrl: apkAsset?.browser_download_url,
      apkName: apkAsset?.name ?? `MoneyManager-v${cleanLatest}.apk`,
      releaseUrl: data.html_url ?? RELEASES_PAGE_URL,
      message: `New version v${cleanLatest} is available!`,
    };
  } catch {
    return {
      state: 'error',
      message: 'No internet connection or GitHub is unreachable.',
    };
  }
}
