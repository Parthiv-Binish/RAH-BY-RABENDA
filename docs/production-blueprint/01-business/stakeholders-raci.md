# Stakeholders, Responsibilities and RACI

| Role | Working responsibilities | Accountable for |
|---|---|---|
| Business Owner/Sponsor | Vision, budget, policy, risk and priority | Scope, spend and go-live approval |
| Product Owner | Requirements, backlog, acceptance, stakeholder alignment | Product acceptance |
| Project/Delivery Lead | Milestones, dependencies, risk and reporting | Delivery coordination |
| Solution Architect/Tech Lead | Architecture, standards, technical decisions | Technical quality |
| UX/UI Designer | Research, journeys, responsive prototypes, design system, accessibility | Design handoff |
| Frontend Engineer | Storefront, admin, POS UI, performance and accessibility | Frontend quality |
| Backend Engineer | APIs, domain logic, events, integrations and workers | Backend quality |
| DBA/Data Engineer | Schema, migrations, indexes, RLS, backup and migration | Data integrity |
| QA Engineer | Test plan, automation, regression and UAT | Test evidence |
| DevOps/SRE | CI/CD, infrastructure, monitoring, backup and incidents | Reliability |
| Catalogue Manager | Product content, variants, SKU, media and categories | Catalogue quality |
| Procurement Manager | Supplier onboarding, POs, receipts and invoices | Supplier records |
| Production/QC Lead | BOM, production orders, batches and quality | Production acceptance |
| Warehouse Lead | Receiving, picking, packing, stock count and transfer | Inventory accuracy |
| Order Operations Lead | Order exceptions, dispatch, RTO and returns | Order processing |
| Store Manager | Store operations, POS and cash close | Store operations |
| Cashier | POS billing, customer lookup, payment and receipt | Assigned POS session |
| CRM/Marketing Lead | Segments, consent, campaigns and templates | Campaign audience/content |
| Support Lead | Tickets, conversations, escalation and SLA | Support operations |
| Finance/Accountant | GST, invoices, credit notes and settlement reconciliation | Finance sign-off |
| Legal/Privacy Advisor | Terms, privacy, consumer and messaging review | Legal review |
| Security Reviewer | Threat model, access and vulnerability review | Security sign-off |

## RACI
R responsible, A accountable, C consulted, I informed.
| Workstream | Owner | Product | Tech Lead | Eng | QA | Ops | Finance/Legal |
|---|---|---|---|---|---|---|---|
| Scope | A | R | C | I | I | C | C |
| UX | A | R | C | C | C | C | I |
| Architecture | I | C | A/R | C | C | I | I |
| DB/security | I | C | A | R | C | I | C |
| Catalogue | I | A | C | C | C | R | C |
| Payment/reconciliation | A | C | R | R | C | C | R |
| POS/warehouse | I | A | C | R | C | R | C |
| Campaign launch | A | C | C | C | C | R | C |
| UAT | I | A | C | C | R | R | C |
| Production release | A | R | R | R | R | C | C |

## Working cadence
Weekly product/operations review; one- or two-week sprints; daily engineering sync during active build; weekly risk review; design review before implementation; PR review and automated checks; UAT by process owner; release readiness review; monthly access/KPI review.

Definition of Ready: business value, owner, acceptance criteria, edge cases, data/API/design dependencies, permission and test notes. Definition of Done: reviewed code, tests, migrations, RLS/authz tests, logs/metrics, error handling, docs, accessibility/performance checks, QA evidence, rollback plan and Product Owner acceptance.

Sensitive actions need separation of duties: e.g. refund requester and high-value refund approver should not be the same person.
