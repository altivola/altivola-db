import { createServer } from 'node:http'
import { expect, test } from 'vitest'
import { openS3 } from '../src/drivers/s3.ts'
import { kindFromURL } from '../src/store.ts'

test('browse a bucket and inspect object metadata over the S3 API', async () => {
  const requests: string[] = []
  const server = createServer((req, res) => {
    requests.push(req.method ?? '')
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (!req.headers.authorization?.startsWith('AWS4-HMAC-SHA256')) {
      res.writeHead(403).end()
      return
    }
    if (req.method === 'HEAD') {
      res.writeHead(200, { 'Content-Length': '120', 'Content-Type': 'image/jpeg', ETag: '"example"' }).end()
      return
    }
    const prefix = url.searchParams.get('prefix') ?? ''
    const body =
      prefix === 'photos/'
        ? '<Contents><Key>photos/cover photo.jpg</Key><Size>120</Size><StorageClass>STANDARD</StorageClass></Contents>'
        : ''
    res
      .writeHead(200, { 'Content-Type': 'application/xml' })
      .end(
        `<ListBucketResult><IsTruncated>true</IsTruncated><NextContinuationToken>next</NextContinuationToken>${body}</ListBucketResult>`,
      )
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Missing storage test server')
  const endpoint = encodeURIComponent(`http://127.0.0.1:${address.port}`)
  const url = `s3://test:example@images?region=auto&endpoint=${endpoint}`
  const driver = await openS3(url)
  try {
    expect(kindFromURL(url)).toBe('s3')
    expect((await driver.tree())[0]?.children?.[0]?.object).toBe('objects')
    const [objects] = await driver.query('', 'LIST photos/', 1)
    expect(objects).toMatchObject({ rows: [['photos/cover photo.jpg', 120, null, 'STANDARD']], truncated: true })
    const [head] = await driver.query('', 'HEAD "photos/cover photo.jpg"', 1)
    expect(head?.rows[0]).toEqual(['photos/cover photo.jpg', 120, null, null, 'image/jpeg', '"example"'])
    expect((await driver.query('', 'DELETE photos/cover photo.jpg', 1))[0]?.error).toMatch(/Use LIST/)
    expect(requests).toEqual(['GET', 'GET', 'HEAD'])
  } finally {
    await driver.close()
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())))
  }
})
