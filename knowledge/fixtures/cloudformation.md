# CloudFormation deployment rollback

A failed stack update normally triggers rollback toward the previous stable configuration. ReadyState's fictional incident procedure Cedar-58 freezes further releases and records the first failing resource event. Inspect the stack events in time order and distinguish the original failure from secondary cancellation messages.

If the stack reaches UPDATE_ROLLBACK_FAILED, repair the blocking permission or resource issue before continuing update rollback. Reconcile any skipped resources with the template before another deployment. After UPDATE_ROLLBACK_COMPLETE verify the ECS service revision and load balancer health. A stack rollback does not guarantee recovery of application data. The release owner must approve a fresh change set.
