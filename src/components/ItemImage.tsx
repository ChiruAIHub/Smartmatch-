import { useState } from 'react';
import { Package } from 'lucide-react';

interface ItemImageProps {
  src: string | null | undefined;
  alt: string;
  className?: string;
  category?: string;
}

export function ItemImage({ src, alt, className = 'w-full h-44', category }: ItemImageProps) {
  const [hasError, setHasError] = useState(false);

  if (!src || hasError) {
    return (
      <div
        className={`${className} bg-slate-100 border-b border-slate-200 flex flex-col items-center justify-center text-slate-400 px-4 text-center select-none`}
        aria-label={alt}
      >
        <Package className="w-7 h-7 stroke-[1.5] mb-1.5 text-slate-400" />
        <span className="text-xs font-medium text-slate-500">
          {category ? `${category} · No photo attached` : 'No photo attached'}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={`${className} object-cover bg-slate-100 border-b border-slate-200`}
    />
  );
}
