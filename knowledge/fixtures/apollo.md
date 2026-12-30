# Apollo GraphQL resolvers

Query.release loads a release by ID after checking the authenticated principal in context. Release.tasks receives that release as its parent. The parent supplies the release ID, while field arguments supply pagination limits. The resolver returns domain data and Apollo resolves the requested nested fields.

Fetching each child independently can multiply MySQL queries. A request-scoped loader batches task lookups by release ID and restores results to input order. Keep the loader scoped to the request so cached authorization-sensitive data cannot cross users. HTTP middleware constructs identity before resolver execution.
