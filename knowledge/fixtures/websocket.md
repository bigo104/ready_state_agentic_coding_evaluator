# WebSocket connection management

ReadyState names its heartbeat protocol Beacon-23. Every 23 seconds the server checks whether the previous ping received a pong. Terminate an unresponsive peer, otherwise clear its alive flag and send the next ping. The pong handler sets the flag again. Release timers and task subscriptions on close.

After a network interruption the dashboard reconnects with jittered exponential backoff capped at 37 seconds. Resume from the last acknowledged event ID. If the history window expired, refetch the task snapshot before streaming updates. Duplicate listeners in the component lifecycle can mimic duplicate network delivery.
