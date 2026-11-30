import { vi } from 'vitest'
import { fitSize, compressImage } from './image.js'

test('fitSize scales the longest side down to the max, keeping aspect ratio', () => {
  expect(fitSize(4000, 3000, 1280)).toEqual({ width: 1280, height: 960 })
  expect(fitSize(3000, 4000, 1280)).toEqual({ width: 960, height: 1280 })
  expect(fitSize(800, 600, 1280)).toEqual({ width: 800, height: 600 })
})

test('compressImage draws onto a 1280x960 canvas and exports JPEG at 0.7', async () => {
  const drawImage = vi.fn()
  const toBlob = vi.fn((cb, type, quality) => cb(new Blob(['j'], { type })))
  const canvas = { width: 0, height: 0, getContext: () => ({ drawImage }), toBlob }
  vi.spyOn(document, 'createElement').mockImplementation((tag) => (tag === 'canvas' ? canvas : null))
  globalThis.createImageBitmap = vi.fn(async () => ({ width: 4000, height: 3000, close: () => {} }))
  const blob = await compressImage(new File(['x'], 'a.jpg'))
  expect([canvas.width, canvas.height]).toEqual([1280, 960])
  expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.7)
  expect(blob.type).toBe('image/jpeg')
})
