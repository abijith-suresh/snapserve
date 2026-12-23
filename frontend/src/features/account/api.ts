import { api } from '@/shared/api/client'
import type { components } from '@/shared/api/generated/schema'

export type SaveAddressRequest = components['schemas']['SaveAddressRequest']
export type UpdateMeRequest = components['schemas']['UpdateMeRequest']
export type ChangePasswordRequest = components['schemas']['ChangePasswordRequest']

export function updateMe(body: UpdateMeRequest) {
  return api.PUT('/api/v1/me', { body })
}

/** Sent as multipart: the generated body type only names the field, the serializer fills it. */
export function uploadPhoto(file: File) {
  return api.PUT('/api/v1/me/photo', {
    body: { file: '' },
    bodySerializer: () => {
      const form = new FormData()
      form.append('file', file)
      return form
    },
  })
}

export function removePhoto() {
  return api.DELETE('/api/v1/me/photo')
}

export function changePassword(body: ChangePasswordRequest) {
  return api.POST('/api/v1/me/password', { body })
}

export function saveAddress(body: SaveAddressRequest) {
  return api.PUT('/api/v1/me/address', { body })
}
