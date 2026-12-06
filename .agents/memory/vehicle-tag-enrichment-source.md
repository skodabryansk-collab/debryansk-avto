---
name: Price-tag data enrichment
description: Source-of-truth and fallback rules for enriching vehicle data used on printed tags.
---

For printed vehicle tags, the active cars database is the primary source for the selected vehicle. The specification database is supplemental: use it to fill missing details, and expand a generic transmission abbreviation only when model year, trim, engine, and drivetrain resolve one source value. If multiple source variants remain possible, preserve the generic catalog value and flag the mismatch rather than guessing.

**Why:** The user clarified that this database enriches vehicle data for printing rather than replacing the active vehicle database. The same trim can have different gearboxes depending on engine and drivetrain.

**How to apply:** Start tag generation from the selected active vehicle. Match supplemental specifications to its verified model, trim, engine, and drivetrain; expand generic abbreviations only after a unique exact match, and leave ambiguous values unchanged for review.
