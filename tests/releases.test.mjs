import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../public/scripts/release-routing.js';
import { catalogFromRelease, selectDesktopRelease } from '../tools/sync-releases.mjs';
const r = globalThis.CrescentReleaseRouting;
function release(target = 'macos-universal', tag = 'desktop-v0.1.0') {
  const name = `Crescent-Browser-${r.versionOf(tag)}-${target}${r.targets[target][2]}`;
  return { tag_name: tag, html_url: `https://github.com/${r.repository}/releases/tag/${tag}`, draft: false, prerelease: false,
    assets: [{ name, state: 'uploaded', size: 1024, digest: 'sha256:' + 'a'.repeat(64), browser_download_url: `https://github.com/${r.repository}/releases/download/${tag}/${name}` }] };
}
test('only real, correctly named published assets enter the catalog', () => {
  const catalog = catalogFromRelease(release());
  assert.equal(catalog.downloads.length, 1);
  assert.equal(r.select(catalog, 'macos', null).target, 'macos-universal');
  assert.equal(r.select(catalog, 'windows', 'x64'), null);
});
test('does not guess Mac architecture from Intel-looking Safari user agent', () => {
  const catalog = catalogFromRelease(release('macos-arm64'));
  assert.equal(r.platform({ userAgent: 'Macintosh; Intel Mac OS X', platform: 'MacIntel' }), 'macos');
  assert.equal(r.select(catalog, 'macos', null), null);
  assert.equal(r.select(catalog, 'macos', 'arm64').target, 'macos-arm64');
});
test('a platform picked by hand offers the universal installer, or one per architecture', () => {
  const of = (...wanted) => ({ ...catalogFromRelease(release()), downloads: wanted.flatMap(target => catalogFromRelease(release(target)).downloads) });
  const offered = (catalog, os) => r.offers(catalog, os).map(asset => asset.target);
  assert.deepEqual(offered(of('macos-arm64'), 'macos'), ['macos-arm64']);
  assert.deepEqual(offered(of('macos-x64', 'macos-arm64'), 'macos'), ['macos-arm64', 'macos-x64']);
  assert.deepEqual(offered(of('macos-arm64', 'macos-universal'), 'macos'), ['macos-universal']);
  assert.deepEqual(offered(of('macos-arm64'), 'windows'), []);
  assert.deepEqual(offered(of('macos-arm64', 'windows-x64', 'linux-arm64'), 'windows'), ['windows-x64']);
  assert.deepEqual(offered(of('macos-arm64', 'windows-x64', 'linux-arm64'), 'linux'), ['linux-arm64']);
  assert.deepEqual(offered(of('macos-arm64'), 'android'), []);
  assert.deepEqual(offered({ schemaVersion: 1, repository: r.repository, release: null, downloads: [] }, 'macos'), []);
});
test('mobile, iPad desktop mode, and ChromeOS never receive a desktop binary automatically', () => {
  for (const nav of [{ userAgent: 'Android Linux', platform: 'Linux' }, { userAgent: 'iPhone' }, { userAgent: 'Macintosh', platform: 'MacIntel', maxTouchPoints: 5 }, { userAgent: 'CrOS x86_64', userAgentData: { platform: 'Linux' } }]) assert.equal(r.platform(nav), null);
});
test('uses explicit CPU hints and leaves unknown architectures for manual selection', () => {
  assert.equal(r.architecture({ architecture: 'arm', bitness: '64' }), 'arm64');
  assert.equal(r.architecture({ architecture: 'x86', bitness: '64' }), 'x64');
  assert.equal(r.architecture({}), null);
  assert.equal(r.platform({ userAgentData: { platform: 'Windows' } }), 'windows');
});
test('rejects draft, prerelease, incomplete uploads, and missing checksums', () => {
  for (const patch of [{ draft: true }, { prerelease: true }, { tag_name: 'v1.0.0-beta.1' }, { tag_name: 'desktop-v1.0.0-beta.1' }, { tag_name: 'v0.1.0' }, { tag_name: 'ios-v1.0.0' }, { tag_name: 'desktop-v0.01.0' }]) assert.throws(() => catalogFromRelease({ ...release(), ...patch }));
  for (const patch of [{ state: 'new' }, { digest: null }]) { const source = release(); Object.assign(source.assets[0], patch); assert.throws(() => catalogFromRelease(source)); }
});
test('rejects redirected/malicious/cross-repository URLs and duplicate targets', () => {
  const source = release(); source.assets[0].browser_download_url = 'https://example.com/installer.dmg';
  assert.throws(() => catalogFromRelease(source));
  const catalog = catalogFromRelease(release()); catalog.downloads.push(catalog.downloads[0]); assert.throws(() => r.validate(catalog));
});
test('safe empty catalog and no invented assets for source-only releases', () => {
  assert.equal(r.validate({ schemaVersion: 1, repository: r.repository, release: null, downloads: [] }).release, null);
  assert.equal(catalogFromRelease({ ...release(), assets: [] }).downloads.length, 0);
});
test('the first release keeps its old tag: browser-v0.1.0 offers its v0.1.0 installer', () => {
  const catalog = catalogFromRelease(release('macos-arm64', 'browser-v0.1.0'));
  assert.equal(catalog.release.tag, 'browser-v0.1.0');
  assert.equal(r.versionOf(catalog.release.tag), 'v0.1.0');
  assert.equal(catalog.downloads[0].name, 'Crescent-Browser-v0.1.0-macos-arm64.dmg');
  assert.equal(catalog.downloads[0].url, `https://github.com/${r.repository}/releases/download/browser-v0.1.0/Crescent-Browser-v0.1.0-macos-arm64.dmg`);
});
test('an installer named after the tag rather than the version is not offered', () => {
  const source = release('macos-arm64', 'desktop-v0.1.1');
  source.assets[0].name = 'Crescent-Browser-desktop-v0.1.1-macos-arm64.dmg';
  assert.equal(catalogFromRelease(source).downloads.length, 0);
});
test('the highest stable desktop version wins across both tag families; other products and drafts are ignored', () => {
  const tagged = (tag_name, extra = {}) => ({ tag_name, draft: false, prerelease: false, assets: [], ...extra });
  const pick = list => selectDesktopRelease(list)?.tag_name ?? null;
  assert.equal(pick([tagged('browser-v0.1.0')]), 'browser-v0.1.0');
  assert.equal(pick([tagged('browser-v0.1.0'), tagged('desktop-v0.1.1')]), 'desktop-v0.1.1');
  assert.equal(pick([tagged('desktop-v0.1.1'), tagged('browser-v0.1.0')]), 'desktop-v0.1.1');
  assert.equal(pick([tagged('desktop-v0.9.0'), tagged('desktop-v0.10.0')]), 'desktop-v0.10.0');
  assert.equal(pick([tagged('ios-v1.0.0'), tagged('browser-v0.1.0'), tagged('hub-v2.0.0')]), 'browser-v0.1.0');
  assert.equal(pick([tagged('browser-v0.1.0'), tagged('desktop-v0.2.0', { draft: true }), tagged('desktop-v0.3.0', { prerelease: true })]), 'browser-v0.1.0');
  assert.equal(pick([tagged('browser-v0.2.0'), tagged('desktop-v0.2.0')]), 'desktop-v0.2.0');
  assert.equal(pick([[tagged('ios-v1.0.0')], [tagged('desktop-v0.1.1')]]), 'desktop-v0.1.1');
  assert.equal(pick([tagged('ios-v1.0.0'), tagged('v9.9.9')]), null);
});
