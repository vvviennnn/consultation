import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useLoad } from '../lib/useLoad'
import { bump } from '../lib/live'
import type { Details } from '../lib/types'
import { Avatar, Banner, Page, useAction } from '../components/ui'

/** Crops to a square and shrinks, so uploads are small whatever the phone or camera made. */
async function square(file: File): Promise<Blob> {
  const img = await createImageBitmap(file)
  const side = Math.min(img.width, img.height)
  const c = document.createElement('canvas')
  c.width = c.height = 320
  c.getContext('2d')!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 320, 320)
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('empty'))), 'image/jpeg', 0.85))
}

export default function Account() {
  const { profile, refresh } = useAuth()
  const teacher = profile?.role === 'teacher'
  const details = useLoad<Details>(() => supabase.from('profile_details').select('*').eq('user_id', profile!.id).maybeSingle())
  const { busy, error, setError, run } = useAction()
  const [saved, setSaved] = useState('')
  const [loaded, setLoaded] = useState(false)
  if (!loaded && (details.data !== null || details.error)) setLoaded(true)

  // A chosen photo is only previewed until Save changes is pressed.
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null)
  const choosePhoto = async (file: File) => {
    setSaved(''); setError('')
    try {
      const blob = await square(file)
      setPhoto({ blob, url: URL.createObjectURL(blob) })
    } catch { setError('That file is not a picture we can read. Try a JPG or PNG.') }
  }
  const uploadPhoto = async (blob: Blob) => {
    const path = `${profile!.id}/${Date.now()}.jpg`
    const up = await supabase.storage.from('avatars').upload(path, blob, { contentType: 'image/jpeg' })
    if (up.error) return up
    const r = await supabase.from('profiles').update({ avatar_path: path }).eq('id', profile!.id)
    if (!r.error && profile!.avatar_path) await supabase.storage.from('avatars').remove([profile!.avatar_path])
    return r
  }
  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setSaved('')
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
    const { full_name, ...rest } = f
    if (await run(async () => {
      if (photo) { const up = await uploadPhoto(photo.blob); if (up.error) return up }
      const r = await supabase.from('profiles').update({ full_name: full_name.trim() }).eq('id', profile!.id)
      if (r.error) return r
      return supabase.from('profile_details').upsert({ user_id: profile!.id, ...rest })
    })) { setSaved('Saved.'); await refresh(); setPhoto(null); bump() }
  }
  const savePassword = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget
    if (await run(() => supabase.auth.updateUser({ password: String(new FormData(form).get('password')) }))) { setSaved('Password changed.'); form.reset() }
  }
  const d = details.data
  const field = (name: keyof Details, text: string, max = 80, type = 'text') =>
    <label>{text}<input name={name} type={type} defaultValue={d?.[name] ?? ''} maxLength={max} /></label>
  return (
    <Page soft="Your account," bold="and how we reach you" sub={teacher ? 'Your class sees your name and photo.' : 'Only you and your teacher see these details.'} sir="thumbs-up"
      side={<>
        <h2>Photo</h2>
        <div className="photo">
          {photo
            ? <span className="avatar large"><img src={photo.url} alt="New photo" /></span>
            : <Avatar large name={profile?.full_name ?? ''} path={profile?.avatar_path} />}
          <label className="btn soft attach">{profile?.avatar_path ? 'Change photo' : 'Upload photo'}
            <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy}
              onChange={(e) => { const file = e.target.files?.[0]; if (file) choosePhoto(file); e.target.value = '' }} /></label>
          {photo && <p className="hint">Press Save changes to keep this photo. <button type="button" className="link" onClick={() => setPhoto(null)}>Undo</button></p>}
        </div>
        <h2>Password</h2>
        <form onSubmit={savePassword}>
          <label>New password<input name="password" type="password" minLength={8} autoComplete="new-password" required /></label>
          <button className="btn soft wide" disabled={busy}>Change password</button>
        </form>
        <button className="btn soft" onClick={() => supabase.auth.signOut()}>Log out</button>
      </>}>
      <Banner kind="success">{saved}</Banner>
      <Banner kind="error">{error || details.error}</Banner>
      {/* The form waits for the saved values; a person with none yet gets it after a moment. */}
      <DetailsForm key={loaded ? 'saved' : 'new'} onSubmit={save}>
        <div className="pair"><label>Full name<input name="full_name" defaultValue={profile?.full_name} maxLength={80} required /></label>
          <label>School email<input value={profile?.email ?? ''} disabled /></label></div>
        {!teacher && <div className="pair">{field('section', 'Grade and section', 60)}{field('student_number', 'Student number (LRN)', 30)}</div>}
        {field('mobile', 'Mobile number', 30, 'tel')}
        {!teacher && <div className="pair">{field('guardian_name', 'Parent or guardian', 80)}{field('guardian_mobile', 'Guardian’s mobile number', 30, 'tel')}</div>}
        <label>About you<textarea name="about" rows={3} maxLength={300} defaultValue={d?.about ?? ''} /></label>
        <div className="actions"><button className="btn" disabled={busy}>Save changes</button></div>
      </DetailsForm>
    </Page>
  )
}

const DetailsForm = (props: React.ComponentProps<'form'>) => <form {...props} />
