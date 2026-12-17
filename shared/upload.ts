// Encode a Spooky v1 file stream. Each upload has its own key and nonce base.
// The authenticated final frame lets the receiver detect a truncated stream.
export async function sealUpload(source: ReadableStream<Uint8Array>) {
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt"])
  const { k } = await crypto.subtle.exportKey("jwk", key)
  if (!k) throw new Error("Missing upload key")

  const header = new Uint8Array(20)
  header.set(new TextEncoder().encode("SPKENC01"))
  crypto.getRandomValues(header.subarray(8))
  let sequence = 0

  async function frame(bytes: Uint8Array, final: boolean) {
    const nonce = header.slice(8)
    const counter = new DataView(nonce.buffer)
    counter.setUint32(8, counter.getUint32(8) ^ sequence)
    const additionalData = header.slice(0, 13)
    new DataView(additionalData.buffer).setUint32(8, sequence++)
    additionalData[12] = final ? 1 : 0

    const sealed = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: nonce, additionalData },
      key,
      new Uint8Array(bytes),
    )
    const packet = new Uint8Array(5 + sealed.byteLength)
    new DataView(packet.buffer).setUint32(0, sealed.byteLength)
    packet[4] = additionalData[12]
    packet.set(new Uint8Array(sealed), 5)
    return packet
  }

  const body = source.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      start(controller) {
        controller.enqueue(header)
      },
      async transform(chunk, controller) {
        const size = 64 * 1024
        for (let offset = 0; offset < chunk.length; offset += size) {
          controller.enqueue(await frame(chunk.subarray(offset, offset + size), false))
        }
      },
      async flush(controller) {
        controller.enqueue(await frame(new Uint8Array(), true))
      },
    }),
  )
  return { body, e2eKey: k }
}
