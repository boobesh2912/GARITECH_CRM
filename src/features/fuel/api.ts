import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { unwrap } from '@/lib/queries'

export interface WallImage { id: string; storage_path: string; caption: string | null; created_at: string; url: string }

export function publicUrl(path: string) {
  return supabase.storage.from('motivation').getPublicUrl(path).data.publicUrl
}

export function useWallImages() {
  return useQuery({
    queryKey: ['motivation'],
    staleTime: 5 * 60_000,
    retry: 0,
    queryFn: async () => (unwrap(await supabase.from('motivation_images').select('id, storage_path, caption, created_at').is('archived_at', null).order('created_at', { ascending: false }).limit(60)) as Omit<WallImage, 'url'>[])
      .map((i) => ({ ...i, url: publicUrl(i.storage_path) })),
  })
}

const MAX_BYTES = 5 * 1024 * 1024
const TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }

export function useUploadWallImage() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (a: { file: File; caption: string }) => {
      const ext = TYPES[a.file.type]
      if (!ext) throw new Error('Use a PNG, JPEG or WebP picture.')
      if (a.file.size > MAX_BYTES) throw new Error('Pictures must be 5 MB or smaller.')
      const path = `wall/${crypto.randomUUID()}.${ext}`
      const up = await supabase.storage.from('motivation').upload(path, a.file, { contentType: a.file.type, upsert: false })
      if (up.error) throw up.error
      const res = await supabase.rpc('add_motivation_image', { p_path: path, p_caption: a.caption || null })
      if (res.error) { await supabase.storage.from('motivation').remove([path]); throw res.error }
      return res.data as string
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['motivation'] }),
  })
}

export function useRemoveWallImage() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (img: { id: string; storage_path: string }) => {
      unwrap(await supabase.rpc('archive_motivation_image', { p_id: img.id }))
      await supabase.storage.from('motivation').remove([img.storage_path])
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['motivation'] }),
  })
}
