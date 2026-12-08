import { describe, expect, it } from 'vitest'

import {
  MAX_ATTACHMENTS,
  MAX_FILE_SIZE,
  MAX_TOTAL_SIZE,
  getClipboardImages,
  validateChatAttachments
} from './chatAttachments'

const makeFile = (
  name: string,
  size = 1,
  type = 'application/octet-stream'
) => {
  const file = new File([], name, { type })
  Object.defineProperty(file, 'size', { value: size })
  return file
}

describe('chat attachments', () => {
  it('converts pasted clipboard images into attachable files', () => {
    const clipboardImage = new File([new Uint8Array([1])], '', {
      type: 'image/png'
    })
    const images = getClipboardImages([
      { type: 'image/png', getAsFile: () => clipboardImage },
      { type: 'text/plain', getAsFile: () => null }
    ])

    expect(images).toHaveLength(1)
    expect(images[0].name).toBe('imagen-portapapeles-1.png')
    expect(validateChatAttachments([], images).files).toEqual(images)
  })

  it('accepts supported document and image attachments', () => {
    const pdf = makeFile('notes.pdf', 128, 'application/pdf')
    const image = makeFile('photo.png', 256, 'image/png')

    const result = validateChatAttachments([], [pdf, image])

    expect(result.files).toEqual([pdf, image])
    expect(result.errors).toEqual([])
  })

  it('rejects unsupported extensions and files over the per-file limit', () => {
    const result = validateChatAttachments(
      [],
      [
        makeFile('program.exe'),
        makeFile('large.pdf', MAX_FILE_SIZE + 1),
        makeFile('empty.pdf', 0)
      ]
    )

    expect(result.files).toEqual([])
    expect(result.errors).toHaveLength(3)
  })

  it('enforces the attachment count and total-size limits', () => {
    const existing = Array.from({ length: MAX_ATTACHMENTS }, (_, index) =>
      makeFile(`doc-${index}.pdf`)
    )
    const countResult = validateChatAttachments(existing, [
      makeFile('extra.pdf')
    ])
    expect(countResult.files).toHaveLength(MAX_ATTACHMENTS)
    expect(countResult.errors).toHaveLength(1)

    const largeExisting = [makeFile('large.pdf', MAX_TOTAL_SIZE - 1)]
    const sizeResult = validateChatAttachments(largeExisting, [
      makeFile('extra.txt', 2)
    ])
    expect(sizeResult.files).toEqual(largeExisting)
    expect(sizeResult.errors).toHaveLength(1)
  })
})
