import type { BuildingImageKey } from '../types/campus';

export interface CampusPhotoAsset {
  src: string;
  alt: string;
  objectPosition: string;
}

export const CAMPUS_PHOTOS: Record<Exclude<BuildingImageKey, null>, CampusPhotoAsset> = {
  courtyard: {
    src: '/src/assets/images/aiou_campus_courtyard_1796992320816.jpg',
    alt: 'Brick and limestone academic courtyard in Islamabad with a wide wheelchair-accessible ramp, tactile paving, lawns, and Margalla Hills in the background',
    objectPosition: 'object-[22%_center]',
  },
  library: {
    src: '/src/assets/images/aiou_central_library_1796992321573.jpg',
    alt: 'Modern university central library exterior with vertical sun louvers, geometric stone screenwork, and barrier-free flat limestone entry plaza',
    objectPosition: 'object-center',
  },
  gate: {
    src: '/src/assets/images/aiou_main_gate_1796992321386.jpg',
    alt: 'University main entrance gate pavilion with separate shaded pedestrian lane, QR check-in stand, and vehicle boom barrier lane',
    objectPosition: 'object-center',
  },
};
