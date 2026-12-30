# Express middleware ordering

For the synthetic release API, a correlation middleware attaches a request ID before authentication. The next handler checks permission before routing to a mutation. A handler must finish the response or call next. Calling next after sending a response can cause a second write.

Express 5 forwards rejected promises returned by async middleware into error handling. Register the four-argument error middleware after routes. If headers have already been sent, delegate to the default error handler. Return the correlation ID to the caller and keep implementation details out of error responses.
