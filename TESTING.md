# Sophia 0.1.0 Data Continuity
Source baseline: shipped native 0.4.5 web assets. Browser adapter stores a single structured snapshot in an app-namespaced IndexedDB object store and resolves save only after transaction completion. Existing validation and restore-point logic remain intact. Historical backup format identifiers are preserved.

No production deployment. Native speech, automatic readings, AI generation and remote scripture access are not covered in this milestone. Real iPhone testing is pending; browser storage is not a substitute for portable backups.
