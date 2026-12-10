import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { cn } from '@/lib/utils'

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
  size?: 'sm' | 'default' | 'lg' | 'xl'
  className?: string
  /** Classes for the initials, e.g. a tint that says something about the person. */
  fallbackClassName?: string
}

/** A person's photo, falling back to their initials when there is none. */
export function UserAvatar({
  name,
  photoUrl,
  size = 'default',
  className,
  fallbackClassName,
}: UserAvatarProps) {
  const large = size === 'xl'
  return (
    <Avatar size={large ? 'default' : size} className={cn(large && 'size-24', className)}>
      {photoUrl ? <AvatarImage src={photoUrl} alt="" className="object-cover" /> : null}
      <AvatarFallback
        role="img"
        aria-label={name}
        className={cn(large && 'text-3xl', fallbackClassName)}
      >
        {initialsOf(name)}
      </AvatarFallback>
    </Avatar>
  )
}
