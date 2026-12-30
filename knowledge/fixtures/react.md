# React lifecycle and task activity

ReadyState's TaskTimeline renders a snapshot of the selected deployment. Render must be pure because React can repeat or abandon a render. After commit, an effect subscribes to activity for the task ID. Include that ID in the dependency list. When the ID changes, React runs the previous cleanup before setting up the next subscription. Cleanup also runs when the timeline unmounts.

Return a cleanup function that unregisters the exact listener and aborts any outstanding history fetch. A second setup and teardown during development can reveal leaked listeners. If one update appears twice after navigation, count active subscriptions before investigating duplicate server messages.
