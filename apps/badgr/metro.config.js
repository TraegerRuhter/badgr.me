const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, "../..");

const config = getDefaultConfig(projectRoot);

// Let Metro see the shared workspace packages (e.g. @alarmed/core) which
// live outside this app's own directory. Hierarchical lookup must stay on
// so Metro can still follow pnpm's nested node_modules symlinks.
config.watchFolders = [workspaceRoot];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, "node_modules"),
  path.resolve(workspaceRoot, "node_modules"),
];

// Only for the published site: the phone app packs its files away where names don't matter.
if (process.env.BADGR_SITE) config.transformer.assetPlugins = [...(config.transformer.assetPlugins ?? []), require.resolve("./scripts/plain-assets.cjs")];

// The web's letters come packed. See scripts/fonts.py.
config.resolver.assetExts = [...config.resolver.assetExts, "woff2"];

module.exports = config;
