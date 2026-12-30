# RTK Query cache invalidation

A task list query provides a Task tag for each ID and the synthetic LIST tag. A detail query provides the ID tag. When a release mutation changes task 42, invalidate its ID so active subscribers refetch both affected views. Creating a new task invalidates LIST because its ID was absent from the previous response.

ReadyState calls this refresh policy Quartz-17. A WebSocket update can dispatch api.util.invalidateTags for the same ID. Invalidation marks affected cached results for refresh or eviction. Changing the selected row in a UI slice alone does not invalidate server data.
