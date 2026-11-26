import type { GlossaryTerm } from '../glossary.terms';

/** Files, uploads, object storage and scanning. */
export const FILE_TERMS: readonly GlossaryTerm[] = [
  { term: 'upload', meaning: 'A file sent by a client to a service.', href: '/uploads/' },
  {
    term: 'multipart/form-data',
    meaning:
      'The form encoding that carries files with an HTTP request, each part with its own headers.',
    href: '/uploads/',
    aliases: ['multipart'],
  },
  {
    term: 'chunked upload',
    meaning:
      'A large file sent in parts, each acknowledged, so a broken connection resumes instead of starting over.',
    href: '/uploads/',
    aliases: ['resumable upload'],
  },
  {
    term: 'tus',
    meaning: 'The open protocol for resumable uploads (`POST`, then `PATCH` with `Upload-Offset`).',
    href: '/uploads/',
  },
  {
    term: 'upload offset',
    meaning: 'How many bytes of an upload the server already has; the next chunk starts there.',
    href: '/uploads/',
  },
  {
    term: 'chunk size',
    meaning: 'How many bytes one part of an upload carries.',
    href: '/uploads/',
  },
  {
    term: 'max size',
    meaning:
      'The largest file a route takes (`maxSizeBytes`); a larger one is refused before it is all read.',
    href: '/uploads/#declared',
    aliases: ['maxBytes', 'size limit'],
  },
  {
    term: 'body limit',
    meaning: 'The largest request body a server reads (`bodyLimitBytes`).',
    href: '/http-server/#bodies',
  },
  {
    term: 'MIME type',
    meaning: 'The kind of a file as a name: `image/png`, `application/pdf`.',
    href: '/uploads/#media-types',
    aliases: ['media type'],
  },
  {
    term: 'declared type',
    meaning:
      'The type the client says a file is (its `Content-Type` and extension); not trusted alone.',
    href: '/uploads/#declared',
  },
  {
    term: 'magic bytes',
    meaning: 'The first bytes of a file that tell its real type, whatever its name says.',
    href: '/uploads/#probe',
    aliases: ['file signature', 'content sniffing'],
  },
  {
    term: 'file extension',
    meaning: 'The end of a file name (`.png`); a claim, checked against the content.',
    href: '/uploads/#declared',
  },
  {
    term: 'probe',
    meaning:
      'In leyyo, reading a file’s real type and its properties (an image’s size, a video’s length) from its bytes.',
    href: '/uploads/#probe',
  },
  {
    term: 'image dimensions',
    meaning: 'The width and height of an image, checked before it is stored.',
    href: '/uploads/#images',
  },
  {
    term: 'virus scanner',
    meaning: 'A service that checks a file for malware before it is kept: ClamAV, cloud scanners.',
    href: '/scanners/',
    aliases: ['antivirus', 'malware scan'],
  },
  { term: 'quarantine', meaning: 'Keeping a file apart until it is scanned.', href: '/scanners/' },
  {
    term: 'object storage',
    meaning: 'Files kept by key in a bucket (S3, GCS, Azure Blob), not in a file system.',
    href: '/bucket/',
    aliases: ['blob storage'],
  },
  { term: 'bucket', meaning: 'A container of objects in object storage.', href: '/bucket/' },
  {
    term: 'object key',
    meaning: 'The name an object is stored under in a bucket.',
    href: '/bucket/',
  },
  {
    term: 'presigned URL',
    meaning: 'A signed link a client uploads to or downloads from a bucket directly, for a while.',
    href: '/bucket/',
  },
  {
    term: 'multipart upload (S3)',
    meaning: 'S3’s way of storing a large object in parts of at least 5 MiB.',
    href: '/bucket/',
  },
  {
    term: 'stream',
    meaning: 'Data read or written piece by piece, without holding all of it in memory.',
    href: '/uploads/#flow',
  },
  {
    term: 'temp file',
    meaning: 'A file written to the pod’s disk for the length of a call, deleted at its end.',
    href: '/uploads/#flow',
  },
  {
    term: 'CDN',
    meaning: 'Content delivery network: servers near the users that serve copies of public files.',
    href: '/bucket/',
  },
];
