# Rota81 Development Standards

## User Experience

- Never reload an entire screen for a local mutation.
- Update only the affected records and components.
- Preserve scroll position, filters and open dialogs.
- Keep unrelated controls interactive during operations.
- Avoid unnecessary loading overlays and visual flickering.
- Avoid success notifications when the result is visible.
- Display clear errors when an operation fails.
- Support drag-and-drop ordering where appropriate.
- Preserve keyboard and mobile accessibility.

## React Performance

- Use stable record IDs as component keys.
- Avoid unnecessary component remounting.
- Preserve existing image URLs when they remain valid.
- Avoid unnecessary useEffect executions.
- Avoid redundant API and database requests.
- Use targeted state updates instead of full reloads.
- Use optimistic updates when safe, with rollback on failure.
- Prevent stale responses from overwriting newer state.
- Clean up timers, listeners and object URLs.

## Database and Security

- Enforce authorization on the server and database.
- Never rely solely on frontend permission checks.
- Use Row Level Security for protected records.
- Keep secret keys exclusively on the server.
- Use atomic database operations where required.
- Protect mutations against duplicate requests.
- Consider concurrent operations across multiple servers.
- Maintain audit logs for sensitive administrative actions.
- Never weaken security to improve performance.

## Scalability

- Design for thousands of hotels and concurrent users.
- Use pagination and lazy loading for large datasets.
- Avoid N+1 database queries.
- Use appropriate database indexes.
- Do not depend on process memory for distributed guarantees.
- Compress images and avoid unnecessary downloads.
- Keep storage providers replaceable.

## Development Workflow

- Inspect existing code before making changes.
- Preserve working functionality.
- Make small, reviewable changes.
- Keep database migrations versioned.
- Never commit credentials or temporary backup files.
- Run npm run lint and npm run build after changes.
- Test functionality, security and performance.
- Report known limitations and untested scenarios.
- Do not claim production readiness without production tests.

## Scalability and Infrastructure Standards

- Keep frontend, database, storage and background processing independent.
- Continue using Vercel and Supabase during development.
- Avoid unnecessary hosting provider dependencies.
- Keep storage providers replaceable.
- Keep API and database regions geographically close.
- Measure performance before increasing infrastructure costs.
- Use pagination, lazy loading, caching and efficient database indexes.
- Use distributed rate limits for sensitive API operations.
- Use idempotency keys for retryable write operations.
- Use bounded retries with backoff and jitter.
- Respect Retry-After headers.
- Preserve completed operations when a batch partially fails.
- Show real progress for long-running operations.
- Never simulate progress that has not actually occurred.
- Avoid blocking unrelated user interface operations.
- Use fair scheduling for background jobs.
- Keep processing concurrency configurable.
- Test with 1, 5, 10 and 50 concurrent businesses.
- Separate heavy processing from interactive requests when necessary.

## Hotel Photo Processing Standards

- Maximum 20 photos per hotel.
- Maximum stored photo size: 300 KiB.
- Maximum photo dimensions: 1600 pixels.
- Store optimized photos in WebP format.
- Allow 25 upload requests per user per minute.
- Allow 20 delete requests per user per minute.
- Use separate upload and delete rate limit scopes.
- Upload photos sequentially within each client queue.
- Initially allow 2 concurrent image processing jobs per server instance.
- Preserve pending photos during temporary failures.
- Resume retryable operations automatically with bounded retries.
- Show completed, processing, waiting and failed photo states.
- Do not introduce unnecessary delays for normal users.
- Never reload the entire gallery after each photo upload.
- Introduce durable distributed job queues when required by measured load.


## Application-Wide Resource Protection Standards

- Apply resource protection across all application modules.
- Evaluate per-user, per-business and system-wide limits.
- Use operation-specific limits based on risk and resource cost.
- Enforce security limits on the server, not only in the browser.
- Use distributed concurrency controls for expensive operations.
- Make concurrency and capacity limits configurable.
- Prevent duplicate writes using idempotency where appropriate.
- Use atomic database operations for shared resource limits.
- Ensure fair resource allocation between businesses.
- Use bounded queues and controlled retries.
- Preserve completed work during partial failures.
- Respect Retry-After headers.
- Protect external API quotas and service budgets.
- Prevent expensive requests from blocking unrelated modules.
- Monitor latency, errors, queue depth and resource consumption.
- Determine production capacity through measured load tests.
- Avoid arbitrary limits that unnecessarily restrict normal users.
- Include authorization, concurrency and abuse prevention tests.
- Review existing modules progressively against these standards.
- Treat security, performance and scalability as core requirements.

## Storage Integrity and Orphan Prevention Standards

- Every managed file must have a database reservation before upload.
- Use immutable and unique storage paths.
- Never overwrite an existing managed file.
- Use idempotency keys for upload operations.
- Use distributed leases for long-running operations.
- Verify file integrity using SHA-256.
- Protect active uploads from cleanup operations.
- Preserve deletion tombstones and recovery history.
- Apply a configurable grace period before orphan deletion.
- Reconcile incomplete uploads before deleting files.
- Verify orphan candidates again immediately before deletion.
- Use distributed cleanup locks and bounded batch sizes.
- Use paginated and incremental storage scans.
- Support dry-run mode for destructive maintenance.
- Monitor storage usage, failed uploads and orphan candidates.
- Record automated recovery and deletion operations.
- Test delayed writes, expired leases and concurrent workers.
- Keep storage infrastructure independent of the storage provider.
- Apply these standards to all future file upload modules.
- Treat storage integrity and orphan recovery as production release requirements.
