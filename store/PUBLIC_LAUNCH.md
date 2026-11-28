# Standalone public launch — personal GitHub first

Status: local PDF engine modernization candidate 0.11.9.1; nothing has been published.
The user intends personal GitHub ownership, independent of the American
Killifish Association organization and any optional AKA reference pack.

## Before publication

1. Complete the PDF dependency/security gate, exact compiler/runtime notices,
   source and artwork rights (including MIT authorization for original code),
   data attribution and clean-profile permission/native acceptance. Retain
   AUDIT_EVIDENCE.json, THIRD_PARTY_NOTICES.md and the original vendor notices.
2. Use a dedicated personal GitHub repository such as
   `fish-taxonomy-highlighter`; confirm the actual owner's username, repo name
   and public visibility before creating/pushing. Do not push the full project
   workspace. Start from the audited source archive only; verify the file list
   excludes local/private packs, source documents, credentials, caches and
   unpublished AKA data. Preserve historical private checkpoints.
3. Keep the root MIT LICENSE scoped to original source. Keep DATA-ATTRIBUTION,
   DATA_SOURCES, NOTICE, third-party notices, audit evidence, PRIVACY,
   CITATION.cff and build instructions. Add the actual repository-code URL in
   CITATION.cff and releases when authorized. Make a stable accessible HTTPS
   privacy policy link (a public repository file or Pages site).
4. Make an audited release tag (proposed v1.0.0), attach matching source and
   Chrome ZIPs, document hashes and test results. Start Web Store review with the
   same package, privacy disclosure and clean-profile screenshots. GitHub can
   go public before Store approval once its own rights and security gates pass.
   Zenodo is optional; no need to delay publication for DOI registration.

## Optional AKA KMI download — independent track

The reference-pack system is already implemented and can import local JSON;
its remote manifest validation, checksum, cached updates and rollback are
available. No official AKA hosting or endpoint is configured. The private
local-review snapshot is **not** authorized for public distribution by this
document. Do not put it in a personal public GitHub repository or R2 bucket.

- Obtain authorization for the specific publisher, pack license, included KMI
  fields and web branding. Exclude sensitive localities, personal data and
  third-party material without rights. Generate a separately reviewed public
  JSON release from the authorized source.
- Use static HTTPS manifest + immutable payload files, for example on a
  dedicated CDN-cached Cloudflare R2 custom hostname (proposed
  data.basinmap.org, not configured). Follow REMOTE_PACKS.md and
  tools/build-remote-pack.mjs. No direct recurring WordPress database requests.
- Keep local import available. The default extension is independent, with no
  mandatory AKA source or install-time data download. Add a clearly labeled,
  opt-in shortcut to an approved stable manifest only after the actual URL,
  publisher/license and release bytes are verified; preserve permissions,
  integrity checks, review, rollback and user control. Checks may be staggered;
  unchanged releases fetch only the small manifest.
- Test using synthetic demo manifests first. Do not configure DNS or publish
  the official dataset without explicit authorization. The optional KMI pack
  must not block the standalone initial release.
