'use client';

import Image from 'next/image';
import { useState } from 'react';
import { cn } from '@/lib/utils';

interface SafeImageProps {
  src?: string | null;
  alt: string;
  fill?: boolean;
  sizes?: string;
  className?: string;
  priority?: boolean;
  quality?: number;
  fallbackLabel?: string;
}

export function SafeImage({ src, alt, fill = true, sizes, className, priority, quality = 82, fallbackLabel }: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <span
        role="img"
        aria-label={alt}
        className={cn('flex h-full w-full items-center justify-center bg-ink-800 text-bone-500', fill && 'absolute inset-0', className)}
      >
        <span className="display-title px-3 text-center text-2xl leading-none text-bone-400" aria-hidden>
          {fallbackLabel || alt.slice(0, 1) || 'A'}
        </span>
      </span>
    );
  }

  return (
    <Image
      src={src}
      alt={alt}
      fill={fill}
      sizes={sizes}
      priority={priority}
      quality={quality}
      className={className}
      onError={() => setFailed(true)}
    />
  );
}
