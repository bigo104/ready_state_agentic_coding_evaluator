# Redux Toolkit and local state

The release panel keeps the selected task ID and expanded rows in a createSlice reducer. configureStore combines the slice with the API reducer. Dispatch the generated selection action from a click handler and read the ID through a selector. Immer turns edits to the draft into immutable updates. Never mutate objects returned from a selector.

Store serializable UI choices. Keep a live socket outside the store and dispatch plain events from its listener. Server snapshots belong to the query cache. Duplicating them in a second slice creates conflicting copies after rollback.
