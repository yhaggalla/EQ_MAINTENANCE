# QC placement corrections

20 November 2026 | U1-C85 / D-235 | CICT-J526A-STS v1 revision 20

| Original QC sheet rows | Placement | Reference |
| --- | --- | --- |
| 342–345 | Four individually selectable load cells at the main-hoist rope terminations beneath the boom-tip sheave blocks. The local rope runs end at their respective cells. The rendered cell centres use the 480 mm anchor-pin elevation above the boom top. The photo establishes the mounting arrangement. Cell size, local cable bends and numbering from Gate House to SAGT are model estimates. | ZPMC mechanical manual §1.3.1.1, Figures 1-4 and 1-5. J526A2000 p. 1, Detail I and View A. |
| 67–68, 70–71 | Separate long rail profiles on the girder and boom and separate short-rail pairs at the hinge for each side. Left is the Gate House rail at Z = −3.150 m. Right is the SAGT rail at Z = +3.150 m. The existing hardware selection still applies to the hinge clips, plates and blocks. | J526A0100 pp. 44–45, J526A0104 and J526A010401. |
| 98–101 | The four individually selectable twist locks occupy the existing hardware points below the headblock sheave boxes, 950 × 5200 mm apart. Numbers follow the headblock sheave convention. Positions 1–4 are landside Gate House, seaside Gate House, seaside SAGT and landside SAGT. The drawing gives spacing and does not label the lock numbers. | J526A1200 p. 1, item 11. |
| 328–329 | Each TLS cylinder carries a snag protection manifold and a check valve manifold on top of its barrel. Each workbook row selects the four manifolds of its type. Body dimensions and exact longitudinal offsets are approximate. | ZPMC hydraulic manual p. 5-26, Figure 5-41. |

Revision 20 retains all 411 revision 19 model keys and adds 12 physical selection targets. The 400 Excel rows, original catalogue keys, equipment position IDs and record links are retained. The original and corrected workbooks have the same SHA-256 values as before this change. The weighing-system panel location is outside this request and still lacks a cabinet reference.

- Model validation passed 26/26 and binding validation passed 11/11. The floating-part check found zero islands at 30 mm tolerance. The GLB uses 248 of 350 permitted draw calls.
- The browser checks passed 10/10. The placement test checked all 14 changed row selections and scene-pick callbacks, with no duplicate equipment positions. The full-screen and tree-scroll regression passed 5/5.
- [Geometry and row mapping](scope.json) · [Browser results](browser/checks.json) · [Load cell](browser/08-boom-tip-load-cell-3.png) · [Rail](browser/05-right-long-rail.png) · [Twist lock](browser/06-headblock-lock-4.png) · [TLS manifolds](browser/07-tls-snag-manifolds.png)

U1 remains unapproved.
