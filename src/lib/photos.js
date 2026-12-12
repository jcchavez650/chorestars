import * as api from '../api/index.js'
import { compressImage } from './image.js'

/** Shrink, upload, then record a family photo. kind 'add' (parent, approved) or 'share' (kid, pending). Returns the photo id. */
export async function prepareAndSend(file, me, kind) {
  const blob = await compressImage(file, 1600, 0.75)
  const path = await api.uploadFamilyPhoto(blob, me)
  return kind === 'share' ? api.sharePhotoRow(path) : api.addPhotoRow(path)
}
