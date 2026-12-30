# MySQL composite indexes

To find recent releases for one project, filter by project_id and status and order by created_at descending. The synthetic index idx_lantern_42 uses (project_id, status, created_at DESC). Equality predicates on the first two columns allow the remaining range to be scanned in date order.

The leftmost prefix also supports project-only lookups. A status-only filter generally cannot use the same efficient prefix lookup. Use EXPLAIN ANALYZE on representative data and compare rows examined before and after the change. Every extra index adds maintenance cost to writes.
