export const extension = (name) => name.slice(name.lastIndexOf('.')).toLowerCase().replace(/\.jpeg$/, '.jpg').replace(/\.tiff$/, '.tif')

// Installed artwork can have a different container from the one named by the save. Read the signature without copying the picture or depending on a browser MIME guess.
export function imageFormat (bytes) {
  const header = String.fromCharCode(...bytes.subarray(0, 8))
  if (header === '\x89PNG\r\n\x1A\n') return '.png'
  if (header.startsWith('\xFF\xD8\xFF')) return '.jpg'
  if (header.startsWith('BM')) return '.bmp'
  if (/^GIF8[79]a/.test(header)) return '.gif'
  if (header.startsWith('II*\u0000') || header.startsWith('MM\u0000*')) return '.tif'
  return null
}
