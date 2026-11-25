# ZP12-1874 draft RTG scene

U2-C07 (D-388) uses the workbench revision 2.8 export. The GLB, manifest, technical sheet and source checksum register are byte-for-byte copies of their counterparts in [rtg-workbench/model/1](../../../../rtg-workbench/model/1). The checksum register also lists reference and synthetic binding files that belong to the standalone workbench. Application bindings are created by the existing equipment workflows.

The scene contains 291 position nodes, nine qualified area markers and 15 spatial containers. The manifest retains the original draft status and records the geometry's source qualifications. The application uses the exported home pose. The local demo attaches individual equipment records to that geometry and imports the family-level specification observations with their source qualifiers. The [source audit](../../../../rtg-workbench/SOURCE_AUDIT.md) documents conflicting manual values and estimates.
