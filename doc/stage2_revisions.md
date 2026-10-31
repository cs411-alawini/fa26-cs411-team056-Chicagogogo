# Stage 2 Revisions

TA feedback: The normalization process and final relational schema placed category in different tables.

We clarified that category is an optional application-defined classification of violation types, with at most one category per violation_code. It is not the inspection_category field from the source dataset.

We updated the functional dependency and BCNF decomposition to store both description and category in ViolationType. We also updated the UML diagram, entity assumptions, and relationship description to match the final relational schema.

Revised document: doc/stage2_design_revised.pdf
