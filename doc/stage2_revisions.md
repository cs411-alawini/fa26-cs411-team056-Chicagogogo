# Stage 2 Revisions

Project: Before You Sign Chicago
Team: team056-Chicagogogo

## TA Feedback

> -1: The relational schema is inconsistent with the normalization process. `category` is assigned to `BuildingViolation` during BCNF decomposition but moved to `ViolationType` in the final schema.

## Changes Made

1. Corrected the final relational schema by adding `category` to
   `BuildingViolation` and removing it from `ViolationType`.

2. Retained the functional dependency
   `violation_code -> description`. We do not assume that
   `violation_code` determines `category`.

3. Updated the UML diagram to include `ViolationType`, move the
   standard description from `BuildingViolation` to `ViolationType`,
   and show the one-to-many relationship between these entities.

4. Updated the entity assumptions and relationship descriptions
   to explain `ViolationType`. The model contains seven main
   entities and the `Saves` association class, translated into
   eight relational tables.

## Explanation

In our model, `category` represents the inspection category of an
individual violation record, such as COMPLAINT, PERIODIC, PERMIT,
or REGISTRATION. The same violation code can occur in different
inspection categories.

Therefore, `category` remains in `BuildingViolation`, while
`ViolationType` stores only `violation_code` and its standard
`description`.

The revised UML diagram, assumptions, normalization process, and
final relational schema now use this placement consistently.
The original BCNF decomposition remains lossless and preserves
the stated functional dependencies.

## Revised Document

- `doc/stage2_design_revised.pdf`

The original submission is retained. The revised document and this
revision explanation are included in the `stage.3` release.
