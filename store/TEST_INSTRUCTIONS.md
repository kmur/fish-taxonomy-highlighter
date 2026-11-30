# Proposed Chrome Web Store reviewer instructions

No sign-in, account, paid data, private document or reference pack is required.
These steps are the intended clean-profile acceptance test, not a claim that
the 0.11.8 candidate has already passed native testing.

1. Install the release candidate in Chrome with a clean profile. Click the
   toolbar icon to open the taxonomy panel. Automatic website scanning is
   off by default. Open https://en.wikipedia.org/wiki/List_of_freshwater_aquarium_fish_species
   and select Scan this page. Confirm species cards, classification, names as
   written, and outbound reference links. Try Lookup for Aphyosemion australe.
2. Open a public readable PDF using Controls or the PDF reader's File menu.
   Example: https://www.killis.es/radda.pdf (162 pages). Accept only the
   necessary site permission if explicitly requested. Wait for scan completion;
   navigate to page 158. Check the left references and right PDF tools,
   automatic underlines, reading mode, and Search document OCR.
3. Use Download PDF. Confirm Current page is the default. Try Linked copy,
   Research copy and Data only (CSV). Review included/excluded counts and
   downloaded files. No user document is uploaded.
4. In Controls, verify explicit opt-in and denial/revocation of site access
   without breaking manual scanning or local lookup. With the network
   disconnected, verify local Quick Lookup, local PDF and language/help.
   Test optional pack import with the built-in synthetic demonstration only.
   Do not grant all-sites access merely to perform the manual test.
5. In Settings / About, view MIT original-code license, third-party notices,
   data attribution and privacy policy. Switch language and restore English.
6. Test selected-text context menu lookup, plain and linked/rich copying,
   and permission behavior. Verify that user-requested missing-ID resolution
   sends only the identified taxon/rank/lineage to api.gbif.org.

All matching is local. Network use is limited to user-requested sources,
explicit ID lookup, authorized optional website/image/pack requests, and
normal provider navigation. Automatic pack updates require separate opt-in.
No telemetry, ads, registration or official AKA pack is needed.

## Sidebar browsing mode (v1.0.5)

With global automatic scanning off, turn on **Auto-scan while sidebar is open** and approve the optional website permission. Navigate from one ordinary website to another in the same tab and then another tab; matches and badges should appear without another toolbar click. Reload and verify that no new permission dialog is shown while Chrome retains the grant. Close the sidebar, navigate to a new page, and verify that the panel-only mode does not start a scan. Test permission denial/revocation and the explicit Off switch. The first-install default remains manual.
