import type { GlossaryTerm } from '../glossary.terms';

/** HTTP, REST, OpenAPI, AsyncAPI, GraphQL, gRPC and WebSocket. */
export const API_TERMS: readonly GlossaryTerm[] = [
  {
    term: 'route',
    meaning: 'A method and a path a server answers (`GET /bikes/:bikeId`), with its handler.',
    href: '/http-server/',
  },
  {
    term: 'endpoint',
    meaning:
      'An address a client calls: a route, a GraphQL field, a gRPC method, a WebSocket message.',
    href: '/http-server/',
  },
  {
    term: 'handler',
    meaning:
      'The method that answers an endpoint; in leyyo it gets the checked input and the call as `ctx`.',
    href: '/handlers/#route',
  },
  {
    term: 'controller',
    meaning:
      'A class that holds the routes of one resource (`@Controller`, a host of the `http` context).',
    href: '/http-server/',
  },
  {
    term: 'path parameter',
    meaning: 'A part of the path that is a value: `:bikeId` in `/bikes/:bikeId`.',
    href: '/http-server/#input-shapes',
    aliases: ['path param'],
  },
  {
    term: 'query string',
    meaning: 'The `?key=value` part of a URL; a list repeats its key.',
    href: '/http-server/#input-shapes',
    aliases: ['query parameter'],
  },
  {
    term: 'request body',
    meaning: 'The data a `POST`, `PUT` or `PATCH` carries, usually JSON.',
    href: '/http-server/#bodies',
    aliases: ['body'],
  },
  {
    term: 'header',
    meaning:
      'A name and a value sent with a request or an answer: `Authorization`, `Accept`, `Correlation-Id`.',
    href: '/reading-headers/',
  },
  {
    term: 'raw body',
    meaning: 'The bytes of a request as they came, needed to check a webhook signature.',
    href: '/http-server/#bodies',
  },
  {
    term: 'status code',
    meaning:
      'The number that says how a request ended: 2xx done, 4xx the caller’s mistake, 5xx the server’s.',
    href: '/http-server/#error-answers',
  },
  {
    term: '400 Bad Request',
    meaning: 'The request could not be read at all.',
    href: '/http-server/#error-answers',
  },
  {
    term: '401 Unauthorized',
    meaning: 'No valid credential came with the request.',
    href: '/iam/',
  },
  { term: '403 Forbidden', meaning: 'The caller is known but may not do this.', href: '/iam/' },
  {
    term: '404 Not Found',
    meaning: 'Nothing at that address, or nothing the caller may see.',
    href: '/http-server/#error-answers',
  },
  {
    term: '409 Conflict',
    meaning: 'The request clashes with the current state: a taken key, a stale revision.',
    href: '/business-rules/#taken-values',
  },
  {
    term: '422 Unprocessable Content',
    meaning:
      'The request was read but its input is invalid; leyyo answers it with a `ValidationError` and the path of each item.',
    href: '/http-server/#error-answers',
  },
  {
    term: '429 Too Many Requests',
    meaning: 'A rate limit was reached.',
    href: '/cookies-sessions-limits/#limit-callers',
  },
  {
    term: '503 Service Unavailable',
    meaning: 'The service or something it needs is down for now.',
    href: '/http-server/#maintenance',
  },
  {
    term: '504 Gateway Timeout',
    meaning: 'The answer did not come in time.',
    href: '/handlers/#time',
  },
  {
    term: 'REST',
    meaning: 'An API of resources and HTTP methods: `GET /bikes/b-17`, `PATCH /bikes/b-17`.',
    href: '/http-server/',
  },
  {
    term: 'HTTP method',
    meaning: '`GET` reads, `POST` creates, `PUT` replaces, `PATCH` changes, `DELETE` removes.',
    href: '/http-server/',
    aliases: ['verb'],
  },
  {
    term: 'safe method',
    meaning: 'A method that changes nothing: `GET`, `HEAD`, `OPTIONS`.',
    href: '/resilience/#retry',
  },
  {
    term: 'content type',
    meaning: 'The `Content-Type` header: the format of a body (`application/json`).',
    href: '/http-server/#versions',
    aliases: ['media type', 'MIME type'],
  },
  {
    term: 'content negotiation',
    meaning:
      'The client says what it accepts (`Accept`), the server answers in one of those forms.',
    href: '/http-server/#versions',
  },
  {
    term: 'API versioning',
    meaning:
      'Changing an API without breaking its callers; leyyo carries the version in the media type.',
    href: '/http-server/#versions',
  },
  {
    term: 'pagination',
    meaning:
      'Answering a list in parts: `limit` and `offset` in the query, `{ items, pagination }` in the answer.',
    href: '/http-server/#lists',
    aliases: ['paging', 'limit', 'offset'],
  },
  {
    term: 'ETag',
    meaning: 'A version tag of an answer, so a client asks only whether it changed.',
    href: '/http-server/#answer-control',
  },
  {
    term: 'keep-alive',
    meaning: 'One TCP connection reused for several requests.',
    href: '/lifecycle/#shutdown',
  },
  {
    term: 'NDJSON',
    meaning: 'Newline-delimited JSON: one JSON value per line, so a list streams item by item.',
    href: '/http-server/#streams',
  },
  {
    term: 'server-sent events',
    meaning:
      'A one-way stream from the server over HTTP (`text/event-stream`); a client reconnects with `Last-Event-ID`.',
    href: '/http-server/#streams',
    aliases: ['SSE', 'event stream'],
  },
  {
    term: 'static files',
    meaning: 'Files a server sends as they are: images, scripts, a front end.',
    href: '/http-server/#static-files',
  },
  {
    term: 'API contract',
    meaning:
      'The shared description of an API; in leyyo a class (`@HttpApi`) the server serves and the client calls.',
    href: '/remote-client/#contract',
  },
  {
    term: 'HTTP client',
    meaning:
      'The code that calls other services over HTTP; in leyyo `HttpClient` over axios, undici, got, ky, superagent or fetch.',
    href: '/remote-client/#client',
  },
  {
    term: 'third-party API',
    meaning: 'An API of another company, called without a contract of ours.',
    href: '/remote-client/#third-party',
  },
  {
    term: 'bulk request',
    meaning: 'Several requests sent as one, each answered on its own.',
    href: '/remote-client/#bulk',
  },
  {
    term: 'OpenAPI',
    meaning:
      'The standard description of an HTTP API: its paths, operations, parameters, bodies, answers and errors.',
    href: '/api-docs/#openapi',
    aliases: ['Swagger'],
  },
  {
    term: 'operation',
    meaning: 'In OpenAPI, one method on one path, with its id, parameters and answers.',
    href: '/api-docs/#openapi',
    aliases: ['operationId'],
  },
  {
    term: 'components',
    meaning:
      'The shared part of an OpenAPI document: schemas, parameters, security schemes; referenced with `$ref`.',
    href: '/api-docs/#openapi',
    aliases: ['$ref'],
  },
  {
    term: 'security scheme',
    meaning: 'How an OpenAPI document says an API is called: a bearer token, an API key, OAuth.',
    href: '/api-docs/#openapi',
  },
  {
    term: 'Swagger UI',
    meaning: 'The browser page that shows an OpenAPI document and lets you call it.',
    href: '/api-docs/#serving',
  },
  {
    term: 'client generator',
    meaning: 'A tool that writes a typed client from an OpenAPI document.',
    href: '/api-docs/#openapi',
  },
  {
    term: 'AsyncAPI',
    meaning:
      'The OpenAPI of messages: the channels, operations and payloads of an event-driven API.',
    href: '/api-docs/#asyncapi',
  },
  {
    term: 'JSON Schema',
    meaning:
      'The standard description of a JSON value’s shape; OpenAPI and AsyncAPI use it for bodies and payloads.',
    href: '/api-docs/#validators',
  },
  {
    term: 'GraphQL',
    meaning:
      'A query language for APIs: the client names the fields it wants, one endpoint answers them.',
    href: '/graphql/',
  },
  {
    term: 'GraphQL schema',
    meaning: 'The types, fields and operations a GraphQL API offers, written in SDL.',
    href: '/graphql/#schema',
    aliases: ['SDL'],
  },
  {
    term: 'resolver',
    meaning: 'The function that answers one GraphQL field or operation.',
    href: '/graphql/#resolvers',
  },
  { term: 'GraphQL query', meaning: 'An operation that reads.', href: '/graphql/#resolvers' },
  {
    term: 'mutation',
    meaning: 'A GraphQL operation that changes data.',
    href: '/graphql/#resolvers',
  },
  {
    term: 'subscription',
    meaning: 'A GraphQL operation that streams results as events happen.',
    href: '/graphql/#subscriptions',
  },
  {
    term: 'field resolver',
    meaning: 'A resolver for one field of a type, called for each parent unless it is batched.',
    href: '/graphql/#batch',
  },
  {
    term: 'batch field',
    meaning:
      'In leyyo, a field resolver called once for all the parents of an answer (`isBatch`), against N+1.',
    href: '/graphql/#batch',
  },
  {
    term: 'introspection (GraphQL)',
    meaning: 'Asking a GraphQL API for its own schema.',
    href: '/graphql/#limits',
  },
  {
    term: 'query depth',
    meaning: 'How deeply a GraphQL query nests; limited so one query can not ask for everything.',
    href: '/graphql/#limits',
    aliases: ['query complexity'],
  },
  {
    term: 'federation',
    meaning: 'Several GraphQL services joined into one schema by a router.',
    href: '/graphql/#federation',
  },
  {
    term: '@defer',
    meaning: 'A GraphQL directive that sends the slow part of an answer later.',
    href: '/graphql/#defer',
  },
  {
    term: 'gRPC',
    meaning: 'Calls between services over HTTP/2 with Protocol Buffers: typed, compact, streaming.',
    href: '/grpc/',
  },
  {
    term: 'Protocol Buffers',
    meaning: 'The binary format and schema language (`.proto`) of gRPC.',
    href: '/grpc/',
    aliases: ['protobuf', '.proto'],
  },
  {
    term: 'gRPC status code',
    meaning:
      'The code a gRPC call ends with (`NOT_FOUND`, `UNAVAILABLE`), mapped to and from HTTP statuses.',
    href: '/grpc/',
  },
  { term: 'metadata (gRPC)', meaning: 'The headers of a gRPC call.', href: '/grpc/' },
  {
    term: 'streaming RPC',
    meaning: 'A gRPC call where the client, the server or both send a stream of messages.',
    href: '/grpc/',
  },
  {
    term: 'WebSocket',
    meaning:
      'A connection that stays open so the server and the browser send each other messages at any time.',
    href: '/websocket/',
  },
  { term: 'frame', meaning: 'One message on a WebSocket connection.', href: '/websocket/' },
  {
    term: 'room',
    meaning: 'A named group of WebSocket connections a message is sent to.',
    href: '/websocket/',
  },
  {
    term: 'live call',
    meaning: 'In leyyo, a request and its answer over a WebSocket, checked like a route.',
    href: '/websocket/',
  },
  {
    term: 'gateway',
    meaning:
      'The entry point in front of the services: it routes calls, checks tokens and passes on who the caller is.',
    href: '/behind-a-gateway/',
    aliases: ['API gateway', 'reverse proxy'],
  },
  {
    term: 'trusted proxy',
    meaning: 'A proxy whose `X-Forwarded-For` the service believes; counted from the right.',
    href: '/behind-a-gateway/',
    aliases: ['X-Forwarded-For'],
  },
  {
    term: 'user agent',
    meaning: 'The `User-Agent` header: what app and device made the call.',
    href: '/reading-headers/',
  },
  {
    term: 'origin',
    meaning: 'The scheme, host and port a browser call comes from (`Origin`).',
    href: '/reading-headers/',
  },
  {
    term: 'idempotency key',
    meaning:
      'A key the caller sends so the service answers a repeated request once; what makes a retried `POST` safe.',
    href: '/remote-client/#retry',
  },
  {
    term: 'signed URL',
    meaning: 'A link with a signature and an expiry that reaches one resource without signing in.',
    href: '/http-server/#pages',
    aliases: ['signed link'],
  },
  {
    term: 'server-side rendering',
    meaning: 'The server builds an HTML page from a template.',
    href: '/http-server/#pages',
    aliases: ['SSR'],
  },
  {
    term: 'serverless function',
    meaning: 'Code the platform runs per call (Lambda, Azure Functions, Cloud Run functions).',
    href: '/http-server/#providers',
    aliases: ['serverless', 'Lambda'],
  },
];
