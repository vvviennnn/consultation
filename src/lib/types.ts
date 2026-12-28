export type Status = 'pending' | 'accepted' | 'rescheduled' | 'declined' | 'resolved'
export type Category = 'class' | 'concern'
export type Profile = { id: string; full_name: string; email: string; role: 'student' | 'teacher'; email_updates: boolean; avatar_path: string | null }
export type Classroom = { teacher_id: string; name: string; subject: string; school_name: string; emergency_contact: string }
export type Enrolment = { student_id: string; teacher_id: string; status: 'waiting' | 'approved' | 'removed' }
export type Consultation = { id: string; ticket_id: string; starts_at: string; ends_at: string; state: 'requested' | 'offered' | 'confirmed' | 'declined' | 'cancelled' }
export type Ticket = {
  id: string; student_id: string; teacher_id: string; category: Category; topic: string; description: string
  status: Status; reply_due: string; created_at: string; updated_at: string
  student?: { full_name: string; avatar_path: string | null }; teacher?: { full_name: string; avatar_path: string | null }; by_teacher?: boolean; consultations?: Consultation[]
}
export type Slot = { starts_at: string; ends_at: string }
export const STATUSES: Status[] = ['pending', 'accepted', 'rescheduled', 'declined', 'resolved']
export const label = (s: string) => s[0].toUpperCase() + s.slice(1)
export const categoryLabel: Record<Category, string> = { class: 'Class question', concern: 'Concern' }
export type Details = { section: string | null; student_number: string | null; mobile: string | null; guardian_name: string | null; guardian_mobile: string | null; about: string | null }
