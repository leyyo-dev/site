import type { GlossaryTerm } from '../glossary.terms';

/** Events, brokers, queues, pub/sub, MQTT and in-process events. */
export const MESSAGING_TERMS: readonly GlossaryTerm[] = [
  {
    term: 'message',
    meaning:
      'A unit of data sent from one part of a system to another through a broker, a queue or a channel.',
    href: '/brokers/#connect',
  },
  {
    term: 'event',
    meaning:
      'A message that says what happened (`rental-created`, past tense); its publisher does not know who reads it.',
    href: '/brokers/#connect',
    aliases: ['domain event', 'integration event'],
  },
  {
    term: 'command',
    meaning:
      'A message that asks for something to be done (`send-email`, imperative), handled once.',
    href: '/cqrs/',
  },
  {
    term: 'query',
    meaning: 'A request that reads and changes nothing; in CQRS, the read side.',
    href: '/cqrs/',
  },
  {
    term: 'broker',
    meaning:
      'The server that keeps messages and hands them to their readers: Kafka, RabbitMQ, NATS, SQS, Pub/Sub, Service Bus.',
    href: '/brokers/#connect',
    aliases: ['message broker'],
  },
  {
    term: 'topic',
    meaning:
      'The name messages are published under and read from: `<domain>.<event-name>`, never with a version.',
    href: '/brokers/#connect',
  },
  {
    term: 'channel',
    meaning: 'A named path messages travel on; in pub/sub and the hub of leyyo, `{area}.{event}`.',
    href: '/pubsub/#connect',
  },
  {
    term: 'subject',
    meaning: 'NATS’s name for a topic, with `*` and `>` as wildcards.',
    href: '/brokers/#drivers',
  },
  {
    term: 'exchange',
    meaning:
      'In RabbitMQ, what a message is published to; it routes the message to the queues bound to it.',
    href: '/brokers/#drivers',
  },
  {
    term: 'routing key',
    meaning: 'The key a RabbitMQ exchange routes a message by.',
    href: '/brokers/#drivers',
  },
  {
    term: 'partition',
    meaning:
      'A slice of a Kafka topic: messages with the same key go to the same partition and keep their order.',
    href: '/brokers/#groups',
  },
  {
    term: 'message key',
    meaning:
      'The key that picks a message’s partition; leyyo uses a record’s URN, so one record’s events stay in order.',
    href: '/outbox-sagas/#relay',
    aliases: ['partition key'],
  },
  {
    term: 'offset',
    meaning:
      'The position of a message in a Kafka partition; a consumer commits the offset it has handled.',
    href: '/brokers/#groups',
  },
  {
    term: 'commit',
    meaning: 'Telling the broker a message is handled, so it is not given again.',
    href: '/brokers/#retries',
    aliases: ['ack', 'acknowledge'],
  },
  {
    term: 'nack',
    meaning:
      'Telling the broker a message failed, so it is given again or sent to the dead letters.',
    href: '/brokers/#retries',
  },
  {
    term: 'producer',
    meaning:
      'The code that publishes messages; in leyyo a `@Producer` class whose `@Publish` methods check the data first.',
    href: '/brokers/#listeners',
    aliases: ['publisher'],
  },
  {
    term: 'consumer',
    meaning: 'The code that reads messages from a broker.',
    href: '/brokers/#listeners',
    aliases: ['subscriber'],
  },
  {
    term: 'listener',
    meaning:
      'In leyyo, a `@Listener` class whose `@OnEvent` methods handle topics, run like a route through the pipeline.',
    href: '/brokers/#listeners',
  },
  {
    term: 'consumer group',
    meaning:
      'The pods of one service that share a topic’s messages, each message to one of them; named `<service>.<purpose>`.',
    href: '/brokers/#groups',
  },
  {
    term: 'rebalance',
    meaning: 'Kafka handing a group’s partitions out again when a member joins or leaves.',
    href: '/brokers/#groups',
  },
  {
    term: 'consumer lag',
    meaning:
      'How many messages a group is behind the newest ones (`broker_consumer_lag_messages`).',
    href: '/brokers/#operations',
    aliases: ['lag'],
  },
  {
    term: 'broadcast',
    meaning:
      'A message every pod receives, not one of them, as clearing a local cache needs; each pod reads in a group of its own.',
    href: '/brokers/#groups',
  },
  { term: 'fan-out', meaning: 'One message delivered to many readers.', href: '/brokers/#groups' },
  {
    term: 'competing consumers',
    meaning:
      'Several workers taking messages from one queue, each message to one of them, to share the load.',
    href: '/queues/#workers',
  },
  {
    term: 'at-least-once delivery',
    meaning:
      'A message is delivered until it is acknowledged, so it may come twice; the handler must take it twice without harm.',
    href: '/brokers/#retries',
  },
  {
    term: 'at-most-once delivery',
    meaning:
      'A message is delivered once or not at all; nothing is repeated, what a crash loses stays lost.',
    href: '/pubsub/#at-most-once',
  },
  {
    term: 'exactly-once',
    meaning:
      'Each message handled once and only once; in practice at-least-once delivery with an idempotent handler.',
    href: '/delayed-jobs/#running',
  },
  {
    term: 'idempotent consumer',
    meaning: 'A handler that takes the same message twice without doing its work twice.',
    href: '/brokers/#retries',
  },
  {
    term: 'inbox',
    meaning:
      'A table of the message ids a service has handled, to skip repeats; planned in leyyo, not built.',
    href: '/brokers/#retries',
  },
  {
    term: 'dead letter',
    meaning:
      'A message that could not be handled, set aside on `<topic>.dlq` to be looked at or replayed.',
    href: '/brokers/#retries',
    aliases: ['DLQ', 'dead letter queue'],
  },
  {
    term: 'poison message',
    meaning:
      'A message that fails every time it is handled; without a dead letter it blocks its partition.',
    href: '/brokers/#retries',
  },
  {
    term: 'replay',
    meaning: 'Sending dead letters or past events again, once the cause is fixed.',
    href: '/brokers/#replay',
  },
  {
    term: 'redelivery',
    meaning: 'The broker giving a message again after a failure or a lease that ran out.',
    href: '/brokers/#lease',
  },
  {
    term: 'delivery limit',
    meaning: 'How many times a message is given before it goes to the dead letters.',
    href: '/brokers/#retries',
  },
  {
    term: 'ordering',
    meaning:
      'Messages read in the order they were sent; kept per partition or per key, never across the whole topic.',
    href: '/brokers/#groups',
  },
  {
    term: 'envelope',
    meaning:
      'What travels around a message’s data: its correlation id, data version, content type and propagated fields.',
    href: '/brokers/#connect',
  },
  { term: 'payload', meaning: 'The data a message carries.', href: '/brokers/#connect' },
  {
    term: 'data version',
    meaning:
      'The version of a payload’s shape, sent in the `data-version` header; handlers dispatch on it, the topic stays the same.',
    href: '/brokers/#versions',
    aliases: ['schema version'],
  },
  {
    term: 'schema evolution',
    meaning:
      'Changing the shape of messages while old and new readers and writers run side by side.',
    href: '/brokers/#versions',
  },
  {
    term: 'job queue',
    meaning:
      'Work stored for later and given to one worker of all the pods: a mail, a report, a resized photo.',
    href: '/queues/#connect',
    aliases: ['task queue'],
  },
  {
    term: 'job',
    meaning: 'One piece of work in a queue, with its data, its tries and its state.',
    href: '/queues/#workers',
  },
  {
    term: 'worker',
    meaning:
      'The code that takes jobs from a queue and runs them; in leyyo a `@Worker` class with `@OnJob` methods.',
    href: '/queues/#workers',
  },
  {
    term: 'dispatcher',
    meaning: 'In leyyo, the class that adds jobs to a queue, checking their data first.',
    href: '/queues/#workers',
  },
  {
    term: 'lease',
    meaning:
      'The time a worker holds a job or a message; if it does not finish or extend in time, another worker gets it.',
    href: '/queues/#lease',
    aliases: ['visibility timeout'],
  },
  {
    term: 'priority',
    meaning: 'The order jobs are taken in when several wait.',
    href: '/queues/#scheduling',
  },
  {
    term: 'debounce',
    meaning: 'Running a job once for a burst of triggers, after the burst ends.',
    href: '/queues/#features',
  },
  {
    term: 'throttle',
    meaning: 'Running at most a number of jobs in a time window.',
    href: '/queues/#features',
  },
  {
    term: 'job flow',
    meaning: 'Jobs that wait for other jobs (children before their parent).',
    href: '/queues/#features',
  },
  {
    term: 'pub/sub',
    meaning:
      'Publish and subscribe: a message goes to everyone listening at that moment and is kept nowhere.',
    href: '/pubsub/#connect',
  },
  {
    term: 'backpressure',
    meaning:
      'Slowing or dropping what comes in when the reader can not keep up; pub/sub drops past `maxPending`.',
    href: '/pubsub/#slow',
  },
  {
    term: 'MQTT',
    meaning: 'A light publish/subscribe protocol for devices: bikes, locks, sensors.',
    href: '/mqtt/',
  },
  {
    term: 'QoS',
    meaning: 'MQTT’s quality of service: 0 at most once, 1 at least once, 2 exactly once.',
    href: '/mqtt/',
  },
  {
    term: 'retained message',
    meaning: 'The last message of an MQTT topic, kept by the broker for whoever subscribes later.',
    href: '/mqtt/',
  },
  {
    term: 'last will',
    meaning: 'A message the MQTT broker publishes for a device that disconnects without saying so.',
    href: '/mqtt/',
  },
  {
    term: 'topic filter',
    meaning: 'An MQTT subscription with wildcards: `+` for one level, `#` for the rest.',
    href: '/mqtt/',
    aliases: ['wildcard'],
  },
  {
    term: 'local event',
    meaning:
      'An event inside one process (`@leyyo/app-events`): no broker, no network, gone with the process.',
    href: '/local-events/#emit',
  },
  {
    term: 'event bus',
    meaning: 'An in-process dispatcher of events to their listeners.',
    href: '/local-events/#emit',
  },
  {
    term: 'request-reply',
    meaning:
      'A message that waits for an answer; leyyo sends no such message over a broker: an answer goes over HTTP `@Remote`.',
    href: '/brokers/#connect',
  },
  {
    term: 'choreography',
    meaning: 'Services reacting to each other’s events with no one in charge of the whole flow.',
    href: '/outbox-sagas/#saga',
  },
  {
    term: 'orchestration',
    meaning: 'One coordinator telling each service the next step; leyyo’s sagas work this way.',
    href: '/outbox-sagas/#saga',
  },
  {
    term: 'event sourcing',
    meaning:
      'Keeping every change as an event and rebuilding the state from them; not built in leyyo.',
    href: '/history/',
  },
  {
    term: 'webhook',
    meaning:
      'An HTTP call a service makes to an address another system gave it, to tell it something happened.',
    href: '/webhooks/#start',
  },
];
