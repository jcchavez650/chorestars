// @vitest-environment node
import { vi } from 'vitest'

const calls = []
const storage = { remove: vi.fn(), createSignedUrls: vi.fn(), upload: vi.fn() }
const table = { rows: [], count: 0 }
vi.mock('../lib/supabase.js', () => ({
  default: {
    rpc: vi.fn(),
    storage: { from: vi.fn(() => storage) },
    from: vi.fn(() => {
      const b = {
        select: vi.fn((_c, opts) => (opts?.head ? b : b)),
        eq: vi.fn(() => b), order: vi.fn(async () => ({ data: table.rows, error: null })),
        then: (res) => res({ count: table.count, error: null }), // awaiting the head/count query
      }
      return b
    }),
  },
  url: 'http://x', anonKey: 'k',
}))
vi.mock('../lib/photos.js', () => ({ prepareAndSend: vi.fn() }))

import supabase from '../lib/supabase.js'
import { prepareAndSend } from '../lib/photos.js'
import { deletePhoto, addPhotos, listFamilyPhotos, listKitchenPhotos, countPendingPhotos } from './index.js'

beforeEach(() => {
  calls.length = 0
  vi.clearAllMocks()
  supabase.rpc.mockImplementation(async (fn) => { calls.push(`rpc:${fn}`); return { data: 'f1/pat/x.jpg', error: null } })
  storage.remove.mockImplementation(async () => { calls.push('remove'); return { data: [], error: null } })
})

test('deletePhoto calls the delete_photo RPC before removing the file', async () => {
  await deletePhoto('p1')
  expect(supabase.rpc).toHaveBeenCalledWith('delete_photo', { photo: 'p1' })
  expect(storage.remove).toHaveBeenCalledWith(['f1/pat/x.jpg'])
  expect(calls).toEqual(['rpc:delete_photo', 'remove'])
})

test('deletePhoto does not remove the file when the RPC rejects', async () => {
  supabase.rpc.mockResolvedValue({ data: null, error: { message: 'parents_only' } })
  await expect(deletePhoto('p1')).rejects.toThrow('parents_only')
  expect(storage.remove).not.toHaveBeenCalled()
})

test('addPhotos continues after a failed file and reports per-file errors', async () => {
  const files = ['a', 'b', 'c'].map((n) => ({ name: n }))
  prepareAndSend.mockResolvedValueOnce('id1').mockRejectedValueOnce(new Error('upload_failed')).mockResolvedValueOnce('id3')
  const progress = vi.fn()
  const res = await addPhotos(files, { user_id: 'pat' }, progress)
  expect(prepareAndSend).toHaveBeenCalledTimes(3)
  expect(prepareAndSend.mock.calls.map((c) => c[2])).toEqual(['add', 'add', 'add'])
  expect(res.map((r) => r.error?.message)).toEqual([undefined, 'upload_failed', undefined])
  expect(res.map((r) => r.file)).toEqual(files)
  expect(progress).toHaveBeenCalledWith(1, 'error', expect.any(Error))
  expect(progress).toHaveBeenCalledWith(2, 'done')
})

test('listFamilyPhotos signs every path in one createSignedUrls call; unsigned ones get a null url', async () => {
  table.rows = [
    { id: 'a', photo_path: 'f1/x/a.jpg', status: 'approved' },
    { id: 'b', photo_path: 'f1/x/b.jpg', status: 'pending' },
  ]
  storage.createSignedUrls.mockResolvedValue({ data: [
    { path: 'f1/x/a.jpg', signedUrl: 'https://u/a', error: null },
    { path: 'f1/x/b.jpg', signedUrl: null, error: 'Object not found' },
  ], error: null })
  const out = await listFamilyPhotos()
  expect(storage.createSignedUrls).toHaveBeenCalledTimes(1)
  expect(storage.createSignedUrls).toHaveBeenCalledWith(['f1/x/a.jpg', 'f1/x/b.jpg'], 3600)
  expect(out).toEqual([
    { id: 'a', status: 'approved', url: 'https://u/a' },
    { id: 'b', status: 'pending', url: null },
  ])
})

test('listKitchenPhotos signs in one call and drops photos that fail to sign', async () => {
  table.rows = [{ id: 'a', photo_path: 'p/a.jpg', created_at: 't' }, { id: 'b', photo_path: 'p/b.jpg', created_at: 't' }]
  storage.createSignedUrls.mockResolvedValue({ data: [
    { path: 'p/a.jpg', signedUrl: 'https://u/a', error: null },
    { path: 'p/b.jpg', signedUrl: null, error: 'gone' },
  ], error: null })
  expect(await listKitchenPhotos()).toEqual([{ id: 'a', created_at: 't', url: 'https://u/a' }])
  expect(storage.createSignedUrls).toHaveBeenCalledTimes(1)
})

test('an empty list signs nothing', async () => {
  table.rows = []
  expect(await listFamilyPhotos()).toEqual([])
  expect(storage.createSignedUrls).not.toHaveBeenCalled()
})

test('countPendingPhotos counts without signing', async () => {
  table.count = 3
  expect(await countPendingPhotos()).toBe(3)
  expect(storage.createSignedUrls).not.toHaveBeenCalled()
})
