# System boundaries

Today the CLI reads configuration, invokes hosted OpenAI through packages/ai and prints measured results. Storage services are independent. Only apps/cli, packages/config and packages/ai have manifests. Other directories describe future work.

## Intended execution

Validate a request, assign a task thread, retrieve project knowledge and plan. The engineer edits only authorized paths and runs approved checks. A separate reviewer sees the requirements, actual Git diff and check results and returns Zod-validated findings. Persist LangGraph checkpoints in SQLite. Interrupt for approval, rejection or feedback and resume with bounded revisions. Bind each approval to the exact artifact or revision. Recheck it and mandatory checks before any release action. Record outcomes even on failure. Analysts may suggest changes only.

Keep task records in MySQL and vectors in Qdrant. Track run, task, agent, model, workflow node, timestamp, status, errors, revisions and approval. Measure token usage, tool counts, failures and duration, retrieval count and latency. Label cost estimates separately and require configured pricing.

The Vite React dashboard will use Material UI, Redux Toolkit and RTK Query over GraphQL (Apollo on Express 5). Use separate Express and ws events for observation. Support task history, diff review, approval and revision requests, retrieval inspection, budgets, evaluation comparisons, MCP permissions and deployments.

## Future AWS target

Use SDK v3 temporary credentials through the default chain, preferably IAM Identity Center locally. Keep credentials outside model inputs. Plan a two-AZ VPC with internet gateway, public ALB, private ECS Fargate services with controlled outbound access, isolated RDS MySQL, security groups and scoped IAM. Use Secrets Manager and CloudWatch. Route 53 alias and ACM HTTPS will serve readystate.oskizzy.com. CodePipeline and CodeBuild will publish ECR images and gate CloudFormation YAML change sets with manual approval. No infrastructure has been provisioned by this project.
