import "./build-config.js";

export const BUILD_CONFIG = globalThis.fthBuildConfig || Object.freeze({
  profile: "basinmap-test",
  basinMapFeatureAvailable: true,
  basinMapDefaultEnabled: true,
  basinMapDefaultTarget: "staging",
});

export const BASINMAP_FEATURE_AVAILABLE = BUILD_CONFIG.basinMapFeatureAvailable !== false;
export const BASINMAP_DEFAULT_ENABLED = BUILD_CONFIG.basinMapDefaultEnabled !== false;
export const BASINMAP_DEFAULT_TARGET = BUILD_CONFIG.basinMapDefaultTarget === "production" ? "production" : "staging";

export function isBasinMapFeatureAvailable() {
  return globalThis.fthBuildConfig?.basinMapFeatureAvailable !== false;
}
