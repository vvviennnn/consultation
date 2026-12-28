import type { Status } from '../lib/types'

/** Each pose with the size of its picture, so the page does not jump while it loads. */
const POSES = {
  waving: [1070, 1240], 'thumbs-up': [864, 1242], listening: [938, 1226], thinking: [824, 1244], pointing: [1088, 1244],
  'holding-paper': [956, 1350], 'video-call': [900, 1348], calendar: [916, 1244], celebrating: [1254, 1248], 'keeping-a-secret': [868, 1244],
} as const
export type Pose = keyof typeof POSES

/** Our teacher mascot. The pictures end in a straight cut, so the bottom always sits on an edge that hides it. */
export const Sir = ({ pose, className = '' }: { pose: Pose; className?: string }) => (
  <img src={`sir/${pose}.webp`} width={POSES[pose][0]} height={POSES[pose][1]} alt="" className={`sir ${className}`} />
)

export const statusPose: Record<Status, Pose> = {
  pending: 'listening', accepted: 'thumbs-up', rescheduled: 'calendar', declined: 'thinking', resolved: 'celebrating',
}
