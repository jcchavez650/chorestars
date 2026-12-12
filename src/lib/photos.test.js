import { vi } from 'vitest'
import * as api from '../api/index.js'
import { compressImage } from './image.js'
import { prepareAndSend } from './photos.js'

vi.mock('../api/index.js')
vi.mock('./image.js')

const me = { user_id: 'pat', family_id: 'f1' }

beforeEach(() => vi.resetAllMocks())

test('compresses at 1600/0.75, uploads, then calls the matching RPC', async () => {
  const file = new File(['x'], 'a.heic')
  const blob = new Blob(['y'])
  compressImage.mockResolvedValue(blob)
  api.uploadFamilyPhoto.mockResolvedValue('f1/pat/p.jpg')
  api.addPhotoRow.mockResolvedValue('id-add')
  api.sharePhotoRow.mockResolvedValue('id-share')

  expect(await prepareAndSend(file, me, 'add')).toBe('id-add')
  expect(compressImage).toHaveBeenCalledWith(file, 1600, 0.75)
  expect(api.uploadFamilyPhoto).toHaveBeenCalledWith(blob, me)
  expect(api.addPhotoRow).toHaveBeenCalledWith('f1/pat/p.jpg')
  expect(api.sharePhotoRow).not.toHaveBeenCalled()

  expect(await prepareAndSend(file, me, 'share')).toBe('id-share')
  expect(api.sharePhotoRow).toHaveBeenCalledWith('f1/pat/p.jpg')
})

test('does not call the RPC when the upload fails', async () => {
  compressImage.mockResolvedValue(new Blob(['y']))
  api.uploadFamilyPhoto.mockRejectedValue(new Error('upload_failed'))
  await expect(prepareAndSend(new File(['x'], 'a.jpg'), me, 'add')).rejects.toThrow('upload_failed')
  expect(api.addPhotoRow).not.toHaveBeenCalled()
  expect(api.sharePhotoRow).not.toHaveBeenCalled()
})
