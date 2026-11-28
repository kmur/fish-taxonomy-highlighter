# Third-party notices

The MIT license in LICENSE covers the original Fish Taxonomy Highlighter source code, not all bundled data, third-party software, or user documents. The following notices are separate from the original code license.

## Data source attribution

- **Catalogue of Life:** Bánki, O., Roskov, Y., Döring, M., et al. (2026). Catalogue of Life, 2026-10-16 XR (Extended Release), 16 October 2026, ChecklistBank dataset 316691. https://doi.org/10.48580/dgzlf · CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Full release creator list: data/source-creators.txt. Adapted into a compact client-side index of fish order, family, genus, species, same-rank synonyms, source identifiers and environmental flags. Names and ranks are normalized/projected and source crosswalks joined. No claim of endorsement.
- **FishBase:** ChecklistBank dataset 1010, version 2026-11-01, https://doi.org/10.48580/d37v · CC BY 4.0 per retained source metadata. Adapted accepted-name cross-references, with links constructed from matched binomials. No FishBase species profiles, images or full database tables bundled.
- **IUCN:** IUCN (2026). The IUCN Red List of Threatened Species. Version 2026-1. https://doi.org/10.15468/0qnb58 · CC BY 4.0, GBIF-hosted checklist published 2026-07-28. Joined assessment and taxon IDs and global Red List categories, not full assessments or distribution maps.
- **iNaturalist:** iNaturalist Taxonomy Darwin Core Archive, snapshot 2026-11-01, https://www.inaturalist.org/pages/developers. The retained EML rights statement describes the taxonomic information as factual. Only matched taxon identifiers are retained, not observations, photos or descriptions; no blanket CC license is asserted for the entire archive.
- **GBIF:** https://www.gbif.org/ — outbound taxon/occurrence links and explicit strict taxon-ID lookup. No GBIF occurrence dataset is redistributed. The GBIF-hosted IUCN checklist is separately attributed above.
- **Curated historical combinations and spelling variants:** independent matching rules and independently verified references, with provenance in source comments and README.md. No AKA/KMI, DKG, or BasinMap data is included in this standalone distribution.

See DATA-ATTRIBUTION.md for the licensing boundary. The exact fields, counts, release versions, transformations and index checksum are recorded in DATA_SOURCES.json. Unknown retrieval dates are not invented. All applicable data licenses remain with their respective datasets. Database names are used for identification, not endorsement.

## Bundled software

| Component | Version / evidence | License | Retained notices |
|---|---|---|---|
| Mozilla PDF.js | 6.5.438 (legacy) | Apache-2.0 | Original vendor/pdfjs/LICENSE and embedded Mozilla headers. Extension viewer is separate. |
| pdf-lib | 1.17.1 | MIT | Original vendor/pdf-lib/LICENSE.md. |
| @pdf-lib/standard-fonts | 1.0.0 (release lockfile) | MIT | vendor/pdf-lib/licenses/standard-fonts-MIT.txt |
| @pdf-lib/upng | 1.0.1 (release lockfile) | MIT | vendor/pdf-lib/licenses/upng-MIT.txt |
| pako | 1.0.10 (transitive) and 1.0.11 (direct), release lockfile | MIT AND Zlib | Both versions' original MIT and Zlib notices in vendor/pdf-lib/licenses/. |
| tslib | 1.11.1 (release lockfile) | Apache-2.0 | Original Microsoft license and copyright notice in vendor/pdf-lib/licenses/. |
| PDF.js OpenJPEG wrapper and OpenJPEG codec | Generated for 6.5.438; OpenJPEG revision 8314119b067c0fc77834731168daaebd379fdb12 plus subsequent PDF.js decoder updates | BSD-2-Clause | vendor/pdfjs/wasm/LICENSE_OPENJPEG and LICENSE_PDFJS_OPENJPEG. |
| PDFium JBIG2/CCITT and PDF.js wrapper | PDFium bb1f9f71 (upstream update), generated for 6.5.438 | BSD-3-Clause / Apache-2.0 | vendor/pdfjs/wasm/LICENSE_JBIG2 and LICENSE_PDFJS_JBIG2. |
| qcms and PDF.js qcms wrapper | qcms 0.3.0 (wasm-bindgen 0.2.126, rustc 1.97.1); generated for 6.5.438 | MIT | vendor/pdfjs/wasm/LICENSE_QCMS and LICENSE_PDFJS_QCMS. |
| core-js | 3.51.0 (pinned PDF.js lock; legacy source maps) | MIT | vendor/pdfjs/licenses/core-js-3.51.0-MIT.txt. |
| Adobe character maps | pdfjs-dist 6.5.438 | BSD-3-Clause | vendor/pdfjs/cmaps/LICENSE. |
| ICC profile | CGATS001Compat-v2-micro.icc | CC0-1.0 | vendor/pdfjs/iccs/LICENSE. |
| Standard fonts | Official PDF.js 6.5.438 Foxit and Liberation fonts | Applicable original font redistribution licenses | vendor/pdfjs/standard_fonts/LICENSE_FOXIT and LICENSE_LIBERATION. |
| jpgjs-derived JPEG decoder | Incorporated in PDF.js source | Apache-2.0 | vendor/pdfjs/licenses/jpgjs-notice.txt; Apache license in vendor/pdfjs/LICENSE. |

| Upstream afm project | Standard-fonts fork | MIT | vendor/pdf-lib/licenses/afm-upstream-MIT.txt |
| Adobe Core 14 AFM metrics | Original metrics encoded/compressed by upstream standard-fonts | Adobe Core 14 AFM terms | vendor/pdf-lib/licenses/adobe-core14-AFM-MustRead.html and adobe-core14-AFM-attribution.txt; original notices and transformations retained. |
| XPDF-derived CCITT/Flate and Opera MurmurHash3 | Incorporated in PDF.js | Apache-2.0 | vendor/pdfjs/licenses/pdfjs-xpdf-opera-Apache-notices.txt and vendor/pdfjs/LICENSE. |
| Emscripten / possible linked musl runtime | Exact compiler/image/linkage not established | Emscripten MIT or NCSA; musl MIT with component notices | Contemporaneous precautionary copies in vendor/pdfjs/licenses/emscripten-period-LICENSE.txt and musl-period-COPYRIGHT.txt. |

**Prior audit (v0.11.8.1, 2026-11-28; superseded PDF.js binaries).** Official versioned npm archives for pdf-lib and PDF.js were retrieved from the npm registry and checked against registry SHA-512 integrity values. All three shipped executable bundles and their two original license files are byte-identical to those archives. The upstream pdf-lib lock entries and official transitive packages were compared to the published source map and retained license files. UPNG's embedded pako source matches the pinned pako releases. The source map also identifies the Adobe AFM-derived metric data and XPDF/Opera notices; original notices were retained. The generated OpenJPEG code is byte-identical to the pinned PDF.js source and the source update identifies OpenJPEG 2.5.3. The exact Emscripten toolchain/runtime remains unverified because the contemporaneous wrapper Dockerfile used an unpinned image; precautionary notices do not establish precise linkage.

**Current audit update (v0.11.9, 2026-11-28).** Verified npm SHA-512 integrity and exact bytes of all 201 selected official pdfjs-dist 6.5.438 files, including 2 legacy main/worker bundles, Wasm/JS decoders, CMaps, standard fonts, ICC profile and upstream notices. The unchanged pdf-lib bundle and license were independently compared again. The pinned PDF.js source lock and legacy maps establish core-js 3.51.0; its original license was copied from the archive verified against the lock digest. Upstream decoder history identifies the OpenJPEG and PDFium updates. No upstream viewer, sandbox, QuickJS or remote executable resources are included. Historical JPEG/XPDF/Opera and runtime notices remain conservatively retained.

**Codec & advisory follow-up (v0.11.9.1, 2026-11-28).** Binary inspection of `vendor/pdfjs/wasm/qcms_bg.wasm` established `qcms 0.3.0`, `wasm-bindgen 0.2.126`, `walrus 0.26.4`, and `rustc 1.97.1 (8bab26f4f 2026-07-14)`. Advisory review confirmed `CVE-2026-16633` (PDF.js scripting/XFA XSS) is patched in `>= 6.2.108` (`6.5.438` shipped, `enableXfa: false`, no sandbox/scripting runtime) and OpenJPEG `CVE-2026-6192` / `CVE-2026-107080` affect encoder paths while `openjpeg.wasm` is decoder-only and Wasm-sandboxed. Automated Playwright R3 checks verified JPX, JBIG2, ICC (`qcms_bg.wasm`), and CMap (`UniJIS-UTF16-H.bcmap`) decoding on Chromium 145. Remaining Step 2–3 gates (`FTH-016`, `FTH-017`, `FTH-019`) keep `audit_complete: false` until clean-profile interactive Chrome 125+ acceptance, rights sign-off, and public privacy URL are complete. See AUDIT_EVIDENCE.json and SOFTWARE_DEPENDENCIES.json.

Upstream sources: https://github.com/Hopding/pdf-lib/tree/v1.17.1 and https://github.com/mozilla/pdf.js/tree/v6.5.438.

## Disclaimer

This independent extension annotates the local browser or local document copy and provides references. It does not alter source servers or imply endorsement. User-requested exports may reproduce material from the source publication; the user is responsible for obtaining any necessary permission before redistribution. No automatic publication or redistribution service is provided.

## Full pdf-lib MIT license

MIT License

Copyright (c) 2019 Andrew Dillon

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Full Apache License 2.0 (PDF.js and applicable embedded code)


                                 Apache License
                           Version 2.0, January 2004
                        http://www.apache.org/licenses/

   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

   1. Definitions.

      "License" shall mean the terms and conditions for use, reproduction,
      and distribution as defined by Sections 1 through 9 of this document.

      "Licensor" shall mean the copyright owner or entity authorized by
      the copyright owner that is granting the License.

      "Legal Entity" shall mean the union of the acting entity and all
      other entities that control, are controlled by, or are under common
      control with that entity. For the purposes of this definition,
      "control" means (i) the power, direct or indirect, to cause the
      direction or management of such entity, whether by contract or
      otherwise, or (ii) ownership of fifty percent (50%) or more of the
      outstanding shares, or (iii) beneficial ownership of such entity.

      "You" (or "Your") shall mean an individual or Legal Entity
      exercising permissions granted by this License.

      "Source" form shall mean the preferred form for making modifications,
      including but not limited to software source code, documentation
      source, and configuration files.

      "Object" form shall mean any form resulting from mechanical
      transformation or translation of a Source form, including but
      not limited to compiled object code, generated documentation,
      and conversions to other media types.

      "Work" shall mean the work of authorship, whether in Source or
      Object form, made available under the License, as indicated by a
      copyright notice that is included in or attached to the work
      (an example is provided in the Appendix below).

      "Derivative Works" shall mean any work, whether in Source or Object
      form, that is based on (or derived from) the Work and for which the
      editorial revisions, annotations, elaborations, or other modifications
      represent, as a whole, an original work of authorship. For the purposes
      of this License, Derivative Works shall not include works that remain
      separable from, or merely link (or bind by name) to the interfaces of,
      the Work and Derivative Works thereof.

      "Contribution" shall mean any work of authorship, including
      the original version of the Work and any modifications or additions
      to that Work or Derivative Works thereof, that is intentionally
      submitted to Licensor for inclusion in the Work by the copyright owner
      or by an individual or Legal Entity authorized to submit on behalf of
      the copyright owner. For the purposes of this definition, "submitted"
      means any form of electronic, verbal, or written communication sent
      to the Licensor or its representatives, including but not limited to
      communication on electronic mailing lists, source code control systems,
      and issue tracking systems that are managed by, or on behalf of, the
      Licensor for the purpose of discussing and improving the Work, but
      excluding communication that is conspicuously marked or otherwise
      designated in writing by the copyright owner as "Not a Contribution."

      "Contributor" shall mean Licensor and any individual or Legal Entity
      on behalf of whom a Contribution has been received by Licensor and
      subsequently incorporated within the Work.

   2. Grant of Copyright License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      copyright license to reproduce, prepare Derivative Works of,
      publicly display, publicly perform, sublicense, and distribute the
      Work and such Derivative Works in Source or Object form.

   3. Grant of Patent License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      (except as stated in this section) patent license to make, have made,
      use, offer to sell, sell, import, and otherwise transfer the Work,
      where such license applies only to those patent claims licensable
      by such Contributor that are necessarily infringed by their
      Contribution(s) alone or by combination of their Contribution(s)
      with the Work to which such Contribution(s) was submitted. If You
      institute patent litigation against any entity (including a
      cross-claim or counterclaim in a lawsuit) alleging that the Work
      or a Contribution incorporated within the Work constitutes direct
      or contributory patent infringement, then any patent licenses
      granted to You under this License for that Work shall terminate
      as of the date such litigation is filed.

   4. Redistribution. You may reproduce and distribute copies of the
      Work or Derivative Works thereof in any medium, with or without
      modifications, and in Source or Object form, provided that You
      meet the following conditions:

      (a) You must give any other recipients of the Work or
          Derivative Works a copy of this License; and

      (b) You must cause any modified files to carry prominent notices
          stating that You changed the files; and

      (c) You must retain, in the Source form of any Derivative Works
          that You distribute, all copyright, patent, trademark, and
          attribution notices from the Source form of the Work,
          excluding those notices that do not pertain to any part of
          the Derivative Works; and

      (d) If the Work includes a "NOTICE" text file as part of its
          distribution, then any Derivative Works that You distribute must
          include a readable copy of the attribution notices contained
          within such NOTICE file, excluding those notices that do not
          pertain to any part of the Derivative Works, in at least one
          of the following places: within a NOTICE text file distributed
          as part of the Derivative Works; within the Source form or
          documentation, if provided along with the Derivative Works; or,
          within a display generated by the Derivative Works, if and
          wherever such third-party notices normally appear. The contents
          of the NOTICE file are for informational purposes only and
          do not modify the License. You may add Your own attribution
          notices within Derivative Works that You distribute, alongside
          or as an addendum to the NOTICE text from the Work, provided
          that such additional attribution notices cannot be construed
          as modifying the License.

      You may add Your own copyright statement to Your modifications and
      may provide additional or different license terms and conditions
      for use, reproduction, or distribution of Your modifications, or
      for any such Derivative Works as a whole, provided Your use,
      reproduction, and distribution of the Work otherwise complies with
      the conditions stated in this License.

   5. Submission of Contributions. Unless You explicitly state otherwise,
      any Contribution intentionally submitted for inclusion in the Work
      by You to the Licensor shall be under the terms and conditions of
      this License, without any additional terms or conditions.
      Notwithstanding the above, nothing herein shall supersede or modify
      the terms of any separate license agreement you may have executed
      with Licensor regarding such Contributions.

   6. Trademarks. This License does not grant permission to use the trade
      names, trademarks, service marks, or product names of the Licensor,
      except as required for reasonable and customary use in describing the
      origin of the Work and reproducing the content of the NOTICE file.

   7. Disclaimer of Warranty. Unless required by applicable law or
      agreed to in writing, Licensor provides the Work (and each
      Contributor provides its Contributions) on an "AS IS" BASIS,
      WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
      implied, including, without limitation, any warranties or conditions
      of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
      PARTICULAR PURPOSE. You are solely responsible for determining the
      appropriateness of using or redistributing the Work and assume any
      risks associated with Your exercise of permissions under this License.

   8. Limitation of Liability. In no event and under no legal theory,
      whether in tort (including negligence), contract, or otherwise,
      unless required by applicable law (such as deliberate and grossly
      negligent acts) or agreed to in writing, shall any Contributor be
      liable to You for damages, including any direct, indirect, special,
      incidental, or consequential damages of any character arising as a
      result of this License or out of the use or inability to use the
      Work (including but not limited to damages for loss of goodwill,
      work stoppage, computer failure or malfunction, or any and all
      other commercial damages or losses), even if such Contributor
      has been advised of the possibility of such damages.

   9. Accepting Warranty or Additional Liability. While redistributing
      the Work or Derivative Works thereof, You may choose to offer,
      and charge a fee for, acceptance of support, warranty, indemnity,
      or other liability obligations and/or rights consistent with this
      License. However, in accepting such obligations, You may act only
      on Your own behalf and on Your sole responsibility, not on behalf
      of any other Contributor, and only if You agree to indemnify,
      defend, and hold each Contributor harmless for any liability
      incurred by, or claims asserted against, such Contributor by reason
      of your accepting any such warranty or additional liability.

   END OF TERMS AND CONDITIONS
