export const MAX_ATTACHMENTS = 4
export const MAX_FILE_SIZE = 15 * 1024 * 1024
export const MAX_TOTAL_SIZE = 40 * 1024 * 1024

const SUPPORTED_EXTENSIONS = new Set([
  'avif',
  'bmp',
  'csv',
  'doc',
  'docx',
  'gif',
  'heic',
  'heif',
  'html',
  'jpeg',
  'jpg',
  'json',
  'md',
  'pdf',
  'png',
  'ppt',
  'pptx',
  'rtf',
  'tif',
  'tiff',
  'txt',
  'webp',
  'xls',
  'xlsx',
  'xml'
])

const IMAGE_EXTENSIONS_BY_MIME: Record<string, string> = {
  'image/avif': 'avif',
  'image/bmp': 'bmp',
  'image/gif': 'gif',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/tiff': 'tiff',
  'image/webp': 'webp'
}

export const getClipboardImages = (
  items: Iterable<Pick<DataTransferItem, 'type' | 'getAsFile'>>
): File[] =>
  Array.from(items).flatMap((item, index) => {
    if (!item.type.toLowerCase().startsWith('image/')) return []

    const file = item.getAsFile()
    if (!file) return []

    const mimeType = (file.type || item.type).toLowerCase()
    const extension =
      IMAGE_EXTENSIONS_BY_MIME[mimeType] ??
      mimeType.split('/')[1]?.split('+')[0]
    const hasExtension = /\.[a-z0-9]{1,10}$/i.test(file.name)
    if (hasExtension) return [file]

    const name = `imagen-portapapeles-${index + 1}.${extension || 'img'}`
    return [
      new File([file], name, {
        type: file.type || item.type,
        lastModified: file.lastModified
      })
    ]
  })

export const validateChatAttachments = (
  existingFiles: File[],
  incomingFiles: File[]
): { files: File[]; errors: string[] } => {
  const files = [...existingFiles]
  const errors: string[] = []

  for (const file of incomingFiles) {
    const extension = file.name.split('.').pop()?.toLowerCase()
    if (!extension || !SUPPORTED_EXTENSIONS.has(extension)) {
      errors.push(`No se admite el archivo "${file.name}".`)
      continue
    }
    if (file.size === 0) {
      errors.push(`"${file.name}" está vacío.`)
      continue
    }
    if (file.size > MAX_FILE_SIZE) {
      errors.push(`"${file.name}" supera el límite de 15 MB por archivo.`)
      continue
    }
    if (files.length >= MAX_ATTACHMENTS) {
      errors.push(`Puedes adjuntar hasta ${MAX_ATTACHMENTS} archivos.`)
      break
    }
    const totalSize =
      files.reduce((total, currentFile) => total + currentFile.size, 0) +
      file.size
    if (totalSize > MAX_TOTAL_SIZE) {
      errors.push('El tamaño total de los archivos no puede superar 40 MB.')
      continue
    }
    files.push(file)
  }

  return { files, errors }
}
