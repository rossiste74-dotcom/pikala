import { getAvatarOption } from '../../data/avatars';

interface AvatarBadgeProps {
  avatarId: string;
  size?: 'sm' | 'md' | 'lg';
}

export function AvatarBadge({ avatarId, size = 'md' }: AvatarBadgeProps) {
  const avatar = getAvatarOption(avatarId);
  const sizeClass =
    size === 'sm'
      ? 'w-9 h-9 text-lg'
      : size === 'lg'
        ? 'w-14 h-14 text-3xl'
        : 'w-11 h-11 text-2xl';

  return (
    <span
      className={`${sizeClass} inline-flex shrink-0 items-center justify-center rounded-2xl shadow-sm border-2 border-white select-none`}
      style={{ backgroundColor: avatar.bgHex, color: avatar.accentHex }}
      aria-hidden="true"
    >
      {avatar.emoji}
    </span>
  );
}
