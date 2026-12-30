# Application Load Balancer routing

The fictional ReadyState staging HTTPS listener uses priority 73 for the path /activity/* and forwards matching traffic to the copper-events target group. Lower numeric priorities are evaluated first. The default action runs only if no rule matches. A WebSocket upgrade starts as an HTTP request and must reach the events service.

After a deployment, distinguish a rule mismatch from unhealthy targets. Inspect the selected target group, container port and health path /ready-events. A task can be running while failing target checks. Restoring a previous task definition will not repair an incorrect path rule.
