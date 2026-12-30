# Rolling back an ECS service deployment

ReadyState's fictional staging service is named amber-runner. Its release ledger records the last healthy task definition as amber-worker:41. A task definition revision describes container images, CPU, memory and runtime options. A failed image rollout does not change an older revision.

To roll back, pause promotion and confirm the recorded revision and image digest. Update the ECS service to reference the previous healthy revision. Watch replacement tasks reach steady state and pass load balancer health checks before closing the incident. Record the failed revision. If the stack owns the change, coordinate the rollback with CloudFormation to avoid drift.

## Verification window

ReadyState calls this gate Lantern-9. Wait for nine consecutive healthy target checks and verify the release endpoint reports the previous digest. If targets still fail, check container startup logs and target port mapping. Do not repeatedly replace tasks when the routing rule itself is wrong. The gate does not reverse database migrations.
