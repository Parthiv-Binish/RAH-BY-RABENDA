# Production Operations and SRE

## Ownership
Each service has primary/backup owner, escalation contact, runbook, SLO, dashboard and dependency map. Define on-call appropriate to trading hours and business risk.

## Monitoring
Frontend availability/Core Web Vitals; API rate, p50/p95/p99 and errors; DB connections/locks/slow queries/backup; Redis memory/evictions/latency/queue depth; worker failures; payment success/webhook lag; settlement variance; inventory anomalies; message delivery; VPS CPU/RAM/disk and certificates.

## Alerts
Page for checkout/payment outage, DB unavailable, disk pressure, backup failure and security incident. Warn for queue backlog, dead letters, provider degradation, stock thresholds and slow queries. Tune to avoid alert fatigue.

## Backup/DR
Encrypted PostgreSQL backups and WAL/PITR where supported; offsite copy in separate account/region; asset versioning/backups; Redis backup based on queue durability (cache rebuildable); daily verification and scheduled restore drills. Document RPO/RTO and recovery order. Keep encryption keys separate.

## Incident management
Severity, incident commander, communications, evidence preservation, rollback/kill switch, customer updates where needed, recovery verification, reconciliation and postmortem. Never silently edit financial/inventory records.

## Runbooks
API outage; DB restore/failover; Redis outage; webhook backlog; Razorpay mismatch; stock mismatch; campaign pause; banner rollback; OpenWA session loss; courier webhook failure; compromised staff; suspected breach; disk full; queue replay.

## Routines
Daily payment/COD/POS reconciliation and order exception review; weekly dead-letter/catalogue QA; monthly access review, restore drill schedule, patch review and KPI review; quarterly incident exercise.

## Cost
Track Vercel, Render, VPS, DB/Redis, storage, OTP, messaging, Razorpay, courier, observability and backups. Budget owner reviews monthly.
