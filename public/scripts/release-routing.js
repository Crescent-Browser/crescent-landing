/* Shared release contract and conservative platform routing. No network or storage. */
(() => {
  const repository = 'Crescent-Browser/crescent-browser';
  const targets = {
    'macos-universal': ['macos', 'universal', '.dmg', 'macOS · Universal'],
    'macos-arm64': ['macos', 'arm64', '.dmg', 'macOS · Apple silicon'],
    'macos-x64': ['macos', 'x64', '.dmg', 'macOS · Intel'],
    'windows-x64': ['windows', 'x64', '.exe', 'Windows · x64'],
    'windows-arm64': ['windows', 'arm64', '.exe', 'Windows · ARM64'],
    'linux-x64': ['linux', 'x64', '.AppImage', 'Linux · x64'],
    'linux-arm64': ['linux', 'arm64', '.AppImage', 'Linux · ARM64'],
  };
  function platform(nav) {
    const ua = nav.userAgent || '';
    if (/Android|iPhone|iPad|iPod|CrOS/i.test(ua) || (/Mac/i.test(nav.platform || '') && nav.maxTouchPoints > 1)) return null;
    const name = nav.userAgentData?.platform || nav.platform || ua;
    if (/Win/i.test(name)) return 'windows';
    if (/Mac/i.test(name)) return 'macos';
    if (/Linux|X11/i.test(name)) return 'linux';
    return null;
  }
  function architecture(hints = {}) {
    if (/^arm$/i.test(hints.architecture) && String(hints.bitness) === '64') return 'arm64';
    if (/^(x86|x64)$/i.test(hints.architecture) && String(hints.bitness) === '64') return 'x64';
    return null;
  }
  // Desktop releases are tagged desktop-vMAJOR.MINOR.PATCH; the first one kept its old name, browser-v0.1.0.
  // The installers are named after the version (Crescent-Browser-v0.1.0-macos-arm64.dmg), not the tag.
  // Each part is 0 or up to five digits without a leading zero, as in the browser repository's release tools.
  const desktopTag = /^(?:desktop|browser)-v(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})$/;
  function desktopVersion(tag) {
    const match = typeof tag === 'string' ? desktopTag.exec(tag) : null;
    return match ? match.slice(1).map(Number) : null;
  }
  function versionOf(tag) {
    const parts = desktopVersion(tag);
    return parts ? `v${parts.join('.')}` : null;
  }
  function validate(catalog) {
    if (catalog?.schemaVersion !== 1 || catalog.repository !== repository) throw new Error('Unrecognized release catalog.');
    if (catalog.release === null && Array.isArray(catalog.downloads) && catalog.downloads.length === 0) return catalog;
    const tag = catalog.release?.tag;
    const version = versionOf(tag);
    if (!version || !Array.isArray(catalog.downloads)) throw new Error('Invalid release version.');
    if (catalog.release.url !== `https://github.com/${repository}/releases/tag/${tag}`) throw new Error('Invalid release page.');
    const seen = new Set();
    for (const asset of catalog.downloads) {
      const spec = targets[asset.target];
      if (!spec || seen.has(asset.target)) throw new Error('Invalid or duplicate download target.');
      seen.add(asset.target);
      const name = `Crescent-Browser-${version}-${asset.target}${spec[2]}`;
      const url = `https://github.com/${repository}/releases/download/${tag}/${name}`;
      if (asset.name !== name || asset.url !== url || !/^[a-f0-9]{64}$/.test(asset.sha256) || !Number.isSafeInteger(asset.size) || asset.size <= 0) throw new Error('Invalid installer asset.');
    }
    return catalog;
  }
  function select(catalog, os, arch) {
    const list = catalog.downloads.filter(asset => targets[asset.target][0] === os);
    return list.find(asset => asset.target === `${os}-universal`) || (arch ? list.find(asset => asset.target === `${os}-${arch}`) : null) || null;
  }
  // Every installer to show for an operating system when the visitor picks it by hand: the universal one
  // alone if there is one, otherwise one per architecture in the order of `targets`.
  function offers(catalog, os) {
    const list = Object.keys(targets).filter(target => targets[target][0] === os)
      .map(target => catalog.downloads.find(asset => asset.target === target)).filter(Boolean);
    const universal = list.find(asset => asset.target === `${os}-universal`);
    return universal ? [universal] : list;
  }
  globalThis.CrescentReleaseRouting = Object.freeze({ repository, targets, desktopVersion, versionOf, platform, architecture, validate, select, offers });
})();
