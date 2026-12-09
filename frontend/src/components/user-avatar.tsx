import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'

/** "Asha Rao" -> "AR", "  priya " -> "P". */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  const first = parts[0]?.[0] ?? ''
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : ''
  return `${first}${last}`.toUpperCase()
}

interface UserAvatarProps {
  name: string
  photoUrl?: string | null
  size?: 'sm' | 'default' | 'lg'
  className?: string
}

/** A person's photo, falling back to their initials when there is none. */
export function UserAvatar({ name, photoUrl, size = 'default', className }: UserAvatarProps) {
  return (
    <Avatar size={size} className={className}>
      {photoUrl ? <AvatarImage src={photoUrl} alt="" /> : null}
      <AvatarFallback role="img" aria-label={name}>
        {initialsOf(name)}
      </AvatarFallback>
    </Avatar>
  )
}
