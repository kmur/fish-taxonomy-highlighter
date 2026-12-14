import "./basinmap-bridge.js";

const api = globalThis.fthBasinMap;

export const BASINMAP_ENABLED_KEY = api.BASINMAP_ENABLED_KEY;
export const BASINMAP_SYNC_KEY = api.BASINMAP_SYNC_KEY;
export const BASINMAP_CACHE_KEY = api.BASINMAP_CACHE_KEY;
export const BASINMAP_LAST_TRY_KEY = api.BASINMAP_LAST_TRY_KEY;
export const BASINMAP_ORIGIN = api.BASINMAP_ORIGIN;
export const BASINMAP_SITE_ORIGIN = api.BASINMAP_SITE_ORIGIN;
export const BASINMAP_SYNC_URL = api.BASINMAP_SYNC_URL;
export const BASINMAP_DATASETS_URL = api.BASINMAP_DATASETS_URL;
export const BASINMAP_SNAPSHOT_PATH = api.BASINMAP_SNAPSHOT_PATH;
export const COL_XR_CITATION = api.COL_XR_CITATION;
export const SYNC_INTERVAL_MS = api.SYNC_INTERVAL_MS;
export const SCHEMA = api.SCHEMA;
export const MAX_MULTI_SPECIES = api.MAX_MULTI_SPECIES;
export const DEFAULT_PAUSED_ORIGINS = api.DEFAULT_PAUSED_ORIGINS;
export const DEFAULT_PAUSED_APPLIED_KEY = api.DEFAULT_PAUSED_APPLIED_KEY;
export const isBasinMapSiteUrl = api.isBasinMapSiteUrl;
export const applyDefaultPausedSites = api.applyDefaultPausedSites;

export const isValidBasinMapDoc = api.isValidBasinMapDoc;
export const lookupBasinMapSpecies = api.lookupBasinMapSpecies;
export const lookupBasinMapTaxon = api.lookupBasinMapTaxon;
export const matchesBasinMapFilter = api.matchesBasinMapFilter;
export const buildMultiSpeciesMapUrl = api.buildMultiSpeciesMapUrl;
export const buildBasinMapSearchUrl = api.buildBasinMapSearchUrl;
export const buildBasinMapEmbedUrl = api.buildBasinMapEmbedUrl;
export const formatBasinMapEmbedHtml = api.formatBasinMapEmbedHtml;
export const formatBasinMapSummary = api.formatBasinMapSummary;
export const formatBasinMapTaxonSummary = api.formatBasinMapTaxonSummary;
export const appendBasinMapCards = api.appendBasinMapCards;
export const formatTaxonCitation = api.formatTaxonCitation;
export const loadBundledSnapshot = api.loadBundledSnapshot;
export const syncBasinMapSnapshot = api.syncBasinMapSnapshot;
export const loadBasinMapState = api.loadBasinMapState;
export const buildFromDatasets = api.buildFromDatasets;
export const installBasinMapExternalProvider = api.installBasinMapExternalProvider;
