import { HeadObjectCommand, ListObjectsV2Command, S3Client, type S3ClientConfig } from '@aws-sdk/client-s3'
import { type Driver, emptyResult, errorMessage, type Result, type TreeNode } from '../types.ts'

const objectColumns = [
  { name: 'Key' },
  { name: 'Size', type: 'bytes' },
  { name: 'Last modified' },
  { name: 'Storage class' },
]

function s3Target(raw: string): { bucket: string; config: S3ClientConfig } {
  const url = new URL(raw)
  if (
    url.protocol !== 's3:' ||
    !url.hostname ||
    !url.username ||
    !url.password ||
    url.port ||
    url.hash ||
    (url.pathname && url.pathname !== '/')
  ) {
    throw new Error('Use s3://<access key>:<secret key>@<bucket>?region=<region>')
  }
  const endpoint = url.searchParams.get('endpoint')
  if (endpoint) {
    const target = new URL(endpoint)
    if (
      !['https:', 'http:'].includes(target.protocol) ||
      target.username ||
      target.password ||
      target.search ||
      target.hash
    ) {
      throw new Error('The S3 endpoint must be an HTTP or HTTPS URL without credentials, a query, or a fragment')
    }
  }
  const sessionToken = url.searchParams.get('sessionToken') ?? undefined
  return {
    bucket: url.hostname,
    config: {
      region: url.searchParams.get('region') || 'us-east-1',
      ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
      credentials: {
        accessKeyId: decodeURIComponent(url.username),
        secretAccessKey: decodeURIComponent(url.password),
        ...(sessionToken ? { sessionToken } : {}),
      },
    },
  }
}

function objectArgument(raw: string): string {
  if (!raw.startsWith('"')) return raw
  const decoded: unknown = JSON.parse(raw)
  if (typeof decoded !== 'string') throw new Error('Use a JSON string for a quoted prefix or key')
  return decoded
}

/** One bucket per connection. Listing and metadata never modify objects. */
class S3Driver implements Driver {
  constructor(
    private readonly client: S3Client,
    private readonly bucket: string,
  ) {}

  async tree(): Promise<TreeNode[]> {
    return [
      { name: this.bucket, kind: 'database', children: [{ name: 'Objects', kind: 'objects', object: 'objects' }] },
    ]
  }

  async describe(_database: string, object: string): Promise<Result[]> {
    if (object !== 'objects') throw new Error('Unknown storage object')
    return this.query('', 'LIST', 100)
  }

  async query(_database: string, query: string, limit: number, abortSignal?: AbortSignal): Promise<Result[]> {
    const start = Date.now()
    const [, command, raw = ''] = /^([A-Za-z]+)(?:[ \t]+([^\r\n]*))?$/.exec(query.trim()) ?? []
    const options = { abortSignal }
    try {
      const argument = objectArgument(raw)
      switch (command?.toUpperCase()) {
        case 'LIST': {
          const result = await this.client.send(
            new ListObjectsV2Command({
              Bucket: this.bucket,
              Prefix: argument || undefined,
              MaxKeys: Math.min(Math.max(1, limit), 1000),
            }),
            options,
          )
          const rows = (result.Contents ?? []).map((object) => [
            object.Key ?? '',
            object.Size ?? null,
            object.LastModified?.toISOString() ?? null,
            object.StorageClass ?? null,
          ])
          return [
            emptyResult({
              columns: objectColumns,
              rows,
              affected: rows.length,
              truncated: result.IsTruncated ?? false,
              ms: Date.now() - start,
            }),
          ]
        }
        case 'HEAD': {
          if (!argument) throw new Error('Use HEAD <object key>')
          const object = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: argument }), options)
          return [
            emptyResult({
              columns: [...objectColumns, { name: 'Content type' }, { name: 'ETag' }],
              rows: [
                [
                  argument,
                  object.ContentLength ?? null,
                  object.LastModified?.toISOString() ?? null,
                  object.StorageClass ?? null,
                  object.ContentType ?? null,
                  object.ETag ?? null,
                ],
              ],
              affected: 1,
              ms: Date.now() - start,
            }),
          ]
        }
        default:
          throw new Error('Use LIST [prefix] or HEAD <object key>')
      }
    } catch (error) {
      return [emptyResult({ error: errorMessage(error), ms: Date.now() - start })]
    }
  }

  async explain(): Promise<Result[]> {
    return [emptyResult({ error: 'Object storage does not use query plans' })]
  }

  async close() {
    this.client.destroy()
  }
}

export async function openS3(url: string): Promise<Driver> {
  const { bucket, config } = s3Target(url)
  const client = new S3Client(config)
  try {
    await client.send(new ListObjectsV2Command({ Bucket: bucket, MaxKeys: 1 }), {
      abortSignal: AbortSignal.timeout(8000),
    })
    return new S3Driver(client, bucket)
  } catch (error) {
    client.destroy()
    throw error
  }
}
