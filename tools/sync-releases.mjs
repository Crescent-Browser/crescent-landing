import { writeFile } from 'node:fs/promises';
import '../public/scripts/release-routing.js';
const routing = globalThis.CrescentReleaseRouting;
const newer = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
// The release the download button offers: the stable desktop release with the highest version across the
// desktop-v* and old browser-v* tags (at the same version desktop-v wins). Other products' releases (ios-v*,
// android-v*, hub-v*) and publication order are ignored, which is why GitHub's releases/latest is not used.
// The same rule as tools/release/select-desktop-release.mjs in the browser repository.
export function selectDesktopRelease(releases) {
  let best = null;
  for (const release of releases.flat()) {
    if (!release || release.draft === true || release.prerelease === true) continue;
    const version = routing.desktopVersion(release.tag_name);
    if (!version) continue;
    const order = best ? newer(version, best.version) : 1;
    const current = tag => tag.startsWith('desktop-v');
    if (order > 0 || (order === 0 && current(release.tag_name) && !current(best.release.tag_name))) best = { release, version };
  }
  return best ? best.release : null;
}
export function catalogFromRelease(release) {
  const version = routing.versionOf(release.tag_name);
  if (release.draft || release.prerelease || !version) throw new Error('A stable published desktop release is required.');
  const downloads = [];
  for (const [target, spec] of Object.entries(routing.targets)) {
    const name = `Crescent-Browser-${version}-${target}${spec[2]}`;
    const assets = release.assets.filter(asset => asset.name === name);
    if (assets.length > 1) throw new Error('Duplicate installer asset.');
    if (!assets.length) continue;
    const asset = assets[0];
    if (asset.state !== 'uploaded' || !/^sha256:[a-f0-9]{64}$/.test(asset.digest || '')) throw new Error('Installer upload or digest is incomplete.');
    downloads.push({ target, name, url: asset.browser_download_url, size: asset.size, sha256: asset.digest.slice(7) });
  }
  return routing.validate({ schemaVersion: 1, repository: routing.repository, release: { tag: release.tag_name, url: release.html_url }, downloads });
}
async function releaseList(headers) {
  const pages = [];
  for (let page = 1; page <= 20; page++) {
    const response = await fetch(`https://api.github.com/repos/${routing.repository}/releases?per_page=100&page=${page}`, { headers });
    if (!response.ok) throw new Error(`Release list request failed (${response.status}); refusing to replace the catalog.`);
    const list = await response.json();
    if (!Array.isArray(list)) throw new Error('Release list is not a list; refusing to replace the catalog.');
    pages.push(list);
    if (list.length < 100) return pages;
  }
  throw new Error('Release list is longer than 20 pages; refusing to replace the catalog.');
}
if (process.argv[1]?.endsWith('sync-releases.mjs')) {
  const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  if (process.env.GH_TOKEN) headers.Authorization = `Bearer ${process.env.GH_TOKEN}`;
  const release = selectDesktopRelease(await releaseList(headers));
  const catalog = release ? catalogFromRelease(release) : { schemaVersion: 1, repository: routing.repository, release: null, downloads: [] };
  await writeFile(new URL('../public/releases.json', import.meta.url), JSON.stringify(catalog, null, 2) + '\n');
  console.log(catalog.release ? `Indexed ${catalog.downloads.length} installers for ${catalog.release.tag}` : 'No public desktop release; download buttons remain in release-updates mode.');
}
