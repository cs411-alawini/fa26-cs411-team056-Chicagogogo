# Before You Sign Chicago

**CS 411 Stage 4.2 Project Reflection**  
Team 056 · Chicagogogo · Kai Ao, Dante Moon, Lei Wang

## Project goals and final result

Before You Sign Chicago helps renters research a building before signing a lease. Chicago publishes building violations and 311 service requests, and renters need to identify the right property, interpret its record history, and keep track of several candidates. Our application brings those tasks into one workflow. A renter can search by part of an address, open a property, filter violation descriptions or codes by keyword, and generate a report for an inclusive date range. The renter can then save the property, edit its nickname and consideration status, view status history, or remove it. Two saved properties can be compared side by side.

Stage 1 proposed address-level violation history, nearby service requests, comparisons at the community and city levels, and personal notes. Checkpoint 1 delivered exact-address violation lookup. The final build expands it into keyword search, a property report with a community benchmark, and a saved shortlist. We group 311 requests using each property's Chicago community area. That gave us a consistent geographic relationship across the imported records. Distance-based matching and citywide benchmarks remain future work. The shortlist stores a nickname and consideration status for each save. A full editor for property notes and support for user-defined labels remain future work. The current application uses a seeded demonstration account. ([Stage 1 proposal](team056_Chicagogogo_CS%20411%20Project%20Proposal.pdf))

## Data sources and schema changes

The final application uses the three City of Chicago Data Portal sources implemented in Stage 3. The counts below describe our imported snapshot.

| City data source | Tables and rows in the project snapshot |
| --- | --- |
| [Building Violations](https://data.cityofchicago.org/Buildings/Building-Violations/22u3-xenr) | `BuildingViolation` (29,988), `Property` (6,779), and `ViolationType` (1,574) |
| [Boundaries – Community Areas](https://data.cityofchicago.org/Facilities-Geographic-Boundaries/Boundaries-Community-Areas/igwz-8jzy) | `CommunityArea` (77) |
| [311 Service Requests](https://data.cityofchicago.org/Service-Requests/311-Service-Requests/v6vf-nfxy) | `ServiceRequest` (16,000) |

The revised Stage 2 design stores the shared description and optional category for each violation code in the `ViolationType` table. Each record in `BuildingViolation` references that type. Keeping type information in one place avoids repeating it across violation records and makes it easier to maintain. The `Property` and `ServiceRequest` tables both reference `CommunityArea`, so we can summarize service requests for the area that contains a property. The Stage 3 schema supplied eight tables, including `User`, `PropertyNote`, and `Saves`, which links users to their saved properties.

Stage 4.2 adds the `SavedPropertyStatusHistory` table so each entry in `Saves` can have multiple status changes. Each history record stores the old status, new status, and timestamp. A composite foreign key connects the record to its save using the user ID and property ID together. In `Saves`, the pair `(user_id, property_id)` forms the primary key, which allows a user to save a given property once. The application displays a message on a repeated save. Deleting a save also deletes its history through a cascading foreign key.

## How the advanced SQL supports the application

**Property report.** The property page calls the `GetPropertyReport` stored procedure. The procedure validates the property and effective dates, then returns violation counts by month and recorded status and a benchmark for the community. The benchmark counts violations per property before averaging them. Keeping the date restriction in the outer join condition preserves imported properties with zero matching violations. For example, the default report for 1721 W Henderson St shows 12 records for the property and an average of about 2.74 across 212 imported Lake View properties over the same dates. That gives the renter a reference point for deciding which entries to follow up on.

**Shortlist status history.** An `AFTER UPDATE` trigger on the `Saves` table records an event when the status changes. A renter can therefore see when an address moved from interested to toured even after editing its nickname or submitting the same status again.

**Two-property comparison.** The comparison runs two queries on one MySQL connection in a read-only transaction at the `REPEATABLE READ` isolation level. Both queries are scoped to the current user's selected saves. The first calculates total and open building violations per property. The second groups requests by type for the property's community area. A consistent snapshot keeps the two results aligned even if a save changes during the comparison. The application commits a completed comparison, rolls back on a failed query or missing save, and releases the connection. We checked the two result sets against the imported data and exercised the snapshot with a concurrent removal using a second connection. ([Stage 4.2 SQL programs](stage4_advanced.sql))

The browser walkthrough covered address and violation filtering, duplicate saves, status and nickname edits, the date report, and removal from the shortlist. In the two-address comparison, Henderson showed 12 total and 12 open violations. The Clark Street property showed 17 total and 14 open violations. The 311 counts appeared separately by community area and request type.

## Division of work and teamwork

| Stage | Work and responsibilities |
| --- | --- |
| 0 · Setup | Dante Moon initialized the repository and created the initial team information file. |
| 1 · Proposal | Kai Ao committed the team proposal and updated the project summary. The proposal assigned Kai the property search and violation history, Dante the 311 and community data, and Lei Wang the saved-property, notes, and comparison design. |
| 2 · Database design | The team produced the UML diagram, relational schema, and normalization analysis. Kai committed the design revisions following feedback, including the decision to put the optional category on `ViolationType`. The saved-list design area assigned to Lei covered the relationships among users, properties, and notes. |
| 3 · Implementation and indexing | The team produced a MySQL database from three public datasets and compared query plans for several index designs. Kai committed the Stage 3 implementation and indexing write-up and later added the database export used to start the application. |
| 4.1 · Checkpoint 1 | Dante built the initial Express and MySQL application and implemented exact-address lookup with a browser results page. |
| 4.2 · Final application | Kai implemented the enhanced search, saved-property CRUD, date-based report, status history, and two-property comparison. He added the advanced SQL and setup instructions and verified the end-to-end renter workflow. |

The work moved from planning by feature area to one person integrating the final application after Checkpoint 1. The shared schema and import let the final application build on the earlier work. Keeping the SQL and setup instructions in the repository also helped us exercise the same workflow on a clean database. An earlier integration checkpoint would have given the team more time to test feature handoffs together.

## Technical challenges and solutions

**Dante Moon · Getting from a street address to readable violation records.** The Checkpoint 1 prototype had to connect one typed address to a property, its violation events, and the descriptions associated with their violation codes. Dante's route trimmed the user's input, normalized its case, and used a parameterized query to look up the address. The query used the property ID to find violations and the violation code to retrieve their descriptions, then sorted the results by date. This established a complete path from typing an address to seeing the date, recorded status, and description in the browser. The final application extended that path with partial address matching.

**Lei Wang · Giving each renter a separate shortlist.** The saved-property area in Lei's proposal assignment raised a modeling question. A property can appear on many renters' shortlists, and a renter can save many properties. Each entry in `Saves` pairs one user with one property, with the two IDs as a composite primary key. The nickname and status belong to that pair. Stage 4.2 built on it by using the same pair to attach status history and remove it when the corresponding save is deleted. In the browser, clicking Save twice produced one entry, and editing its nickname preserved the status history.

**Kai Ao · Keeping both sides of the comparison consistent.** The comparison needs totals from two sets of records with different levels of detail. Joining individual building violations directly to individual 311 requests could multiply the rows and inflate both counts. Kai used two independently grouped queries and ran them in one read-only transaction on the same connection. This also gave both queries the same snapshot if a saved property changed while the comparison was running. A test removed a property from the shortlist on a second connection between the two reads and verified that the in-progress comparison still used a consistent set of saves.

**Local setup and verification.** A fresh setup needs the imported data, a demo user, and the Stage 4.2 database objects. These are installed in order in the same schema before the Express application connects. The README documents the sequence and the required connection settings. We re-ran the advanced SQL during verification and confirmed that existing saves and status history were preserved.

## Limitations and next steps

The application uses a fixed sample of city records. Community averages cover the imported properties, and 311 totals reflect the requests in our snapshot. They can guide questions during a tour. Broader comparisons would benefit from a documented refresh process, stronger address matching, and rates that account for the number of properties or reporting volume in each area. We would also add individual authentication, custom labels, and full property notes, and extend the comparison to nearby requests with a clear distance and date window. An import archive could keep the original city records as documents for traceability while the application continues to query and update the relational tables.
