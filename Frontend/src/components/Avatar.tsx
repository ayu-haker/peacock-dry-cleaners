interface AvatarProps {
  name: string;
  src?: string | null;
  /** Pixel size of the square. */
  size?: number;
  className?: string;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

export function Avatar({ name, src, size = 36, className = '' }: AvatarProps) {
  const style = { width: size, height: size };

  if (src) {
    return (
      <img
        src={src}
        alt={name}
        style={style}
        className={`shrink-0 rounded-full object-cover ring-1 ring-ink/10 ${className}`}
      />
    );
  }

  return (
    <span
      style={style}
      aria-label={name}
      className={`flex shrink-0 items-center justify-center rounded-full bg-pine font-medium text-cream ${className}`}
    >
      <span style={{ fontSize: Math.round(size * 0.4) }}>{initials(name)}</span>
    </span>
  );
}
