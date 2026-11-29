/**
 * Local emergency hotlines shown in the resident app and given to the AI assistant,
 * so both always list the same numbers. Update them here only.
 * (911, the national emergency number, is mentioned separately.)
 */
export const BARANGAY_HOTLINE = { number: "0918-921-0000", tel: "tel:+639189210000" } as const;

export type Hotline = { name: string; number: string; tel: string };

export const HOTLINES: readonly Hotline[] = [
  { name: "Philippine Red Cross Cebu", number: "0915-583-9829", tel: "tel:+639155839829" },
  { name: "Fire Station (Labangon)", number: "(032) 261-0911", tel: "tel:+63322610911" },
  { name: "Police Station (Labangon)", number: "0998 598 6292", tel: "tel:+639985986292" },
  { name: "Rescue Unit", number: BARANGAY_HOTLINE.number, tel: BARANGAY_HOTLINE.tel },
  { name: "Cebu City Hall", number: "(032) 411-0100", tel: "tel:+63324110100" },
  { name: "Visayan Electric", number: "(032) 230-8326", tel: "tel:+63322308326" },
  { name: "CCDRRMO Mambaling", number: "(032) 262-1424", tel: "tel:+63322621424" },
  { name: "MCWD", number: "(032) 254-8434", tel: "tel:+63322548434" },
];
