/** The guide's name, organisation and contact, remembered on the phone between forms. */
const GUIDE_KEY = 'alatoo_guard_guide_profile';

export interface GuideProfile {
  name: string;
  org: string;
  contact: string;
}

export function loadGuideProfile(): GuideProfile {
  try {
    const p = JSON.parse(localStorage.getItem(GUIDE_KEY) ?? '{}');
    return { name: String(p.name ?? ''), org: String(p.org ?? ''), contact: String(p.contact ?? '') };
  } catch {
    return { name: '', org: '', contact: '' };
  }
}

export function saveGuideProfile(p: GuideProfile): void {
  localStorage.setItem(GUIDE_KEY, JSON.stringify({ name: p.name.trim(), org: p.org.trim(), contact: p.contact.trim() }));
}
