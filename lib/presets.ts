export interface PresetItem {
  id: string;
  name: string;
  url: string;
  description?: string;
}

export const PRESET_BACKGROUNDS: PresetItem[] = [
  {
    id: "showroom_front",
    name: "Showroom Frontaal",
    url: "https://picsum.photos/seed/showroomfront/1200/675",
    description: "Rechte achterwand met sfeervolle showroom verlichting en gladde vloer."
  },
  {
    id: "showroom_left",
    name: "Showroom Linkerhoek",
    url: "https://picsum.photos/seed/showroomleft/1200/675",
    description: "Gezichtspunt schuin van links, perfect voor auto's met een rechtse hoek."
  },
  {
    id: "showroom_right",
    name: "Showroom Rechterhoek",
    url: "https://picsum.photos/seed/showroomright/1200/675",
    description: "Gezichtspunt schuin van rechts, perfect voor auto's met een linkse hoek."
  }
];
