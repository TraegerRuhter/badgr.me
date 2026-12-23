/**
 * Fonts from packages would land under a folder called ".pnpm". Plenty of hosts, GitHub included,
 * quietly leave out anything starting with a dot. Names carry a hash, so one folder is safe.
 */
module.exports = (asset) => ({ ...asset, httpServerLocation: asset.httpServerLocation.replace(/\/assets\/[^?]*node_modules\/.*$/, '/assets/lib') });
