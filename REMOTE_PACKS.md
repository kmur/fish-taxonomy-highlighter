# Remote reference packs — v0.11.3

**Status: the extension and static publishing tools are implemented. Hosting is
not configured. No DNS record, R2 bucket, Cloudflare Worker, public download or
AKA data publication has been created.** Normal matching and your existing
local AKA JSON continue to work offline.

## Extension workflow

1. Open **Lookup & controls → Reference packs → Download reference pack** (or
   **Settings → Optional data packs**). The suggested URL is placeholder text,
   not a configured source. Enter the HTTPS manifest URL of your approved pack.
2. Choose **Download and review** and grant the exact download origin in
   Chrome. The extension obtains the small manifest, verifies compatibility,
   downloads only a changed payload, checks its exact SHA-256 and size, and
   validates the existing declarative schema. No executable remote code is
   permitted.
3. Review publisher, publisher website, license, source, release sequence, pack
   version, coverage and checksum. Install explicitly; a new pack starts
   disabled. For an existing pack of the same ID, the reviewed replacement
   preserves its enable state, Quick Lookup flags and primary-reference choice.
4. Expand **Download and update details** on the installed pack card. **Check
   now** manually checks for a newer release and requires review before
   replacing it. **Enable automatic updates** is a separate opt-in (Chrome
   scheduling permission is requested only then). Automatic checking runs only
   for enabled subscribed packs, approximately every 28–32 days; checks after
   failures retry in 5–7 days. A small daily alarm only checks stored due dates;
   no daily network download. Chrome must be running to execute a check.
5. Pause or disconnect the download source whenever desired. The local pack is
   retained. **Restore previous pack** restores one previous validated payload
   after confirmation and pauses automatic updates. Remove the pack to delete
   it and its rollback snapshot. If a license/publisher/reference origin
   changes, automatic replacement stops until a new manual review.

All existing local-pack installations migrate in place from IndexedDB v1 to
v2. The new rollback store is separate; no reinstall or reimport is necessary
when updating an existing unpacked extension in the same directory.

## Suggested Cloudflare configuration (not yet performed)

Use a dedicated public-data R2 bucket, e.g. `fish-reference-packs`. Never put
member-only, personal, restricted, location-sensitive or unlicensed records in
a public bucket. A public-data endpoint has to be intentionally approved.

- Use a dedicated custom hostname under a zone you control, e.g.
  `data.basinmap.org`. Configure it from the R2 bucket's **Settings → Custom
  domains**. Cloudflare's R2 development URL can be used for a synthetic test,
  but it is not the production distribution strategy. A custom domain lets
  Cloudflare cache the static JSON objects. No Worker or WordPress endpoint is
  required for two static files.
- Upload uncompressed JSON with `Content-Type: application/json`.
  Place a stable manifest and immutable payloads in the same directory.
  Recommended object/browser caching:

  | Object | Suggested Cache-Control |
  |---|---|
  | Stable manifest | `public, max-age=300` |
  | Versioned payload with checksum suffix | `public, max-age=31536000, immutable` |

  For JSON, configure a Cache Rule for this dedicated public path if needed,
  respecting the origin's cache-control; check that the manifest is not
  cached for the long payload TTL. Upload the new versioned payload **first**,
  then replace the stable manifest. Keep previous immutable payload objects
  available. If needed, purge only the stable manifest URL, not all payloads.
  Browser/edge compression may be enabled; the checksum is over the decoded
  original JSON bytes, not a gzip file or reserialized JSON.
- Chrome requests optional host access only for the entered origin. For a
  deliberately public bucket, the following optional CORS policy supports
  browser-based diagnostics (host permission is the extension's access
  mechanism). Do not apply this to the AKA member site or private bucket.

```json
[
  {
    "AllowedOrigins": ["*"],
    "AllowedMethods": ["GET", "HEAD"],
    "ExposeHeaders": ["ETag", "Content-Length"],
    "MaxAgeSeconds": 3600
  }
]
```

Official documentation:
[Cloudflare R2 public buckets and custom domains](https://developers.cloudflare.com/r2/buckets/public-buckets/),
[R2 CORS configuration](https://developers.cloudflare.com/r2/buckets/cors/),
[Chrome optional permissions](https://developer.chrome.com/docs/extensions/reference/api/permissions),
and [Chrome alarms](https://developer.chrome.com/docs/extensions/reference/api/alarms).

## Synthetic end-to-end deployment test

The accompanying demo preserves a stable manifest URL:

`https://data.basinmap.org/packs/demo/local-reference-demo-manifest.json`

**This URL is a proposed future address, not currently an active service.**
The two releases in `examples/remote-pack-demo/` are synthetic reference data,
not the KMI. After configuring a test bucket and domain:

1. Upload both files in `release-1/` to the R2 object prefix `packs/demo/`.
   The manifest names the three-record, immutable payload. Enter the manifest
   URL in the extension and install/enable this demo pack.
2. Upload the release-2 versioned payload, then replace the same stable
   manifest object from `release-2/`. The second release has two records and a
   higher release sequence.
3. Click **Check now**; the preview should show the new version and two records.
   Confirm installation. Check that **Restore previous pack** returns to the
   three-record version and that updates are paused afterwards.
4. Check again with no change; only the manifest should be fetched. Turn off
   or revoke optional site permissions to confirm the local pack remains
   available. To test scheduled behavior locally, use the included tests;
   normal scheduling deliberately does not poll frequently.

If you prefer another host/path, regenerate the fixture using the builder
rather than editing the URL inside the payload. Keep the original validated
pack JSON unchanged.

## Static publishing helper

The production KMI may only be prepared for distribution after the required
dataset and brand/rights approvals. Use an authorized, separately prepared
JSON export with truthful source attribution, license and a new version.
To seamlessly adopt an existing local-review installation, retain its stable
`pack_id` so preferences, mappings and rollback work; choosing a new ID creates
a distinct pack. The tool does not grant permission to publish, and it
deliberately refuses the current private local-review pack even when the
confirmation switch is supplied.

Run from the source folder (Node.js):

```sh
node tools/build-remote-pack.mjs \
  --input APPROVED-PACK.json \
  --output /path/to/release-staging \
  --base-url https://data.basinmap.org/packs/ \
  --publisher "Authorized publisher name" \
  --publisher-url https://aka.org \
  --sequence 1 \
  --manifest aka-kmi-manifest.json \
  --confirm-publish-rights
```

The tool validates the locally bundled CoL crosswalk and writes the manifest
and immutable payload to a local directory. It never uploads any data or makes
network requests. Keep the same sequence+version+hash for unchanged releases;
increment the positive release sequence and change the pack version for each
new release. Keep the publisher identity and origin stable. Maintaining a
release log outside the extension is recommended.

### Manifest contract (version 1)

- `manifest_version`: 1.
- `publisher`: name and public HTTPS website.
- `sequence`: monotonically increasing integer for the stable source URL.
- `pack`: exact data-only pack metadata (schema, ID, version, release,
  CoL compatibility, count, reference origin, attribution and license).
- `byte_count`: exact original JSON byte length, at most 4 MiB.
- `sha256`: lowercase 64-character hexadecimal SHA-256 of the raw JSON bytes.
- `download_url`: immutable HTTPS JSON URL in the same directory/origin as the
  manifest. No query strings, redirects, credentials or other origins.
- Manifest size is limited to 16 KiB; schema payloads have at most 12,000 records.
  Unknown schema fields are rejected. Source changes require manual review.

Checksums detect corruption and unintended inconsistency; they are not an
independent publisher signature, because the same approved host supplies both
files. Signing/key rotation/trust enrollment and the public-release rights
audit remain next-stage items. The proposed production URL does not exist
simply because it appears in the documentation or UI placeholder.

## Traffic and privacy

Automatic checking is individually opt-in and only active for an enabled
subscribed pack. With 1,000 enabled automatic subscriptions and evenly
staggered checks, roughly 33 small manifest requests per day are expected in
steady state (rather than 1,000 daily downloads); traffic can cluster after
browser downtime or manual checks. A payload is fetched only for a changed
release, and CDN caching avoids requests against aka.org's WordPress server.
The approved source sees normal network metadata such as IP and the HTTP GET
path, but no cookies, browsing history, scientific-name query, selected text,
PDF contents or account identifier are sent by the download logic.
