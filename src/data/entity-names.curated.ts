/**
 * The exported names of the entity packages that the sections of the entities page do not explain
 * on their way: the option and definition types of the decorators, the value lists, the errors,
 * the settings and the pieces a package of leyyo or an application's own hook builds on. Grouped by
 * package and by what they belong to; `what` allows inline code.
 */
export interface EntityNameRow {
  /** The names, comma separated, as they are imported. */
  readonly name: string;
  /** What they are, in one or two sentences. */
  readonly what: string;
}

/** A group of names of one package. */
export interface EntityNameGroup {
  /** The anchor of the group on the page. */
  readonly id: string;
  /** The heading of the group. */
  readonly title: string;
  /** The package that exports the names. */
  readonly pkg: string;
  /** A sentence above the table. */
  readonly intro: string;
  readonly rows: readonly EntityNameRow[];
}

export const ENTITY_NAMES: readonly EntityNameGroup[] = [
  {
    id: 'names-decorators',
    title: 'Decorators and their options',
    pkg: '@leyyo/entity',
    intro:
      'Each decorator has an options type (what you write) and, where the registry keeps more than that, a definition type (what is stored, defaults applied).',
    rows: [
      {
        name: 'EntityOptions',
        what: 'the options of `@Entity`',
      },
      {
        name: 'RelationOptions, RelationDefinition',
        what: 'the options of `@Relation` and their stored form',
      },
      {
        name: 'InverseDefinition',
        what: 'the stored options of `@Inverse`, the side of a relation that is not stored',
      },
      {
        name: 'EnumOptions, EnumDefinition',
        what: 'the options of `@Enum` and their stored form',
      },
      {
        name: 'DerivedOptions, DerivedDefinition',
        what: 'the options of `@Derived` and their stored form',
      },
      {
        name: 'UniqueOptions',
        what: 'the options of `@Unique`; `isCode` makes the field a code that related values may name instead of the id',
      },
      {
        name: 'FilterableOptions',
        what: 'the options of `@Filterable`',
      },
      {
        name: 'ExchangeOptions',
        what: 'the options of `@Exchange`',
      },
      {
        name: 'FileRelationOptions',
        what: 'the options of `@FileRelation`',
      },
      {
        name: 'Polymorphic, PolymorphicOptions',
        what: "a relation to a record of any entity, stored as `{ entity, id }` (`RecordClassRef`), e.g. what a notification is about: `@Polymorphic()`. The record is in the owner’s isolation or global; going in it must exist, going out it gets the lookup of its record. It follows nothing (historical) and a deleted record leaves it as it is. `@Polymorphic({ role: 'parent' })` stores the parent’s URN (`velo:shop:Order:42`) in one text field instead, and its `onDelete` is `cascade` by default",
      },
      {
        name: 'PlainId',
        what: 'marks a field as an id of something that is no entity of this service (a payment provider’s customer id, an id of another product): a plain text on purpose, so the start leaves out its warning about a text field whose name ends with `Id`',
      },
      {
        name: 'systemFieldsOf',
        what: 'the system fields `@Entity` declared on a class; the input DTOs made from an entity class leave them out, since the repository writes them',
      },
      {
        name: 'SysUserDto',
        what: 'who wrote a record, as stored in `createdBy` and `updatedBy` (`SysUser` of `@leyyo/entity-types`): the ids of the user, the client and the actor, the kind of the call and its source. A named type, so GraphQL and OpenAPI show its fields instead of free JSON',
      },
    ],
  },
  {
    id: 'names-lists',
    title: 'Value lists',
    pkg: '@leyyo/entity',
    intro:
      'Every literal has its type and its list of values; write the plain string, and use the list to iterate or to check a value.',
    rows: [
      {
        name: 'RefMode, RefModeItems',
        what: 'what happens to an embedded ref when its source changes: `historical` keeps it as written, `current` follows the source',
      },
      {
        name: 'OnDelete, OnDeleteItems',
        what: 'what a deleted source does to an owner that embeds it: `keep` nothing, `mark` the ref, or `cascade`, delete the owner too',
      },
      {
        name: 'CascadeAction, CascadeActionItems',
        what: 'what a cascade does to the owners of a source: `trash` them or `remove` them for good',
      },
      {
        name: 'DerivedWhen, DerivedWhenItems',
        what: 'when a derived field is computed: once on `insert`, `always` (whenever a source changes), or `if-empty`',
      },
      {
        name: 'RelationKind, RelationKindItems',
        what: 'the kind of a relation, derived from its options and never stored: `@Relation` alone is `many-to-one`, with `@Unique` `one-to-one`, with `isMany` `many-to-many`; the side of an `@Inverse` mirrors the relation it names (`one-to-many` for a `many-to-one`)',
      },
      {
        name: 'RelationRole, RelationRoleItems',
        what: 'what the target of a relation is to the record that holds it: `parent` owns it (an order of its lines), `peer` is an association (a brand of a bike)',
      },
      {
        name: 'UnknownFieldPolicy, UnknownFieldPolicyItems',
        what: 'what the repository does with stored fields the entity does not declare: `preserve` them, `strip` them on write, or `reject` the write',
      },
      {
        name: 'EntityEventItems',
        what: 'every value of `EntityEvent`: `ref-changed`, `record-created`, `record-updated`, `record-trashed`, `record-removed`; a record event is written only when something reads it (`repo.hasLifecycle(event)`)',
      },
    ],
  },
  {
    id: 'names-meta',
    title: 'Definitions and the graph',
    pkg: '@leyyo/entity',
    intro:
      'What the decorators left in the registry, read by the repositories, the routes, the documentation and by tools of your own.',
    rows: [
      {
        name: 'entityMeta, EntityMeta',
        what: 'reads the entity definitions and the shapes of their refs',
      },
      {
        name: 'EntityDefinition',
        what: 'an entity with its options (defaults applied) and its fields',
      },
      {
        name: 'FieldFlags',
        what: 'the flags of a field (filterable, unique, in the lookup, ...)',
      },
      {
        name: 'RelationField, InverseField, EnumField, DerivedField, FileField',
        what: 'a relation, an inverse side, an enum, a derived or a file field, resolved: its targets and options as the repository uses them',
      },
      {
        name: 'RefFieldNode, RefShape',
        what: 'one field of a ref, a relation or an enum stored as `{ id }` (or `{ id }[]`) plus the nested fields of its shape; `RefShape` is those fields by name, and an empty shape is a basic ref',
      },
      {
        name: 'EntityTexts',
        what: 'the texts of an entity by group, each by key (`title`, `title#hint`), as `entityMeta.texts` gives them',
      },
      {
        name: 'EntityGraph, GraphEdge, GraphPath',
        what: 'the relations between entities and every place each one is stored, nested refs included; built from the definitions, and finite since cycles are cut as the refs are. A `GraphEdge` is the owner’s field that stores a ref of the target; a `GraphPath` a place where a source is stored: in the records of `owner`, at a dotted `path`, reached through `hops`',
      },
      {
        name: 'RELATION_KEYWORD',
        what: 'the keyword of a relation field in its JSON Schema (OpenAPI, AsyncAPI, `schemaOf` of `@leyyo/doc`): `x-leyyo.relation: { target, kind, role }`',
      },
      {
        name: 'EntityField',
        what: 'a field of an entity class as its source declares it, for the tools that read entity sources',
      },
      {
        name: 'LOOKUP_CHANGED_SUFFIX',
        what: 'the suffix of an entity’s lookup topic: `{entity}.lookup-changed`',
      },
    ],
  },
  {
    id: 'names-repo',
    title: 'Repository options',
    pkg: '@leyyo/entity',
    intro: 'The options of the calls of a repository and the types they answer with.',
    rows: [
      {
        name: 'Repositories',
        what: 'the type of `repositories`: the repository of each entity class; relations find their targets there',
      },
      {
        name: 'EntityTransaction, EntityTransactionOptions',
        what: 'what `repositories.transaction(work, { store })` hands to its work: the name of its record store and `of(cls)`, the repository whose writes join it; the options name the store, `main` when missing',
      },
      {
        name: 'RepoOptions, RepoStorage',
        what: 'where a repository keeps its records; `RepoStorage` is the same with the collection of the events, defaults filled in',
      },
      {
        name: 'InsertOptions, UpdateOptions, DeleteOptions',
        what: 'the options of `insert`, of `update` and `replace`, and of `trash` and `remove`',
      },
      {
        name: 'SetInternalOptions, InternalCondition',
        what: 'the options of `setInternal`, and a condition of `listInternal` on a path inside an internal field',
      },
      {
        name: 'ListWindow',
        what: 'the window of a list: corrected to 1–100 records (20 when missing or not a number) and an offset of 0–10000 (0 when missing), never refused',
      },
      {
        name: 'EntityIsolation',
        what: 'the isolation values of a record, by name; empty for a global entity',
      },
      {
        name: 'AcrossView, AcrossOptions',
        what: 'the read-only view `repo.across()` gives: the reads of the repository over the records of every isolation the view takes, each record with its isolation fields. Every call asks the permission `<entity FQN>:across`; the options say which isolations are read',
      },
      {
        name: 'CacheClearScope',
        what: 'which records `clearCache` clears; every record of the entity when it names none',
      },
      {
        name: 'BulkOptions',
        what: 'how a bulk job of the entity workers runs',
      },
      {
        name: 'EntityViews, EntityViewSpec',
        what: 'the views of the entities by layer (the classes’, the settings’, the hub’s); a view is the fields a list reads and the order it takes when the call gives none',
      },
      {
        name: 'datePartsTool, DatePartsTool',
        what: 'breaks dates into the parts lists and reports group by',
      },
    ],
  },
  {
    id: 'names-context',
    title: 'The caller, the query filter and lookups',
    pkg: '@leyyo/entity',
    intro:
      'How the repositories learn who calls, which records the call may read, and where a relation reads the records of its target.',
    rows: [
      {
        name: 'EntityContext, EntityContextOptions',
        what: 'the bridge between repositories and the call’s context. `@leyyo/entity` does not depend on the HTTP stack, so the application says once at startup where the values live: `entityContext.use({ client: () => caller.clientId, user: () => caller.userId, actor: () => caller.actorId })`',
      },
      {
        name: 'ExchangeSource',
        what: 'where `@Exchange` fields find their currencies and rates; the application gives it, e.g. `ExchangeCurrencyItems` of `@leyyo/caller-geo` and a rate service of its own',
      },
      {
        name: 'QueryFilter, QueryFilters',
        what: 'restricts the reads of repositories for the active call (who may read which records): a security package registers one, reading the caller from the call’s context; `QueryFilters` is the type of the place it is registered at',
      },
      {
        name: 'QueryFilterQuestion, QueryFilterAnswer',
        what: 'what a query filter is asked (the record class and the read) and what it answers: conditions every record of the read must also match, `none` when the caller may read no record, or `undefined` when it does not restrict the read',
      },
      {
        name: 'QueryUse',
        what: 'which call of a repository asks: `list`, `report`, `read` (by id or key) or `write`',
      },
      {
        name: 'LookupSource, LookupSources',
        what: 'where the relations to an entity read its records: the lookups going out (views, reports) and the refs going in (writes). The local repository of an entity is one; an entity of another service is read through its `@Remote` (`lookupSources.remote(...)`), and both answer the same shapes',
      },
      {
        name: 'RemoteLookupSource',
        what: 'the routes of another service’s entity that a relation reads, as its `@Remote` of `@leyyo/entity-http` has them: `POST .../lookups`, `POST .../refs` and `POST .../refs/find` for codes',
      },
    ],
  },
  {
    id: 'names-events',
    title: 'Events, workers and loops',
    pkg: '@leyyo/entity',
    intro: 'What the outbox carries besides the lifecycle of a record, and what runs on it.',
    rows: [
      {
        name: 'ENTITY_TOPICS',
        what: 'the shared topics of entity events: `entity.record-written` (a record of a fed entity was written), `entity.schema-outdated`, `entity.exchange-outdated` and `entity.files-changed`. The events of an entity itself have a topic per entity, `{entity}.{event}`',
      },
      {
        name: 'SchemaEventData, ExchangeEventData, FilesEventData',
        what: 'the data of `entity.schema-outdated` (the entity and the schema its records are brought to), of `entity.exchange-outdated` (the entity whose amounts lack a currency) and of `entity.files-changed` (the record, the owner the file hooks know it by, and per hook the files to claim and to release)',
      },
      {
        name: 'FileChange, FileOwnerRef',
        what: 'what one write changed in the files of one file hook, and the record that keeps the files as the file hooks take it: `urn` the FQN of the entity followed by the record’s isolation values, `id` its id',
      },
      {
        name: 'entityEventCheck',
        what: 'checks the shape of the data of entity events before a handler acts on it',
      },
      {
        name: 'recordFeeds, RecordFeeds',
        what: 'the entities whose records a feed besides search copies elsewhere (the ClickHouse mirror): a write of such a record leaves `entity.record-written` in the outbox, in the record’s transaction',
      },
      {
        name: 'EntityWorkerOptions',
        what: 'how hard the entity worker works; a batch setting left out is read from `WorkerSettings` at every event',
      },
      {
        name: 'WorkerSettings',
        what: 'the settings of the bulk jobs of `EntityWorker`, changed while the application runs: `{ "leyyo.entity.WorkerSettings": { "batchSize": 200, "pauseMs": 50 } }`',
      },
      {
        name: 'EntityLoops',
        what: 'the type of `entityLoops`: the loops the lifecycle starts when the application is ready and stops when it drains, e.g. `entityLoops.add(new EntityWorker())`. Opt-in: a loop not added there is started and stopped by the application. `tick` is required on every `EntityLoop`; `isTickOnly` is `true` under the isolate host of `backgroundWork`, where a started loop runs only through `tick`',
      },
      {
        name: 'BulkStalledError',
        what: '409: a bulk job cannot go on, since its batches met only records written meanwhile (six times in a row) or it left more records aside than it can track; the job fails and its event is tried again later',
      },
      {
        name: 'RecordBehindError',
        what: '409: the store gave a record at an older revision than the event that names it (a replica behind the write); the event fails so it is delivered again, never acted on with the older record',
      },
      {
        name: 'WorkerStoppedError',
        what: '503: the worker stops; the running job ends between two records and its event is left for later',
      },
    ],
  },
  {
    id: 'names-hooks',
    title: 'Hooks, search, files and texts',
    pkg: '@leyyo/entity',
    intro:
      'The shapes behind `entities.hook(...)`, the file fields and the texts taken from a text server.',
    rows: [
      {
        name: 'EntityHook, EntityHooks, EntityHookOptions',
        what: 'the hook of the entity area: a search index of the process (`searchIndexHook`), a server behind a transport, or an object of your own; `EntityHooks` is the type of `entities`, and the options say where a hook is attached (for which models, as the default or over it)',
      },
      {
        name: 'EntityLifecycleNeed, LifecycleEvent',
        what: 'what a reader of the lifecycle events declares with `entities.hook({ lifecycle }, { models? })`: `events` (the record events it takes, `LifecycleEvent`; all four when missing) and `hasValues` (it keeps a history, so the events carry the values of every declared field but the `@IgnoreHistory` and unmarked `@Secret` ones). A package of leyyo declares the same with `entities.$leyyo.needLifecycle(fqn, need)`, which returns what drops the need',
      },
      {
        name: 'EntityPartOptions, EntityFieldPart',
        what: 'the options of `@EntityPart` (`of`, the entity, and `at`, the path), and the `part` of an `EntityField` that a part added: its class (`cls`), its path in the record and the name of the field in it; since `@leyyo/entity` 2.0.156',
      },
      {
        name: 'KeepHistoryOptions, EntityFieldHistory',
        what: 'the options of `@KeepHistory({ reason })`, the reason required by the type, and what the announced model says of a field in the history (`EntityModelInfo.history`, `model.history` of the manifest: `mode` is `never`, `masked` or `kept`, with the `reason` of a kept one); since `@leyyo/entity` 2.0.155',
      },
      {
        name: 'SearchIndexHookOptions',
        what: 'the options of `searchIndexHook`',
      },
      {
        name: 'EntitySearchDocument, EntityDocumentKey',
        what: 'the search document of a record, sent after each write, and what names a record in search: its entity, its id and its isolation values',
      },
      {
        name: 'EntityIdSearch, EntityIdSearchResult',
        what: 'what a search of ids asks of a hook and what it found',
      },
      {
        name: 'EntityHookHost, EntityAnnounced, EntityModelInfo, EntityRelationInfo',
        what: '`EntityHookHost` tells the hooks the models of the process once it is ready (`announced`, best-effort): every entity with a repository, each with its relations. It joins the application when the package is imported; never call it yourself',
      },
      {
        name: 'EntityHooksLeyyo, SysUserHooksLeyyo',
        what: 'what only the packages of leyyo use of the entity hooks and of the hooks of who wrote; not for applications',
      },
      {
        name: 'entityFiles, EntityFiles, EntityFileItem',
        what: 'the file fields of the entities (`@FileRelation`): their stored form, the files a write gains and loses, and the calls of the file hooks; an item is a file of a record: its field, its hook and its id',
      },
      {
        name: 'EntityFileHook, EntityFileHooks',
        what: 'what the repository calls of a file hook of `@leyyo/file`, by its shape (the lookups of files, the claims and releases of the records that keep them), and the pool of those hooks; so `@leyyo/entity` does not depend on `@leyyo/file`',
      },
      {
        name: 'EntityTextListener, EntityTextListenerOptions',
        what: 'takes the texts translated on a text server into the records: for every repository with `@I18n` fields it listens to the resources of its entity (`{entity}.i18n-resources-changed`) and writes each changed field into the record; the options say what it hears and how it finds a record',
      },
      {
        name: 'ResourceTextChannel',
        what: 'where the listener hears of resource changes; `i18nHub` of `@leyyo/i18n-client` fits as it is',
      },
      {
        name: 'TextSettings',
        what: 'whether an entity takes texts from the text server: `{ "leyyo.entity.TextSettings": { "shouldTakeResourceTexts": true } }`',
      },
      {
        name: 'entityCacheClearer, EntityCacheClearer, EntityCacheClear',
        what: 'clears the cache of records when the hub asks (`entity.clear-cache`): the records of an entity whose cached value is wrong; the service with the entity’s repository clears its records, every service its lookups of them',
      },
      {
        name: 'EntityCacheSettings',
        what: 'whether the repositories take `entity.clear-cache` of the hub, off by default: `{ "leyyo.entity.EntityCacheSettings": { "canClearFromHub": true } }`',
      },
    ],
  },
  {
    id: 'names-schema',
    title: 'Schema, reports and input errors',
    pkg: '@leyyo/entity',
    intro:
      'The plan of `entitySchema`, reports written in YAML, and the errors of a refused input.',
    rows: [
      {
        name: 'EntitySchemaOptions, EntitySchemaCollection, EntityUniqueIndex',
        what: 'which stores `plan` and `apply` look at; a collection the entities need, with its indexes; a unique index of a repository’s records, with the field it keeps unique',
      },
      {
        name: 'reportYaml, ReportYaml, ReportQuery',
        what: 'reads reports written in YAML, a text form of `ReportRequest` (`from`, `select` with groups and values such as `total: sum(quantity)`, `where`); a `ReportQuery` is a report read from it: the request, the entity it names and the window',
      },
      {
        name: 'ReportSyntaxError',
        what: '422: a report (its YAML or its request) cannot be read; `problem` says why',
      },
      {
        name: 'UnknownFieldError',
        what: '422: the input has fields the entity does not declare, and the entity rejects them',
      },
      {
        name: 'InvalidRefError',
        what: '422: a relation or enum value is not `{ id }` (or `{ id }[]`), or the enum has no such key',
      },
      {
        name: 'InvalidCodeError',
        what: '422: the value of a code field (`@Unique({ isCode: true })`) has the form of the entity’s id (a UUID, an integer), so a related value could not tell the two apart',
      },
      {
        name: 'InvalidExchangeError',
        what: '422: an exchange amount has no known currency or no finite amount',
      },
      {
        name: 'ExchangeRateMissingError',
        what: '503: the rates of a day are not available (yet) from the exchange rate source',
      },
    ],
  },
  {
    id: 'names-types',
    title: 'Shared with the front end',
    pkg: '@leyyo/entity-types',
    intro: 'Types without code, the same for the service and for whoever calls it.',
    rows: [
      {
        name: 'EntityId',
        what: 'the id of an entity. A `bigint` id is stored and sent as a string, since JSON has no `bigint`; front ends always see a string',
      },
      {
        name: 'RecordIdentity',
        what: 'the identity of a record: the FQN of its entity and its id, plus its isolation values for an isolated entity (an id is unique within its isolation)',
      },
      {
        name: 'FilterOp, FilterOpItems',
        what: 'an operator of a list filter (`eq`, `in`, `between`, `contains`, ...) and every one of them',
      },
      {
        name: 'FilterCondition, FilterOrder',
        what: 'one condition of a list filter (a field, dotted for nested ones, an operator and its values) and a sort key of it',
      },
      {
        name: 'Pagination',
        what: 'how a list was cut; the values the call really used',
      },
      {
        name: 'LookupKey, LookupKeyItems',
        what: 'a key of a lookup besides its id, the same set for every entity: `name` (every lookup) and the display keys `icon`, `color`, `bgColor`, `url`',
      },
      {
        name: 'SearchLevel, SearchLevelItems',
        what: 'how much a field weighs in search: the lookup search (autosuggest) looks at `high` and `middle` fields only, a list search at every text of the record',
      },
      {
        name: 'ReportRequest, ReportValue, ReportRow',
        what: 'the body of `POST .../report`: the records that match `where`, grouped by the fields of `groupBy`, with `values` per group (`fn` over a field; `count` without a field counts records). A row has each group field with its value (a relation or an enum as its lookup) and each value by its `as`',
      },
      {
        name: 'ReportFn, ReportFnItems',
        what: 'a value of each group of a report: `count`, `sum`, `avg`, `min`, `max`',
      },
    ],
  },
  {
    id: 'names-http',
    title: 'Routes',
    pkg: '@leyyo/entity-http',
    intro: 'The shapes behind the standard routes of an entity.',
    rows: [
      {
        name: 'EntityApiShape, EntityApiClass',
        what: 'the routes of an entity, all contracts, and a class that has them; static paths come before `/:id`, so the router matches them first',
      },
      {
        name: 'EntityApiOptions',
        what: 'which standard routes an entity serves; every one by default. Give either `routes` or `except`, not both',
      },
      {
        name: 'EntityRouteItems',
        what: 'every value of `EntityRoute`, in the order the routes are declared: `lookups`, `lookupsOf`, `lookup`, `lookupNodes`, `refsOf`, `refsByCode`, `ref`, `rollupsOf`, `filter`, `report`, `list`, `create`, `one`, `replace`, `patch`, `remove`, `clone`, `raw`',
      },
      {
        name: 'IdsInput, CodesInput',
        what: 'the ids whose lookups are wanted, and the codes whose refs are wanted (`@Unique({ isCode: true })`); at most 1000 each',
      },
      {
        name: 'LookupSearchInput',
        what: 'a page of lookups; `query` searches the high and middle fields (needs `entities.hook(...)`)',
      },
      {
        name: 'ReportInput',
        what: 'the body of `POST .../report`: a `ReportRequest`, or its YAML in `yaml`; the page in the query',
      },
      {
        name: 'RevisionInput',
        what: 'the id from the path, the revision the caller read (`?revision=3`) and the `If-Match` header (`"rev-3"`)',
      },
      {
        name: 'IfMatchInput, IfNoneMatchInput',
        what: 'the `If-Match` header of a write: the `ETag` the caller read, or `*`; without it the write is unconditional. The `If-None-Match` header of `GET /:id`: while the record is at that revision the answer is 304 without a body',
      },
      {
        name: 'RevisionPreconditionError',
        what: '412: a write with `If-Match` found the record at another revision, or found none (RFC 9110, 13.1.1); nothing is written. The client reads the record again (its `ETag`) and retries with the new tag',
      },
    ],
  },
  {
    id: 'names-graphql',
    title: 'GraphQL fields',
    pkg: '@leyyo/entity-graphql',
    intro: 'The shapes behind the standard GraphQL fields of an entity.',
    rows: [
      {
        name: 'EntityResolverShape, EntityResolverClass',
        what: 'the standard fields of an entity (for `Product`: `product(id)`, `products(limit, offset)`, `productsFilter(...)`, `productLookups(...)`, ...) and a class that has them',
      },
      {
        name: 'EntityResolverOptions',
        what: "the names of an entity’s fields (the entity’s own, in camelCase, and its plural) and `records`, the relations that get a record field (`brandRecord`, the whole view of the brand): none by default since `@leyyo/entity-graphql` 2.0.50, the names of the relation fields (`['brand']`), or `true` for every one. A record field reads the target with the caller’s query filter, but not with the guards of the target’s own resolver, so name only relations whose target every caller of this resolver may read",
      },
      {
        name: 'IdsInput, RevisionInput, LookupSearchInput',
        what: 'the arguments of the fields: the ids whose lookups are wanted (at most 1000), the id with the revision the caller read, and a page of lookups with its search text',
      },
      {
        name: 'FilterConditionDto, FilterOrderDto',
        what: 'a condition of `<plural>Filter` (a field, an operator and its values) and a sort key of it (a field and `asc` or `desc`)',
      },
      {
        name: 'lookupTypes, LookupTypes',
        what: 'the GraphQL lookup types of entities and enum lists',
      },
      {
        name: 'DisplayLookupDto',
        what: "a lookup with the display keys, `interface DisplayLookup implements Lookup`: the lookup type of an entity whose lookup has a display key (an `@InLookup('icon')` field, a `color` function) implements it, and so does that of an enum list with display fields",
      },
    ],
  },
  {
    id: 'names-clickhouse',
    title: 'The ClickHouse replica',
    pkg: '@leyyo/entity-clickhouse',
    intro:
      'A copy of the records for reports and BI tools, fed from the outbox; repositories never write to it.',
    rows: [
      {
        name: 'ClickhouseRecordStore, ClickhouseRecordStoreSetup, ClickhouseRecordStoreOptions',
        what: "a record store on ClickHouse, over a database of `@leyyo/columnar-clickhouse`: `ClickhouseRecordStore.create('analytics').database('main').attach()`. A replica for reports: it has no transactions, so no repository keeps its records there",
      },
      {
        name: 'ClickhouseStoreCollection',
        what: 'a collection of a ClickHouse record store: a table of the database',
      },
      {
        name: 'ClickhouseEntityMirror, ClickhouseEntityMirrorOptions',
        what: 'copies the live records of entities from the store that owns them into a ClickHouse record store: change data capture through the outbox, never a second write of the repository. The tables have the names of the source collections and the records the same keys and bodies; the options say where it copies to and which entities',
      },
      {
        name: 'ClickhouseCopyOptions',
        what: 'how `copyAll`, the first copy of the records that exist, runs',
      },
      {
        name: 'clickhouseColumns, ClickhouseColumns, ClickhouseColumn',
        what: 'the plain ClickHouse columns of an entity’s records: a column of the table computed by ClickHouse from the record when a row is written (`MATERIALIZED`), so reports and BI tools read it without JSON functions',
      },
    ],
  },
  {
    id: 'names-security',
    title: 'Record rules',
    pkg: '@leyyo/security-entity',
    intro: 'The record ACLs that the record rules of `@leyyo/security` read, and their parents.',
    rows: [
      {
        name: 'SecurityEntity',
        what: 'the type of what applies the record rules of `@leyyo/security` to the repositories of `@leyyo/entity`',
      },
      {
        name: 'RecordAcls, RecordAcl, RECORD_ACL_FIELD',
        what: 'writes and reads the record ACLs, kept in the field `_auth` of a record (`RECORD_ACL_FIELD`); they only narrow what the caller’s roles allow. Only this writes them; the application decides who may call it (an owner, a `share` verb)',
      },
      {
        name: 'RecordAclInput, RecordAclParent',
        what: 'what the application gives for the ACL of a record (the lineage is made from it), and its parent record: its repository, its id, and whether its allows come down',
      },
      {
        name: 'recordRefs, RecordRefs, RecordRefOf',
        what: 'the name of a record in the ACLs (`parent`, `lineage`) and in the parents of a caller; both sides must name a record alike. `{entity FQN}:{id}` by default; an application whose ids are unique across its entities names them its own way with `recordRefs.use((repo, id) => ...)`',
      },
      {
        name: 'recordTree, RecordTree',
        what: 'which record classes may contain which (`@Contains` of `@leyyo/security`), read once from the registry: the classes whose records may be above or below a record of a class, at any depth. A class may contain itself (a folder in a folder)',
      },
      {
        name: 'RecordParents, ParentRecords, ParentQuestion',
        what: 'finds the parent records of a caller’s record rules, for `allowParents` and `denyParents` of the `RecordSubject` a security provider answers: the records whose allow or deny overlaps the caller’s tokens; `ParentQuestion` is what it is asked',
      },
      {
        name: 'ParentsBroadcast, ParentsForgotten',
        what: 'how an ACL write reaches the kept parents of every pod (`recordParents.broadcast`), and what `forget` publishes so every pod drops them',
      },
      {
        name: 'RecordAclConfig',
        what: 'the limits of the record ACLs (`SECURITY_RECORD_ACL_*`): the parents of a caller and the moves',
      },
      {
        name: 'RecordAclCycleError',
        what: '422: a record would become its own ancestor through its parent',
      },
      {
        name: 'RecordAclMoveError',
        what: '409: a record would move while it, or its new parent, is still moving (the records below are being rewritten); the move waits until that one is finished',
      },
    ],
  },
  {
    id: 'names-testing',
    title: 'The shared tests of a repository',
    pkg: '@leyyo/entity-testing',
    intro: 'What the suite of the repositories asks of the store it runs on.',
    rows: [
      {
        name: 'EntityRepoSuiteFactory, EntityRepoSuiteTarget',
        what: 'the factory opens the store and gives an empty collection whose name is unique per call; the target is that collection, queryable, with how to remove it afterwards',
      },
    ],
  },
];
