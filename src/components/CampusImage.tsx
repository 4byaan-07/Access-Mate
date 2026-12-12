import { useState } from 'react';
import { Building2 } from 'lucide-react';
import type { BuildingImageKey } from '../types/campus';
import { CAMPUS_PHOTOS } from '../utils/campusMedia';

interface CampusImageProps {
  imageKey: Exclude<BuildingImageKey, null>;
  className?: string;
  fallbackTitle: string;
}

export function CampusImage({ imageKey, className = '', fallbackTitle }: CampusImageProps) {
  const [failed, setFailed] = useState(false);
  const asset = CAMPUS_PHOTOS[imageKey];

  if (failed || !asset) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 bg-[#E8EFEA] text-[#355245] px-4 text-center ${className}`}
        role="img"
        aria-label={fallbackTitle}
      >
        <Building2 className="w-6 h-6" aria-hidden="true" />
        <span className="text-xs font-medium">{fallbackTitle}</span>
      </div>
    );
  }

  return (
    <img
      src={asset.src}
      alt={asset.alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`block w-full h-full object-cover ${asset.objectPosition} ${className}`}
    />
  );
}
