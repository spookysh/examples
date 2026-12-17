import assert from "node:assert/strict"
import { createDecipheriv, randomBytes } from "node:crypto"
import { test } from "node:test"
import { sealUpload } from "../shared/upload.js"
import { bindFile } from "../shared/files.js"
import { startFixtureContext } from "../tools/fixtures.js"

test("a multi-frame upload authenticates each frame and ends with an empty final frame", async () => {
  const input = randomBytes(150001)
  const source = new ReadableStream({
    start(c) {
      c.enqueue(input)
      c.close()
    },
  })
  const { body, e2eKey } = await sealUpload(source)
  const bytes = Buffer.from(await new Response(body).arrayBuffer())
  assert.equal(bytes.subarray(0, 8).toString(), "SPKENC01")
  const plain: Buffer[] = []
  let offset = 20
  for (let index = 0; index < 4; index++) {
    const length = bytes.readUInt32BE(offset)
    const final = bytes[offset + 4]!
    assert.equal(final, index === 3 ? 1 : 0)
    assert(length <= 65536 + 16)
    const cipher = bytes.subarray(offset + 5, offset + 5 + length)
    const nonce = Buffer.from(bytes.subarray(8, 20))
    nonce.writeUInt32BE((nonce.readUInt32BE(8) ^ index) >>> 0, 8)
    const aad = Buffer.alloc(13)
    aad.write("SPKENC01")
    aad.writeUInt32BE(index, 8)
    aad[12] = final
    const decoder = createDecipheriv("aes-256-gcm", Buffer.from(e2eKey, "base64url"), nonce)
    decoder.setAAD(aad)
    decoder.setAuthTag(cipher.subarray(-16))
    plain.push(Buffer.concat([decoder.update(cipher.subarray(0, -16)), decoder.final()]))
    offset += length + 5
  }
  assert.equal(plain[3]!.length, 0)
  assert.deepEqual(Buffer.concat(plain), input)
  assert.equal(bytes.length, offset)
})

test("one attachment authorizes only one compatible action, even when called concurrently", async (t) => {
  const context = await startFixtureContext()
  t.after(() => context.close())
  const run = bindFile(
    { SPOOKY_BASE_URL: context.baseUrl, SPOOKY_API_KEY: "preview-context" },
    "pdf",
    new Blob(["demo"]).stream(),
    AbortSignal.timeout(10000),
  )
  assert.equal(await run("transcribe", 1), null)
  assert.equal(await run("readPage", 51), null)
  const results = await Promise.all([run("readPage", 3), run("readPage", 1)])
  assert.equal(results[0]?.evidence.page, 3)
  assert.equal(results[1], null)
  assert.equal(context.calls.length, 1)
})
