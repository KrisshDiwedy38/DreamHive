import { api } from '../api/client'

/**
 * Two steps: ask for a place to put it, then send the file there. A new place each time,
 * because an old one may have expired by the time someone tries again.
 */
export async function uploadPhoto(file: File): Promise<{ key: string; url: string }> {
  const place = await api.post<{ key: string; url: string }>('/uploads')
  return api.put(place.url.replace(/^.*?\/api/, ''), file)
}
